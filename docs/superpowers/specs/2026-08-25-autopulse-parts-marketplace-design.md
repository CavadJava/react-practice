# AutoPulse — Parts Marketplace (Excel Upload + DB + UI)

**Tarix:** 2026-08-25
**Status:** Təsdiqlənib, implementasiya planına keçilir
**Repo:** Frontend — `react-practice` (AutoPulse-un `/parts` bölməsi). Backend — `avtopulse-backend` (mövcud Go/chi/pgx server).

## Məqsəd

AutoPulse-a Tesla ehtiyat hissələri (parts) kataloqu bölməsi əlavə olunur. Mənbə data admin/satıcı tərəfindən yüklənən `.xlsx` fayldır (hər model üçün ayrıca sheet, embedded şəkillərlə). Backend faylı parse edib `seller_parts` cədvəlinə yazır, şəkilləri MinIO+S3-ə yükləyir. Frontend-də istifadəçi model tab-ları və satıcı checkbox filtri ilə kataloqu gəzir.

## Real Excel-in strukturu (təsdiqlənib)

Nümunə fayl parse edilib, struktur belədir:

- 5 sheet: `MODEL 3`, `MODEL Y `, `MODEL S`, `MODEL X`, `Cyber Truck` (sheet adları boşluqlu ola bilər — trim edilməlidir)
- Sütunlar: `A=NO.`, `B=IMAGE` (embedded şəkil, cell-də deyil, sheet-ə ayrıca `xdr:twoCellAnchor` ilə bağlanıb), `C=OEM`, `D=DESC.`, `E=YEAR`, `F=PRICE USD/PCS`
- Data 3-cü sətirdən başlayır (1-ci sətir başlıq, 2-ci sətir sütun adları)
- Sətir sayı: MODEL 3=533, MODEL Y=468, MODEL S=283, MODEL X=232, Cyber Truck=35 → **cəmi 1551 sətir**
- Şəkillər: 1431 unikal fayl, ~189MB, demək olar hər sətirdə bir şəkil var (bəzi sətirlərdə yoxdur)
- `PRICE` sütunu **sərbəst mətndir**, struktur deyil. Nümunələr:
  - `"Made in China＝$1.4"`
  - `"Made in China＝$23.5                original new= $35"`
  - `"Made in China = $60\nOriginal new = $115\nOriginal Used = $85"`
  - `"No stock now"`
- `OEM` bəzən `"/"` (yəni yoxdur) və ya slash-ayrılmış çoxlu kod ola bilər (`"1502066-00-D/1502087-99-D"`) — split edilmir, string kimi saxlanılır
- Bəzi sətirlərdə OEM/PRICE/IMAGE boş ola bilər (kiçik say, MODEL 3-də 18 OEM-siz, 1 qiymətsiz, 2 şəkilsiz sətir kimi) — bütün bu sahələr DB-də nullable olmalıdır

## Backend — `avtopulse-backend`

### Yeni modul: `internal/parts/`
Mövcud `internal/shop/` pattern-inə uyğun: `model.go`, `repository.go`, `handler.go`.

### Migration: `migrations/0013_parts.sql`

```sql
CREATE TABLE sellers (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE seller_parts (
  id BIGSERIAL PRIMARY KEY,
  seller_id BIGINT NOT NULL REFERENCES sellers(id),
  model TEXT NOT NULL CHECK (model IN ('model3','modely','models','modelx','cybertruck')),
  row_no INT,
  oem TEXT,
  description TEXT,
  year_range TEXT,
  price_raw TEXT,              -- excel-dəki xam mətn, həmişə saxlanılır
  price_made_in_china NUMERIC, -- regex ilə parse edilə bilərsə
  price_original_new NUMERIC,
  price_original_used NUMERIC,
  image_url TEXT,              -- MinIO URL
  image_url_s3 TEXT,           -- AWS S3 URL (dual storage)
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_seller_parts_model ON seller_parts(model);
CREATE INDEX idx_seller_parts_seller ON seller_parts(seller_id);
```

Qeyd: yeni schema, `public.schema_migrations` tracker-inə uyğun tətbiq olunmalıdır ([[autopulse-project]] memory-dəki migration gotcha-sına görə — manual `psql -f` istifadə olunarsa tracker sətri də əl ilə insert edilməlidir; standart yol rsync + servis restart-dır).

### Excel parse strategiyası (Go, `excelize` kitabxanası ilə)

1. Fayl yüklənəndə hər sheet üçün: sheet adını model key-ə map et (`"MODEL 3"` → `model3`, boşluqları trim et)
2. 3-cü sətirdən başlayaraq A-F sütunlarını oxu
3. Hər sətir üçün əlaqəli embedded şəkli tap (excelize-in `GetPictures(sheet, cell)` funksiyası) — B sütunundakı şəkli çıxar
4. Şəkli MinIO+S3-ə yüklə (`storage.dual.UploadDual`), path: `parts/{model}/{row_no}_{seller_id}.{ext}`
5. PRICE mətnini regex ilə parse et:
   - `Made in China\s*[＝=]\s*\$?([\d.]+)` → `price_made_in_china`
   - `[Oo]riginal\s*[Nn]ew\s*[＝=]\s*\$?([\d.]+)` → `price_original_new`
   - `[Oo]riginal\s*[Uu]sed\s*[＝=]\s*\$?([\d.]+)` → `price_original_used`
   - Uyğunluq tapılmasa, sahələr `NULL` qalır, `price_raw` yenə saxlanılır (məs. `"No stock now"`)
6. Sətri `seller_parts`-a insert et (upload edən authenticated seller-in ID-si ilə)

Böyük fayl ölçüsünə görə (195MB) upload sinxron deyil, background job kimi işləməlidir: endpoint faylı qəbul edib dərhal `202 Accepted` + job ID qaytarır, parse arxa planda gedir, `GET /api/admin/parts/upload/:jobId/status` progress göstərir.

### Endpoint-lər

- `POST /api/admin/parts/upload` (multipart, auth tələb olunur) → `{jobId}`
- `GET /api/admin/parts/upload/{jobId}/status` → `{status: pending|processing|done|failed, processed, total, error}`
- `GET /api/parts?model=&sellerIds=` → filtrlənmiş siyahı (pagination: `?page=&limit=`)
- `GET /api/parts/sellers` → satıcı siyahısı

## Frontend — `react-practice`, AutoPulse `/parts` bölməsi

### Səhifələr

**`/parts/upload`** (admin/shop panel, auth arxasında)
- Fayl seçimi (`.xlsx`), "Yüklə" düyməsi
- Upload sonrası progress bar (job status polling)
- Tamamlananda: "1551 məhsul yükləndi" tipli nəticə mesajı, xəta olan sətirlər (parse alınmayan) siyahısı

**`/parts`** (ictimai kataloq)
- Üstdə Model tab-ları: MODEL 3 / MODEL Y / MODEL S / MODEL X / CYBER TRUCK
- Solda `SellerFilterPanel` — checkbox siyahısı (server-dən `GET /api/parts/sellers`)
- Sağda `PartsGrid` — hər `PartCard`: şəkil, OEM, təsvir, il, qiymət(lər) (`price_made_in_china`/`price_original_new`/`price_original_used` mövcud olanlar göstərilir, heç biri yoxdursa `price_raw` göstərilir), seçim checkbox-ı
- `SelectionBar` — seçilmiş məhsul sayı (sticky), bu mərhələdə funksional bulk-action yoxdur
- Pagination (1551 sətir bir səhifədə göstərilməyəcək)

### Komponentlər
- `ModelTabs`, `SellerFilterPanel`, `PartCard`, `PartsGrid`, `SelectionBar`, `PartsUploadForm`, `UploadProgress`

### `src/api/parts.ts`
Real fetch (mock deyil): `getParts(filters, page)`, `getSellers()`, `uploadPartsExcel(file)`, `getUploadStatus(jobId)`.

## Əhatə xaricində
- Bulk-seçimin funksional icrası (export/sifariş) — sadəcə UI state
- Excel sütun sırası dəyişəndə çevik mapping (bu mərhələdə sabit A-F sıra qəbul edilir)
- OEM/PRICE mətninin tam strukturlaşdırılmış parse edilməsi hər ssenari üçün (regex uyğun gəlməyən sətirlər `price_raw`-da qalır, əl ilə düzəliş sonraya saxlanılır)
- Real ödəniş/sifariş axını
