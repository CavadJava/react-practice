-- Dost dəvəti: dəvət olunanın ilk elanı təsdiqlənəndə dəvət edənə +100, dəvət olunana +30
ALTER TABLE users ADD COLUMN IF NOT EXISTS ref_code    VARCHAR(12) UNIQUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS referred_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_users_referred_by ON users (referred_by);
