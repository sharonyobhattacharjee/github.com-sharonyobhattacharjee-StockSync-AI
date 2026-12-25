import { NextResponse } from 'next/server';
import { requireRole } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { listDiscrepancies } from '@/lib/discrepancies';
export async function GET() {
  try { const { shopId } = await requireRole('MANAGER'); return NextResponse.json({ discrepancies: await listDiscrepancies(shopId) }); }
  catch (error) { return apiErrorResponse(error, 'Unable to load discrepancy investigations.'); }
}
