import { NextResponse } from 'next/server';
import { inventoryDiscrepancyUpdateSchema } from '@/lib/auth/validation';
import { requireRole } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { DiscrepancyError, updateDiscrepancy } from '@/lib/discrepancies';
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params; const { shopId, userId, role } = await requireRole('MANAGER');
    const parsed = inventoryDiscrepancyUpdateSchema.safeParse(await request.json());
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Invalid discrepancy update.' }, { status: 400 });
    return NextResponse.json({ discrepancy: await updateDiscrepancy({ shopId, id, userId, role, ...parsed.data }) });
  } catch (error) {
    if (error instanceof DiscrepancyError) return NextResponse.json({ error: error.message }, { status: error.status });
    return apiErrorResponse(error, 'Unable to update discrepancy investigation.');
  }
}
