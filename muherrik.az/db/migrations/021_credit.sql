-- Kredit sorğuları: alıcı elan üzrə kreditlə almaq istəyini göndərir (satıcıya söhbət kimi çatır, admin siyahıda görür)
CREATE TABLE IF NOT EXISTS credit_requests (
  id            BIGSERIAL PRIMARY KEY,
  listing_id    BIGINT NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
  user_id       BIGINT NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  seller_id     BIGINT NOT NULL REFERENCES users(id)    ON DELETE CASCADE,
  price_azn     NUMERIC(12,2) NOT NULL,                 -- sorğu anındakı qiymət
  down_azn      NUMERIC(12,2) NOT NULL,                 -- ilkin ödəniş
  term_months   SMALLINT      NOT NULL,
  annual_rate   NUMERIC(5,2)  NOT NULL,                 -- hesablamada işlənən təxmini illik faiz (server ayarından)
  monthly_azn   NUMERIC(12,2) NOT NULL,
  status        VARCHAR(12)   NOT NULL DEFAULT 'new' CHECK (status IN ('new','processing','closed')),
  created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
  UNIQUE (listing_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_credit_status ON credit_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_credit_user   ON credit_requests (user_id, created_at DESC);
