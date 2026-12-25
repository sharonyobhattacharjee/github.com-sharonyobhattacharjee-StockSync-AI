import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { inventoryAdjustmentSchema } from '@/lib/auth/validation';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { logActivity } from '@/lib/activity';
import { ensureInventoryReasons } from '@/lib/inventory-reasons';
import { prisma } from '@/lib/prisma';
import { applyInventoryMovement, InventoryLedgerError } from '@/lib/inventory-ledger';

export async function POST(request: Request) {
  try {
    const { shopId, userId } = await requirePermission('ADJUST_INVENTORY');
    await ensureInventoryReasons(shopId);
    const body = await request.json();
    const parsed = inventoryAdjustmentSchema.safeParse(body);
    const suppliedKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : request.headers.get('Idempotency-Key');
    const idempotencyKey = suppliedKey?.trim() || randomUUID();
    if (idempotencyKey.length < 12 || idempotencyKey.length > 120) {
      return NextResponse.json({ error: 'The idempotency key must be between 12 and 120 characters.' }, { status: 400 });
    }

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid adjustment.' },
        { status: 400 }
      );
    }

    const [product, reason] = await Promise.all([
      prisma.product.findFirst({
        where: { id: parsed.data.productId, shopId }
      }),
      prisma.inventoryReason.findFirst({
        where: {
          id: parsed.data.reasonId,
          shopId,
          isActive: true
        }
      })
    ]);

    if (!product) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    if (!reason) {
      return NextResponse.json({ error: 'Select a valid adjustment reason.' }, { status: 400 });
    }

    if (!product.isActive) {
      return NextResponse.json(
        { error: 'Archived products cannot be adjusted until they are restored.' },
        { status: 400 }
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      const movementResult = await applyInventoryMovement(tx, {
        shopId,
        productId: product.id,
        reasonId: reason.id,
        // Keep the stored enum stable while the UI steers staff to use
        // stock counts, transfers, and returns before falling back here.
        type: 'MANUAL_ADJUSTMENT',
        qtyChange: parsed.data.qtyChange,
        referenceType: 'ManualAdjustment',
        referenceId: idempotencyKey,
        idempotencyKey: `MANUAL_ADJUSTMENT:${idempotencyKey}`,
        userId,
        notes: parsed.data.notes || null
      });

      const updatedProduct = await tx.product.findFirstOrThrow({
        where: { id: product.id, shopId }
      });

      if (movementResult.applied) {
        await logActivity({
          tx,
          shopId,
          userId,
          action: 'STOCK_ADJUSTED',
          entityType: 'Product',
          entityId: product.id,
          description: `Recorded a stock correction for ${product.name} by ${parsed.data.qtyChange} with reason ${reason.label}.`,
          metadata: {
            previousStock: movementResult.movement.balanceBefore,
            nextStock: movementResult.movement.balanceAfter,
            qtyChange: parsed.data.qtyChange,
            reasonCode: reason.code,
            reasonLabel: reason.label,
            notes: parsed.data.notes || null
          }
        });
      }

      return { product: updatedProduct, movement: movementResult.movement, alreadyApplied: !movementResult.applied };
    });

    return NextResponse.json(result, { status: result.alreadyApplied ? 200 : 201 });
  } catch (error) {
    if (error instanceof InventoryLedgerError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    return apiErrorResponse(error, 'Unable to record stock correction.');
  }
}
