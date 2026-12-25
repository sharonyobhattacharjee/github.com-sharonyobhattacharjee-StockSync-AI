'use client';

import { useEffect, useMemo, useState } from 'react';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';
import Badge from '@/components/ui/Badge';

type DiscrepancyCase = {
  id: string; referenceNumber: string; status: string; detectedQtyChange: number; proposedQtyChange: number;
  rootCause: string | null; investigationNotes: string | null; rejectionReason: string | null;
  stockCount: { referenceNumber: string; title: string | null };
  stockCountItem: { productNameSnapshot: string; skuSnapshot: string | null; expectedQty: number; actualQty: number | null };
  location: { name: string; code: string } | null;
  assignedToUser: { name: string | null; email: string } | null;
  evidence: Array<{ id: string; description: string; referenceUrl: string | null; fileName: string | null; createdAt: string }>;
};
const tone = (status: string) => status === 'APPROVED' || status === 'POSTED' ? 'emerald' : status === 'SUBMITTED' ? 'blue' : status === 'REJECTED' ? 'red' : 'amber';

export default function DiscrepancyManager({ initialCases, investigators }: { initialCases: DiscrepancyCase[]; investigators: Array<{ id: string; name: string | null; email: string }> }) {
  const [cases, setCases] = useState(initialCases); const [selectedId, setSelectedId] = useState(initialCases[0]?.id ?? '');
  const [rootCause, setRootCause] = useState(''); const [notes, setNotes] = useState(''); const [evidence, setEvidence] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState(''); const [rejectReason, setRejectReason] = useState(''); const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const selected = cases.find((item) => item.id === selectedId) ?? null;
  useEffect(() => { if (selected) { setRootCause(selected.rootCause ?? ''); setNotes(selected.investigationNotes ?? ''); setAssigneeId(investigators.find((person) => person.email === selected.assignedToUser?.email)?.id ?? ''); } }, [selectedId]);
  const filtered = useMemo(() => cases.filter((item) => `${item.referenceNumber} ${item.stockCountItem.productNameSnapshot} ${item.status}`.toLowerCase().includes(query.toLowerCase())), [cases, query]);
  async function refresh() {
    const response = await fetch('/api/discrepancies', { cache: 'no-store' }); const data = await response.json();
    if (response.ok && Array.isArray(data.discrepancies)) { setCases(data.discrepancies); if (!data.discrepancies.some((item: DiscrepancyCase) => item.id === selectedId)) setSelectedId(data.discrepancies[0]?.id ?? ''); }
  }
  async function update(action: string, extra: Record<string, unknown> = {}) {
    if (!selected) return; setBusy(true); setMessage('');
    try { const response = await fetch(`/api/discrepancies/${selected.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...extra }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? 'Unable to update investigation.'); await refresh(); setMessage('Investigation updated successfully.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to update investigation.'); } finally { setBusy(false); }
  }
  async function addEvidence() {
    if (!selected || !evidence.trim()) return; setBusy(true); setMessage('');
    try { const response = await fetch(`/api/discrepancies/${selected.id}/evidence`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ description: evidence, referenceUrl: evidenceUrl || null }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error ?? 'Unable to add evidence.'); setEvidence(''); setEvidenceUrl(''); await refresh(); setMessage('Evidence added.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Unable to add evidence.'); } finally { setBusy(false); }
  }
  return <div className="grid gap-6 xl:grid-cols-[0.9fr_1.1fr]">
    <Card className="space-y-4"><div><div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-emerald-700">Investigation queue</div><h2 className="mt-2 text-2xl font-black text-stone-950">Stock discrepancies</h2><p className="mt-1 text-sm text-stone-500">Review shortages and excess quantities detected by physical audits.</p></div>
      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search reference, product or status" />
      <div className="space-y-2">{filtered.map((item) => <button key={item.id} onClick={() => setSelectedId(item.id)} className={`w-full rounded-2xl border p-4 text-left transition ${selectedId === item.id ? 'border-emerald-400 bg-emerald-50' : 'border-stone-200 bg-white hover:border-stone-300'}`}><div className="flex items-center justify-between gap-2"><span className="text-xs font-bold text-stone-500">{item.referenceNumber}</span><Badge tone={tone(item.status)}>{item.status}</Badge></div><div className="mt-2 font-bold text-stone-900">{item.stockCountItem.productNameSnapshot}</div><div className="mt-1 text-xs text-stone-500">Audit {item.stockCount.referenceNumber} · {item.location?.name ?? 'Legacy location'}</div><div className="mt-2 text-sm font-semibold">Proposed adjustment: {item.proposedQtyChange > 0 ? '+' : ''}{item.proposedQtyChange}</div></button>)}{filtered.length === 0 ? <p className="rounded-2xl bg-stone-50 p-5 text-sm text-stone-500">No discrepancy investigations found.</p> : null}</div>
    </Card>
    <Card className="space-y-5">{!selected ? <p className="text-sm text-stone-500">Select an investigation to review.</p> : <>
      <div className="flex flex-wrap items-start justify-between gap-3"><div><div className="text-[11px] font-semibold uppercase tracking-[0.18em] text-stone-400">{selected.referenceNumber}</div><h2 className="mt-2 text-2xl font-black text-stone-950">{selected.stockCountItem.productNameSnapshot}</h2><p className="mt-1 text-sm text-stone-500">Audit {selected.stockCount.referenceNumber} · {selected.location?.name ?? 'Legacy location'}</p></div><Badge tone={tone(selected.status)}>{selected.status}</Badge></div>
      <div className="grid grid-cols-3 gap-2"><div className="rounded-2xl bg-stone-50 p-3"><div className="text-xs text-stone-500">Expected</div><div className="text-xl font-black">{selected.stockCountItem.expectedQty}</div></div><div className="rounded-2xl bg-stone-50 p-3"><div className="text-xs text-stone-500">Counted</div><div className="text-xl font-black">{selected.stockCountItem.actualQty ?? '—'}</div></div><div className="rounded-2xl bg-stone-50 p-3"><div className="text-xs text-stone-500">Adjustment</div><div className="text-xl font-black">{selected.proposedQtyChange > 0 ? '+' : ''}{selected.proposedQtyChange}</div></div></div>
      <div className="rounded-2xl border border-stone-200 p-4"><label className="block text-sm font-semibold text-stone-700">Assigned investigator<select value={assigneeId} onChange={(event) => setAssigneeId(event.target.value)} disabled={['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} className="mt-2 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 font-normal"><option value="">Unassigned</option>{investigators.map((person) => <option key={person.id} value={person.id}>{person.name || person.email}</option>)}</select></label><Button variant="secondary" disabled={busy || ['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} onClick={() => void update('ASSIGN', { assignedToUserId: assigneeId || null })}>Save assignment</Button></div>
      <div className="space-y-3"><label className="block text-sm font-semibold text-stone-700">Root cause<input value={rootCause} onChange={(event) => setRootCause(event.target.value)} disabled={['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} className="mt-2 w-full rounded-xl border border-stone-200 px-3 py-2 font-normal" placeholder="e.g. Receiving quantity entered incorrectly" /></label><label className="block text-sm font-semibold text-stone-700">Investigation notes<textarea value={notes} onChange={(event) => setNotes(event.target.value)} disabled={['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} className="mt-2 min-h-28 w-full rounded-xl border border-stone-200 px-3 py-2 font-normal" placeholder="Describe checks performed and findings..." /></label><Button disabled={busy || ['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} onClick={() => void update('UPDATE', { rootCause, investigationNotes: notes })}>Save findings</Button></div>
      <div className="space-y-2 rounded-2xl border border-stone-200 p-4"><h3 className="font-bold">Evidence log</h3>{selected.evidence.map((item) => <div key={item.id} className="rounded-xl bg-stone-50 p-3 text-sm"><p>{item.description}</p>{item.referenceUrl ? <a className="text-emerald-700 underline" href={item.referenceUrl} target="_blank" rel="noreferrer">Open reference</a> : null}</div>)}<textarea disabled={['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} value={evidence} onChange={(event) => setEvidence(event.target.value)} className="min-h-20 w-full rounded-xl border border-stone-200 p-3 text-sm" placeholder="Evidence description or observation"/><input disabled={['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} value={evidenceUrl} onChange={(event) => setEvidenceUrl(event.target.value)} className="w-full rounded-xl border border-stone-200 p-3 text-sm" placeholder="Optional supporting document URL"/><Button variant="secondary" disabled={busy || !evidence.trim() || ['SUBMITTED','APPROVED','POSTED'].includes(selected.status)} onClick={() => void addEvidence()}>Add evidence</Button></div>
      {selected.rejectionReason ? <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">Rejected: {selected.rejectionReason}</div> : null}
      <div className="flex flex-wrap gap-2 border-t border-stone-100 pt-4">{['INVESTIGATING','REJECTED'].includes(selected.status) ? <Button disabled={busy} onClick={() => void update('SUBMIT')}>Submit findings</Button> : null}{selected.status === 'SUBMITTED' ? <><Button disabled={busy} onClick={() => void update('APPROVE')}>Approve investigation</Button><input value={rejectReason} onChange={(event) => setRejectReason(event.target.value)} className="min-w-48 rounded-xl border border-stone-200 px-3 py-2 text-sm" placeholder="Reason if rejecting"/><Button variant="secondary" disabled={busy || !rejectReason.trim()} onClick={() => void update('REJECT', { rejectionReason: rejectReason })}>Reject</Button></> : null}{selected.status === 'APPROVED' ? <p className="text-sm text-emerald-700">Approved. The stock-count posting workflow will apply the adjustment through the inventory ledger.</p> : null}</div>
      </>}{message ? <p className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">{message}</p> : null}</Card>
  </div>;
}
