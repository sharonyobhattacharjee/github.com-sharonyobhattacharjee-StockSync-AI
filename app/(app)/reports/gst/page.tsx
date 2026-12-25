import AppHeader from '@/components/layout/AppHeader';
import ReportsNav from '@/components/reports/ReportsNav';
import Card from '@/components/ui/Card';
import { requirePagePermission } from '@/lib/authz';
import { money } from '@/lib/format';
import { prisma } from '@/lib/prisma';
import { getGstReportData } from '@/lib/gst-reporting';

function dateValue(value: string | string[] | undefined, fallback: string) {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && /^\d{4}-\d{2}-\d{2}$/.test(candidate) ? candidate : fallback;
}

export default async function GstReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { shopId } = await requirePagePermission('VIEW_REPORTS');
  const query = await searchParams;
  const today = new Date();
  const defaultTo = today.toISOString().slice(0, 10);
  const prior = new Date(today);
  prior.setDate(prior.getDate() - 29);
  const defaultFrom = prior.toISOString().slice(0, 10);
  const fromValue = dateValue(query.from, defaultFrom);
  const toValue = dateValue(query.to, defaultTo);
  const from = new Date(`${fromValue}T00:00:00.000`);
  const to = new Date(`${toValue}T23:59:59.999`);
  const invalidRange = Number.isNaN(from.getTime()) || Number.isNaN(to.getTime()) || from > to;
  const safeFrom = invalidRange ? new Date(`${defaultFrom}T00:00:00.000`) : from;
  const safeTo = invalidRange ? new Date(`${defaultTo}T23:59:59.999`) : to;
  const [report, settings] = await Promise.all([
    getGstReportData(shopId, safeFrom, safeTo),
    prisma.shopSetting.findUnique({ where: { shopId }, select: { currencySymbol: true } })
  ]);
  const currencySymbol = settings?.currencySymbol ?? '₹';
  const csvHref = `/api/reports/gst?from=${encodeURIComponent(fromValue)}&to=${encodeURIComponent(toValue)}&format=csv`;

  return (
    <div className="space-y-6">
      <AppHeader title="GST Reports" subtitle="Review recorded output GST, purchase input GST, state-wise tax components, HSN/SAC summaries and return adjustments for the selected period." />
      <ReportsNav />
      <Card>
        <form method="GET" action="/reports/gst" className="grid gap-3 md:grid-cols-[1fr_1fr_auto_auto] md:items-end">
          <label className="space-y-1 text-sm"><span className="font-medium text-stone-600">From</span><input type="date" name="from" defaultValue={fromValue} className="h-11 w-full rounded-xl border border-stone-200 px-3" /></label>
          <label className="space-y-1 text-sm"><span className="font-medium text-stone-600">To</span><input type="date" name="to" defaultValue={toValue} className="h-11 w-full rounded-xl border border-stone-200 px-3" /></label>
          <button className="h-11 rounded-xl bg-stone-900 px-5 text-sm font-semibold text-white" type="submit">Apply dates</button>
          <a className="inline-flex h-11 items-center justify-center rounded-xl border border-emerald-200 bg-emerald-50 px-5 text-sm font-semibold text-emerald-800" href={csvHref}>Export CSV</a>
        </form>
        {invalidRange ? <p className="mt-3 text-sm text-red-700">Invalid date range. Showing the default 30-day period.</p> : null}
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><div className="text-sm text-stone-500">Taxable value</div><div className="mt-2 text-2xl font-black">{money(report.summary.taxableValue, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">{report.summary.invoiceCount} completed sales</div></Card>
        <Card><div className="text-sm text-stone-500">Output GST</div><div className="mt-2 text-2xl font-black">{money(report.summary.taxAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Recorded on sale items</div></Card>
        <Card><div className="text-sm text-stone-500">GST reversed on returns</div><div className="mt-2 text-2xl font-black">{money(report.summary.refundTaxAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">{report.summary.adjustmentCount} refund/void adjustments</div></Card>
        <Card><div className="text-sm text-stone-500">Net recorded GST</div><div className="mt-2 text-2xl font-black">{money(report.summary.netTaxAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Output GST less linked return GST</div></Card>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card><div className="text-sm text-stone-500">CGST</div><div className="mt-2 text-xl font-bold">{money(report.summary.cgstAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Returns: {money(report.summary.refundCgstAmount, currencySymbol)}</div></Card>
        <Card><div className="text-sm text-stone-500">SGST</div><div className="mt-2 text-xl font-bold">{money(report.summary.sgstAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Returns: {money(report.summary.refundSgstAmount, currencySymbol)}</div></Card>
        <Card><div className="text-sm text-stone-500">IGST</div><div className="mt-2 text-xl font-bold">{money(report.summary.igstAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Returns: {money(report.summary.refundIgstAmount, currencySymbol)}</div></Card>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card><div className="text-sm text-stone-500">Purchase invoices</div><div className="mt-2 text-2xl font-black">{report.input.invoiceCount}</div><div className="mt-1 text-xs text-stone-500">Supplier invoices dated in this period</div></Card>
        <Card><div className="text-sm text-stone-500">Input GST recorded</div><div className="mt-2 text-2xl font-black">{money(report.input.taxAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Recorded on purchase items</div></Card>
        <Card><div className="text-sm text-stone-500">Supplier return GST</div><div className="mt-2 text-2xl font-black">{money(report.input.returnTaxAmount, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Posted supplier returns</div></Card>
        <Card><div className="text-sm text-stone-500">Net recorded input GST</div><div className="mt-2 text-2xl font-black">{money(report.input.netRecordedInputTax, currencySymbol)}</div><div className="mt-1 text-xs text-stone-500">Input GST less posted return GST</div></Card>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <Card><div className="text-sm text-stone-500">Purchase CGST</div><div className="mt-2 text-xl font-bold">{money(report.input.cgstAmount, currencySymbol)}</div></Card>
        <Card><div className="text-sm text-stone-500">Purchase SGST</div><div className="mt-2 text-xl font-bold">{money(report.input.sgstAmount, currencySymbol)}</div></Card>
        <Card><div className="text-sm text-stone-500">Purchase IGST</div><div className="mt-2 text-xl font-bold">{money(report.input.igstAmount, currencySymbol)}</div></Card>
      </div>
      <Card>
        <h2 className="text-lg font-black text-stone-900">Purchase HSN/SAC summary</h2>
        <p className="mt-1 text-sm text-stone-500">Input GST recorded from purchase item snapshots for supplier invoices dated in this period.</p>
        <div className="mt-4 overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="bg-stone-50 text-stone-600"><tr><th className="px-3 py-3">HSN/SAC</th><th className="px-3 py-3">Rate</th><th className="px-3 py-3">Taxable</th><th className="px-3 py-3">CGST</th><th className="px-3 py-3">SGST</th><th className="px-3 py-3">IGST</th><th className="px-3 py-3">Input GST</th></tr></thead><tbody>
          {report.input.hsnRows.map((row) => <tr key={`${row.hsnSacCode}-${row.gstRate}`} className="border-t border-stone-100"><td className="px-3 py-3 font-medium">{row.hsnSacCode}</td><td className="px-3 py-3">{row.gstRate.toFixed(2)}%</td><td className="px-3 py-3">{money(row.taxableValue, currencySymbol)}</td><td className="px-3 py-3">{money(row.cgstAmount, currencySymbol)}</td><td className="px-3 py-3">{money(row.sgstAmount, currencySymbol)}</td><td className="px-3 py-3">{money(row.igstAmount, currencySymbol)}</td><td className="px-3 py-3 font-semibold">{money(row.taxAmount, currencySymbol)}</td></tr>)}
          {!report.input.hsnRows.length ? <tr><td colSpan={7} className="px-3 py-8 text-center text-stone-500">No purchase GST data found for this period.</td></tr> : null}
        </tbody></table></div>
      </Card>
      <Card>
        <h2 className="text-lg font-black text-stone-900">Sales HSN/SAC and GST rate summary</h2>
        <p className="mt-1 text-sm text-stone-500">Amounts are grouped from the tax snapshots stored on completed sale items.</p>
        <div className="mt-4 overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="bg-stone-50 text-stone-600"><tr><th className="px-3 py-3">HSN/SAC</th><th className="px-3 py-3">Rate</th><th className="px-3 py-3">Taxable</th><th className="px-3 py-3">CGST</th><th className="px-3 py-3">SGST</th><th className="px-3 py-3">IGST</th><th className="px-3 py-3">GST</th><th className="px-3 py-3">Return GST</th></tr></thead><tbody>
          {report.rows.map((row) => <tr key={`${row.hsnSacCode}-${row.gstRate}`} className="border-t border-stone-100"><td className="px-3 py-3 font-medium">{row.hsnSacCode}</td><td className="px-3 py-3">{row.gstRate.toFixed(2)}%</td><td className="px-3 py-3">{money(row.taxableValue, currencySymbol)}</td><td className="px-3 py-3">{money(row.cgstAmount, currencySymbol)}</td><td className="px-3 py-3">{money(row.sgstAmount, currencySymbol)}</td><td className="px-3 py-3">{money(row.igstAmount, currencySymbol)}</td><td className="px-3 py-3 font-semibold">{money(row.taxAmount, currencySymbol)}</td><td className="px-3 py-3">{money(row.refundTaxAmount, currencySymbol)}</td></tr>)}
          {!report.rows.length ? <tr><td colSpan={8} className="px-3 py-8 text-center text-stone-500">No GST sale data found for this period.</td></tr> : null}
        </tbody></table></div>
      </Card>
      <Card><h2 className="font-bold text-stone-900">Reporting notes</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-600">
        <li>Historical sales are reported from their stored tax snapshots; this report does not recalculate old invoices using current product rates.</li>
        <li>Refund GST is included only when a returned adjustment item is linked to its original sale item.</li>
        <li>Unlinked, legacy or manually adjusted returns may not have enough tax detail for an exact GST reversal.</li>
        <li>Purchase input GST is an operational record only; it does not establish ITC eligibility.</li>
        <li>Supplier return GST uses the linked source purchase rate when selected; otherwise it uses the current product rate. Verify it against the supplier credit note and original invoice.</li>
        <li>This is an operational summary, not a GST portal return or statutory filing.</li>
      </ul></Card>
    </div>
  );
}
