# Mühərrik.az

Modern avtomobil elanları saytı (turbo.az tipli).

- **Frontend:** React 18 + Vite + React Router (`src/`) — `/api` Vite proxy ilə backend-ə gedir
- **Backend:** Go 1.22+ (`net/http` router) + pgx/v5 (`backend/`)
- **DB:** PostgreSQL — `db/schema.sql`, `db/seed.sql`

```bash
# DB
createdb muherrik_dev
psql -d muherrik_dev -f db/schema.sql && psql -d muherrik_dev -f db/seed.sql

# API  (default: :8091, DATABASE_URL=postgres://localhost:5432/muherrik_dev)
cd backend && go run ./cmd/api

# Frontend  (http://localhost:5173)
npm install && npm run dev
```

## API
| Method | Path | Qeyd |
|---|---|---|
| GET | `/healthz` | DB ping |
| GET | `/api/listings` | `q, brand, model, brand_id, model_id, city, body, fuel, gearbox, price_min, price_max, year_min, year_max, km_max, is_new=0/1, credit=1, barter=1, vip=1, sort=date/priceAsc/priceDesc/km/year, page, limit≤100` → `{items,total,page,limit}` |
| GET | `/api/listings/{id}` | baxış sayını artırır |
| POST | `/api/listings` | `pending` statusunda yaranır; 422 → `{fields:{...}}` |
| GET | `/api/brands` | modellərlə birlikdə |
| GET | `/api/cities`, `/api/features`, `/api/colors` | lookup |

Env: `PORT`, `DATABASE_URL`, `CORS_ORIGIN`.

## turbo.az idxalı (`scripts/`)
| Skript | Nə edir |
|---|---|
| `turbo_daily.sh [axtarış_url]` | Axtarışın bütün səhifələrini + hər elanın detalını yığır → `data/turbo/YYYY-MM-DD.json`. Env: `PROXY`, `PROXY_FILE`, `DELAY_MIN/MAX`, `RETRIES`, `MAX_PAGES`, `IMPORT_DB` |
| `import_turbo.py [N \| url...]` | Bir neçə elanı tez yığmaq üçün (dev), eyni JSON formatı |
| `turbo_parse.py` | Elan HTML → JSON parseri (hər iki toplayıcı bunu işlədir) |
| `turbo_to_sql.py file.json` | JSON → idempotent SQL: brand/model/city/color/features, `listings`, `listing_images` |

```bash
scripts/turbo_daily.sh                                    # default: Tesla Model Y
python3 scripts/turbo_to_sql.py data/turbo/$(date +%F).json | psql -d muherrik_dev
# cron (hər 10 dəq.): */10 * * * * cd /path/muherrik.az && IMPORT_DB=postgres://localhost:5432/muherrik_dev scripts/turbo_daily.sh >> data/turbo/cron.log 2>&1
```
Təkrar yoxlaması `listings.source_id` (turbo.az elan ID-si, unikal) ilə aparılır; təkrar idxalda qiymət/yürüş/link yenilənir.
Satıcının adı və telefonu saxlanmır; şəkillər turbo.azstatic.com-dan link kimi göstərilir.

## Telegram bildirişləri

Login lazım deyil. Saytda «🔔 Telegram-da izlə» → bot linki açılır → **Start** basanda izləmə həmin chat-a bağlanır.

1. @BotFather → `/newbot` → token alın.
2. `db/migrations/005_alerts.sql` tətbiq edin.
3. API-nin env-i: `TELEGRAM_BOT_TOKEN=...` (opsional `TELEGRAM_BOT_USERNAME`, yoxdursa `getMe` ilə alınır). Token yoxdursa funksiya söndürülür, düymələr gizlənir.
4. API restart. Bot long-polling işlədir (webhook qurmayın), bildirişlər hər 10 dəqiqədən bir göndərilir. Bir dəfəlik keçid: `cd backend && go run ./cmd/notify`.

Bot komandaları: `/list`, `/stop <id>`. Endpointlər: `GET /api/alerts/config`, `POST /api/alerts/subscriptions` (`{kind:"search",filters}` və ya `{kind:"price",listing_id}` → `{link}`).
