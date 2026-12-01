-- platform-identity-service (identity.myteslahubs.com) girişi
-- Yerli users sətri identity hesabına bağlanır; elanın əlaqə məlumatı elanın özündə saxlanır.
ALTER TABLE users ALTER COLUMN phone DROP NOT NULL;               -- identity hesabında telefon olmaya bilər
ALTER TABLE users ADD COLUMN IF NOT EXISTS identity_user_id UUID;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_identity ON users (identity_user_id) WHERE identity_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash  BYTEA PRIMARY KEY,                                   -- sha256(cookie dəyəri); xam token saxlanmır
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id);

ALTER TABLE listings ADD COLUMN IF NOT EXISTS contact_name  VARCHAR(128);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS contact_phone VARCHAR(20);
