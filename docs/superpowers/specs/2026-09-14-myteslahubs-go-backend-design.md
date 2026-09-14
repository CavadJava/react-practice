# MyTeslaHubs Go Backend — Dizayn Spesifikasiyası

**Tarix:** 2026-09-14
**Status:** Təsdiqlənib (brainstorming mərhələsi)

## Məqsəd

MyTeslaHubs Next.js portalına ([myteslahubs.com](https://myteslahubs.com), Next.js frontend `myteslahubs-web` reposunda, serverdə `myteslahubs-web.service` kimi işləyir) yeni bir Go backend əlavə etmək:

1. **Əlaqə/sifariş formaları** — hazırda client-side-only olan `ContactForm` göndərişləri (Mağaza, Xidmət, IT Həllər, Şarj Məntəqələri səhifələrindəki "Sifariş Ver" düymələri daxil) real DB-yə yazılsın, hansı kateqoriya/məhsuldan gəldiyi ilə birlikdə.
2. **Şarj Məntəqələri data** — hazırda `ChargingMap.jsx`-də hardcoded olan 4 stansiya, statik massiv əvəzinə DB-dən oxunsun.

## Tech Stack

- Go, `net/http` stdlib mux + `pgx/v5` (pgxpool) — mövcud `teslahubs-nav-backend` layihəsinin strukturuna uyğun (flat `main` package, `config.go`/`migrations.go`/`handlers.go` ayrımı)
- Hand-rolled, tracked migrations (`schema_migrations` cədvəli ilə) — `teslahubs-nav-backend`-in migration üslubu təkrarlanır
- Autentifikasiya **yoxdur** — public marketing sayt kontakt formu üçün bu hostdakı digər layihələrin (map-api-backend) nümunəsinə uyğun açıq endpoint-lər

## Database

Paylaşılan `teslahubs` Postgres 18 bazası (host: 157.180.73.79:5432), yeni sxem: **`main-story`** (tire olduğu üçün SQL-də dırnaqlanmalıdır: `"main-story"`; DSN-də `search_path="main-story"` kimi istifadə olunur).

DSN nümunəsi: `postgres://<user>:<password>@127.0.0.1:5432/teslahubs?sslmode=disable&search_path="main-story"`

### Tək cədvəl: `main_story`

Bütün data (sifarişlər + şarj məntəqələri) `category` sütunu ilə ayrılan tək cədvəldə saxlanılır:

| sütun | tip | izah |
|---|---|---|
| `id` | `serial PRIMARY KEY` | |
| `category` | `text NOT NULL` | `order-magaza`, `order-xidmet`, `order-it-heller`, `order-sarj`, `station` |
| `name` | `text` | sifarişçi adı (`order-*` kateqoriyaları üçün, `station` üçün NULL) |
| `contact` | `text` | email/telefon (`order-*` üçün, `station` üçün NULL) |
| `message` | `text` | mesaj (`order-*` üçün, `station` üçün NULL) |
| `product_name` | `text` | hansı məhsul/xidmət adı (`order-*` üçün, nullable — ümumi əlaqə mesajlarında boş qala bilər) |
| `station_name` | `text` | stansiya adı (`station` üçün, `order-*` üçün NULL) |
| `lat` | `double precision` | stansiya en dairəsi (`station` üçün, `order-*` üçün NULL) |
| `lng` | `double precision` | stansiya uzunluq dairəsi (`station` üçün, `order-*` üçün NULL) |
| `station_address` | `text` | stansiya ünvan/təsvir sətri (`station` üçün, məs. "Sakinlər üçün — 60 kW") |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

`station` sətirləri ilkin miqrasiya zamanı, hazırda `ChargingMap.jsx`-də hardcoded olan 4 stansiyanın eyni məlumatları ilə seed edilir (Park Hill Residence-2, Mida 1 Hövsan, AC-Tofiq Bəhramov, M2-MİDA Yasamal).

## API Endpoint-ləri

### `POST /api/orders`

Request body:
```json
{
  "category": "order-magaza",
  "name": "Ad Soyad",
  "contact": "email@nümunə.az",
  "message": "Mesaj mətni",
  "productName": "Gemini Advanced"
}
```

`category` yalnız `order-magaza`, `order-xidmet`, `order-it-heller`, `order-sarj` dəyərlərindən biri ola bilər (ümumi `/elaqe` müraciəti üçün, hansı səhifədən gəldiyi bilinmirsə, default `order-elaqe` istifadə olunur). `productName` opsionaldır (ümumi əlaqə mesajlarında boş).

Cavab: `201 Created`, `{"id": 42}`.

### `GET /api/stations`

`category='station'` olan bütün sətirləri qaytarır:
```json
[
  {"id": 1, "stationName": "Park Hill Residence - 2", "stationAddress": "Sakinlər üçün — 60 kW", "lat": 40.38147, "lng": 49.89005},
  ...
]
```

## Frontend İnteqrasiyası (myteslahubs-web reposunda dəyişikliklər)

1. **Sifariş düymələri** — Mağaza/Xidmət/IT Həllər/Şarj Məntəqələri səhifələrindəki "Sifariş Ver" / "İndi Sifariş Ver" düymələri artıq sadə `/elaqe` yerinə query-parametrli linkə keçir: `/elaqe?category=order-magaza&product=Gemini%20Advanced`.
2. **`ContactForm` komponenti** — `useSearchParams` ilə `category`/`product` oxuyur, formada bunu istifadəçiyə göstərir (məs. "Gemini Advanced üçün sifariş"), submit-də `fetch('/api/orders', {method: 'POST', body: JSON.stringify({category, name, contact, message, productName: product})})` çağırır. Next.js-in öz backend-i olmadığı üçün bu, birbaşa Go backend-inin `/api/orders`-inə gedir (Caddy `myteslahubs.com/api/*`-i Go backend-ə yönləndirir, aşağı bax).
3. **`ChargingMap.jsx`** — hardcoded `STATIONS` massivi silinir, komponent mount olanda `fetch('/api/stations')` ilə real data çəkilir (client component olduğu üçün `useEffect`+`useState` ilə).

## Deploy

- Port: **8099** (host-dakı Go backend-lərin 8090-8098 aralığı tamamilə tutulduğu üçün növbəti boş port — 2026-09-14 tarixində `ss -ltn` ilə yoxlanılıb)
- Binary lokal qurulur (`GOOS=linux GOARCH=amd64 go build`), `scp`/`rsync` ilə serverə köçürülür (bu hostdakı digər Go backend-lərin nümunəsinə uyğun, CI/server-side build yoxdur)
- Sistemd servisi: `myteslahubs-backend.service`, dedicated aşağı-səlahiyyətli istifadəçi ilə (`--no-create-home --shell /usr/sbin/nologin`), `127.0.0.1:8099`-ə bağlanır (heç vaxt `0.0.0.0`-a deyil)
- Sirlər yalnız serverdəki `/opt/myteslahubs-backend/.env` faylında (mode 600)
- **Caddy** — mövcud `myteslahubs.com { reverse_proxy 127.0.0.1:3010 }` bloku path-split olunur:
  ```
  myteslahubs.com {
      handle /api/* {
          reverse_proxy 127.0.0.1:8099
      }
      handle {
          reverse_proxy 127.0.0.1:3010
      }
      encode gzip
      log { ... }
  }
  ```

## Uğur Meyarları

- `main-story` sxemi və `main_story` cədvəli `teslahubs` bazasında yaradılır, 4 stansiya seed edilir
- `POST /api/orders` və `GET /api/stations` lokal və canlıda düzgün işləyir
- Mağaza/Xidmət/IT Həllər/Şarj səhifələrindəki bütün "Sifariş Ver" düymələri kateqoriya+məhsul məlumatını `/elaqe`-ə ötürür
- Əlaqə formu submit edildikdə real DB sətri yaranır (aşağıdakı SQL ilə yoxlanıla bilər: `SELECT * FROM "main-story".main_story WHERE category LIKE 'order-%' ORDER BY created_at DESC LIMIT 1;`)
- Şarj Xəritəsi səhifəsi stansiyaları `/api/stations`-dan çəkir, əvvəlki hardcoded 4 stansiya ilə eyni nəticəni göstərir

## Əhatə Xaricində

- Admin panel (stansiya əlavə/redaktə/silmə üçün) — hələlik yalnız DB-dən oxuma, əlavələr birbaşa SQL ilə edilir
- Sifarişlərə baxmaq üçün admin görünüşü (bu backend-in əhatəsində yoxdur, gələcək iş)
- platform-identity-service ilə inteqrasiya (auth) — bu backend tam açıq/public qalır
