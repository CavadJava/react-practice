-- 004: elektromobil məlumatları
ALTER TABLE listings ADD COLUMN IF NOT EXISTS battery_kwh NUMERIC(5,1);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS market_origin VARCHAR(32);
CREATE INDEX IF NOT EXISTS idx_listings_market_origin ON listings (market_origin);
