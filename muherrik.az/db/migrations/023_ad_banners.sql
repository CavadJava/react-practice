-- Reklam bannerləri (admin yükləyir, saytın sol/sağ reklam sütunlarında göstərilir)
CREATE TABLE IF NOT EXISTS ad_banners (
  id          BIGSERIAL PRIMARY KEY,
  title       VARCHAR(120) NOT NULL,                 -- daxili ad + şəklin alt mətni
  image_url   TEXT NOT NULL,
  link_url    TEXT,                                  -- klik → bu ünvan (boş = klik yoxdur)
  slot        VARCHAR(8) NOT NULL DEFAULT 'both' CHECK (slot IN ('left','right','both')),
  weight      SMALLINT NOT NULL DEFAULT 1 CHECK (weight BETWEEN 1 AND 100), -- bir neçə banner olanda göstərilmə payı
  active      BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at   TIMESTAMPTZ,
  ends_at     TIMESTAMPTZ,
  impressions BIGINT NOT NULL DEFAULT 0,
  clicks      BIGINT NOT NULL DEFAULT 0,
  created_by  VARCHAR(64),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_ad_banners_live ON ad_banners (active, starts_at, ends_at);
