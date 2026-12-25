import { Prisma, type ShopRole } from '@prisma/client';
import { logActivity } from '@/lib/activity';
import { prisma } from '@/lib/prisma';

export class DiscrepancyError extends Error {
  status: number;
  constructor(message: string, status = 400) { super(message); this.name = 'DiscrepancyError'; this.status = status; }
}

export const discrepancyInclude = Prisma.validator<Prisma.InventoryDiscrepancyInclude>()({
  stockCount: { select: { id: true, referenceNumber: true, title: true } },
  stockCountItem: { select: { productNameSnapshot: true, skuSnapshot: true, expectedQty: true, actualQty: true, countedAt: true } },
  location: { select: { id: true, name: true, code: true } },
  createdByUser: { select: { id: true, name: true, email: true } },
  assignedToUser: { select: { id: true, name: true, email: true } },
  reviewedByUser: { select: { id: true, name: true, email: true } },
  evidence: { orderBy: { createdAt: 'desc' }, include: { addedByUser: { select: { id: true, name: true, email: true } } } }
});

const isManager = (role: ShopRole) => role === 'MANAGER' || role === 'ADMIN';
export async function listDiscrepancies(shopId: string) {
  return prisma.inventoryDiscrepancy.findMany({ where: { shopId }, include: discrepancyInclude, orderBy: { createdAt: 'desc' }, take: 250 });
}

export async function updateDiscrepancy(input: {
  shopId: string; id: string; userId: string; role: ShopRole;
  action: 'UPDATE' | 'ASSIGN' | 'SUBMIT' | 'APPROVE' | 'REJECT';
  assignedToUserId?: string | null; rootCause?: string | null;
  investigationNotes?: string | null; rejectionReason?: string | null;
}) {
  return prisma.$transaction(async (tx) => {
    const current = await tx.inventoryDiscrepancy.findFirst({ where: { id: input.id, shopId: input.shopId }, include: discrepancyInclude });
    if (!current) throw new DiscrepancyError('Discrepancy investigation not found.', 404);
    if (['ASSIGN', 'APPROVE', 'REJECT'].includes(input.action) && !isManager(input.role)) throw new DiscrepancyError('Manager or admin access is required for this action.', 403);
    if (current.status === 'POSTED') throw new DiscrepancyError('A posted discrepancy investigation is read-only.', 409);

    let data: Prisma.InventoryDiscrepancyUpdateInput;
    switch (input.action) {
      case 'UPDATE':
        if (!['OPEN', 'INVESTIGATING', 'REJECTED'].includes(current.status)) throw new DiscrepancyError('Findings can only be edited while an investigation is open.');
        data = { rootCause: input.rootCause?.trim() || null, investigationNotes: input.investigationNotes?.trim() || null, status: 'INVESTIGATING', rejectionReason: null };
        break;
      case 'ASSIGN':
        if (!['OPEN', 'INVESTIGATING', 'REJECTED'].includes(current.status)) throw new DiscrepancyError('Only open investigations can be assigned.');
        if (input.assignedToUserId) {
          const membership = await tx.userShop.findFirst({ where: { userId: input.assignedToUserId, shopId: input.shopId, isActive: true }, select: { id: true } });
          if (!membership) throw new DiscrepancyError('The selected investigator is not an active member of this shop.', 404);
        }
        data = { assignedToUser: input.assignedToUserId ? { connect: { id: input.assignedToUserId } } : { disconnect: true }, status: 'INVESTIGATING' };
        break;
      case 'SUBMIT':
        if (!['INVESTIGATING', 'REJECTED'].includes(current.status)) throw new DiscrepancyError('Start the investigation and record findings before submitting.');
        if (!current.rootCause?.trim() || !current.investigationNotes?.trim()) throw new DiscrepancyError('Add both a root cause and investigation notes before submission.');
        data = { status: 'SUBMITTED', submittedAt: new Date(), rejectionReason: null };
        break;
      case 'APPROVE':
        if (!isManager(input.role)) throw new DiscrepancyError('Manager or admin approval is required.', 403);
        if (current.status !== 'SUBMITTED') throw new DiscrepancyError('Only submitted investigations can be approved.');
        data = { status: 'APPROVED', reviewedByUser: { connect: { id: input.userId } }, reviewedAt: new Date(), rejectionReason: null };
        break;
      case 'REJECT':
        if (!isManager(input.role)) throw new DiscrepancyError('Manager or admin approval is required.', 403);
        if (current.status !== 'SUBMITTED') throw new DiscrepancyError('Only submitted investigations can be rejected.');
        if (!input.rejectionReason?.trim()) throw new DiscrepancyError('Provide a reason for rejecting this investigation.');
        data = { status: 'REJECTED', reviewedByUser: { connect: { id: input.userId } }, reviewedAt: new Date(), rejectionReason: input.rejectionReason.trim() };
        break;
    }
    const updated = await tx.inventoryDiscrepancy.update({ where: { id: current.id }, data, include: discrepancyInclude });
    await logActivity({ tx, shopId: input.shopId, userId: input.userId, action: `DISCREPANCY_${input.action}`, entityType: 'InventoryDiscrepancy', entityId: current.id, description: `${input.action} discrepancy ${current.referenceNumber}.`, metadata: { status: updated.status, proposedQtyChange: updated.proposedQtyChange } });
    return updated;
  });
}

export async function addDiscrepancyEvidence(input: { shopId: string; id: string; userId: string; description: string; referenceUrl?: string | null; fileName?: string | null }) {
  return prisma.$transaction(async (tx) => {
    const discrepancy = await tx.inventoryDiscrepancy.findFirst({ where: { id: input.id, shopId: input.shopId }, select: { id: true, status: true } });
    if (!discrepancy) throw new DiscrepancyError('Discrepancy investigation not found.', 404);
    if (['SUBMITTED', 'APPROVED', 'POSTED'].includes(discrepancy.status)) throw new DiscrepancyError('Evidence cannot be changed after findings are submitted for review.');
    const evidence = await tx.inventoryDiscrepancyEvidence.create({ data: { discrepancyId: input.id, addedByUserId: input.userId, description: input.description.trim(), referenceUrl: input.referenceUrl || null, fileName: input.fileName || null }, include: { addedByUser: { select: { id: true, name: true, email: true } } } });
    await logActivity({ tx, shopId: input.shopId, userId: input.userId, action: 'DISCREPANCY_EVIDENCE_ADDED', entityType: 'InventoryDiscrepancy', entityId: input.id, description: 'Added evidence to a discrepancy investigation.' });
    return evidence;
  });
}
