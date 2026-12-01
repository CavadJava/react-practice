-- Server xəta/xəbərdarlıq jurnalı (admin → 🧯 Loglar). Eyni problem fingerprint ilə qruplaşdırılır.
CREATE TABLE IF NOT EXISTS app_logs (
  id          BIGSERIAL PRIMARY KEY,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  level       VARCHAR(8)  NOT NULL,            -- WARN | ERROR
  msg         TEXT        NOT NULL,
  err         TEXT,                             -- "err" atributu (əsas səbəb mətni)
  attrs       JSONB,
  source      VARCHAR(200),                     -- fayl:sətir
  method      VARCHAR(8),
  path        VARCHAR(300),
  fingerprint VARCHAR(16) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_app_logs_fp ON app_logs (fingerprint, at DESC);
CREATE INDEX IF NOT EXISTS idx_app_logs_at ON app_logs (at DESC);

CREATE TABLE IF NOT EXISTS app_log_issues (
  fingerprint VARCHAR(16) PRIMARY KEY,
  resolved_at TIMESTAMPTZ,                      -- həll edildi; yenidən baş verərsə avtomatik açılır
  resolved_by VARCHAR(64),
  note        TEXT
);
