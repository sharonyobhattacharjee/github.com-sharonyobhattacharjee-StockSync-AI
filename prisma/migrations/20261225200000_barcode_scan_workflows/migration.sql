CREATE TABLE "BarcodeScanEvent" (
    "id" TEXT NOT NULL,
    "shopId" TEXT NOT NULL,
    "scannedCode" VARCHAR(128) NOT NULL,
    "outcome" VARCHAR(24) NOT NULL,
    "productId" TEXT,
    "productVariantId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "userId" TEXT,
    "scannedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BarcodeScanEvent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BarcodeScanEvent_shopId_idempotencyKey_key"
ON "BarcodeScanEvent"("shopId", "idempotencyKey");
CREATE INDEX "BarcodeScanEvent_shopId_scannedAt_idx"
ON "BarcodeScanEvent"("shopId", "scannedAt");
CREATE INDEX "BarcodeScanEvent_shopId_scannedCode_scannedAt_idx"
ON "BarcodeScanEvent"("shopId", "scannedCode", "scannedAt");
CREATE INDEX "BarcodeScanEvent_productId_scannedAt_idx"
ON "BarcodeScanEvent"("productId", "scannedAt");

ALTER TABLE "BarcodeScanEvent"
ADD CONSTRAINT "BarcodeScanEvent_shopId_fkey"
FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "BarcodeScanEvent"
ADD CONSTRAINT "BarcodeScanEvent_productId_fkey"
FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "BarcodeScanEvent"
ADD CONSTRAINT "BarcodeScanEvent_productVariantId_fkey"
FOREIGN KEY ("productVariantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
