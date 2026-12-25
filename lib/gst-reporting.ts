import { prisma } from '@/lib/prisma';
import { roundCurrency } from '@/lib/inventory';

type GstBucket = {
  hsnSacCode: string;
  gstRate: number;
  taxableValue: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  taxAmount: number;
  refundTaxAmount: number;
  refundTaxableValue: number;
  invoiceCount: number;
};

function amount(value: unknown) {
  return Number(value ?? 0);
}

function rounded(value: number) {
  return roundCurrency(value);
}

function csvCell(value: string | number) {
  const text = String(value ?? '');
  return `"${text.replace(/"/g, '""')}"`;
}

export async function getGstReportData(shopId: string, from: Date, to: Date) {
  const [sales, adjustments, purchases, supplierReturns] = await Promise.all([
    prisma.sale.findMany({
      where: {
        shopId,
        status: 'COMPLETED',
        createdAt: { gte: from, lte: to }
      },
      select: {
        id: true,
        saleNumber: true,
        createdAt: true,
        subtotal: true,
        taxAmount: true,
        cgstAmount: true,
        sgstAmount: true,
        igstAmount: true,
        supplyType: true,
        shopStateCode: true,
        placeOfSupplyStateCode: true,
        items: {
          select: {
            productName: true,
            hsnSacCode: true,
            gstRate: true,
            taxableValue: true,
            taxAmount: true,
            cgstAmount: true,
            sgstAmount: true,
            igstAmount: true
          }
        }
      },
      orderBy: { createdAt: 'desc' }
    }),
    prisma.saleAdjustment.findMany({
      where: {
        shopId,
        createdAt: { gte: from, lte: to },
        type: { in: ['REFUND', 'VOID'] }
      },
      include: {
        items: {
          include: {
            saleItem: {
              select: {
                qty: true,
                hsnSacCode: true,
                gstRate: true,
                taxableValue: true,
                taxAmount: true,
                cgstAmount: true,
                sgstAmount: true,
                igstAmount: true
              }
            }
          }
        }
      }
    }),
    prisma.purchaseOrder.findMany({
      where: { shopId, supplierInvoice: { is: { invoiceDate: { gte: from, lte: to } } } },
      select: { id: true, taxableValue: true, taxAmount: true, cgstAmount: true, sgstAmount: true, igstAmount: true,
        supplierInvoice: { select: { invoiceNumber: true, invoiceDate: true, supplier: { select: { name: true, gstin: true } } } },
        items: { select: { hsnSacCode: true, gstRate: true, taxableValue: true, taxAmount: true, cgstAmount: true, sgstAmount: true, igstAmount: true } } }
    }),
    prisma.supplierReturn.findMany({ where: { shopId, status: 'POSTED', postedAt: { gte: from, lte: to } },
      select: { taxableValue: true, taxAmount: true, cgstAmount: true, sgstAmount: true, igstAmount: true } })
  ]);

  const buckets = new Map<string, GstBucket>();
  let taxableValue = 0;
  let cgstAmount = 0;
  let sgstAmount = 0;
  let igstAmount = 0;
  let taxAmount = 0;
  let refundTaxableValue = 0;
  let refundTaxAmount = 0;
  let refundCgstAmount = 0;
  let refundSgstAmount = 0;
  let refundIgstAmount = 0;

  function getBucket(hsnSacCode: string | null, rate: number) {
    const code = hsnSacCode?.trim() || 'UNSPECIFIED';
    const key = `${code}|${rate.toFixed(2)}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        hsnSacCode: code,
        gstRate: rate,
        taxableValue: 0,
        cgstAmount: 0,
        sgstAmount: 0,
        igstAmount: 0,
        taxAmount: 0,
        refundTaxAmount: 0,
        refundTaxableValue: 0,
        invoiceCount: 0
      };
      buckets.set(key, bucket);
    }
    return bucket;
  }

  for (const sale of sales) {
    for (const item of sale.items) {
      const rate = amount(item.gstRate);
      const taxable = amount(item.taxableValue);
      const cgst = amount(item.cgstAmount);
      const sgst = amount(item.sgstAmount);
      const igst = amount(item.igstAmount);
      const tax = amount(item.taxAmount);
      taxableValue += taxable;
      cgstAmount += cgst;
      sgstAmount += sgst;
      igstAmount += igst;
      taxAmount += tax;
      const bucket = getBucket(item.hsnSacCode, rate);
      bucket.taxableValue += taxable;
      bucket.cgstAmount += cgst;
      bucket.sgstAmount += sgst;
      bucket.igstAmount += igst;
      bucket.taxAmount += tax;
      bucket.invoiceCount += 1;
    }
  }

  for (const adjustment of adjustments) {
    for (const item of adjustment.items) {
      if (item.itemType !== 'RETURN' || !item.saleItem || item.saleItem.qty <= 0) continue;
      const original = item.saleItem;
      const ratio = Math.min(1, Math.max(0, item.qty / original.qty));
      const returnedTaxable = rounded(amount(original.taxableValue) * ratio);
      const returnedCgst = rounded(amount(original.cgstAmount) * ratio);
      const returnedSgst = rounded(amount(original.sgstAmount) * ratio);
      const returnedIgst = rounded(amount(original.igstAmount) * ratio);
      const returnedTax = rounded(amount(original.taxAmount) * ratio);
      refundTaxableValue += returnedTaxable;
      refundCgstAmount += returnedCgst;
      refundSgstAmount += returnedSgst;
      refundIgstAmount += returnedIgst;
      refundTaxAmount += returnedTax;
      const bucket = getBucket(original.hsnSacCode, amount(original.gstRate));
      bucket.refundTaxableValue += returnedTaxable;
      bucket.refundTaxAmount += returnedTax;
    }
  }

  const rows = [...buckets.values()]
    .map((entry) => ({
      ...entry,
      taxableValue: rounded(entry.taxableValue),
      cgstAmount: rounded(entry.cgstAmount),
      sgstAmount: rounded(entry.sgstAmount),
      igstAmount: rounded(entry.igstAmount),
      taxAmount: rounded(entry.taxAmount),
      refundTaxAmount: rounded(entry.refundTaxAmount),
      refundTaxableValue: rounded(entry.refundTaxableValue)
    }))
    .sort((a, b) => a.hsnSacCode.localeCompare(b.hsnSacCode) || a.gstRate - b.gstRate);

  return {
    summary: {
      invoiceCount: sales.length,
      adjustmentCount: adjustments.length,
      taxableValue: rounded(taxableValue),
      cgstAmount: rounded(cgstAmount),
      sgstAmount: rounded(sgstAmount),
      igstAmount: rounded(igstAmount),
      taxAmount: rounded(taxAmount),
      refundTaxableValue: rounded(refundTaxableValue),
      refundCgstAmount: rounded(refundCgstAmount),
      refundSgstAmount: rounded(refundSgstAmount),
      refundIgstAmount: rounded(refundIgstAmount),
      refundTaxAmount: rounded(refundTaxAmount),
      netTaxAmount: rounded(taxAmount - refundTaxAmount)
    },
    rows,
    input: {
      invoiceCount: purchases.length,
      taxableValue: rounded(purchases.reduce((sum, purchase) => sum + amount(purchase.taxableValue), 0)),
      taxAmount: rounded(purchases.reduce((sum, purchase) => sum + amount(purchase.taxAmount), 0)),
      cgstAmount: rounded(purchases.reduce((sum, purchase) => sum + amount(purchase.cgstAmount), 0)),
      sgstAmount: rounded(purchases.reduce((sum, purchase) => sum + amount(purchase.sgstAmount), 0)),
      igstAmount: rounded(purchases.reduce((sum, purchase) => sum + amount(purchase.igstAmount), 0)),
      returnTaxAmount: rounded(supplierReturns.reduce((sum, entry) => sum + amount(entry.taxAmount), 0)),
      netRecordedInputTax: rounded(purchases.reduce((sum, purchase) => sum + amount(purchase.taxAmount), 0) - supplierReturns.reduce((sum, entry) => sum + amount(entry.taxAmount), 0)),
      hsnRows: [...purchases.flatMap((purchase) => purchase.items).reduce((map, item) => {
        const code = item.hsnSacCode?.trim() || 'UNSPECIFIED';
        const rate = amount(item.gstRate);
        const key = `${code}|${rate.toFixed(2)}`;
        const current = map.get(key) ?? { hsnSacCode: code, gstRate: rate, taxableValue: 0, taxAmount: 0, cgstAmount: 0, sgstAmount: 0, igstAmount: 0 };
        current.taxableValue += amount(item.taxableValue); current.taxAmount += amount(item.taxAmount);
        current.cgstAmount += amount(item.cgstAmount); current.sgstAmount += amount(item.sgstAmount); current.igstAmount += amount(item.igstAmount);
        map.set(key, current); return map;
      }, new Map<string, { hsnSacCode: string; gstRate: number; taxableValue: number; taxAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number }>()).values()].map((entry) => ({ ...entry, taxableValue: rounded(entry.taxableValue), taxAmount: rounded(entry.taxAmount), cgstAmount: rounded(entry.cgstAmount), sgstAmount: rounded(entry.sgstAmount), igstAmount: rounded(entry.igstAmount) }))
    }
  };
}

export function buildGstCsv(report: Awaited<ReturnType<typeof getGstReportData>>) {
  const header = [
    'HSN/SAC', 'GST Rate (%)', 'Taxable Value', 'CGST', 'SGST', 'IGST',
    'Output GST', 'Returned Taxable Value', 'GST Reversed', 'Net GST'
  ];
  const lines = [header.map(csvCell).join(',')];
  for (const row of report.rows) {
    lines.push([
      row.hsnSacCode, row.gstRate.toFixed(2), row.taxableValue.toFixed(2),
      row.cgstAmount.toFixed(2), row.sgstAmount.toFixed(2), row.igstAmount.toFixed(2),
      row.taxAmount.toFixed(2), row.refundTaxableValue.toFixed(2),
      row.refundTaxAmount.toFixed(2), (row.taxAmount - row.refundTaxAmount).toFixed(2)
    ].map(csvCell).join(','));
  }
  lines.push('');
  lines.push(['TOTAL', '', report.summary.taxableValue.toFixed(2),
    report.summary.cgstAmount.toFixed(2), report.summary.sgstAmount.toFixed(2),
    report.summary.igstAmount.toFixed(2), report.summary.taxAmount.toFixed(2),
    report.summary.refundTaxableValue.toFixed(2), report.summary.refundTaxAmount.toFixed(2),
    report.summary.netTaxAmount.toFixed(2)].map(csvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}
