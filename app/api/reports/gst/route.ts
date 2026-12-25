import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { buildGstCsv, getGstReportData } from '@/lib/gst-reporting';

function parseDate(value: string | null, endOfDay: boolean) {
  if (!value) return null;
  const date = new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export async function GET(request: Request) {
  try {
    const { shopId } = await requirePermission('VIEW_REPORTS');
    const url = new URL(request.url);
    const from = parseDate(url.searchParams.get('from'), false);
    const to = parseDate(url.searchParams.get('to'), true);
    const now = new Date();
    const end = to ?? new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    const start = from ?? new Date(end.getFullYear(), end.getMonth(), end.getDate() - 29, 0, 0, 0, 0);
    if (start > end) {
      return NextResponse.json({ error: 'The start date must be on or before the end date.' }, { status: 400 });
    }

    const report = await getGstReportData(shopId, start, end);
    if (url.searchParams.get('format') === 'csv') {
      const inputCsv = [
        '',
        'INPUT GST SUMMARY',
        ['Purchase invoices', report.input.invoiceCount].join(','),
        ['Input taxable value', report.input.taxableValue.toFixed(2)].join(','),
        ['Input GST', report.input.taxAmount.toFixed(2)].join(','),
        ['Input CGST', report.input.cgstAmount.toFixed(2)].join(','),
        ['Input SGST', report.input.sgstAmount.toFixed(2)].join(','),
        ['Input IGST', report.input.igstAmount.toFixed(2)].join(','),
        ['Supplier return GST', report.input.returnTaxAmount.toFixed(2)].join(','),
        ['Net recorded input GST', report.input.netRecordedInputTax.toFixed(2)].join(',')
      ].join('\r\n');
      return new NextResponse(buildGstCsv(report) + inputCsv, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="stocksync-gst-report-${start.toISOString().slice(0, 10)}-to-${end.toISOString().slice(0, 10)}.csv"`
        }
      });
    }
    return NextResponse.json(report);
  } catch (error) {
    return apiErrorResponse(error, 'Unable to load GST report.');
  }
}
