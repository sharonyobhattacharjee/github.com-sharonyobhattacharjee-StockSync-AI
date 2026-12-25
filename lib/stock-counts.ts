import { DocumentSequenceType, Prisma, type ShopRole } from '@prisma/client';
import { logActivity } from '@/lib/activity';
import { applyInventoryMovement, InventoryLedgerError } from '@/lib/inventory-ledger';
import { getNextDocumentNumber } from '@/lib/document-sequence';
import { normalizeText } from '@/lib/inventory';
import { prisma } from '@/lib/prisma';

type CreateStockCountInput = {
  shopId: string;
  createdByUserId: string;
  title?: string | null;
  notes?: string | null;
  isBlind: boolean;
  locationId?: string | null;
};

type SaveStockCountInput = {
  shopId: string;
  stockCountId: string;
  actorUserId: string;
  actorRole: ShopRole;
  notes?: string | null;
  items: Array<{
    id: string;
    actualQty: number | null;
    note?: string | null;
  }>;
};

export class StockCountError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = 'StockCountError';
    this.status = status;
  }
}

export const stockCountInclude = Prisma.validator<Prisma.StockCountInclude>()({
  location: { select: { id: true, name: true, code: true } },
  items: {
    orderBy: { productNameSnapshot: 'asc' }
  },
  createdByUser: {
    select: {
      id: true,
      name: true,
      email: true
    }
  },
  approvedByUser: {
    select: {
      id: true,
      name: true,
      email: true
    }
  }
});

export type StockCountWithDetail = Prisma.StockCountGetPayload<{
  include: typeof stockCountInclude;
}>;

function canManageApproval(role: ShopRole) {
  return role === 'MANAGER' || role === 'ADMIN';
}

export function calculateStockCountAdjustment(expectedQty: number, actualQty: number, movementsDuringCount: number) {
  return actualQty - expectedQty - movementsDuringCount;
}

export function classifyStockCountDiscrepancy(varianceQty: number) {
  if (varianceQty < 0) return 'SHORTAGE' as const;
  if (varianceQty > 0) return 'EXCESS' as const;
  return 'MATCHED' as const;
}

export function shouldRevealBlindQuantities(stockCount: Pick<StockCountWithDetail, 'isBlind' | 'status'>) {
  return !stockCount.isBlind || !['DRAFT', 'IN_PROGRESS'].includes(stockCount.status);
}

export function serializeStockCount(stockCount: StockCountWithDetail) {
  const countedItemCount = stockCount.items.filter((item) => item.actualQty !== null).length;

  return {
    id: stockCount.id,
    shopId: stockCount.shopId,
    createdByUserId: stockCount.createdByUserId,
    approvedByUserId: stockCount.approvedByUserId,
    referenceNumber: stockCount.referenceNumber,
    title: stockCount.title,
    location: stockCount.location ? { id: stockCount.location.id, name: stockCount.location.name, code: stockCount.location.code } : null,
    status: stockCount.status,
    isBlind: stockCount.isBlind,
    revealBlindQuantities: shouldRevealBlindQuantities(stockCount),
    notes: stockCount.notes,
    startedAt: stockCount.startedAt?.toISOString() ?? null,
    submittedAt: stockCount.submittedAt?.toISOString() ?? null,
    approvedAt: stockCount.approvedAt?.toISOString() ?? null,
    postedAt: stockCount.postedAt?.toISOString() ?? null,
    createdAt: stockCount.createdAt.toISOString(),
    updatedAt: stockCount.updatedAt.toISOString(),
    createdByUser: {
      id: stockCount.createdByUser.id,
      name: stockCount.createdByUser.name,
      email: stockCount.createdByUser.email
    },
    approvedByUser: stockCount.approvedByUser
      ? {
          id: stockCount.approvedByUser.id,
          name: stockCount.approvedByUser.name,
          email: stockCount.approvedByUser.email
        }
      : null,
    itemCount: stockCount.items.length,
    countedItemCount,
    items: stockCount.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      productNameSnapshot: item.productNameSnapshot,
      skuSnapshot: item.skuSnapshot,
      expectedQty: item.expectedQty,
      actualQty: item.actualQty,
      countedAt: item.countedAt?.toISOString() ?? null,
      varianceQty: item.varianceQty,
      detectedVarianceQty: item.actualQty === null ? null : item.actualQty - item.expectedQty,
      discrepancyType: item.actualQty === null ? 'UNCHECKED' : classifyStockCountDiscrepancy(item.actualQty - item.expectedQty),
      note: item.note,
      createdAt: item.createdAt.toISOString(),
      updatedAt: item.updatedAt.toISOString()
    }))
  };
}

async function getStockCountForAction(tx: Prisma.TransactionClient, shopId: string, stockCountId: string) {
  const stockCount = await tx.stockCount.findFirst({
    where: { id: stockCountId, shopId },
    include: stockCountInclude
  });

  if (!stockCount) {
    throw new StockCountError('Stock count not found.', 404);
  }

  return stockCount;
}

export async function createStockCount(input: CreateStockCountInput): Promise<StockCountWithDetail> {
  return prisma.$transaction(async (tx) => {
    const locationId = input.locationId ?? await tx.inventoryLocation.findFirst({
      where: { shopId: input.shopId, isDefault: true, isActive: true },
      select: { id: true }
    }).then((location) => location?.id ?? null);
    if (!locationId) throw new StockCountError('No active default inventory location is configured. Create or activate a location first.', 409);

    const location = await tx.inventoryLocation.findFirst({
      where: { id: locationId, shopId: input.shopId, isActive: true },
      select: { id: true, name: true }
    });
    if (!location) throw new StockCountError('The selected inventory location is not active in this shop.', 404);

    const [products, balances, referenceNumber] = await Promise.all([
      tx.product.findMany({
        where: { shopId: input.shopId, isActive: true },
        orderBy: { name: 'asc' },
        select: { id: true, name: true, sku: true, stockQty: true }
      }),
      tx.inventoryBalance.findMany({
        where: { shopId: input.shopId, locationId },
        select: { productId: true, sellableQty: true }
      }),
      getNextDocumentNumber(tx, {
        shopId: input.shopId,
        type: DocumentSequenceType.STOCK_COUNT,
        prefix: 'CNT'
      })
    ]);

    if (!products.length) throw new StockCountError('Add at least one active product before starting a stock count.');
    const balanceByProduct = new Map(balances.map((balance) => [balance.productId, balance.sellableQty]));
    const isDefaultLocation = Boolean(await tx.inventoryLocation.findFirst({ where: { id: locationId, shopId: input.shopId, isDefault: true }, select: { id: true } }));

    const stockCount = await tx.stockCount.create({
      data: {
        shopId: input.shopId,
        locationId,
        createdByUserId: input.createdByUserId,
        referenceNumber,
        title: normalizeText(input.title),
        status: 'DRAFT',
        isBlind: input.isBlind,
        notes: normalizeText(input.notes),
        items: {
          create: products.map((product) => ({
            productId: product.id,
            productNameSnapshot: product.name,
            skuSnapshot: product.sku,
            expectedQty: balanceByProduct.get(product.id) ?? (isDefaultLocation ? product.stockQty : 0),
            actualQty: null,
            varianceQty: 0,
            note: null
          }))
        }
      },
      include: stockCountInclude
    });

    await logActivity({
      tx,
      shopId: input.shopId,
      userId: input.createdByUserId,
      action: 'STOCK_COUNT_CREATED',
      entityType: 'StockCount',
      entityId: stockCount.id,
      description: `Created stock count ${stockCount.referenceNumber}.`,
      metadata: {
        title: stockCount.title,
        isBlind: stockCount.isBlind,
        itemCount: stockCount.items.length
      }
    });

    return stockCount;
  });
}

export async function saveStockCountSheet(input: SaveStockCountInput): Promise<StockCountWithDetail> {
  return prisma.$transaction(async (tx) => {
    const stockCount = await getStockCountForAction(tx, input.shopId, input.stockCountId);

    if (!['DRAFT', 'IN_PROGRESS'].includes(stockCount.status)) {
      throw new StockCountError('Only draft or in-progress counts can be edited.');
    }

    if (stockCount.createdByUserId !== input.actorUserId && !canManageApproval(input.actorRole)) {
      throw new StockCountError('You do not have access to edit this stock count.', 403);
    }

    const saveGuard = await tx.stockCount.updateMany({
      where: {
        id: stockCount.id,
        shopId: input.shopId,
        status: stockCount.status,
        updatedAt: stockCount.updatedAt
      },
      data: { updatedAt: new Date() }
    });

    if (saveGuard.count !== 1) {
      throw new StockCountError('This stock count was updated by another user. Refresh before saving.', 409);
    }

    const itemMap = new Map(stockCount.items.map((item) => [item.id, item]));

    for (const item of input.items) {
      const existing = itemMap.get(item.id);
      if (!existing) {
        throw new StockCountError('One or more stock count lines were not found.');
      }

      await tx.stockCountItem.update({
        where: { id: item.id },
        data: {
          actualQty: item.actualQty,
          countedAt: item.actualQty === null ? null : new Date(),
          varianceQty: item.actualQty === null ? 0 : item.actualQty - existing.expectedQty,
          note: normalizeText(item.note)
        }
      });
    }

    const pendingItems = new Map(input.items.map((item) => [item.id, item]));

    const nextCountedLines = stockCount.items.reduce((count, item) => {
      const pending = pendingItems.get(item.id);
      const actualQty = pending ? pending.actualQty : item.actualQty;
      return count + (actualQty !== null ? 1 : 0);
    }, 0);

    const updated = await tx.stockCount.update({
      where: { id: stockCount.id },
      data: {
        status: nextCountedLines > 0 && stockCount.status === 'DRAFT' ? 'IN_PROGRESS' : stockCount.status,
        startedAt: nextCountedLines > 0 && !stockCount.startedAt ? new Date() : stockCount.startedAt,
        notes: input.notes !== undefined ? normalizeText(input.notes) : stockCount.notes
      },
      include: stockCountInclude
    });

    await logActivity({
      tx,
      shopId: input.shopId,
      userId: input.actorUserId,
      action: 'STOCK_COUNT_SAVED',
      entityType: 'StockCount',
      entityId: stockCount.id,
      description: `Saved count sheet for ${stockCount.referenceNumber}.`,
      metadata: {
        countedLines: nextCountedLines
      }
    });

    return updated;
  });
}

export async function transitionStockCount({
  shopId,
  stockCountId,
  actorUserId,
  actorRole,
  action
}: {
  shopId: string;
  stockCountId: string;
  actorUserId: string;
  actorRole: ShopRole;
  action: 'SUBMIT' | 'APPROVE' | 'POST' | 'CANCEL';
}): Promise<StockCountWithDetail> {
  // Backfill investigation cases for stock counts that were already approved
  // before Batch 11. This commits separately so the subsequent POST can stop
  // safely and leave the newly created cases available for investigation.
  if (action === 'POST') {
    await prisma.$transaction(async (tx) => {
      const approvedCount = await getStockCountForAction(tx, shopId, stockCountId);
      if (approvedCount.status !== 'APPROVED' || approvedCount.postedAt) return;
      for (const item of approvedCount.items) {
        if (item.actualQty === null) continue;
        const movementTotals = item.countedAt
          ? await tx.inventoryMovement.aggregate({
              where: {
                shopId,
                productId: item.productId,
                ...(approvedCount.locationId ? { locationId: approvedCount.locationId } : {}),
                recordedAt: { gt: approvedCount.createdAt },
                createdAt: { lte: item.countedAt }
              },
              _sum: { qtyChange: true }
            })
          : { _sum: { qtyChange: 0 } };
        const proposedQtyChange = calculateStockCountAdjustment(item.expectedQty, item.actualQty, movementTotals._sum.qtyChange ?? 0);
        if (proposedQtyChange === 0) continue;
        await tx.inventoryDiscrepancy.upsert({
          where: { stockCountItemId: item.id },
          create: {
            shopId, stockCountId: approvedCount.id, stockCountItemId: item.id,
            productId: item.productId, locationId: approvedCount.locationId,
            createdByUserId: actorUserId,
            referenceNumber: `DSP-${approvedCount.referenceNumber}-${item.id.slice(-10).toUpperCase()}`,
            detectedQtyChange: item.actualQty - item.expectedQty,
            proposedQtyChange, status: 'OPEN'
          },
          update: {}
        });
      }
    });
  }

  return prisma.$transaction(async (tx) => {
    const stockCount = await getStockCountForAction(tx, shopId, stockCountId);

    if (action === 'SUBMIT') {
      if (!['DRAFT', 'IN_PROGRESS'].includes(stockCount.status)) {
        throw new StockCountError('Only draft or in-progress counts can be submitted.');
      }

      if (stockCount.createdByUserId !== actorUserId && !canManageApproval(actorRole)) {
        throw new StockCountError('You do not have access to submit this stock count.', 403);
      }

      if (stockCount.items.some((item) => item.actualQty === null)) {
        throw new StockCountError('Every line must have an actual count before submission.');
      }

      const transition = await tx.stockCount.updateMany({
        where: {
          id: stockCount.id,
          shopId,
          status: stockCount.status
        },
        data: {
          status: 'SUBMITTED',
          startedAt: stockCount.startedAt ?? new Date(),
          submittedAt: new Date()
        }
      });

      if (transition.count !== 1) {
        throw new StockCountError('This stock count was changed by another user. Refresh and try again.', 409);
      }

      // Create one investigation case for each movement-adjusted non-zero variance.
      for (const item of stockCount.items) {
        if (item.actualQty === null) continue;
        const movementTotals = item.countedAt
          ? await tx.inventoryMovement.aggregate({
              where: {
                shopId,
                productId: item.productId,
                ...(stockCount.locationId ? { locationId: stockCount.locationId } : {}),
                recordedAt: { gt: stockCount.createdAt },
                createdAt: { lte: item.countedAt }
              },
              _sum: { qtyChange: true }
            })
          : { _sum: { qtyChange: 0 } };
        const proposedQtyChange = calculateStockCountAdjustment(item.expectedQty, item.actualQty, movementTotals._sum.qtyChange ?? 0);
        if (proposedQtyChange === 0) continue;
        const referenceNumber = `DSP-${stockCount.referenceNumber}-${item.id.slice(-10).toUpperCase()}`;
        await tx.inventoryDiscrepancy.upsert({
          where: { stockCountItemId: item.id },
          create: {
            shopId, stockCountId: stockCount.id, stockCountItemId: item.id,
            productId: item.productId, locationId: stockCount.locationId,
            createdByUserId: actorUserId, referenceNumber,
            detectedQtyChange: item.actualQty - item.expectedQty,
            proposedQtyChange, status: 'OPEN'
          },
          update: {}
        });
      }

      const updated = await getStockCountForAction(tx, shopId, stockCount.id);

      await logActivity({
        tx,
        shopId,
        userId: actorUserId,
        action: 'STOCK_COUNT_SUBMITTED',
        entityType: 'StockCount',
        entityId: stockCount.id,
        description: `Submitted stock count ${stockCount.referenceNumber} for approval.`
      });

      return updated;
    }

    if (action === 'APPROVE') {
      if (!canManageApproval(actorRole)) {
        throw new StockCountError('Manager or admin approval is required.', 403);
      }

      if (stockCount.status !== 'SUBMITTED') {
        throw new StockCountError('Only submitted stock counts can be approved.');
      }

      const transition = await tx.stockCount.updateMany({
        where: {
          id: stockCount.id,
          shopId,
          status: 'SUBMITTED'
        },
        data: {
          status: 'APPROVED',
          approvedByUserId: actorUserId,
          approvedAt: new Date()
        }
      });

      if (transition.count !== 1) {
        throw new StockCountError('This stock count was changed by another user. Refresh and try again.', 409);
      }

      const updated = await getStockCountForAction(tx, shopId, stockCount.id);

      await logActivity({
        tx,
        shopId,
        userId: actorUserId,
        action: 'STOCK_COUNT_APPROVED',
        entityType: 'StockCount',
        entityId: stockCount.id,
        description: `Approved stock count ${stockCount.referenceNumber}.`
      });

      return updated;
    }

    if (action === 'POST') {
      if (!canManageApproval(actorRole)) {
        throw new StockCountError('Only managers or admins can post variances.', 403);
      }

      if (stockCount.status !== 'APPROVED' || stockCount.postedAt) {
        throw new StockCountError('Only approved, unposted stock counts can be posted.');
      }

      const postedAt = new Date();
      const transition = await tx.stockCount.updateMany({
        where: {
          id: stockCount.id,
          shopId,
          status: 'APPROVED',
          postedAt: null
        },
        data: {
          status: 'POSTED',
          postedAt
        }
      });

      if (transition.count !== 1) {
        throw new StockCountError('This stock count has already been posted or changed. Refresh and try again.', 409);
      }

      let varianceLines = 0;

      for (const item of stockCount.items) {
        if (item.actualQty === null) {
          throw new StockCountError('Cannot post a stock count with missing actual quantities.');
        }

        const movementTotals = item.countedAt
          ? await tx.inventoryMovement.aggregate({
              where: {
                shopId,
                productId: item.productId,
                ...(stockCount.locationId ? { locationId: stockCount.locationId } : {}),
                // Include movements recorded after the stock snapshot whose
                // effective event time was on or before this physical count.
                // This also handles offline sales synced after the count.
                recordedAt: { gt: stockCount.createdAt },
                createdAt: { lte: item.countedAt }
              },
              _sum: { qtyChange: true }
            })
          : { _sum: { qtyChange: 0 } };

        const movementsDuringCount = movementTotals._sum.qtyChange ?? 0;
        const qtyChange = calculateStockCountAdjustment(
          item.expectedQty,
          item.actualQty,
          movementsDuringCount
        );

        await tx.stockCountItem.update({
          where: { id: item.id },
          data: { varianceQty: qtyChange }
        });

        if (qtyChange !== 0) {
          const discrepancy = await tx.inventoryDiscrepancy.findUnique({ where: { stockCountItemId: item.id } });
          if (!discrepancy || discrepancy.status !== 'APPROVED') {
            throw new StockCountError(`Discrepancy investigation approval is required for ${item.productNameSnapshot} before posting.`, 409);
          }
          if (discrepancy.proposedQtyChange !== qtyChange) {
            throw new StockCountError(`The proposed adjustment for ${item.productNameSnapshot} changed after investigation. Review the discrepancy again before posting.`, 409);
          }
          varianceLines += 1;
          try {
            await applyInventoryMovement(tx, {
              shopId,
              productId: item.productId,
              locationId: stockCount.locationId,
              type: 'STOCK_COUNT_POSTED',
              qtyChange,
              referenceType: 'StockCount',
              referenceId: stockCount.id,
              idempotencyKey: `STOCK_COUNT:${stockCount.id}:${item.id}`,
              userId: actorUserId,
              notes: `Stock count ${stockCount.referenceNumber}`,
              createdAt: postedAt
            });
          } catch (error) {
            if (error instanceof InventoryLedgerError) throw new StockCountError(error.message, error.status);
            throw error;
          }
          await tx.inventoryDiscrepancy.update({ where: { id: discrepancy.id }, data: { status: 'POSTED', postedAt } });
        }
      }

      const updated = await getStockCountForAction(tx, shopId, stockCount.id);

      await logActivity({
        tx,
        shopId,
        userId: actorUserId,
        action: 'STOCK_COUNT_POSTED',
        entityType: 'StockCount',
        entityId: stockCount.id,
        description: `Posted stock count ${stockCount.referenceNumber} variances.`,
        metadata: {
          varianceLines
        }
      });

      return updated;
    }

    if (stockCount.status === 'POSTED' || stockCount.status === 'CANCELLED') {
      throw new StockCountError('This stock count can no longer be cancelled.');
    }

    if (!canManageApproval(actorRole) && stockCount.createdByUserId !== actorUserId) {
      throw new StockCountError('You do not have access to cancel this stock count.', 403);
    }

    const transition = await tx.stockCount.updateMany({
      where: {
        id: stockCount.id,
        shopId,
        status: stockCount.status
      },
      data: {
        status: 'CANCELLED'
      }
    });

    if (transition.count !== 1) {
      throw new StockCountError('This stock count was changed by another user. Refresh and try again.', 409);
    }

    const updated = await getStockCountForAction(tx, shopId, stockCount.id);

    await logActivity({
      tx,
      shopId,
      userId: actorUserId,
      action: 'STOCK_COUNT_CANCELLED',
      entityType: 'StockCount',
      entityId: stockCount.id,
      description: `Cancelled stock count ${stockCount.referenceNumber}.`
    });

    return updated;
  });
}
