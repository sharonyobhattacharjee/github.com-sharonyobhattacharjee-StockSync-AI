import { redirect } from 'next/navigation';
import AppHeader from '@/components/layout/AppHeader';
import BarcodeScanner from '@/components/inventory/BarcodeScanner';
import { getActiveShopContext } from '@/lib/auth/get-active-shop';

export default async function BarcodeScannerPage() {
  const { permissions } = await getActiveShopContext();
  if (!permissions.ADJUST_INVENTORY) redirect('/dashboard');
  return <div className="space-y-6"><AppHeader title="Barcode scanner" subtitle="Identify products and inspect their stock across storage locations." /><BarcodeScanner /></div>;
}
