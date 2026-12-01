-- Təkrar (yenidən satışa çıxarılmış) elanlar: eyni maşın turbo.az-da yeni ID ilə.
-- dup_of → eyni maşının daha köhnə elanı. İdempotentdir; turbo_to_sql.py hər idxalın əvvəlində işlədir.
ALTER TABLE listings ADD COLUMN IF NOT EXISTS dup_of BIGINT REFERENCES listings(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_listings_dup_of ON listings (dup_of) WHERE dup_of IS NOT NULL;
-- şəkil fayl adı (URL-in son %2F-dən sonrakı hissəsi) — müqayisə üçün
CREATE INDEX IF NOT EXISTS idx_listing_images_name ON listing_images ((regexp_replace(url, '^.*%2F', '')));
