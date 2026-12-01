-- Qiymət tarixçəsi ətraflı: orijinal qiymət + valyuta və dəyişikliyin mənbəyi.
-- Mənbəni tətbiq tranzaksiya daxilində bildirir:  SET LOCAL masinbaz.price_source = 'owner'
--   create = elan yaradılanda · owner = satıcı dəyişdi · system = başqa yol (idxal, skript)
ALTER TABLE price_history ADD COLUMN IF NOT EXISTS price    NUMERIC(12,2);
ALTER TABLE price_history ADD COLUMN IF NOT EXISTS currency currency;
ALTER TABLE price_history ADD COLUMN IF NOT EXISTS source   VARCHAR(12);

CREATE OR REPLACE FUNCTION log_price_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT'
     OR NEW.price_azn IS DISTINCT FROM OLD.price_azn
     OR NEW.price IS DISTINCT FROM OLD.price
     OR NEW.currency IS DISTINCT FROM OLD.currency THEN
    INSERT INTO price_history (listing_id, price_azn, price, currency, source)
    VALUES (NEW.id, NEW.price_azn, NEW.price, NEW.currency,
            CASE WHEN TG_OP = 'INSERT' THEN 'create'
                 ELSE COALESCE(NULLIF(current_setting('masinbaz.price_source', true), ''), 'system') END);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_listings_price_history ON listings;
CREATE TRIGGER trg_listings_price_history
  AFTER INSERT OR UPDATE OF price_azn, price, currency ON listings
  FOR EACH ROW EXECUTE FUNCTION log_price_change();

-- köhnə sətirlər: AZN elanlarında orijinal qiymət = manat qiyməti
UPDATE price_history h SET price = h.price_azn, currency = 'AZN'
  FROM listings l WHERE l.id = h.listing_id AND l.currency = 'AZN' AND h.price IS NULL;
CREATE INDEX IF NOT EXISTS idx_price_history_owner ON price_history (listing_id, changed_at DESC) WHERE source = 'owner';
