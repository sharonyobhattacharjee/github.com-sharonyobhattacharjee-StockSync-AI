-- Update defaults for newly-created shop settings in India.
-- Existing shop settings are intentionally left unchanged; update them through Settings.
ALTER TABLE "ShopSetting"
  ALTER COLUMN "currencyCode" SET DEFAULT 'INR',
  ALTER COLUMN "currencySymbol" SET DEFAULT '₹',
  ALTER COLUMN "timezone" SET DEFAULT 'Asia/Kolkata';
