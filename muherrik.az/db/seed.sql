-- Demo data. Run after schema.sql:  psql -d muherrik -f db/seed.sql
INSERT INTO models (brand_id, name, slug)
SELECT b.id, m.name, lower(replace(m.name, ' ', '-'))
FROM (VALUES
 ('mercedes-benz','E 220'),('mercedes-benz','C 200'),('mercedes-benz','S 500'),('mercedes-benz','GLE 350'),
 ('bmw','320i'),('bmw','530d'),('bmw','X5'),('bmw','X7'),
 ('toyota','Camry'),('toyota','Corolla'),('toyota','Land Cruiser 300'),('toyota','RAV4'),('toyota','Prius'),
 ('hyundai','Elantra'),('hyundai','Sonata'),('hyundai','Tucson'),('hyundai','Santa Fe'),
 ('kia','Sportage'),('kia','K5'),('kia','Sorento'),('kia','Rio'),
 ('lexus','RX 350'),('lexus','LX 600'),('lexus','ES 250'),
 ('lada','Niva'),('lada','Vesta'),('lada','2107'),('lada','Priora'),
 ('tesla','Model 3'),('tesla','Model Y'),('byd','Song Plus'),('byd','Han'),
 ('chevrolet','Malibu'),('chevrolet','Cruze'),('chevrolet','Tahoe')
) AS m(slug_b, name) JOIN brands b ON b.slug = m.slug_b
ON CONFLICT DO NOTHING;

INSERT INTO users (phone, full_name, role) VALUES
 ('+994501112233','Elvin','user'),('+994552223344','Nigar','user'),('+994703334455','Avto Lux Salon','dealer')
ON CONFLICT DO NOTHING;

INSERT INTO dealers (owner_id, name, slug, city_id, is_verified)
SELECT id, 'Avto Lux Salon', 'avto-lux', 1, TRUE FROM users WHERE phone = '+994703334455'
ON CONFLICT DO NOTHING;

-- 60 random active listings
WITH src AS (
  SELECT g, m.id AS model_id, m.brand_id, b.slug,
         2008 + (random() * 17)::int AS year,
         CASE WHEN random() > 0.55 THEN 'USD' ELSE 'AZN' END::currency AS cur
  FROM generate_series(1, 60) g
  CROSS JOIN LATERAL (SELECT id, brand_id FROM models WHERE g > 0 ORDER BY random() LIMIT 1) m
  JOIN brands b ON b.id = m.brand_id
), priced AS (
  SELECT *, round(((CASE WHEN slug = 'lada' THEN 9000 WHEN slug IN ('mercedes-benz','bmw','lexus','tesla') THEN 45000 ELSE 22000 END)
             * (1 + (year - 2008) / 10.0) * (0.7 + random() * 0.6) / (CASE WHEN cur = 'USD' THEN 1.7 ELSE 1 END)) / 100) * 100 AS price
  FROM src
)
INSERT INTO listings (user_id, dealer_id, brand_id, model_id, city_id, color_id, year, mileage_km, engine_l, power_hp,
  body, fuel, gearbox, drive, is_new, credit, barter, has_damage, price, currency, price_azn, description,
  status, is_vip, is_premium, views, created_at)
SELECT
  (SELECT id FROM users ORDER BY random() + g * 0 LIMIT 1), NULL, brand_id, model_id,
  1 + (random() * 6)::int, 1 + (random() * 5)::int, year,
  CASE WHEN year >= 2025 THEN 0 ELSE ((2025 - year) * (8000 + random() * 14000))::int / 100 * 100 END,
  CASE WHEN slug IN ('tesla','byd') THEN NULL ELSE (ARRAY[1.4,1.6,2.0,2.5,3.0,3.5])[1 + (random() * 5)::int] END,
  100 + (random() * 400)::int,
  (ARRAY['sedan','hatchback','suv','crossover','coupe','universal']::body_type[])[1 + (random() * 5)::int],
  CASE WHEN slug IN ('tesla','byd') THEN 'electric' ELSE (ARRAY['petrol','petrol','diesel','hybrid','gas'])[1 + (random() * 4)::int] END::fuel_type,
  CASE WHEN slug = 'lada' THEN 'manual' ELSE (ARRAY['automatic','automatic','robot','variator'])[1 + (random() * 3)::int] END::gearbox_type,
  (ARRAY['front','rear','awd']::drive_type[])[1 + (random() * 2)::int],
  year >= 2025, random() > 0.6, random() > 0.75, random() > 0.85,
  price, cur, CASE WHEN cur = 'USD' THEN price * 1.7 ELSE price END,
  'Avtomobil əla vəziyyətdədir. Bütün servis xidmətləri vaxtında edilib. Real alıcıya endirim olunacaq.',
  'active', random() > 0.8, random() > 0.9, (random() * 9000)::int,
  now() - (random() * interval '14 days')
FROM priced;

INSERT INTO listing_features (listing_id, feature_id)
SELECT l.id, f.id FROM listings l CROSS JOIN features f WHERE random() > 0.5
ON CONFLICT DO NOTHING;
