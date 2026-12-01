-- Saytdaxili bildirişlər
CREATE TABLE IF NOT EXISTS notifications (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       VARCHAR(40) NOT NULL,      -- listing.approved, listing.rejected, chat.message, points, promo.expired, listing.expiring, system ...
  title      VARCHAR(160) NOT NULL,
  body       TEXT,
  link       VARCHAR(300),
  dedupe_key VARCHAR(80),               -- eyni hadisə iki dəfə yaranmasın (chat: söhbət başına bir sətir yenilənir)
  read_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_notif_dedupe ON notifications (user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications (user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_notif_unread ON notifications (user_id) WHERE read_at IS NULL;
