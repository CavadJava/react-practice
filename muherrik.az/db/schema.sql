-- Mühərrik.az — PostgreSQL schema
-- psql -d muherrik -f db/schema.sql

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ===== Lookup / reference tables =====
CREATE TABLE cities (
  id    SMALLSERIAL PRIMARY KEY,
  name  VARCHAR(64) NOT NULL UNIQUE
);

CREATE TABLE brands (
  id        SERIAL PRIMARY KEY,
  name      VARCHAR(64) NOT NULL UNIQUE,
  slug      VARCHAR(64) NOT NULL UNIQUE,
  logo_url  TEXT,
  is_popular BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE models (
  id        SERIAL PRIMARY KEY,
  brand_id  INT NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
  name      VARCHAR(64) NOT NULL,
  slug      VARCHAR(64) NOT NULL,
  UNIQUE (brand_id, slug)
);

CREATE TYPE body_type    AS ENUM ('sedan','hatchback','suv','crossover','coupe','universal','minivan','pickup','cabrio','van');
CREATE TYPE fuel_type    AS ENUM ('petrol','diesel','hybrid','plugin_hybrid','electric','gas');
CREATE TYPE gearbox_type AS ENUM ('manual','automatic','robot','variator');
CREATE TYPE drive_type   AS ENUM ('front','rear','awd');
CREATE TYPE currency     AS ENUM ('AZN','USD','EUR');
CREATE TYPE listing_status AS ENUM ('draft','pending','active','rejected','sold','expired');

CREATE TABLE colors (
  id   SMALLSERIAL PRIMARY KEY,
  name VARCHAR(32) NOT NULL UNIQUE,
  hex  CHAR(7)
);

CREATE TABLE features (            -- ABS, lyuk, kamera, dəri salon ...
  id   SMALLSERIAL PRIMARY KEY,
  name VARCHAR(64) NOT NULL UNIQUE
);

-- ===== Users / dealers =====
CREATE TABLE users (
  id            BIGSERIAL PRIMARY KEY,
  phone         VARCHAR(20) NOT NULL UNIQUE,   -- login by phone + OTP
  email         VARCHAR(255) UNIQUE,
  full_name     VARCHAR(128),
  password_hash TEXT,
  role          VARCHAR(16) NOT NULL DEFAULT 'user' CHECK (role IN ('user','dealer','moderator','admin')),
  city_id       SMALLINT REFERENCES cities(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE dealers (               -- avtosalonlar
  id          BIGSERIAL PRIMARY KEY,
  owner_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(128) NOT NULL,
  slug        VARCHAR(128) NOT NULL UNIQUE,
  address     TEXT,
  city_id     SMALLINT REFERENCES cities(id),
  logo_url    TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Listings =====
CREATE TABLE listings (
  id            BIGSERIAL PRIMARY KEY,
  user_id       BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  dealer_id     BIGINT REFERENCES dealers(id) ON DELETE SET NULL,
  brand_id      INT NOT NULL REFERENCES brands(id),
  model_id      INT NOT NULL REFERENCES models(id),
  city_id       SMALLINT NOT NULL REFERENCES cities(id),
  color_id      SMALLINT REFERENCES colors(id),
  year          SMALLINT NOT NULL CHECK (year BETWEEN 1900 AND 2100),
  mileage_km    INT NOT NULL CHECK (mileage_km >= 0),
  engine_l      NUMERIC(3,1),
  power_hp      SMALLINT,
  body          body_type NOT NULL,
  fuel          fuel_type NOT NULL,
  gearbox       gearbox_type NOT NULL,
  drive         drive_type,
  owners_count  SMALLINT,
  is_new        BOOLEAN NOT NULL DEFAULT FALSE,
  has_damage    BOOLEAN NOT NULL DEFAULT FALSE,
  is_painted    BOOLEAN NOT NULL DEFAULT FALSE,
  credit        BOOLEAN NOT NULL DEFAULT FALSE,
  barter        BOOLEAN NOT NULL DEFAULT FALSE,
  vin           VARCHAR(17),
  price         NUMERIC(12,2) NOT NULL CHECK (price > 0),
  currency      currency NOT NULL DEFAULT 'AZN',
  price_azn     NUMERIC(12,2) NOT NULL,          -- normalized for sorting/filtering
  description   TEXT,
  status        listing_status NOT NULL DEFAULT 'pending',
  is_vip        BOOLEAN NOT NULL DEFAULT FALSE,
  is_premium    BOOLEAN NOT NULL DEFAULT FALSE,
  boosted_at    TIMESTAMPTZ,                     -- "irəli çək"
  views         INT NOT NULL DEFAULT 0,
  source_url    TEXT,                            -- set for imported listings
  source_id     BIGINT,                          -- turbo.az elan ID-si (dedup key)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '30 days'
);

CREATE INDEX idx_listings_search ON listings (status, brand_id, model_id, year, price_azn);
CREATE INDEX idx_listings_feed   ON listings (status, is_vip DESC, COALESCE(boosted_at, created_at) DESC);
CREATE INDEX idx_listings_city   ON listings (city_id) WHERE status = 'active';
CREATE UNIQUE INDEX idx_listings_source_url ON listings (source_url) WHERE source_url IS NOT NULL;
CREATE UNIQUE INDEX idx_listings_source_id ON listings (source_id);
CREATE INDEX idx_listings_desc_trgm ON listings USING gin (description gin_trgm_ops);

CREATE TABLE listing_images (
  id          BIGSERIAL PRIMARY KEY,
  listing_id  BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  url         TEXT NOT NULL,
  position    SMALLINT NOT NULL DEFAULT 0,
  UNIQUE (listing_id, position)
);

CREATE TABLE listing_features (
  listing_id  BIGINT   NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  feature_id  SMALLINT NOT NULL REFERENCES features(id),
  PRIMARY KEY (listing_id, feature_id)
);

CREATE TABLE price_history (
  id          BIGSERIAL PRIMARY KEY,
  listing_id  BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  price_azn   NUMERIC(12,2) NOT NULL,
  changed_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== User interactions =====
CREATE TABLE favorites (
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  listing_id  BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, listing_id)
);

CREATE TABLE saved_searches (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(128),
  filters     JSONB NOT NULL,          -- {"brand_id":3,"year_min":2018,...}
  notify      BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE conversations (
  id          BIGSERIAL PRIMARY KEY,
  listing_id  BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  buyer_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  seller_id   BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (listing_id, buyer_id)
);

CREATE TABLE messages (
  id               BIGSERIAL PRIMARY KEY,
  conversation_id  BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  body             TEXT NOT NULL,
  read_at          TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE reports (                 -- şikayət
  id          BIGSERIAL PRIMARY KEY,
  listing_id  BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id     BIGINT REFERENCES users(id) ON DELETE SET NULL,
  reason      VARCHAR(64) NOT NULL,
  comment     TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Paid services (VIP / Premium / Boost) =====
CREATE TABLE payments (
  id          BIGSERIAL PRIMARY KEY,
  user_id     BIGINT NOT NULL REFERENCES users(id),
  listing_id  BIGINT REFERENCES listings(id) ON DELETE SET NULL,
  service     VARCHAR(16) NOT NULL CHECK (service IN ('vip','premium','boost')),
  amount_azn  NUMERIC(8,2) NOT NULL,
  status      VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed','refunded')),
  provider_ref TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ===== Seed (minimal) =====
INSERT INTO cities (name) VALUES ('Bakı'),('Sumqayıt'),('Gəncə'),('Mingəçevir'),('Lənkəran'),('Şəki'),('Xırdalan');
INSERT INTO brands (name, slug, is_popular) VALUES
 ('Mercedes-Benz','mercedes-benz',TRUE),('BMW','bmw',TRUE),('Toyota','toyota',TRUE),
 ('Hyundai','hyundai',TRUE),('Kia','kia',TRUE),('Lexus','lexus',TRUE),('Chevrolet','chevrolet',FALSE),
 ('LADA (VAZ)','lada',TRUE),('Tesla','tesla',FALSE),('BYD','byd',FALSE);
INSERT INTO features (name) VALUES ('ABS'),('Lyuk'),('Dəri salon'),('Kondisioner'),('Arxa görüntü kamerası'),
 ('Park radarı'),('Ksenon / LED'),('Oturacaqların isidilməsi'),('Yağış sensoru'),('Mərkəzi qapanma');
INSERT INTO colors (name, hex) VALUES ('Ağ','#ffffff'),('Qara','#000000'),('Gümüşü','#c0c0c0'),('Boz','#808080'),('Göy','#1e40af'),('Qırmızı','#dc2626');
