import { describe, expect, it } from 'vitest';
import { calculateStockCountAdjustment, classifyStockCountDiscrepancy } from '../../lib/stock-counts';

describe('inventory discrepancy workflow calculations', () => {
  it('calculates a shortage after accounting for movements during counting', () => {
    expect(calculateStockCountAdjustment(10, 7, 0)).toBe(-3);
    expect(classifyStockCountDiscrepancy(-3)).toBe('SHORTAGE');
  });

  it('calculates excess stock after accounting for movements during counting', () => {
    expect(calculateStockCountAdjustment(10, 15, 2)).toBe(3);
    expect(classifyStockCountDiscrepancy(3)).toBe('EXCESS');
  });

  it('does not require an investigation when movements fully explain the difference', () => {
    expect(calculateStockCountAdjustment(10, 7, -3)).toBe(0);
    expect(classifyStockCountDiscrepancy(0)).toBe('MATCHED');
  });
});
