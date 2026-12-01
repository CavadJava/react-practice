-- turbo.az filtrləri: yerlərin sayı, mövcudluq, ehtiyat hissələri üçün (qəzalı)
ALTER TABLE listings ADD COLUMN IF NOT EXISTS seats        SMALLINT CHECK (seats BETWEEN 1 AND 60);
ALTER TABLE listings ADD COLUMN IF NOT EXISTS availability VARCHAR(16) NOT NULL DEFAULT 'available'
  CHECK (availability IN ('available', 'order'));
ALTER TABLE listings ADD COLUMN IF NOT EXISTS for_parts    BOOLEAN NOT NULL DEFAULT FALSE;
