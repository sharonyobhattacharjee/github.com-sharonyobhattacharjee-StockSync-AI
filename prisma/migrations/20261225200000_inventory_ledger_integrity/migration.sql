-- Add traceability and idempotency metadata to the existing stock movement ledger.
-- Existing transaction rows are preserved. Historical balance snapshots remain NULL
-- because the exact before/after balances cannot be reconstructed reliably.

ALTER TABLE "InventoryMovement"
  ADD COLUMN "referenceType" TEXT,
  ADD COLUMN "idempotencyKey" TEXT,
  ADD COLUMN "balanceBefore" INTEGER,
  ADD COLUMN "balanceAfter" INTEGER,
  ADD COLUMN "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Legacy rows cannot distinguish event time from record time, so preserve their
-- existing timestamp as the best available recorded-at value.
UPDATE "InventoryMovement"
SET "recordedAt" = "createdAt";

CREATE UNIQUE INDEX "InventoryMovement_shopId_idempotencyKey_key"
  ON "InventoryMovement"("shopId", "idempotencyKey");

CREATE INDEX "InventoryMovement_shopId_recordedAt_idx"
  ON "InventoryMovement"("shopId", "recordedAt");

CREATE INDEX "InventoryMovement_shopId_referenceType_referenceId_idx"
  ON "InventoryMovement"("shopId", "referenceType", "referenceId");

-- Make purchase receiving requests idempotent when the caller supplies the same key.
ALTER TABLE "PurchaseReceipt"
  ADD COLUMN "idempotencyKey" TEXT;

CREATE UNIQUE INDEX "PurchaseReceipt_shopId_idempotencyKey_key"
  ON "PurchaseReceipt"("shopId", "idempotencyKey");

-- Preserve when each physical count was last entered. Existing counted rows use
-- their last update timestamp as the best available historical approximation.
ALTER TABLE "StockCountItem"
  ADD COLUMN "countedAt" TIMESTAMP(3);

UPDATE "StockCountItem"
SET "countedAt" = "updatedAt"
WHERE "actualQty" IS NOT NULL;

-- Historical inventory movements must survive product archival and must prevent
-- accidental hard deletion of products with stock history.
ALTER TABLE "InventoryMovement"
  DROP CONSTRAINT IF EXISTS "InventoryMovement_productId_fkey";

ALTER TABLE "InventoryMovement"
  ADD CONSTRAINT "InventoryMovement_productId_fkey"
  FOREIGN KEY ("productId") REFERENCES "Product"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
