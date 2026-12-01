-- Moderasiya: kim, nə vaxt, niyə rədd edildi
ALTER TABLE listings ADD COLUMN IF NOT EXISTS moderated_at  TIMESTAMPTZ;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS moderated_by  VARCHAR(64);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS reject_reason TEXT;
CREATE INDEX IF NOT EXISTS idx_listings_pending ON listings (created_at) WHERE status = 'pending';
