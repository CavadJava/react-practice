-- Telegram notifications without login: a subscription is bound to a chat via /start <token>.
CREATE TABLE IF NOT EXISTS telegram_subscriptions (
  id               BIGSERIAL PRIMARY KEY,
  token            TEXT NOT NULL UNIQUE,
  chat_id          BIGINT,
  kind             TEXT NOT NULL CHECK (kind IN ('search','price')),
  filters          JSONB,
  listing_id       BIGINT REFERENCES listings(id) ON DELETE CASCADE,
  last_price_azn   NUMERIC(14,2),
  last_notified_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  active           BOOLEAN NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS telegram_subscriptions_active_idx ON telegram_subscriptions (active) WHERE active;
CREATE INDEX IF NOT EXISTS telegram_subscriptions_chat_idx ON telegram_subscriptions (chat_id);
