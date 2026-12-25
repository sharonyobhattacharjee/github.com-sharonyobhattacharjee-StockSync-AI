-- Add a location snapshot scope to new stock counts. Existing counts remain
-- location-less so historical shop-wide audits are not misrepresented.
ALTER TABLE "StockCount" ADD COLUMN "locationId" TEXT;

CREATE INDEX "StockCount_locationId_createdAt_idx"
  ON "StockCount"("locationId", "createdAt");

ALTER TABLE "StockCount"
  ADD CONSTRAINT "StockCount_locationId_fkey"
  FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
