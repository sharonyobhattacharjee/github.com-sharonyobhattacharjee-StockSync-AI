import { applyInventoryMovement, InventoryLedgerError, recordOpeningInventoryMovement } from '@/lib/inventory-ledger';
import { calculateStockCountAdjustment } from '@/lib/stock-counts';

const DEFAULT_LOCATION_ID = 'location-main';

function createTransactionMock({
  insertCount = 1,
  existingMovement = null,
  updatedStock = 8,
  updateCount = 1,
  updatedLocationStock = 8
}: {
  insertCount?: number;
  existingMovement?: Record<string, unknown> | null;
  updatedStock?: number;
  updateCount?: number;
  updatedLocationStock?: number;
} = {}) {
  const movement = {
    id: 'movement-1',
    shopId: 'shop-1',
    productId: 'product-1',
    locationId: DEFAULT_LOCATION_ID,
    type: 'SALE_COMPLETED',
    qtyChange: -2,
    referenceType: 'Sale',
    referenceId: 'sale-1',
    idempotencyKey: 'sale-key-1',
    balanceBefore: null,
    balanceAfter: null
  };

  const tx = {
    inventoryLocation: {
      findFirst: vi.fn().mockImplementation(({ where }: { where?: { id?: string } }) => Promise.resolve(where?.id ? { id: DEFAULT_LOCATION_ID } : null)),
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ id: DEFAULT_LOCATION_ID }),
      update: vi.fn().mockResolvedValue({ id: DEFAULT_LOCATION_ID })
    },
    inventoryBalance: {
      upsert: vi.fn().mockResolvedValue({ id: 'balance-1' }),
      updateMany: vi.fn().mockResolvedValue({ count: updateCount }),
      findUnique: vi.fn().mockResolvedValue({ sellableQty: updatedLocationStock })
    },
    inventoryMovement: {
      createMany: vi.fn().mockResolvedValue({ count: insertCount }),
      findFirst: vi.fn().mockResolvedValue(existingMovement),
      findFirstOrThrow: vi.fn().mockResolvedValue(movement),
      update: vi.fn().mockImplementation(({ data }) => Promise.resolve({ ...movement, ...data }))
    },
    product: {
      updateMany: vi.fn().mockResolvedValue({ count: updateCount }),
      findFirst: vi.fn().mockResolvedValue({ id: 'product-1', stockQty: updatedStock })
    }
  };

  return { tx, movement };
}

describe('inventory ledger', () => {
  it('applies a stock change atomically to the product and default location and records before/after balances', async () => {
    const { tx } = createTransactionMock({ updatedStock: 8, updatedLocationStock: 8 });

    const result = await applyInventoryMovement(tx as never, {
      shopId: 'shop-1',
      productId: 'product-1',
      type: 'SALE_COMPLETED',
      qtyChange: -2,
      referenceType: 'Sale',
      referenceId: 'sale-1',
      idempotencyKey: 'sale-key-1'
    });

    expect(tx.product.updateMany).toHaveBeenCalledWith({
      where: { id: 'product-1', shopId: 'shop-1', stockQty: { gte: 2 } },
      data: { stockQty: { increment: -2 } }
    });
    expect(tx.inventoryBalance.updateMany).toHaveBeenCalledWith({
      where: { shopId: 'shop-1', productId: 'product-1', locationId: DEFAULT_LOCATION_ID, sellableQty: { gte: 2 } },
      data: { sellableQty: { increment: -2 } }
    });
    expect(tx.inventoryMovement.update).toHaveBeenCalledWith({
      where: { shopId_idempotencyKey: { shopId: 'shop-1', idempotencyKey: 'sale-key-1' } },
      data: { balanceBefore: 10, balanceAfter: 8, locationId: DEFAULT_LOCATION_ID }
    });
    expect(result.applied).toBe(true);
    expect(result.movement.balanceAfter).toBe(8);
  });

  it('does not apply a movement twice when the idempotency key already exists', async () => {
    const existingMovement = {
      id: 'movement-1',
      shopId: 'shop-1',
      productId: 'product-1',
      locationId: DEFAULT_LOCATION_ID,
      type: 'SALE_COMPLETED',
      qtyChange: -2,
      referenceType: 'Sale',
      referenceId: 'sale-1',
      idempotencyKey: 'sale-key-1',
      balanceBefore: 10,
      balanceAfter: 8
    };
    const { tx } = createTransactionMock({ insertCount: 0, existingMovement });

    const result = await applyInventoryMovement(tx as never, {
      shopId: 'shop-1',
      productId: 'product-1',
      type: 'SALE_COMPLETED',
      qtyChange: -2,
      referenceType: 'Sale',
      referenceId: 'sale-1',
      idempotencyKey: 'sale-key-1'
    });

    expect(tx.product.updateMany).not.toHaveBeenCalled();
    expect(tx.inventoryBalance.updateMany).not.toHaveBeenCalled();
    expect(result.applied).toBe(false);
    expect(result.movement).toEqual(existingMovement);
  });

  it('rejects a decrement that would make stock negative', async () => {
    const { tx } = createTransactionMock({ updateCount: 0, updatedStock: 1 });

    await expect(
      applyInventoryMovement(tx as never, {
        shopId: 'shop-1',
        productId: 'product-1',
        type: 'SALE_COMPLETED',
        qtyChange: -2,
        referenceType: 'Sale',
        referenceId: 'sale-1',
        idempotencyKey: 'sale-key-1'
      })
    ).rejects.toBeInstanceOf(InventoryLedgerError);
  });

  it('records opening stock in the default location without applying the product quantity twice', async () => {
    const { tx } = createTransactionMock({ updatedLocationStock: 8 });

    const result = await recordOpeningInventoryMovement(tx as never, {
      shopId: 'shop-1',
      productId: 'product-1',
      type: 'OPENING_STOCK',
      qtyChange: 8,
      openingQty: 8,
      referenceType: 'Product',
      referenceId: 'product-1',
      idempotencyKey: 'opening-product-1'
    });

    expect(tx.product.updateMany).not.toHaveBeenCalled();
    expect(tx.inventoryMovement.createMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: [expect.objectContaining({ balanceBefore: 0, balanceAfter: 8, locationId: DEFAULT_LOCATION_ID })],
        skipDuplicates: true
      })
    );
    expect(tx.inventoryBalance.upsert).toHaveBeenCalledWith({
      where: { productId_locationId: { productId: 'product-1', locationId: DEFAULT_LOCATION_ID } },
      create: { shopId: 'shop-1', productId: 'product-1', locationId: DEFAULT_LOCATION_ID, sellableQty: 8 },
      update: { sellableQty: { increment: 8 } }
    });
    expect(result.created).toBe(true);
  });
});

describe('stock count movement reconciliation', () => {
  it('subtracts movements that occurred between the count snapshot and physical count', () => {
    expect(calculateStockCountAdjustment(50, 48, -2)).toBe(0);
  });

  it('preserves a real physical shortage after accounting for intervening sales', () => {
    expect(calculateStockCountAdjustment(50, 43, -2)).toBe(-5);
  });

  it('handles unexpected stock and positive movements', () => {
    expect(calculateStockCountAdjustment(0, 4, 1)).toBe(3);
  });
});
