-- Satılmış/silinmiş elanların aşkarlanması. İdempotentdir; turbo_to_sql.py hər idxalda işlədir.
ALTER TABLE listings ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS removed_at   TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_listings_model_year_active ON listings (model_id, year) WHERE status = 'active';
