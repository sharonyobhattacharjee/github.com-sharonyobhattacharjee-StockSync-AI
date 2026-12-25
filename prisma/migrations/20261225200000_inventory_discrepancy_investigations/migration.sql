CREATE TYPE "InventoryDiscrepancyStatus" AS ENUM ('OPEN', 'INVESTIGATING', 'SUBMITTED', 'APPROVED', 'REJECTED', 'POSTED');
CREATE TABLE "InventoryDiscrepancy" (
 "id" TEXT NOT NULL, "shopId" TEXT NOT NULL, "stockCountId" TEXT NOT NULL, "stockCountItemId" TEXT NOT NULL,
 "productId" TEXT NOT NULL, "locationId" TEXT, "createdByUserId" TEXT NOT NULL, "assignedToUserId" TEXT, "reviewedByUserId" TEXT,
 "referenceNumber" TEXT NOT NULL, "status" "InventoryDiscrepancyStatus" NOT NULL DEFAULT 'OPEN',
 "detectedQtyChange" INTEGER NOT NULL, "proposedQtyChange" INTEGER NOT NULL, "rootCause" TEXT, "investigationNotes" TEXT,
 "rejectionReason" TEXT, "submittedAt" TIMESTAMP(3), "reviewedAt" TIMESTAMP(3), "postedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "InventoryDiscrepancy_pkey" PRIMARY KEY ("id"));
CREATE TABLE "InventoryDiscrepancyEvidence" (
 "id" TEXT NOT NULL, "discrepancyId" TEXT NOT NULL, "addedByUserId" TEXT NOT NULL, "description" TEXT NOT NULL,
 "referenceUrl" TEXT, "fileName" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "InventoryDiscrepancyEvidence_pkey" PRIMARY KEY ("id"));
CREATE UNIQUE INDEX "InventoryDiscrepancy_stockCountItemId_key" ON "InventoryDiscrepancy"("stockCountItemId");
CREATE UNIQUE INDEX "InventoryDiscrepancy_shopId_referenceNumber_key" ON "InventoryDiscrepancy"("shopId", "referenceNumber");
CREATE INDEX "InventoryDiscrepancy_shopId_status_createdAt_idx" ON "InventoryDiscrepancy"("shopId", "status", "createdAt");
CREATE INDEX "InventoryDiscrepancy_shopId_stockCountId_idx" ON "InventoryDiscrepancy"("shopId", "stockCountId");
CREATE INDEX "InventoryDiscrepancy_assignedToUserId_status_idx" ON "InventoryDiscrepancy"("assignedToUserId", "status");
CREATE INDEX "InventoryDiscrepancy_productId_createdAt_idx" ON "InventoryDiscrepancy"("productId", "createdAt");
CREATE INDEX "InventoryDiscrepancyEvidence_discrepancyId_createdAt_idx" ON "InventoryDiscrepancyEvidence"("discrepancyId", "createdAt");
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_stockCountId_fkey" FOREIGN KEY ("stockCountId") REFERENCES "StockCount"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_stockCountItemId_fkey" FOREIGN KEY ("stockCountItemId") REFERENCES "StockCountItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_createdByUserId_fkey" FOREIGN KEY ("createdByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_assignedToUserId_fkey" FOREIGN KEY ("assignedToUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancy" ADD CONSTRAINT "InventoryDiscrepancy_reviewedByUserId_fkey" FOREIGN KEY ("reviewedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancyEvidence" ADD CONSTRAINT "InventoryDiscrepancyEvidence_discrepancyId_fkey" FOREIGN KEY ("discrepancyId") REFERENCES "InventoryDiscrepancy"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryDiscrepancyEvidence" ADD CONSTRAINT "InventoryDiscrepancyEvidence_addedByUserId_fkey" FOREIGN KEY ("addedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
