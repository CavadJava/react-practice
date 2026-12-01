-- Fərdi limitlər (admin bir istifadəçiyə, məs. avtosalona, ümumi limitdən fərqli rəqəm verə bilər)
ALTER TABLE users ADD COLUMN IF NOT EXISTS limits JSONB NOT NULL DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_activity_actor ON activity_log (actor_id, action, at DESC) WHERE actor_kind = 'user';
