import { InventoryDiscrepancyStatus } from '@prisma/client';
import { prisma } from '@/lib/prisma';

const MOVEMENT_LOOKBACK_DAYS = 30;
const DISCREPANCY_LOOKBACK_DAYS = 90;
const REPLENISHMENT_TARGET_DAYS = 14;

export type MovementSample = {
  id: string;
  productId: string;
  productName: string;
  qtyChange: number;
  type: string;
  locationName: string | null;
  recordedAt: Date;
};

export function detectUnusualMovements(movements: MovementSample[]) {
  const byProduct = new Map<string, MovementSample[]>();
  for (const movement of movements) {
    const group = byProduct.get(movement.productId) ?? [];
    group.push(movement);
    byProduct.set(movement.productId, group);
  }

  const alerts: Array<MovementSample & { threshold: number; baselineMedian: number }> = [];
  for (const group of byProduct.values()) {
    const ordered = [...group].sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime());
    if (ordered.length < 4) continue;
    const latest = ordered[0];
    const baseline = ordered.slice(1).map((entry) => Math.abs(entry.qtyChange)).sort((a, b) => a - b);
    const middle = Math.floor(baseline.length / 2);
    const median = baseline.length % 2
      ? baseline[middle]
      : (baseline[middle - 1] + baseline[middle]) / 2;
    const threshold = Math.max(10, Math.ceil(median * 3));
    if (Math.abs(latest.qtyChange) >= threshold) {
      alerts.push({ ...latest, threshold, baselineMedian: median });
    }
  }

  return alerts.sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime()).slice(0, 20);
}

export function calculateReplenishmentRecommendation({
  soldQty,
  currentQty,
  targetDays = REPLENISHMENT_TARGET_DAYS,
  safetyStock = 0
}: {
  soldQty: number;
  currentQty: number;
  targetDays?: number;
  safetyStock?: number;
}) {
  const averageDailySales = Math.max(0, soldQty) / MOVEMENT_LOOKBACK_DAYS;
  const targetQty = averageDailySales > 0
    ? Math.ceil(averageDailySales * targetDays) + Math.max(0, safetyStock)
    : 0;
  return {
    averageDailySales: Number(averageDailySales.toFixed(2)),
    targetQty,
    recommendedQty: Math.max(0, targetQty - Math.max(0, currentQty))
  };
}

export async function getInventoryIntelligenceData(shopId: string) {
  const now = new Date();
  const movementSince = new Date(now.getTime() - MOVEMENT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
  const discrepancySince = new Date(now.getTime() - DISCREPANCY_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);

  const settings = await prisma.shopSetting.findUnique({
    where: { shopId },
    select: { lowStockThreshold: true, reorderSafetyStock: true, currencySymbol: true, expiryTrackingEnabled: true, expiryAlertDays: true }
  });
  const [products, balances, saleItems, movements, discrepancies, batches] = await Promise.all([
    prisma.product.findMany({
      where: { shopId, isActive: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        sku: true,
        stockQty: true,
        reorderPoint: true,
        cost: true,
        price: true
      }
    }),
    prisma.inventoryBalance.findMany({
      where: { shopId },
      select: {
        productId: true,
        locationId: true,
        sellableQty: true,
        reservedQty: true,
        damagedQty: true,
        quarantinedQty: true,
        returnedAwaitingInspectionQty: true,
        inTransitQty: true,
        location: { select: { name: true, isActive: true } },
        product: { select: { name: true, sku: true } }
      }
    }),
    prisma.saleItem.findMany({
      where: {
        sale: { shopId, status: 'COMPLETED', createdAt: { gte: movementSince, lte: now } }
      },
      select: { productId: true, qty: true }
    }),
    prisma.inventoryMovement.findMany({
      where: { shopId, recordedAt: { gte: movementSince, lte: now } },
      orderBy: { recordedAt: 'desc' },
      take: 1500,
      select: {
        id: true,
        productId: true,
        qtyChange: true,
        type: true,
        recordedAt: true,
        product: { select: { name: true } },
        location: { select: { name: true } }
      }
    }),
    prisma.inventoryDiscrepancy.findMany({
      where: {
        shopId,
        createdAt: { gte: discrepancySince, lte: now },
        status: {
          in: [
            InventoryDiscrepancyStatus.OPEN,
            InventoryDiscrepancyStatus.INVESTIGATING,
            InventoryDiscrepancyStatus.SUBMITTED
          ]
        }
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        productId: true,
        referenceNumber: true,
        status: true,
        detectedQtyChange: true,
        createdAt: true,
        product: { select: { name: true } }
      }
    }),
    settings?.expiryTrackingEnabled
      ? prisma.productBatch.findMany({
          where: {
            shopId,
            quantity: { gt: 0 },
            expiryDate: {
              not: null,
              lte: new Date(now.getTime() + (settings.expiryAlertDays ?? 30) * 24 * 60 * 60 * 1000)
            }
          },
          orderBy: { expiryDate: 'asc' },
          take: 100,
          select: {
            id: true,
            lotNumber: true,
            quantity: true,
            expiryDate: true,
            product: { select: { id: true, name: true, sku: true } }
          }
        })
      : Promise.resolve([])
  ]);

  const soldByProduct = new Map<string, number>();
  for (const item of saleItems) {
    soldByProduct.set(item.productId, (soldByProduct.get(item.productId) ?? 0) + item.qty);
  }

  const balanceByProduct = new Map<string, {
    sellableQty: number;
    reservedQty: number;
    damagedQty: number;
    quarantinedQty: number;
    returnedAwaitingInspectionQty: number;
    inTransitQty: number;
  }>();
  const locationRows = balances.map((balance) => ({
    productId: balance.productId,
    locationId: balance.locationId,
    locationName: balance.location.name,
    productName: balance.product.name,
    sku: balance.product.sku,
    isActive: balance.location.isActive,
    sellableQty: balance.sellableQty,
    reservedQty: balance.reservedQty,
    damagedQty: balance.damagedQty,
    quarantinedQty: balance.quarantinedQty,
    returnedAwaitingInspectionQty: balance.returnedAwaitingInspectionQty,
    inTransitQty: balance.inTransitQty
  }));

  for (const balance of balances) {
    const current = balanceByProduct.get(balance.productId) ?? {
      sellableQty: 0,
      reservedQty: 0,
      damagedQty: 0,
      quarantinedQty: 0,
      returnedAwaitingInspectionQty: 0,
      inTransitQty: 0
    };
    current.sellableQty += balance.sellableQty;
    current.reservedQty += balance.reservedQty;
    current.damagedQty += balance.damagedQty;
    current.quarantinedQty += balance.quarantinedQty;
    current.returnedAwaitingInspectionQty += balance.returnedAwaitingInspectionQty;
    current.inTransitQty += balance.inTransitQty;
    balanceByProduct.set(balance.productId, current);
  }

  const recommendations = products.map((product) => {
    const balance = balanceByProduct.get(product.id);
    const sellableQty = balance ? balance.sellableQty : product.stockQty;
    const soldQty = soldByProduct.get(product.id) ?? 0;
    const recommendation = calculateReplenishmentRecommendation({
      soldQty,
      currentQty: sellableQty + (balance?.inTransitQty ?? 0),
      safetyStock: settings?.reorderSafetyStock ?? 0
    });
    return {
      id: product.id,
      name: product.name,
      sku: product.sku,
      currentQty: sellableQty,
      reservedQty: balance?.reservedQty ?? 0,
      damagedQty: balance?.damagedQty ?? 0,
      quarantinedQty: balance?.quarantinedQty ?? 0,
      inTransitQty: balance?.inTransitQty ?? 0,
      soldQty30Days: soldQty,
      reorderPoint: product.reorderPoint,
      costValue: Number(product.cost.toString()) * sellableQty,
      unitCost: Number(product.cost.toString()),
      unitPrice: Number(product.price.toString()),
      ...recommendation,
      isLowStock: sellableQty <= Math.max(product.reorderPoint, settings?.lowStockThreshold ?? 5)
    };
  });

  const movementSamples: MovementSample[] = movements.map((movement) => ({
    id: movement.id,
    productId: movement.productId,
    productName: movement.product.name,
    qtyChange: movement.qtyChange,
    type: movement.type,
    locationName: movement.location?.name ?? null,
    recordedAt: movement.recordedAt
  }));
  const unusualMovements = detectUnusualMovements(movementSamples);

  const discrepancyCounts = new Map<string, number>();
  for (const discrepancy of discrepancies) {
    discrepancyCounts.set(discrepancy.productId, (discrepancyCounts.get(discrepancy.productId) ?? 0) + 1);
  }
  const repeatedDiscrepancies = [...discrepancyCounts.entries()]
    .filter(([, count]) => count >= 2)
    .map(([productId, count]) => {
      const latest = discrepancies.find((item) => item.productId === productId)!;
      return {
        productId,
        productName: latest.product.name,
        count,
        latestReference: latest.referenceNumber,
        latestStatus: latest.status,
        latestAt: latest.createdAt
      };
    })
    .sort((a, b) => b.count - a.count)
    .slice(0, 20);

  const expiryRisks = batches
    .filter((batch) => batch.expiryDate)
    .map((batch) => ({
      id: batch.id,
      productId: batch.product.id,
      productName: batch.product.name,
      sku: batch.product.sku,
      lotNumber: batch.lotNumber,
      quantity: batch.quantity,
      expiryDate: batch.expiryDate!,
      daysUntilExpiry: Math.ceil((batch.expiryDate!.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
    }))
    .sort((a, b) => a.daysUntilExpiry - b.daysUntilExpiry);

  const lowStock = recommendations
    .filter((item) => item.isLowStock)
    .sort((a, b) => a.currentQty - b.currentQty || a.name.localeCompare(b.name));
  const replenishment = recommendations
    .filter((item) => item.recommendedQty > 0)
    .sort((a, b) => b.recommendedQty - a.recommendedQty)
    .slice(0, 30);

  return {
    generatedAt: now.toISOString(),
    lookbackDays: MOVEMENT_LOOKBACK_DAYS,
    targetCoverageDays: REPLENISHMENT_TARGET_DAYS,
    currencySymbol: settings?.currencySymbol ?? '₹',
    summary: {
      activeProducts: products.length,
      movementEvents30Days: movementSamples.length,
      activeDiscrepancyCases: discrepancies.length,
      expiryRiskBatches: expiryRisks.length,
      lowStockProducts: lowStock.length,
      unusualMovements: unusualMovements.length,
      repeatedDiscrepancyProducts: repeatedDiscrepancies.length,
      recommendedProductCount: replenishment.length,
      totalRecommendedUnits: replenishment.reduce((sum, item) => sum + item.recommendedQty, 0),
      sellableUnits: recommendations.reduce((sum, item) => sum + item.currentQty, 0),
      stockCostValue: Number(recommendations.reduce((sum, item) => sum + item.costValue, 0).toFixed(2))
    },
    lowStock,
    replenishment,
    unusualMovements,
    recentMovements: movementSamples.slice(0, 100),
    repeatedDiscrepancies,
    expiryRisks,
    locationBalances: locationRows.filter((item) => item.isActive)
  };
}
