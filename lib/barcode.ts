/** Normalize scanner input without changing meaningful leading zeroes. */
export function normalizeBarcodeInput(value: unknown): string {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[\r\n\t]/g, '').slice(0, 128);
}

export function isValidBarcodeInput(value: string): boolean {
  return value.length >= 3 && value.length <= 128 && !/[\u0000-\u001F]/.test(value);
}
