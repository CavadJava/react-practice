-- Admin tərəfindən idarə olunan sayt ayarları (açar → JSON dəyər)
CREATE TABLE IF NOT EXISTS site_settings (
  key        VARCHAR(60) PRIMARY KEY,
  value      JSONB NOT NULL,
  updated_by VARCHAR(64),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO site_settings (key, value) VALUES
  ('share.whatsapp', 'false'),
  ('share.telegram', 'false')
ON CONFLICT (key) DO NOTHING;
