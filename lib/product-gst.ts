export type ProductGstMode = 'EXCLUSIVE' | 'INCLUSIVE' | 'NON_TAXABLE';
export type ProductGstSupply = 'INTRA_STATE' | 'INTER_STATE' | 'UNSPECIFIED';
export type ProductGstBreakdown = { taxableValue: number; taxAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number; grossAmount: number };
const money = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export function calculateProductGst(input: { lineAmount: number; discountAmount?: number; gstRate: number; taxMode: ProductGstMode; supplyType: ProductGstSupply }): ProductGstBreakdown {
  const grossAfterDiscount = Math.max(0, money(input.lineAmount - (input.discountAmount ?? 0)));
  const rate = Math.max(0, Math.min(100, input.gstRate));
  if (input.taxMode === 'NON_TAXABLE' || rate === 0) return { taxableValue: grossAfterDiscount, taxAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0, grossAmount: grossAfterDiscount };
  const taxableValue = input.taxMode === 'INCLUSIVE' ? money(grossAfterDiscount / (1 + rate / 100)) : grossAfterDiscount;
  const taxAmount = money(input.taxMode === 'INCLUSIVE' ? grossAfterDiscount - taxableValue : taxableValue * rate / 100);
  const cgstAmount = input.supplyType === 'INTRA_STATE' ? money(taxAmount / 2) : 0;
  const sgstAmount = input.supplyType === 'INTRA_STATE' ? money(taxAmount - cgstAmount) : 0;
  const igstAmount = input.supplyType === 'INTER_STATE' ? taxAmount : 0;
  return { taxableValue, taxAmount, cgstAmount, sgstAmount, igstAmount, grossAmount: input.taxMode === 'INCLUSIVE' ? grossAfterDiscount : money(taxableValue + taxAmount) };
}
export function resolveProductGstSupply(shopStateCode?: string | null, placeOfSupplyStateCode?: string | null): ProductGstSupply {
  if (!shopStateCode || !placeOfSupplyStateCode) return 'UNSPECIFIED';
  return shopStateCode.trim() === placeOfSupplyStateCode.trim() ? 'INTRA_STATE' : 'INTER_STATE';
}
