-- Fəaliyyət jurnalı: admin və istifadəçi əməliyyatları (admin paneldə "Jurnal")
CREATE TABLE IF NOT EXISTS activity_log (
  id          BIGSERIAL PRIMARY KEY,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_kind  VARCHAR(8)  NOT NULL CHECK (actor_kind IN ('admin', 'user', 'system')),
  actor_id    VARCHAR(64),             -- users.id for users, admin username for admin
  actor_name  VARCHAR(128),
  action      VARCHAR(32) NOT NULL,    -- listing.create, listing.approve, listing.reject, listing.delete, listing.cancel, user.login …
  listing_id  BIGINT,                  -- no FK: the row must survive the listing's deletion
  details     JSONB
);
CREATE INDEX IF NOT EXISTS idx_activity_at      ON activity_log (at DESC);
CREATE INDEX IF NOT EXISTS idx_activity_listing ON activity_log (listing_id) WHERE listing_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_activity_action  ON activity_log (action, at DESC);

-- son giriş (İstifadəçilər bölməsi)
ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ;
