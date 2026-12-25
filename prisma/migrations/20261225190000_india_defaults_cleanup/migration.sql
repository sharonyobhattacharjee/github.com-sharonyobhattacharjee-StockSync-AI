-- StockSync India defaults. This migration is additive and preserves all transactional data.
ALTER TABLE "ShopSetting" ALTER COLUMN "currencyCode" SET DEFAULT 'INR';
ALTER TABLE "ShopSetting" ALTER COLUMN "timezone" SET DEFAULT 'Asia/Kolkata';
ALTER TABLE "ShopSetting" ALTER COLUMN "currencySymbol" SET DEFAULT '₹';

-- Convert only legacy Philippine defaults; other explicitly configured values are untouched.
UPDATE "ShopSetting" SET "currencyCode" = 'INR' WHERE "currencyCode" = 'PHP';
UPDATE "ShopSetting" SET "currencySymbol" = '₹' WHERE "currencySymbol" IN ('₱', 'PHP ');
UPDATE "ShopSetting" SET "timezone" = 'Asia/Kolkata' WHERE "timezone" = 'Asia/Manila';
