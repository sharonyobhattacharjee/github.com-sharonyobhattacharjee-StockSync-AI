import AppHeader from '@/components/layout/AppHeader';
import DiscrepancyManager from '@/components/inventory/DiscrepancyManager';
import { requirePageRole } from '@/lib/authz';
import { listDiscrepancies } from '@/lib/discrepancies';
import { prisma } from '@/lib/prisma';
export default async function DiscrepanciesPage() {
  const { shopId } = await requirePageRole('MANAGER');
  const [discrepancies, memberships] = await Promise.all([
    listDiscrepancies(shopId),
    prisma.userShop.findMany({ where: { shopId, isActive: true, role: { in: ['MANAGER', 'ADMIN'] } }, include: { user: { select: { id: true, name: true, email: true } } }, orderBy: { user: { name: 'asc' } } })
  ]);
  const investigators = memberships.map((membership) => membership.user);
  return <div className="space-y-6"><AppHeader title="Discrepancy investigations" subtitle="Investigate physical stock variances, document evidence, and obtain approval before reconciliation." /><DiscrepancyManager initialCases={JSON.parse(JSON.stringify(discrepancies))} investigators={investigators} /></div>;
}
