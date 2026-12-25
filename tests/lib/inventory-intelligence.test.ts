import { describe, expect, it } from 'vitest';
import {
  calculateReplenishmentRecommendation,
  detectUnusualMovements,
  type MovementSample
} from '../../lib/inventory-intelligence';

function movement(id: string, qtyChange: number, day: number): MovementSample {
  return {
    id,
    productId: 'product-1',
    productName: 'Test product',
    qtyChange,
    type: 'ADJUSTMENT',
    locationName: 'Main Store',
    recordedAt: new Date(`2026-12-${String(day).padStart(2, '0')}T10:00:00.000Z`)
  };
}

describe('inventory intelligence calculations', () => {
  it('flags a latest movement that is at least three times the recent median and at least ten units', () => {
    const alerts = detectUnusualMovements([
      movement('latest', -18, 25),
      movement('prior-1', -2, 24),
      movement('prior-2', 3, 23),
      movement('prior-3', -2, 22)
    ]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0].threshold).toBe(10);
    expect(alerts[0].id).toBe('latest');
  });

  it('does not flag a product without enough movement history', () => {
    expect(detectUnusualMovements([
      movement('latest', -25, 25),
      movement('prior-1', -2, 24),
      movement('prior-2', 3, 23)
    ])).toHaveLength(0);
  });

  it('calculates a 14-day replenishment target without recommending negative quantities', () => {
    expect(calculateReplenishmentRecommendation({ soldQty: 30, currentQty: 4 })).toEqual({
      averageDailySales: 1,
      targetQty: 14,
      recommendedQty: 10
    });
    expect(calculateReplenishmentRecommendation({ soldQty: 30, currentQty: 20 }).recommendedQty).toBe(0);
    expect(calculateReplenishmentRecommendation({ soldQty: 0, currentQty: 0, safetyStock: 3 }).recommendedQty).toBe(0);
    expect(calculateReplenishmentRecommendation({ soldQty: 30, currentQty: 4, safetyStock: 2 }).targetQty).toBe(16);
  });
});
