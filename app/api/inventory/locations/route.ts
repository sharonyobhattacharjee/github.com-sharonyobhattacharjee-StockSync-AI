import { NextResponse } from 'next/server';
import { requirePermission } from '@/lib/authz';
import { apiErrorResponse } from '@/lib/api';
import { prisma } from '@/lib/prisma';
import { ensureDefaultInventoryLocation } from '@/lib/inventory-ledger';

const LOCATION_TYPES = ['SALES_FLOOR', 'WAREHOUSE', 'STORAGE_ROOM', 'SHELF', 'RECEIVING', 'OTHER'] as const;

export async function GET() {
  try {
    const { shopId } = await requirePermission('ADJUST_INVENTORY');
    await prisma.$transaction((tx) => ensureDefaultInventoryLocation(tx, shopId));
    const locations = await prisma.inventoryLocation.findMany({
      where: { shopId, isActive: true },
      orderBy: [{ isDefault: 'desc' }, { name: 'asc' }]
    });
    return NextResponse.json({ locations });
  } catch (error) {
    return apiErrorResponse(error, 'Unable to load inventory locations.');
  }
}

export async function POST(request: Request) {
  try {
    const { shopId } = await requirePermission('ADJUST_INVENTORY');
    const body = await request.json();
    const name = typeof body?.name === 'string' ? body.name.trim() : '';
    const code = typeof body?.code === 'string' ? body.code.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-') : '';
    const type = LOCATION_TYPES.includes(body?.type) ? body.type : 'OTHER';
    if (name.length < 2 || name.length > 80 || code.length < 2 || code.length > 24) {
      return NextResponse.json({ error: 'Enter a location name (2–80 characters) and code (2–24 letters or numbers).' }, { status: 400 });
    }
    const location = await prisma.inventoryLocation.create({
      data: { shopId, name, code, type, description: typeof body.description === 'string' ? body.description.trim().slice(0, 250) || null : null }
    });
    return NextResponse.json({ location }, { status: 201 });
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'P2002') {
      return NextResponse.json({ error: 'A location with this code already exists.' }, { status: 409 });
    }
    return apiErrorResponse(error, 'Unable to create inventory location.');
  }
}
