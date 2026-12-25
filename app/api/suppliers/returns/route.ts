import { DocumentSequenceType, SupplierCreditMemoStatus } from '@prisma/client';
import { NextResponse } from 'next/server';
import { supplierReturnSchema } from '@/lib/auth/validation';
import { requireRole } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { logActivity } from '@/lib/activity';
import { getNextDocumentNumber } from '@/lib/document-sequence';
import { normalizeText, roundCurrency } from '@/lib/inventory';
import { prisma } from '@/lib/prisma';
import {
  getSupplierReturnDetailOrThrow,
  postSupplierReturn,
  supplierReturnDetailInclude,
  SupplierReturnOperationError,
  validateSupplierCreditMemoInput
} from '@/lib/supplier-return-operations';
import { serializeSupplierReturn } from '@/lib/supplier-returns';
import { calculateProductGst, resolveProductGstSupply } from '@/lib/product-gst';

function parseOptionalDateInput(value?: string | null) {
  if (!value) {
    return null;
  }

  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new SupplierReturnOperationError('Enter a valid credit memo date.');
  }

  return parsed;
}

export async function GET() {
  try {
    const { shopId } = await requireRole('MANAGER');
    const supplierReturns = await prisma.supplierReturn.findMany({
      where: { shopId },
      include: supplierReturnDetailInclude,
      orderBy: [{ createdAt: 'desc' }]
    });

    return NextResponse.json({
      supplierReturns: supplierReturns.map(serializeSupplierReturn)
    });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to load supplier returns.');
  }
}

export async function POST(request: Request) {
  try {
    const { shopId, userId } = await requireRole('MANAGER');
    const body = await request.json();
    const parsed = supplierReturnSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid supplier return payload.' },
        { status: 400 }
      );
    }

    const creditMemoDate = parseOptionalDateInput(parsed.data.creditMemoDate);
    validateSupplierCreditMemoInput({
      creditMemoNumber: parsed.data.creditMemoNumber,
      creditMemoDate,
      creditAmount: parsed.data.creditAmount,
      creditMemoStatus: parsed.data.creditMemoStatus as SupplierCreditMemoStatus
    });

    const [supplier, products, shop, settings, sourcePurchaseItems] = await Promise.all([
      prisma.supplier.findFirst({
        where: {
          id: parsed.data.supplierId,
          shopId,
          isActive: true
        }
      }),
      prisma.product.findMany({
        where: {
          shopId,
          id: { in: parsed.data.items.map((item) => item.productId) }
        },
        select: { id: true, name: true, cost: true, hsnSacCode: true, gstRate: true }
      }),
      prisma.shop.findUnique({ where: { id: shopId }, select: { stateCode: true } }),
      prisma.shopSetting.findUnique({ where: { shopId }, select: { taxMode: true } }),
      prisma.purchaseItem.findMany({
        where: { purchase: { shopId, supplierId: parsed.data.supplierId }, productId: { in: parsed.data.items.map((item) => item.productId) } },
        select: { id: true, productId: true, gstRate: true, taxMode: true, hsnSacCode: true, purchase: { select: { supplyType: true } } }
      })
    ]);

    if (!supplier) {
      return NextResponse.json({ error: 'Selected supplier was not found or is archived.' }, { status: 404 });
    }

    const productMap = new Map(products.map((product) => [product.id, product]));
    for (const item of parsed.data.items) {
      if (!productMap.has(item.productId)) {
        return NextResponse.json({ error: 'One or more selected products were not found.' }, { status: 404 });
      }
    }
    const supplyType = resolveProductGstSupply(shop?.stateCode, supplier.stateCode);
    if (supplyType === 'UNSPECIFIED' && products.some((product) => Number(product.gstRate ?? 0) > 0)) {
      return NextResponse.json({ error: 'Set the branch state code and supplier state code before recording GST-bearing supplier returns.' }, { status: 400 });
    }
    const taxMode = settings?.taxMode ?? 'EXCLUSIVE';
    const sourceItemMap = new Map(sourcePurchaseItems.map((item) => [item.id, item]));
    const returnLines = parsed.data.items.map((item) => {
      const product = productMap.get(item.productId)!;
      const sourceItem = item.purchaseItemId ? sourceItemMap.get(item.purchaseItemId) : null;
      if (item.purchaseItemId && (!sourceItem || sourceItem.productId !== item.productId)) {
        throw new SupplierReturnOperationError('The selected source purchase item does not match this supplier and product.');
      }
      const lineTotal = roundCurrency(item.qty * item.unitCost);
      const gstRate = sourceItem ? Number(sourceItem.gstRate.toString()) : (product.gstRate === null ? 0 : Number(product.gstRate.toString()));
      const lineSupplyType = sourceItem && (sourceItem.purchase.supplyType === 'INTRA_STATE' || sourceItem.purchase.supplyType === 'INTER_STATE')
        ? sourceItem.purchase.supplyType
        : supplyType;
      const lineTaxMode = sourceItem && (sourceItem.taxMode === 'INCLUSIVE' || sourceItem.taxMode === 'NON_TAXABLE')
        ? sourceItem.taxMode
        : taxMode;
      if (lineSupplyType === 'UNSPECIFIED' && gstRate > 0) {
        throw new SupplierReturnOperationError('Enter the branch and place-of-supply state codes before recording GST on this supplier return.');
      }
      const gst = calculateProductGst({ lineAmount: lineTotal, gstRate, taxMode: lineTaxMode, supplyType: lineSupplyType, discountAmount: 0 });
      return { ...item, lineTotal, hsnSacCode: sourceItem?.hsnSacCode ?? product.hsnSacCode, gstRate, taxMode: lineTaxMode, ...gst };
    });
    const totals = {
      taxableValue: roundCurrency(returnLines.reduce((sum, item) => sum + item.taxableValue, 0)),
      taxAmount: roundCurrency(returnLines.reduce((sum, item) => sum + item.taxAmount, 0)),
      cgstAmount: roundCurrency(returnLines.reduce((sum, item) => sum + item.cgstAmount, 0)),
      sgstAmount: roundCurrency(returnLines.reduce((sum, item) => sum + item.sgstAmount, 0)),
      igstAmount: roundCurrency(returnLines.reduce((sum, item) => sum + item.igstAmount, 0))
    };


    const supplierReturn = await prisma.$transaction(async (tx) => {
      const returnNumber = await getNextDocumentNumber(tx, {
        shopId,
        type: DocumentSequenceType.RETURN,
        prefix: 'RTS'
      });

      const createdReturn = await tx.supplierReturn.create({
        data: {
          shopId,
          supplierId: supplier.id,
          createdByUserId: userId,
          status: 'DRAFT',
          returnNumber,
          reasonSummary: parsed.data.reasonSummary.trim(),
          notes: normalizeText(parsed.data.notes),
          creditMemoNumber: normalizeText(parsed.data.creditMemoNumber),
          creditMemoDate,
          creditAmount: roundCurrency(parsed.data.creditAmount),
          creditMemoStatus: parsed.data.creditMemoStatus as SupplierCreditMemoStatus,
          ...totals,
          items: {
            create: returnLines.map((item) => ({
              productId: item.productId,
              purchaseItemId: item.purchaseItemId || null,
              productNameSnapshot: productMap.get(item.productId)!.name,
              qty: item.qty,
              unitCost: roundCurrency(item.unitCost),
              lineTotal: item.lineTotal,
              hsnSacCode: item.hsnSacCode,
              gstRate: item.gstRate,
              taxMode: item.taxMode,
              taxableValue: item.taxableValue,
              taxAmount: item.taxAmount,
              cgstAmount: item.cgstAmount,
              sgstAmount: item.sgstAmount,
              igstAmount: item.igstAmount,
              reason: item.reason,
              disposition: item.disposition
            }))
          }
        }
      });

      await logActivity({
        tx,
        shopId,
        userId,
        action: 'SUPPLIER_RETURN_CREATED',
        entityType: 'SupplierReturn',
        entityId: createdReturn.id,
        description: `Created supplier return ${createdReturn.returnNumber}.`,
        metadata: {
          supplierName: supplier.name,
          lineCount: parsed.data.items.length
        }
      });

      if (parsed.data.status === 'POSTED') {
        const detail = await getSupplierReturnDetailOrThrow(tx, createdReturn.id, shopId);
        await postSupplierReturn({
          tx,
          supplierReturn: detail,
          shopId,
          userId,
          postedAt: new Date()
        });
      }

      return getSupplierReturnDetailOrThrow(tx, createdReturn.id, shopId);
    });

    return NextResponse.json(
      {
        supplierReturn: serializeSupplierReturn(supplierReturn)
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof SupplierReturnOperationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }

    return apiErrorResponse(error, 'Unable to create supplier return.');
  }
}
