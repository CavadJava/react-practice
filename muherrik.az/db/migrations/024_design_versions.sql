-- Dizayn versiyaları: admin qaralamanı təsdiqləyəndə canlı vəziyyətin şəkli saxlanılır (geri qaytarmaq üçün).
-- Qaralamanın özü site_settings-də 'design.draft' açarında JSON kimi durur.
CREATE TABLE IF NOT EXISTS design_versions (
  id           BIGSERIAL PRIMARY KEY,
  layout       JSONB NOT NULL,          -- bütün ölçülər {key: px}
  banners      JSONB NOT NULL,          -- {"<id>": {"slot","active","weight"}} — dərc anında hamısı
  note         TEXT,
  published_by VARCHAR(64),
  published_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_design_versions_time ON design_versions (published_at DESC);
