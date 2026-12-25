import { NextResponse } from 'next/server';
import { inventoryDiscrepancyEvidenceSchema } from '@/lib/auth/validation';
import { requireRole } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { addDiscrepancyEvidence, DiscrepancyError } from '@/lib/discrepancies';
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params; const { shopId, userId } = await requireRole('MANAGER');
    const parsed = inventoryDiscrepancyEvidenceSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid evidence.' }, { status: 400 });
    return NextResponse.json({ evidence: await addDiscrepancyEvidence({ shopId, id, userId, ...parsed.data }) }, { status: 201 });
  } catch (error) {
    if (error instanceof DiscrepancyError) return NextResponse.json({ error: error.message }, { status: error.status });
    return apiErrorResponse(error, 'Unable to add discrepancy evidence.');
  }
}
