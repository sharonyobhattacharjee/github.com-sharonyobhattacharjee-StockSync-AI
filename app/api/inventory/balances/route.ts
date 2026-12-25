import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { ensureDefaultInventoryLocation } from '@/lib/inventory-ledger';

export async function GET(request: Request) {
  try {
    const { shopId } = await requirePermission('ADJUST_INVENTORY');
    await prisma.$transaction((tx) => ensureDefaultInventoryLocation(tx, shopId));
    const url = new URL(request.url);
    const locationId = url.searchParams.get('locationId');
    const balances = await prisma.inventoryBalance.findMany({
      where: { shopId, ...(locationId ? { locationId } : {}) },
      include: {
        product: { select: { id: true, name: true, sku: true, barcode: true, stockQty: true, reorderPoint: true, isActive: true } },
        location: { select: { id: true, name: true, code: true, type: true, isDefault: true } }
      },
      orderBy: [{ product: { name: 'asc' } }, { location: { name: 'asc' } }]
    });
    return NextResponse.json({ balances });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to load location inventory balances.');
  }
}
