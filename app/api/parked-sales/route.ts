import { NextResponse } from 'next/server';
import { parkedSaleCreateSchema } from '@/lib/auth/validation';
import { requireRole } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { logActivity } from '@/lib/activity';
import {
  canManageAllParkedSales,
  cleanupExpiredParkedSales,
  createQuoteReference,
  getParkedSaleExpiresAt,
  getParkedSaleTypeLabel,
  serializeParkedSale
} from '@/lib/parked-sales';
import { getCustomerDisplayName } from '@/lib/customers';
import { collapseSaleItems, normalizeText } from '@/lib/inventory';
import { buildVariantLabel } from '@/lib/product-merchandising';
import { calculateProductGst, resolveProductGstSupply } from '@/lib/product-gst';
import { prisma } from '@/lib/prisma';



export async function GET(request: Request) {
  try {
    const { shopId, userId, role } = await requireRole('CASHIER');
    const { searchParams } = new URL(request.url);
    const search = normalizeText(searchParams.get('q'))?.toLowerCase() ?? null;
    const type = searchParams.get('type');
    const ownership = searchParams.get('ownership');
    const limit = Math.min(Math.max(Number(searchParams.get('limit') ?? 50), 1), 100);

    await cleanupExpiredParkedSales(prisma, shopId);

    const parkedSales = await prisma.parkedSale.findMany({
      where: {
        shopId,
        status: 'HELD',
        expiresAt: {
          gt: new Date()
        },
        ...(type === 'QUOTE' || type === 'SAVED_CART' ? { type } : {}),
        ...(ownership === 'mine' || !canManageAllParkedSales(role) ? { cashierUserId: userId } : {}),
        ...(search
          ? {
              OR: [
                { customerName: { contains: search, mode: 'insensitive' } },
                { customerPhone: { contains: search, mode: 'insensitive' } },
                { cashier: { name: { contains: search, mode: 'insensitive' } } },
                { cashier: { email: { contains: search, mode: 'insensitive' } } },
                { title: { contains: search, mode: 'insensitive' } },
                { quoteReference: { contains: search, mode: 'insensitive' } },
                {
                  items: {
                    some: {
                      OR: [
                        { productName: { contains: search, mode: 'insensitive' } },
                        { variantLabel: { contains: search, mode: 'insensitive' } }
                      ]
                    }
                  }
                }
              ]
            }
          : {})
      },
      include: {
        cashier: {
          select: {
            id: true,
            name: true,
            email: true
          }
        },
        items: {
          orderBy: { createdAt: 'asc' }
        }
      },
      orderBy: [{ type: 'desc' }, { createdAt: 'desc' }],
      take: limit
    });

    return NextResponse.json({ parkedSales: parkedSales.map(serializeParkedSale) });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to load saved checkout entries.');
  }
}

export async function POST(request: Request) {
  try {
    const { shopId, userId, session } = await requireRole('CASHIER');
    const body = await request.json();
    const parsed = parkedSaleCreateSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid saved checkout payload.' },
        { status: 400 }
      );
    }

    const items = collapseSaleItems(parsed.data.items);

    await cleanupExpiredParkedSales(prisma, shopId);

    const [settings, products, customer, shop] = await Promise.all([
      prisma.shopSetting.findUnique({
        where: { shopId },
        select: { taxRate: true, taxMode: true }
      }),
      prisma.product.findMany({
        where: {
          shopId,
          id: { in: items.map((item) => item.productId) }
        },
        include: {
          variants: true
        }
      }),
      parsed.data.customerId
        ? prisma.customer.findFirst({
            where: {
              id: parsed.data.customerId,
              shopId,
              isActive: true
            }
          })
        : Promise.resolve(null),
      prisma.shop.findUnique({ where: { id: shopId }, select: { stateCode: true } })
    ]);

    if (parsed.data.customerId && !customer) {
      return NextResponse.json(
        { error: 'Selected customer was not found or is archived.' },
        { status: 404 }
      );
    }

    const productMap = new Map(products.map((product) => [product.id, product]));

    const heldItems = items.map((item) => {
      const product = productMap.get(item.productId);
      if (!product) throw new Error('PRODUCT_NOT_FOUND');
      const variant = item.variantId ? product.variants.find((entry) => entry.id === item.variantId) ?? null : null;
      if (item.variantId && (!variant || !variant.isActive)) throw new Error('VARIANT_NOT_FOUND');
      if (product.gstRate === null) throw new Error(`GST_RATE_REQUIRED:${product.name}`);
      const unitPrice = Number(variant?.priceOverride ?? product.price);
      return {
        productId: item.productId,
        productVariantId: variant?.id ?? null,
        productName: product.name,
        variantLabel: variant ? buildVariantLabel(variant) || null : null,
        hsnSacCode: product.hsnSacCode,
        gstRate: Number(product.gstRate),
        qty: item.qty,
        unitPrice,
        lineTotal: unitPrice * item.qty
      };
    });
    const subtotal = Math.round(heldItems.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100;
    const discountAmount = Math.round(Number(parsed.data.discountAmount ?? 0) * 100) / 100;
    if (discountAmount > subtotal + 0.01) return NextResponse.json({ error: 'Discount cannot exceed the sale subtotal.' }, { status: 400 });
    const shopStateCode = shop?.stateCode ?? null;
    const placeOfSupplyStateCode = customer?.stateCode ?? shopStateCode;
    const supplyType = resolveProductGstSupply(shopStateCode, placeOfSupplyStateCode);
    if (supplyType === 'UNSPECIFIED') return NextResponse.json({ error: 'Set the shop state code in Settings before saving a GST quote or cart.' }, { status: 400 });
    let allocatedDiscount = 0;
    const taxedItems = heldItems.map((item, index) => {
      const allocation = index === heldItems.length - 1 ? Math.round((discountAmount - allocatedDiscount) * 100) / 100 : Math.round((discountAmount * item.lineTotal / (subtotal || 1)) * 100) / 100;
      allocatedDiscount = Math.round((allocatedDiscount + allocation) * 100) / 100;
      const gst = calculateProductGst({ lineAmount: item.lineTotal, discountAmount: allocation, gstRate: item.gstRate, taxMode: settings?.taxMode ?? 'EXCLUSIVE', supplyType });
      return { ...item, gst };
    });
    const taxAmount = Math.round(taxedItems.reduce((sum, item) => sum + item.gst.taxAmount, 0) * 100) / 100;
    const cgstAmount = Math.round(taxedItems.reduce((sum, item) => sum + item.gst.cgstAmount, 0) * 100) / 100;
    const sgstAmount = Math.round(taxedItems.reduce((sum, item) => sum + item.gst.sgstAmount, 0) * 100) / 100;
    const igstAmount = Math.round(taxedItems.reduce((sum, item) => sum + item.gst.igstAmount, 0) * 100) / 100;
    const totalAmount = Math.round(taxedItems.reduce((sum, item) => sum + item.gst.grossAmount, 0) * 100) / 100;
    const totals = { subtotal, taxAmount, discountAmount, totalAmount };

    const parkedSale = await prisma.$transaction(async (tx) => {
      const createdParkedSale = await tx.parkedSale.create({
        data: {
          shopId,
          cashierUserId: userId,
          customerId: customer?.id ?? null,
          customerName: normalizeText(parsed.data.customerName) ?? (customer ? getCustomerDisplayName(customer) : null),
          customerPhone: normalizeText(parsed.data.customerPhone) ?? normalizeText(customer?.phone),
          title: normalizeText(parsed.data.title),
          quoteReference: parsed.data.type === 'QUOTE' ? createQuoteReference() : null,
          type: parsed.data.type,
          notes: normalizeText(parsed.data.notes),
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          cgstAmount,
          sgstAmount,
          igstAmount,
          supplyType,
          shopStateCode,
          placeOfSupplyStateCode,
          discountAmount: totals.discountAmount,
          totalAmount: totals.totalAmount,
          expiresAt: getParkedSaleExpiresAt(parsed.data.type),
          items: {
            create: taxedItems.map((item) => ({
              productId: item.productId,
              productVariantId: item.productVariantId,
              productName: item.productName,
              variantLabel: item.variantLabel,
              qty: item.qty,
              unitPrice: item.unitPrice,
              lineTotal: item.lineTotal,
              hsnSacCode: item.hsnSacCode,
              gstRate: item.gstRate,
              taxableValue: item.gst.taxableValue,
              taxAmount: item.gst.taxAmount,
              cgstAmount: item.gst.cgstAmount,
              sgstAmount: item.gst.sgstAmount,
              igstAmount: item.gst.igstAmount
            }))
          }
        },
        include: {
          cashier: {
            select: {
              id: true,
              name: true,
              email: true
            }
          },
          items: {
            orderBy: { createdAt: 'asc' }
          }
        }
      });

      await logActivity({
        tx,
        shopId,
        userId,
        action: 'CART_HELD',
        entityType: 'ParkedSale',
        entityId: createdParkedSale.id,
        description: `Saved ${getParkedSaleTypeLabel(createdParkedSale.type).toLowerCase()} for ${session.user.name ?? session.user.email ?? 'cashier'}.`,
        metadata: {
          itemCount: createdParkedSale.items.reduce((sum, item) => sum + item.qty, 0),
          totalAmount: totals.totalAmount,
          type: createdParkedSale.type,
          quoteReference: createdParkedSale.quoteReference
        }
      });

      return createdParkedSale;
    });

    return NextResponse.json(
      { parkedSale: serializeParkedSale(parkedSale) },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof Error && error.message === 'PRODUCT_NOT_FOUND') {
      return NextResponse.json(
        { error: 'One or more selected products were not found.' },
        { status: 404 }
      );
    }

    if (error instanceof Error && error.message.startsWith('GST_RATE_REQUIRED:')) {
      return NextResponse.json({ error: `Set a GST rate for ${error.message.split(':').slice(1).join(':')} before saving this cart or quote.` }, { status: 400 });
    }

    if (error instanceof Error && error.message === 'VARIANT_NOT_FOUND') {
      return NextResponse.json(
        { error: 'One or more selected variants were not found.' },
        { status: 404 }
      );
    }

    return apiErrorResponse(error, 'Unable to save the checkout draft.');
  }
}
