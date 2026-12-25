-- Additive GST state and tax-component snapshots. Existing transaction totals are preserved.
ALTER TABLE "Shop" ADD COLUMN "stateCode" TEXT;
ALTER TABLE "Customer" ADD COLUMN "stateCode" TEXT;

ALTER TABLE "Sale"
  ADD COLUMN "cgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "igstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "supplyType" TEXT NOT NULL DEFAULT 'UNSPECIFIED',
  ADD COLUMN "shopStateCode" TEXT,
  ADD COLUMN "placeOfSupplyStateCode" TEXT,
  ADD COLUMN "gstinSnapshot" TEXT;

ALTER TABLE "ParkedSale"
  ADD COLUMN "cgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "sgstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "igstAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN "supplyType" TEXT NOT NULL DEFAULT 'UNSPECIFIED',
  ADD COLUMN "shopStateCode" TEXT,
  ADD COLUMN "placeOfSupplyStateCode" TEXT;
