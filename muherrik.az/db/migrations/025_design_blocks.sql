-- Dizayn blokları (yuxarı link zolağı, elanlar səhifəsinin konteynerləri) + üfüqi bannerlər
ALTER TABLE design_versions ADD COLUMN IF NOT EXISTS blocks JSONB;
ALTER TABLE ad_banners DROP CONSTRAINT IF EXISTS ad_banners_slot_check;
ALTER TABLE ad_banners ADD CONSTRAINT ad_banners_slot_check CHECK (slot IN ('left','right','both','top'));
