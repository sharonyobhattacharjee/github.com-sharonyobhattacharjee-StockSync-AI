-- Batch 8: introduce shop storage locations and location-level stock buckets.
-- Existing Product.stockQty is preserved and copied to the default location.
CREATE TYPE "InventoryLocationType" AS ENUM ('SALES_FLOOR', 'WAREHOUSE', 'STORAGE_ROOM', 'SHELF', 'RECEIVING', 'OTHER');

CREATE TABLE "InventoryLocation" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "type" "InventoryLocationType" NOT NULL DEFAULT 'OTHER',
  "description" TEXT,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InventoryLocation_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "InventoryBalance" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "sellableQty" INTEGER NOT NULL DEFAULT 0,
  "reservedQty" INTEGER NOT NULL DEFAULT 0,
  "damagedQty" INTEGER NOT NULL DEFAULT 0,
  "quarantinedQty" INTEGER NOT NULL DEFAULT 0,
  "returnedAwaitingInspectionQty" INTEGER NOT NULL DEFAULT 0,
  "inTransitQty" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "InventoryBalance_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "InventoryMovement" ADD COLUMN "locationId" TEXT;

CREATE UNIQUE INDEX "InventoryLocation_shopId_code_key" ON "InventoryLocation"("shopId", "code");
CREATE INDEX "InventoryLocation_shopId_isActive_idx" ON "InventoryLocation"("shopId", "isActive");
CREATE INDEX "InventoryLocation_shopId_isDefault_idx" ON "InventoryLocation"("shopId", "isDefault");
CREATE UNIQUE INDEX "InventoryBalance_productId_locationId_key" ON "InventoryBalance"("productId", "locationId");
CREATE INDEX "InventoryBalance_shopId_locationId_idx" ON "InventoryBalance"("shopId", "locationId");
CREATE INDEX "InventoryBalance_shopId_productId_idx" ON "InventoryBalance"("shopId", "productId");
CREATE INDEX "InventoryMovement_locationId_createdAt_idx" ON "InventoryMovement"("locationId", "createdAt");

ALTER TABLE "InventoryLocation" ADD CONSTRAINT "InventoryLocation_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryBalance" ADD CONSTRAINT "InventoryBalance_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "InventoryBalance" ADD CONSTRAINT "InventoryBalance_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create one default location for every existing shop.
INSERT INTO "InventoryLocation" ("id", "shopId", "name", "code", "type", "isDefault", "isActive", "createdAt", "updatedAt")
SELECT 'loc_' || md5(s."id" || ':DEFAULT'), s."id", 'Main Store', 'MAIN', 'SALES_FLOOR', true, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Shop" s;

-- Preserve every existing product's current stock quantity as sellable stock.
INSERT INTO "InventoryBalance" ("id", "shopId", "productId", "locationId", "sellableQty", "createdAt", "updatedAt")
SELECT 'bal_' || md5(p."id" || ':MAIN'), p."shopId", p."id", l."id", p."stockQty", CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
FROM "Product" p
JOIN "InventoryLocation" l ON l."shopId" = p."shopId" AND l."isDefault" = true;

-- Associate historical movements with the shop's default location. Their
-- original before/after snapshots remain untouched.
UPDATE "InventoryMovement" m
SET "locationId" = l."id"
FROM "InventoryLocation" l
WHERE l."shopId" = m."shopId" AND l."isDefault" = true;

CREATE TABLE "StockConditionMovement" (
  "id" TEXT NOT NULL,
  "shopId" TEXT NOT NULL,
  "productId" TEXT NOT NULL,
  "locationId" TEXT NOT NULL,
  "fromCondition" TEXT NOT NULL,
  "toCondition" TEXT NOT NULL,
  "qty" INTEGER NOT NULL,
  "reason" TEXT,
  "idempotencyKey" TEXT NOT NULL,
  "userId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "StockConditionMovement_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StockConditionMovement_shopId_idempotencyKey_key" ON "StockConditionMovement"("shopId", "idempotencyKey");
CREATE INDEX "StockConditionMovement_shopId_productId_createdAt_idx" ON "StockConditionMovement"("shopId", "productId", "createdAt");
CREATE INDEX "StockConditionMovement_shopId_locationId_createdAt_idx" ON "StockConditionMovement"("shopId", "locationId", "createdAt");
ALTER TABLE "StockConditionMovement" ADD CONSTRAINT "StockConditionMovement_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockConditionMovement" ADD CONSTRAINT "StockConditionMovement_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "InventoryLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StockConditionMovement" ADD CONSTRAINT "StockConditionMovement_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
