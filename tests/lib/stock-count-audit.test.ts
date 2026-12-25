import { describe, expect, it } from 'vitest';
import { calculateStockCountAdjustment, classifyStockCountDiscrepancy } from '../../lib/stock-counts';

describe('stock count discrepancy detection', () => {
  it('classifies a shortage', () => {
    expect(classifyStockCountDiscrepancy(-3)).toBe('SHORTAGE');
  });

  it('classifies excess stock', () => {
    expect(classifyStockCountDiscrepancy(2)).toBe('EXCESS');
  });

  it('classifies a matching count', () => {
    expect(classifyStockCountDiscrepancy(0)).toBe('MATCHED');
  });

  it('removes movements during the count from the physical variance', () => {
    expect(calculateStockCountAdjustment(20, 16, -2)).toBe(-2);
    expect(calculateStockCountAdjustment(20, 25, 3)).toBe(2);
  });
});
