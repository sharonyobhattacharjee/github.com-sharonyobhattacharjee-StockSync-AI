import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { Prisma } from '@prisma/client';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { prisma } from '@/lib/prisma';

const FIELD: Record<string, 'sellableQty' | 'reservedQty' | 'damagedQty' | 'quarantinedQty' | 'returnedAwaitingInspectionQty' | 'inTransitQty'> = {
  SELLABLE: 'sellableQty', RESERVED: 'reservedQty', DAMAGED: 'damagedQty',
  QUARANTINED: 'quarantinedQty', RETURNED_AWAITING_INSPECTION: 'returnedAwaitingInspectionQty', IN_TRANSIT: 'inTransitQty'
};

export async function POST(request: Request) {
  try {
    const { shopId, userId } = await requirePermission('ADJUST_INVENTORY');
    const body = await request.json();
    const { productId, locationId, fromCondition, toCondition } = body ?? {};
    const qty = Number(body?.qty);
    const reason = typeof body?.reason === 'string' ? body.reason.trim().slice(0, 250) : null;
    const idempotencyKey = (typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : request.headers.get('Idempotency-Key'))?.trim() || randomUUID();
    const fromField = FIELD[fromCondition];
    const toField = FIELD[toCondition];
    if (typeof productId !== 'string' || typeof locationId !== 'string' || !fromField || !toField || fromField === toField || !Number.isInteger(qty) || qty <= 0 || qty > 100000 || idempotencyKey.length < 12 || idempotencyKey.length > 120) {
      return NextResponse.json({ error: 'Provide a product, location, two different stock conditions, a positive whole quantity, and a valid idempotency key.' }, { status: 400 });
    }
    const result = await prisma.$transaction(async (tx) => {
      const prior = await tx.stockConditionMovement.findUnique({ where: { shopId_idempotencyKey: { shopId, idempotencyKey } } });
      if (prior) {
        if (prior.productId !== productId || prior.locationId !== locationId || prior.fromCondition !== fromCondition || prior.toCondition !== toCondition || prior.qty !== qty) throw new Error('This idempotency key was already used for a different stock-condition movement.');
        return { movement: prior, alreadyApplied: true };
      }
      const location = await tx.inventoryLocation.findFirst({ where: { id: locationId, shopId, isActive: true }, select: { id: true } });
      const product = await tx.product.findFirst({ where: { id: productId, shopId }, select: { id: true } });
      if (!location || !product) throw new Error('The product or inventory location was not found in this shop.');
      await tx.inventoryBalance.upsert({ where: { productId_locationId: { productId, locationId } }, create: { shopId, productId, locationId }, update: {} });
      const sourceWhere: Prisma.InventoryBalanceWhereInput = { shopId, productId, locationId, [fromField]: { gte: qty } };
      const conditionDelta: Prisma.InventoryBalanceUpdateManyMutationInput = { [fromField]: { decrement: qty }, [toField]: { increment: qty } };
      const sourceUpdate = await tx.inventoryBalance.updateMany({ where: sourceWhere, data: conditionDelta });
      if (sourceUpdate.count !== 1) throw new Error('There is not enough quantity in the selected source condition.');
      if (fromField === 'sellableQty' && toField !== 'sellableQty') {
        const changed = await tx.product.updateMany({ where: { id: productId, shopId, stockQty: { gte: qty } }, data: { stockQty: { decrement: qty } } });
        if (changed.count !== 1) throw new Error('The shop sellable total is inconsistent; no stock-condition change was saved.');
      } else if (fromField !== 'sellableQty' && toField === 'sellableQty') {
        await tx.product.update({ where: { id: productId }, data: { stockQty: { increment: qty } } });
      }
      const movement = await tx.stockConditionMovement.create({ data: { shopId, productId, locationId, fromCondition, toCondition, qty, reason, idempotencyKey, userId } });
      return { movement, alreadyApplied: false };
    });
    return NextResponse.json(result, { status: result.alreadyApplied ? 200 : 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to update stock condition.';
    return NextResponse.json({ error: message }, { status: message.includes('not found') ? 404 : 409 });
  }
}
