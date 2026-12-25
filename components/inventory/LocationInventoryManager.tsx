'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';

type Location = { id: string; name: string; code: string; type: string; isDefault: boolean };
type Balance = {
  id: string;
  sellableQty: number;
  reservedQty: number;
  damagedQty: number;
  quarantinedQty: number;
  returnedAwaitingInspectionQty: number;
  inTransitQty: number;
  product: { id: string; name: string; sku: string | null; stockQty: number; reorderPoint: number };
  location: { id: string; name: string; code: string };
};

const stockBuckets = [
  ['sellableQty', 'Sellable'],
  ['reservedQty', 'Reserved'],
  ['damagedQty', 'Damaged'],
  ['quarantinedQty', 'Quarantined'],
  ['returnedAwaitingInspectionQty', 'Returned – inspection'],
  ['inTransitQty', 'In transit']
] as const;

export default function LocationInventoryManager() {
  const [locations, setLocations] = useState<Location[]>([]);
  const [balances, setBalances] = useState<Balance[]>([]);
  const [selectedLocation, setSelectedLocation] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [type, setType] = useState('WAREHOUSE');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (locationId = selectedLocation) => {
    setError('');
    const [locationResponse, balanceResponse] = await Promise.all([
      fetch('/api/inventory/locations'),
      fetch(`/api/inventory/balances${locationId ? `?locationId=${encodeURIComponent(locationId)}` : ''}`)
    ]);
    const locationData = await locationResponse.json();
    const balanceData = await balanceResponse.json();
    if (!locationResponse.ok || !balanceResponse.ok) throw new Error(locationData.error || balanceData.error || 'Unable to load inventory.');
    setLocations(locationData.locations ?? []);
    setBalances(balanceData.balances ?? []);
  }, [selectedLocation]);

  useEffect(() => { void load().catch((e: unknown) => setError(e instanceof Error ? e.message : 'Unable to load inventory.')); }, [load]);

  async function createLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const response = await fetch('/api/inventory/locations', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, code, type })
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Unable to create location.');
      setName(''); setCode(''); setNotice('Location created. New stock movements will use the default location until a location is selected by a supported workflow.');
      await load();
    } catch (e) { setError(e instanceof Error ? e.message : 'Unable to create location.'); }
    finally { setBusy(false); }
  }

  async function changeLocation(value: string) {
    setSelectedLocation(value);
    try { await load(value); } catch (e) { setError(e instanceof Error ? e.message : 'Unable to load balances.'); }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm font-medium text-emerald-700">Inventory operations</p>
        <h1 className="mt-1 text-2xl font-semibold text-stone-900">Locations & stock conditions</h1>
        <p className="mt-2 max-w-3xl text-sm text-stone-600">View stock by storage location and condition. Existing stock was migrated into each shop’s Main Store location.</p>
      </div>
      {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
      <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-stone-900">Storage locations</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {locations.map((location) => <button key={location.id} onClick={() => void changeLocation(location.id)} className={`rounded-full border px-3 py-1.5 text-sm ${selectedLocation === location.id ? 'border-emerald-700 bg-emerald-50 text-emerald-800' : 'border-stone-200 text-stone-700'}`}>{location.name}{location.isDefault ? ' · Default' : ''}</button>)}
          <button onClick={() => void changeLocation('')} className={`rounded-full border px-3 py-1.5 text-sm ${!selectedLocation ? 'border-emerald-700 bg-emerald-50 text-emerald-800' : 'border-stone-200 text-stone-700'}`}>All locations</button>
        </div>
        <form onSubmit={createLocation} className="mt-5 grid gap-3 border-t border-stone-100 pt-5 sm:grid-cols-4">
          <label className="text-sm text-stone-700">Location name<input required minLength={2} maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Back Warehouse" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" /></label>
          <label className="text-sm text-stone-700">Code<input required minLength={2} maxLength={24} value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. WH-BACK" className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2" /></label>
          <label className="text-sm text-stone-700">Type<select value={type} onChange={(e) => setType(e.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 px-3 py-2"><option value="SALES_FLOOR">Sales floor</option><option value="WAREHOUSE">Warehouse</option><option value="STORAGE_ROOM">Storage room</option><option value="SHELF">Shelf</option><option value="RECEIVING">Receiving</option><option value="OTHER">Other</option></select></label>
          <div className="flex items-end"><button disabled={busy} className="w-full rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Saving…' : 'Add location'}</button></div>
        </form>
      </section>
      <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
        <div className="border-b border-stone-100 px-5 py-4"><h2 className="font-semibold text-stone-900">Location stock balances</h2><p className="mt-1 text-xs text-stone-500">Legacy product stock remains the total sellable quantity across the shop.</p></div>
        <div className="overflow-x-auto"><table className="min-w-full text-left text-sm"><thead className="bg-stone-50 text-xs uppercase tracking-wide text-stone-500"><tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">Location</th>{stockBuckets.map(([, label]) => <th key={label} className="px-4 py-3 text-right">{label}</th>)}<th className="px-4 py-3 text-right">Shop total</th></tr></thead><tbody className="divide-y divide-stone-100">{balances.map((balance) => <tr key={balance.id}><td className="px-4 py-3"><div className="font-medium text-stone-900">{balance.product.name}</div><div className="text-xs text-stone-500">{balance.product.sku || 'No SKU'}</div></td><td className="px-4 py-3 text-stone-600">{balance.location.name}</td>{stockBuckets.map(([key]) => <td key={key} className="px-4 py-3 text-right tabular-nums">{balance[key]}</td>)}<td className="px-4 py-3 text-right font-semibold tabular-nums">{balance.product.stockQty}</td></tr>)}</tbody></table></div>
        {balances.length === 0 && <p className="px-5 py-8 text-center text-sm text-stone-500">No location balances found for this selection.</p>}
      </section>
    </div>
  );
}
