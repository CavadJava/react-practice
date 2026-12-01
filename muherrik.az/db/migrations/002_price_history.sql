-- Qiymət tarixçəsi: listings.price_azn hər dəyişəndə (və ilk yaradılanda) price_history-yə yazılır.
-- İdempotentdir — təkrar işlətmək olar. turbo_to_sql.py da bunu hər idxalın əvvəlində işlədir.
CREATE INDEX IF NOT EXISTS idx_price_history_listing ON price_history (listing_id, changed_at);

CREATE OR REPLACE FUNCTION log_price_change() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'INSERT' OR NEW.price_azn IS DISTINCT FROM OLD.price_azn THEN
    INSERT INTO price_history (listing_id, price_azn) VALUES (NEW.id, NEW.price_azn);
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_listings_price_history ON listings;
CREATE TRIGGER trg_listings_price_history
  AFTER INSERT OR UPDATE OF price_azn ON listings
  FOR EACH ROW EXECUTE FUNCTION log_price_change();

-- Mövcud elanlar: tarixçəsi olmayanlara başlanğıc nöqtəsi (yaradılma vaxtı ilə)
INSERT INTO price_history (listing_id, price_azn, changed_at)
SELECT l.id, l.price_azn, l.created_at FROM listings l
WHERE NOT EXISTS (SELECT 1 FROM price_history p WHERE p.listing_id = l.id);
