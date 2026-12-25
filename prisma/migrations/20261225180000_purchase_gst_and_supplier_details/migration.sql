-- Additive Batch 6 migration. Existing purchase, supplier and return records are preserved.
ALTER TABLE "Supplier"
  ADD COLUMN "gstin" TEXT,
  ADD COLUMN "stateCode" TEXT;

ALTER TABLE "PurchaseOrder"
  ADD COLUMN "taxableValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "cgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "igstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "supplyType" TEXT,
  ADD COLUMN "placeOfSupplyStateCode" TEXT,
  ADD COLUMN "supplierGstinSnapshot" TEXT,
  ADD COLUMN "supplierStateCodeSnapshot" TEXT;

ALTER TABLE "PurchaseItem"
  ADD COLUMN "hsnSacCode" TEXT,
  ADD COLUMN "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxMode" TEXT NOT NULL DEFAULT 'EXCLUSIVE',
  ADD COLUMN "taxableValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "cgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "igstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "SupplierInvoice" ADD COLUMN "placeOfSupplyStateCode" TEXT;

ALTER TABLE "SupplierReturn"
  ADD COLUMN "taxableValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "cgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "igstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

ALTER TABLE "SupplierReturnItem"
  ADD COLUMN "purchaseItemId" TEXT,
  ADD COLUMN "hsnSacCode" TEXT,
  ADD COLUMN "gstRate" DECIMAL(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxMode" TEXT NOT NULL DEFAULT 'EXCLUSIVE',
  ADD COLUMN "taxableValue" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "taxAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "cgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "igstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;

CREATE INDEX "SupplierReturnItem_purchaseItemId_idx" ON "SupplierReturnItem"("purchaseItemId");
ALTER TABLE "SupplierReturnItem" ADD CONSTRAINT "SupplierReturnItem_purchaseItemId_fkey"
  FOREIGN KEY ("purchaseItemId") REFERENCES "PurchaseItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;
