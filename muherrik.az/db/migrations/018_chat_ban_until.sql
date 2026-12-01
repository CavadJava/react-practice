-- Müddətli yazışma qadağası: NULL = müddətsiz (chat_banned_at doluysa)
ALTER TABLE users ADD COLUMN IF NOT EXISTS chat_ban_until TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_users_ban_until ON users (chat_ban_until) WHERE chat_ban_until IS NOT NULL;
