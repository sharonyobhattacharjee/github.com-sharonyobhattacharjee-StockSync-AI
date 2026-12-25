'use client';

import { FormEvent, useCallback, useEffect, useRef, useState } from 'react';

type Balance = {
  locationId: string; locationName: string; locationCode: string; isDefault: boolean;
  sellableQty: number; reservedQty: number; damagedQty: number; quarantinedQty: number;
  returnedAwaitingInspectionQty: number; inTransitQty: number;
};
type ScanResult = {
  event?: { id: string; outcome: string; scannedAt: string };
  alreadyProcessed?: boolean;
  product?: { id: string; name: string; sku: string | null; barcode: string | null; price: string; stockQty: number; reorderPoint: number; balances: Balance[] } | null;
  variant?: { id: string; sku: string | null; barcode: string | null; color: string | null; size: string | null; flavor: string | null; model: string | null; priceOverride: string | null } | null;
  error?: string;
};
type ScanEvent = { id: string; scannedCode: string; outcome: string; scannedAt: string; product: { name: string } | null; productVariant: { sku: string | null } | null };

export default function BarcodeScanner() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [history, setHistory] = useState<ScanEvent[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastScanRef = useRef<{ code: string; at: number } | null>(null);

  const loadHistory = useCallback(async () => {
    const response = await fetch('/api/barcode/scan', { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (response.ok) setHistory(data.events ?? []);
  }, []);

  useEffect(() => { void loadHistory(); inputRef.current?.focus(); }, [loadHistory]);

  async function submitScan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const scanned = code.trim();
    if (!scanned || busy) return;
    const now = Date.now();
    if (lastScanRef.current?.code === scanned && now - lastScanRef.current.at < 900) {
      setCode('');
      inputRef.current?.focus();
      return;
    }
    lastScanRef.current = { code: scanned, at: now };
    setBusy(true); setError(''); setResult(null);
    try {
      const response = await fetch('/api/barcode/scan', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ barcode: scanned, idempotencyKey: `${Date.now()}-${Math.random().toString(36).slice(2, 14)}` })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok && response.status !== 404) throw new Error(data.error ?? 'Unable to process this scan.');
      setResult(data);
      if (response.status === 404) setError(data.error ?? 'No matching product was found.');
      await loadHistory();
    } catch (scanError) {
      setError(scanError instanceof Error ? scanError.message : 'Unable to process this scan.');
    } finally {
      setBusy(false); setCode(''); inputRef.current?.focus();
    }
  }

  const variantLabel = result?.variant ? [result.variant.color, result.variant.size, result.variant.flavor, result.variant.model].filter(Boolean).join(' · ') : '';

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-stone-500">Barcode operations</p>
          <h2 className="mt-1 text-xl font-bold text-stone-900">Scan a product</h2>
          <p className="mt-1 text-sm text-stone-600">Use a USB/Bluetooth scanner in keyboard mode, or type a barcode or SKU and press Enter.</p>
        </div>
        <form onSubmit={submitScan} className="flex flex-col gap-3 sm:flex-row">
          <input ref={inputRef} value={code} onChange={(event) => setCode(event.target.value)} autoComplete="off" spellCheck={false} placeholder="Scan barcode or enter SKU" className="min-w-0 flex-1 rounded-xl border border-stone-300 px-4 py-3 text-base outline-none focus:border-stone-900 focus:ring-2 focus:ring-stone-200" aria-label="Barcode or SKU" />
          <button type="submit" disabled={busy || !code.trim()} className="rounded-xl bg-stone-900 px-6 py-3 font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">{busy ? 'Searching…' : 'Find product'}</button>
        </form>
        {error ? <p role="alert" className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{error}</p> : null}
      </section>

      {result?.product ? (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Product found</p><h3 className="mt-1 text-xl font-bold text-stone-900">{result.product.name}</h3><p className="mt-1 text-sm text-stone-600">SKU: {result.product.sku || '—'} · Barcode: {result.product.barcode || '—'}</p>{variantLabel ? <p className="mt-1 text-sm text-stone-600">Variant: {variantLabel}</p> : null}</div>
            <div className="text-right"><p className="text-xs text-stone-500">Selling price</p><p className="text-xl font-bold text-stone-900">₹{Number(result.variant?.priceOverride ?? result.product.price).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p><p className="mt-1 text-sm text-stone-600">Shop sellable stock: {result.product.stockQty}</p></div>
          </div>
          <div className="mt-5 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs uppercase tracking-wide text-stone-500"><tr><th className="pb-2">Location</th><th className="pb-2">Sellable</th><th className="pb-2">Reserved</th><th className="pb-2">Damaged</th><th className="pb-2">Quarantined</th><th className="pb-2">In transit</th></tr></thead><tbody>{result.product.balances.length ? result.product.balances.map((balance) => <tr key={balance.locationId} className="border-t border-stone-200"><td className="py-2 font-medium">{balance.locationName} {balance.isDefault ? '(Default)' : ''}</td><td className="py-2 font-semibold">{balance.sellableQty}</td><td className="py-2">{balance.reservedQty}</td><td className="py-2">{balance.damagedQty}</td><td className="py-2">{balance.quarantinedQty}</td><td className="py-2">{balance.inTransitQty}</td></tr>) : <tr><td colSpan={6} className="py-3 text-stone-500">No location balances are recorded for this product yet.</td></tr>}</tbody></table></div>
          <p className="mt-3 text-xs text-stone-500">Scanning only looks up the product. It does not change stock quantities.</p>
        </section>
      ) : null}

      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between gap-3"><h3 className="font-bold text-stone-900">Recent scans</h3><button type="button" onClick={() => void loadHistory()} className="text-sm font-semibold text-stone-600 hover:text-stone-900">Refresh</button></div>
        {history.length ? <div className="divide-y divide-stone-100">{history.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"><div><p className="font-semibold text-stone-800">{item.scannedCode}</p><p className="text-stone-500">{item.product?.name ?? 'No matching product'}{item.productVariant?.sku ? ` · ${item.productVariant.sku}` : ''}</p></div><div className="text-right"><p className={item.outcome === 'MATCHED' ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>{item.outcome === 'MATCHED' ? 'Matched' : 'Not found'}</p><p className="text-xs text-stone-500">{new Date(item.scannedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })}</p></div></div>)}</div> : <p className="py-4 text-sm text-stone-500">No scans recorded yet.</p>}
      </section>
    </div>
  );
}
