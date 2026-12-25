
import { describe, it, expect } from 'vitest';
import { compactNumber, dateTime, money, shortDate } from '../../lib/format';

describe('lib/format', () => {
  describe('money()', () => {
    it('formats numeric values in Indian Rupees', () => {
      expect(money(1234.5)).toBe('₹1,234.50');
    });

    it('formats string values correctly', () => {
      expect(money('99.9')).toBe('₹99.90');
    });

    it('handles invalid input safely', () => {
      expect(money('bad-input')).toBe('₹0.00');
    });
  });

  describe('date formatting', () => {
    const value = '2026-04-06T08:15:00.000Z';

    it('formats dates using the Indian locale', () => {
      expect(shortDate(value)).toMatch(/06 Apr 2026/);
    });

    it('formats date and time using Asia/Kolkata timezone', () => {
      expect(dateTime(value)).toMatch(/06 Apr 2026, 01:45 pm/i);
    });
  });

  describe('compactNumber()', () => {
    it('formats large numbers using compact notation', () => {
      expect(compactNumber(1200)).toBe('1.2K');
    });
  });
});
