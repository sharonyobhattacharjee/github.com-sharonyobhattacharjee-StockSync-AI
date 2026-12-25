import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { getInventoryIntelligenceData } from '@/lib/inventory-intelligence';

export async function GET() {
  try {
    const { shopId } = await requirePermission('VIEW_REPORTS');
    return NextResponse.json(await getInventoryIntelligenceData(shopId));
  } catch (error) {
    return apiErrorResponse(error, 'Unable to load inventory intelligence.');
  }
}
