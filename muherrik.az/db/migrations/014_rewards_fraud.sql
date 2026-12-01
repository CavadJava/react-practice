-- Bonus xal (ödənişsiz VIP) + fraud/spam qoruması
CREATE TABLE IF NOT EXISTS points_ledger (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  delta      INT NOT NULL,
  reason     VARCHAR(40) NOT NULL,          -- listing.approved, listing.sold, redeem.vip, admin.gift ...
  ref_id     BIGINT NOT NULL DEFAULT 0,     -- listing id və s.
  note       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Eyni səbəbə görə eyni obyektdən iki dəfə xal yoxdur (redeem/admin istisna — onlar təkrarlana bilər)
CREATE UNIQUE INDEX IF NOT EXISTS uq_points_once ON points_ledger (user_id, reason, ref_id)
  WHERE reason NOT LIKE 'redeem.%' AND reason <> 'admin.gift';
CREATE INDEX IF NOT EXISTS idx_points_user ON points_ledger (user_id, created_at DESC);

ALTER TABLE listings ADD COLUMN IF NOT EXISTS vip_until     TIMESTAMPTZ;
ALTER TABLE listings ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ;

ALTER TABLE users ADD COLUMN IF NOT EXISTS blocked_at     TIMESTAMPTZ;   -- tam blok (admin)
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_banned_at TIMESTAMPTZ;   -- yalnız yazışma qadağası
ALTER TABLE users ADD COLUMN IF NOT EXISTS block_reason   TEXT;

CREATE TABLE IF NOT EXISTS fraud_events (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind       VARCHAR(40) NOT NULL,          -- chat.empty, chat.duplicate, chat.mass, chat.flood, chat.link, chat.report ...
  ref_id     BIGINT NOT NULL DEFAULT 0,
  detail     JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_fraud_user ON fraud_events (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_fraud_time ON fraud_events (created_at DESC);

CREATE TABLE IF NOT EXISTS user_blocks (       -- istifadəçi digərini bloklayır
  blocker_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS chat_reports (
  id              BIGSERIAL PRIMARY KEY,
  conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  reporter_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reported_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  reason          VARCHAR(40) NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (conversation_id, reporter_id)
);
CREATE INDEX IF NOT EXISTS idx_messages_sender_time ON messages (sender_id, created_at DESC);
