import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { applyInventoryMovement, InventoryLedgerError } from '@/lib/inventory-ledger';

export async function POST(request: Request) {
  try {
    const { shopId, userId } = await requirePermission('ADJUST_INVENTORY');
    const body = await request.json();
    const { productId, fromLocationId, toLocationId } = body ?? {};
    const qty = Number(body?.qty);
    const idempotencyKey = (typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : request.headers.get('Idempotency-Key'))?.trim() || randomUUID();
    if (typeof productId !== 'string' || typeof fromLocationId !== 'string' || typeof toLocationId !== 'string' || fromLocationId === toLocationId || !Number.isInteger(qty) || qty <= 0 || idempotencyKey.length < 12 || idempotencyKey.length > 120) {
      return NextResponse.json({ error: 'Provide a product, two different locations, a positive whole quantity, and a valid idempotency key.' }, { status: 400 });
    }
    const result = await prisma.$transaction(async (tx) => {
      const [from, to] = await Promise.all([
        tx.inventoryLocation.findFirst({ where: { id: fromLocationId, shopId, isActive: true }, select: { id: true } }),
        tx.inventoryLocation.findFirst({ where: { id: toLocationId, shopId, isActive: true }, select: { id: true } })
      ]);
      if (!from || !to) throw new InventoryLedgerError('Both locations must be active locations in this shop.', 404);
      const outgoing = await applyInventoryMovement(tx, { shopId, productId, locationId: fromLocationId, type: 'TRANSFER_OUT', qtyChange: -qty, referenceType: 'LocationRelocation', referenceId: idempotencyKey, idempotencyKey: `LOCATION_MOVE_OUT:${idempotencyKey}`, userId, notes: `Relocated to ${toLocationId}` });
      const incoming = await applyInventoryMovement(tx, { shopId, productId, locationId: toLocationId, type: 'TRANSFER_IN', qtyChange: qty, referenceType: 'LocationRelocation', referenceId: idempotencyKey, idempotencyKey: `LOCATION_MOVE_IN:${idempotencyKey}`, userId, notes: `Relocated from ${fromLocationId}` });
      return { outgoing: outgoing.movement, incoming: incoming.movement, alreadyApplied: !outgoing.applied && !incoming.applied };
    });
    return NextResponse.json(result, { status: result.alreadyApplied ? 200 : 201 });
  } catch (error) {
    if (error instanceof InventoryLedgerError) return NextResponse.json({ error: error.message }, { status: error.status });
    return apiErrorResponse(error, 'Unable to relocate inventory.');
  }
}
