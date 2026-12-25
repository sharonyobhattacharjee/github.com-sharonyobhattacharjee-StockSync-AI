import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { isValidBarcodeInput, normalizeBarcodeInput } from '@/lib/barcode';

export async function GET() {
  try {
    const { shopId } = await requirePermission('ADJUST_INVENTORY');
    const events = await prisma.barcodeScanEvent.findMany({
      where: { shopId },
      orderBy: { scannedAt: 'desc' },
      take: 30,
      include: {
        product: { select: { id: true, name: true, sku: true, barcode: true } },
        productVariant: { select: { id: true, sku: true, barcode: true, color: true, size: true, flavor: true, model: true } }
      }
    });
    return NextResponse.json({ events });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to load barcode scan history.');
  }
}

export async function POST(request: Request) {
  try {
    const { shopId, userId } = await requirePermission('ADJUST_INVENTORY');
    const body = await request.json().catch(() => null);
    const scannedCode = normalizeBarcodeInput(body?.barcode ?? body?.code);
    const suppliedKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey.trim() : '';
    const idempotencyKey = suppliedKey || randomUUID();

    if (!isValidBarcodeInput(scannedCode)) {
      return NextResponse.json({ error: 'Enter or scan a barcode containing 3–128 characters.' }, { status: 400 });
    }
    if (idempotencyKey.length < 12 || idempotencyKey.length > 120) {
      return NextResponse.json({ error: 'Invalid scan request key.' }, { status: 400 });
    }

    const prior = await prisma.barcodeScanEvent.findUnique({
      where: { shopId_idempotencyKey: { shopId, idempotencyKey } },
      include: {
        product: { select: { id: true, name: true, sku: true, barcode: true, price: true, stockQty: true, reorderPoint: true } },
        productVariant: { select: { id: true, sku: true, barcode: true, color: true, size: true, flavor: true, model: true, priceOverride: true } }
      }
    });
    if (prior) return NextResponse.json({ event: prior, alreadyProcessed: true });

    const [products, variants] = await Promise.all([
      prisma.product.findMany({
        where: { shopId, isActive: true, OR: [{ barcode: scannedCode }, { sku: scannedCode }] },
        take: 2,
        include: {
          inventoryBalances: {
            where: { shopId },
            include: { location: { select: { id: true, name: true, code: true, isDefault: true } } },
            orderBy: { location: { name: 'asc' } }
          }
        }
      }),
      prisma.productVariant.findMany({
        where: { isActive: true, product: { shopId, isActive: true }, OR: [{ barcode: scannedCode }, { sku: scannedCode }] },
        take: 2,
        include: {
          product: {
            select: {
              id: true, name: true, sku: true, barcode: true, price: true, stockQty: true, reorderPoint: true,
              inventoryBalances: {
                where: { shopId },
                include: { location: { select: { id: true, name: true, code: true, isDefault: true } } },
                orderBy: { location: { name: 'asc' } }
              }
            }
          }
        }
      })
    ]);

    const matchCount = products.length + variants.length;
    if (matchCount > 1) {
      return NextResponse.json({ error: 'This code matches more than one product or variant. Resolve the duplicate barcode/SKU before scanning.' }, { status: 409 });
    }

    const product = products[0] ?? variants[0]?.product ?? null;
    const variant = variants[0] ?? null;
    const outcome = product ? 'MATCHED' : 'NOT_FOUND';
    const event = await prisma.barcodeScanEvent.create({
      data: {
        shopId,
        scannedCode,
        outcome,
        productId: product?.id ?? null,
        productVariantId: variant?.id ?? null,
        idempotencyKey,
        userId: userId ?? null
      }
    });

    return NextResponse.json({
      event,
      alreadyProcessed: false,
      product: product ? {
        id: product.id,
        name: product.name,
        sku: product.sku,
        barcode: product.barcode,
        price: product.price.toString(),
        stockQty: product.stockQty,
        reorderPoint: product.reorderPoint,
        balances: product.inventoryBalances.map((balance) => ({
          locationId: balance.locationId,
          locationName: balance.location.name,
          locationCode: balance.location.code,
          isDefault: balance.location.isDefault,
          sellableQty: balance.sellableQty,
          reservedQty: balance.reservedQty,
          damagedQty: balance.damagedQty,
          quarantinedQty: balance.quarantinedQty,
          returnedAwaitingInspectionQty: balance.returnedAwaitingInspectionQty,
          inTransitQty: balance.inTransitQty
        }))
      } : null,
      variant: variant ? {
        id: variant.id,
        sku: variant.sku,
        barcode: variant.barcode,
        color: variant.color,
        size: variant.size,
        flavor: variant.flavor,
        model: variant.model,
        priceOverride: variant.priceOverride?.toString() ?? null
      } : null
    }, { status: product ? 200 : 404 });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to process barcode scan.');
  }
}
