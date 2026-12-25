import { describe, expect, it } from 'vitest';
import { isValidBarcodeInput, normalizeBarcodeInput } from '../../lib/barcode';

describe('barcode input helpers', () => {
  it('trims scanner whitespace and preserves leading zeroes', () => {
    expect(normalizeBarcodeInput('  001234567890\r\n')).toBe('001234567890');
  });

  it('returns an empty string for non-string input', () => {
    expect(normalizeBarcodeInput(12345)).toBe('');
  });

  it('accepts valid barcode lengths', () => {
    expect(isValidBarcodeInput('123')).toBe(true);
    expect(isValidBarcodeInput('123456789012')).toBe(true);
  });

  it('rejects short, long, and control-character input', () => {
    expect(isValidBarcodeInput('12')).toBe(false);
    expect(isValidBarcodeInput('a'.repeat(129))).toBe(false);
    expect(isValidBarcodeInput('123\u0000')).toBe(false);
  });
});
