# muherrik.az — server quraşdırması

Production serverdə (`157.180.73.79`) muherrik.az üçün quraşdırılmış faylların surəti.
Bu qovluq yalnız dokumentasiya və yenidən qurulma üçündür; serverdə heç nə avtomatik oxunmur.

Əlaqəli sənədlər:
- `my-servers/muherrik-myteslahubs-deploy.md` (ümumi deploy təsviri)
- `scripts/deploy.sh` (frontend/backend deploy skripti)

## Fayllar

| Lokal fayl | Serverdə yeri | Nə edir |
|---|---|---|
| `etc/cron.d/muherrik-turbo` | `/etc/cron.d/muherrik-turbo` | Hər 10 dəqiqədə `run.sh` işə salır, çıxışı `cron.log`-a yazır |
| `opt/muherrik-scraper/run.sh` | `/opt/muherrik-scraper/run.sh` | Cron wrapper: `/etc/muherrik/env`-i oxuyur, `TZ=Asia/Baku`, `OUT_DIR`, `IMPORT_DB` təyin edir, turbo.az scraper-i (`scripts/turbo_daily.sh`) işə salır |
| `etc/systemd/system/muherrik-backend.service` | `/etc/systemd/system/muherrik-backend.service` | Go API-ni (`/opt/muherrik-backend/muherrik-backend`) systemd servisi kimi işlədir, `Restart=always`, `DynamicUser=yes` |
| `etc/caddy/muherrik.caddy` | `/etc/caddy/Caddyfile` içində `muherrik.myteslahubs.com` bloku | `/api/*` və `/healthz` sorğularını `127.0.0.1:8110`-a yönləndirir, qalanını `/opt/muherrik-frontend/dist`-dən verir (SPA fallback) |
| `etc/muherrik/env.example` | `/etc/muherrik/env` (yalnız serverdə, real dəyərlərlə) | Mühit dəyişənləri şablonu: `PORT`, `DATABASE_URL`, `CORS_ORIGIN`. Real parol bu repoda YOXDUR |
| `opt/muherrik-scraper/scripts/*` | — | Bu repoda surəti yoxdur; `muherrik.az/scripts/` ilə eyni fayllardır (aşağıya bax) |

`scripts/` üzrə yoxlama (md5): `turbo_daily.sh` və `turbo_parse.py` serverlə eynidir;
`turbo_to_sql.py` serverdə fərqlidir (server: `bbd6f562…`, lokal: `e9dc061b…`) — serverdəki versiya ilə lokal versiyanı müqayisə edin.

## Serverdə yollar

- Turbo scraper data: `/var/lib/muherrik/turbo/` (gündəlik JSON-lar)
- Turbo scraper log: `/var/lib/muherrik/turbo/cron.log`
- Frontend: `/opt/muherrik-frontend/dist`
- Backend binary: `/opt/muherrik-backend/` (`muherrik-backend`)
- Backend port: `8110` (Caddy arxasında)
- Public host: `https://muherrik.myteslahubs.com`

## Yenidən qurmaq (təzə server)

Fərz edilir ki, `muherrik-backend` binary, `/opt/muherrik-frontend/dist`, `/opt/muherrik-scraper/scripts/` və PostgreSQL artıq quraşdırılıb.

```bash
REPO=/Volumes/EVO/DEVELOPMENT/workspace/me-github/react-practice/muherrik.az/deploy/server
KEY=~/.ssh/youtube-remote-webrtc_ed25519
HOST=root@157.180.73.79

# 1. Fayllari kopyala
scp -i $KEY $REPO/etc/cron.d/muherrik-turbo $HOST:/etc/cron.d/muherrik-turbo
scp -i $KEY $REPO/opt/muherrik-scraper/run.sh $HOST:/opt/muherrik-scraper/run.sh
scp -i $KEY $REPO/etc/systemd/system/muherrik-backend.service $HOST:/etc/systemd/system/muherrik-backend.service

# 2. Icazeler
ssh -i $KEY $HOST 'chmod 700 /opt/muherrik-scraper/run.sh && chmod 644 /etc/cron.d/muherrik-turbo'

# 3. Env: sablonu kopyalayib REAL deyerleri (parol) serverde yaz
scp -i $KEY $REPO/etc/muherrik/env.example $HOST:/etc/muherrik/env
ssh -i $KEY $HOST 'chmod 600 /etc/muherrik/env && nano /etc/muherrik/env'   # CHANGE_ME-ni real parolla evez et

# 4. systemd
ssh -i $KEY $HOST 'systemctl daemon-reload && systemctl enable --now muherrik-backend && systemctl status muherrik-backend --no-pager'

# 5. Caddy: muherrik blokunu Caddyfile-a elave et (diger bloklar oldugu kimi qalsin), sonra yoxla ve reload et
#    Blok: $REPO/etc/caddy/muherrik.caddy
ssh -i $KEY $HOST 'caddy validate --config /etc/caddy/Caddyfile && systemctl reload caddy'
```

Caddy bloku `Caddyfile`-da artıq varsa, təkrar əlavə etməyin; yalnız `caddy validate` və `reload` kifayətdir.

## Qeydlər

- `run.sh` parolu özü saxlamır; `DATABASE_URL`-i `/etc/muherrik/env`-dən götürür.
- Cron faylı və `run.sh` dəyişəndə bu qovluqdakı surəti də yeniləyin.
- Parol və ya real `env` faylı heç vaxt bu repoya commit edilməməlidir.
