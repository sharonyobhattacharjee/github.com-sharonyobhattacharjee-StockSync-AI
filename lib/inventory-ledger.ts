import { Prisma, type InventoryMovementType } from '@prisma/client';

type TransactionClient = Prisma.TransactionClient;

export class InventoryLedgerError extends Error {
  status: number;

  constructor(message: string, status = 409) {
    super(message);
    this.name = 'InventoryLedgerError';
    this.status = status;
  }
}

export type InventoryMovementInput = {
  shopId: string;
  productId: string;
  locationId?: string | null;
  type: InventoryMovementType;
  qtyChange: number;
  referenceType?: string | null;
  referenceId?: string | null;
  idempotencyKey: string;
  reasonId?: string | null;
  userId?: string | null;
  notes?: string | null;
  createdAt?: Date;
};

function validateMovementInput(input: InventoryMovementInput) {
  if (!Number.isInteger(input.qtyChange) || input.qtyChange === 0) {
    throw new InventoryLedgerError('Inventory movements must use a non-zero whole-number quantity.', 400);
  }

  if (!input.idempotencyKey.trim()) {
    throw new InventoryLedgerError('An inventory movement idempotency key is required.', 400);
  }
}

function movementMatches(
  movement: {
    productId: string;
    locationId: string | null;
    type: InventoryMovementType;
    qtyChange: number;
    referenceType: string | null;
    referenceId: string | null;
  },
  input: InventoryMovementInput
) {
  return (
    movement.productId === input.productId &&
    movement.locationId === (input.locationId ?? null) &&
    movement.type === input.type &&
    movement.qtyChange === input.qtyChange &&
    movement.referenceType === (input.referenceType ?? null) &&
    movement.referenceId === (input.referenceId ?? null)
  );
}

async function createMovementOnce(
  tx: TransactionClient,
  input: InventoryMovementInput,
  balanceBefore: number | null,
  balanceAfter: number | null
) {
  validateMovementInput(input);

  const inserted = await tx.inventoryMovement.createMany({
    data: [{
      shopId: input.shopId,
      productId: input.productId,
      locationId: input.locationId ?? null,
      type: input.type,
      qtyChange: input.qtyChange,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      idempotencyKey: input.idempotencyKey,
      balanceBefore,
      balanceAfter,
      reasonId: input.reasonId ?? null,
      userId: input.userId ?? null,
      notes: input.notes ?? null,
      createdAt: input.createdAt ?? new Date()
    }],
    skipDuplicates: true
  });

  if (inserted.count === 1) {
    return {
      movement: await tx.inventoryMovement.findFirstOrThrow({
        where: { shopId: input.shopId, idempotencyKey: input.idempotencyKey }
      }),
      inserted: true
    };
  }

  const existing = await tx.inventoryMovement.findFirst({
    where: { shopId: input.shopId, idempotencyKey: input.idempotencyKey }
  });

  if (!existing) {
    throw new InventoryLedgerError('The inventory movement could not be safely registered. Please retry.', 409);
  }

  if (!movementMatches(existing, input)) {
    throw new InventoryLedgerError('This idempotency key was already used for a different inventory movement.', 409);
  }

  return { movement: existing, inserted: false };
}

/**
 * Applies a signed stock change and records it in the ledger in the same
 * database transaction. The unique idempotency key is reserved before the
 * balance update so concurrent retries cannot apply the same movement twice.
 */
export async function ensureDefaultInventoryLocation(tx: TransactionClient, shopId: string) {
  const existing = await tx.inventoryLocation.findFirst({
    where: { shopId, isDefault: true, isActive: true },
    select: { id: true }
  });
  if (existing) return existing.id;

  const byCode = await tx.inventoryLocation.findUnique({
    where: { shopId_code: { shopId, code: 'MAIN' } },
    select: { id: true }
  });
  if (byCode) {
    await tx.inventoryLocation.update({ where: { id: byCode.id }, data: { isDefault: true, isActive: true } });
    return byCode.id;
  }

  const created = await tx.inventoryLocation.create({
    data: { shopId, name: 'Main Store', code: 'MAIN', type: 'SALES_FLOOR', isDefault: true }
  });
  return created.id;
}

/** Applies a sellable-stock movement to both the legacy product total and
 * the location balance in the same transaction. */
export async function applyInventoryMovement(tx: TransactionClient, input: InventoryMovementInput) {
  const locationId = input.locationId ?? await ensureDefaultInventoryLocation(tx, input.shopId);
  const locatedInput = { ...input, locationId };
  const reservation = await createMovementOnce(tx, locatedInput, null, null);
  if (!reservation.inserted) return { movement: reservation.movement, applied: false };

  const location = await tx.inventoryLocation.findFirst({
    where: { id: locationId, shopId: input.shopId, isActive: true },
    select: { id: true }
  });
  if (!location) throw new InventoryLedgerError('The selected inventory location is not active in this shop.', 404);

  await tx.inventoryBalance.upsert({
    where: { productId_locationId: { productId: input.productId, locationId } },
    create: { shopId: input.shopId, productId: input.productId, locationId, sellableQty: 0 },
    update: {}
  });

  const balanceUpdate = await tx.inventoryBalance.updateMany({
    where: {
      shopId: input.shopId,
      productId: input.productId,
      locationId,
      ...(input.qtyChange < 0 ? { sellableQty: { gte: Math.abs(input.qtyChange) } } : {})
    },
    data: { sellableQty: { increment: input.qtyChange } }
  });
  if (balanceUpdate.count !== 1) {
    throw new InventoryLedgerError('This movement would make sellable stock at this location negative.', 409);
  }

  const updated = await tx.product.updateMany({
    where: {
      id: input.productId,
      shopId: input.shopId,
      ...(input.qtyChange < 0 ? { stockQty: { gte: Math.abs(input.qtyChange) } } : {})
    },
    data: { stockQty: { increment: input.qtyChange } }
  });
  if (updated.count !== 1) {
    const productExists = await tx.product.findFirst({ where: { id: input.productId, shopId: input.shopId }, select: { id: true } });
    if (!productExists) throw new InventoryLedgerError('The product was not found in this shop.', 404);
    throw new InventoryLedgerError('This movement would make sellable stock negative. Refresh inventory and try again.', 409);
  }

  const [product, balance] = await Promise.all([
    tx.product.findFirst({ where: { id: input.productId, shopId: input.shopId }, select: { stockQty: true } }),
    tx.inventoryBalance.findUnique({ where: { productId_locationId: { productId: input.productId, locationId } }, select: { sellableQty: true } })
  ]);
  if (!product || !balance) throw new InventoryLedgerError('Inventory balances could not be reloaded after the stock update.', 409);

  const movement = await tx.inventoryMovement.update({
    where: { shopId_idempotencyKey: { shopId: input.shopId, idempotencyKey: input.idempotencyKey } },
    data: { balanceBefore: product.stockQty - input.qtyChange, balanceAfter: product.stockQty, locationId }
  });
  return { movement, applied: true, locationBalance: balance.sellableQty };
}

/**
 * Records opening stock for a product whose initial stockQty was set during
 * product creation. This records the initial balance without applying it twice.
 */
export async function recordOpeningInventoryMovement(
  tx: TransactionClient,
  input: InventoryMovementInput & { openingQty: number }
) {
  if (!Number.isInteger(input.openingQty) || input.openingQty <= 0) {
    throw new InventoryLedgerError('Opening stock must be a positive whole number.', 400);
  }

  if (input.qtyChange !== input.openingQty) {
    throw new InventoryLedgerError('Opening stock quantity does not match its movement quantity.', 400);
  }

  const locationId = input.locationId ?? await ensureDefaultInventoryLocation(tx, input.shopId);
  const result = await createMovementOnce(tx, { ...input, locationId }, 0, input.openingQty);
  if (result.inserted) {
    await tx.inventoryBalance.upsert({
      where: { productId_locationId: { productId: input.productId, locationId } },
      create: { shopId: input.shopId, productId: input.productId, locationId, sellableQty: input.openingQty },
      update: { sellableQty: { increment: input.openingQty } }
    });
  }
  return { movement: result.movement, created: result.inserted };
}
