# AutoPulse Parts — Upload Metadata + Tarixçə

**Tarix:** 2026-08-26
**Status:** Təsdiqlənib, implementasiya planına keçilir
**Repo:** `me-github/autopulse` (backend `avtopulse-backend/` alt-qovluğu daxil) — bax [[autopulse-project]] memory

## Məqsəd

Parts Excel upload zamanı (`/magazam/hisseler-yukle`, bax [[autopulse-parts-marketplace-project]]) hər yükləmə haqqında metadata saxlanılsın: şirkət adı, fayl haqqında qeyd, versiya, fayl ölçüsü (MB), faylın öz adı. Bu, satıcının hər yükləmə barədə tarixçə görməsinə imkan verir.

## Sahələrin mənbəyi (təsdiqlənib)

- **Şirkət adı** — client-dən götürülmür, backend `shop.title`-dan (avtorizasiya olunmuş mağazanın öz profilindən) avtomatik doldurur
- **Qeyd/məlumat** — satıcının özü daxil etdiyi sərbəst mətn (istəyə bağlı, boş buraxıla bilər)
- **Versiya** — satıcının özü yazdığı sərbəst mətn (məs. "v1", "2026-08 siyahı"; istəyə bağlı)
- **Fayl ölçüsü (MB)** — server tərəfdən `multipart.FileHeader.Size`-dan hesablanır (client-ə güvənilmir)
- **Faylın öz adı** — server tərəfdən `multipart.FileHeader.Filename`-dan alınır (client-ə güvənilmir)

## Görünüş yeri (təsdiqlənib)

Yalnız satıcı panelində (`/magazam/hisseler-yukle`-də "Yükləmə tarixçəsi" cədvəli). İctimai kataloq (`/hisseler`) səhifəsinə toxunulmur.

## Backend

### Migration: `avto444.seller_parts_uploads`

```sql
CREATE TABLE avto444.seller_parts_uploads (
  id                BIGSERIAL PRIMARY KEY,
  shop_id           BIGINT NOT NULL REFERENCES avto444.shop(id),
  seller_id         BIGINT REFERENCES avto444.sellers(id),
  file_name         TEXT NOT NULL,
  file_size_bytes   BIGINT NOT NULL,
  version_label     TEXT,
  note              TEXT,
  status            TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','done','failed')),
  total_rows        INT NOT NULL DEFAULT 0,
  processed_rows    INT NOT NULL DEFAULT 0,
  error             TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_seller_parts_uploads_shop ON avto444.seller_parts_uploads(shop_id);
```

`seller_id` nullable-dır, çünki upload sətri `JobRunner.process`-in seller-i `GetOrCreateSeller`-lə tapmasından ƏVVƏL yaradılır (upload başlar-başlamaz dərhal görünsün deyə); seller resolve olunan kimi bu sütun update olunur.

### `POST /api/parts/upload` genişlənməsi

Mövcud handler-ə (`internal/parts/handler.go`) əlavələr:
1. `req.FormValue("versionLabel")` və `req.FormValue("note")` oxunur (hər ikisi istəyə bağlı, boş ola bilər)
2. `fh.Filename` və `fh.Size` (`multipart.FileHeader`-dan, artıq mövcud `req.FormFile("file")` çağırışının ikinci qaytarım dəyəri) çıxarılır
3. `shopRepo.GetShopByID(shopID)`-dan `shop.Title` alınır (mövcud `shop.Repository` interfeysi vasitəsilə — `internal/parts` bunun üçün `internal/shop`-a asılılıq almaq əvəzinə, `main.go`-dan bir `func(shopID int64) (string, error)` callback qəbul edəcək, `AuthFunc` pattern-inə bənzər)
4. Bir `UploadRecord` sətri (`status=pending`) DB-yə insert olunur, `uploadRecordID` alınır
5. `JobRunner.StartUpload`-a `uploadRecordID` ötürülür ki, proses gedişində (`Processed`/`Total`/`Status`/`Error`) bu sətri də update etsin (mövcud in-memory `Job` update-lərinə paralel bir DB update)

### Yeni endpoint: `GET /api/parts/uploads`

Auth tələb edir, cavab olaraq bu mağazanın (`shopID`-dən tapılan) bütün `seller_parts_uploads` sətirlərini tarixə görə (ən yenisi əvvəl) qaytarır.

## Frontend

### `PartsUploadPage.tsx` genişlənməsi

- Mövcud fayl-seçmə formuna 2 yeni (istəyə bağlı) sahə: "Versiya" (mətn input), "Qeyd/məlumat" (textarea)
- Upload çağırışına (`uploadPartsExcel`) bu iki sahə əlavə arqument kimi ötürülür
- Səhifənin altında yeni komponent: `UploadHistoryTable` — `GET /api/parts/uploads`-dan gələn sətirləri göstərir: Şirkət, Tarix, Fayl adı, Ölçü (MB), Versiya, Qeyd, Status, N/Total sətir
- Upload tamamlanandan sonra (job `done`/`failed` statusuna keçəndə) tarixçə cədvəli avtomatik yenilənir (yenidən `GET /api/parts/uploads` çağırılır)

## Data modeli (frontend, `src/api/parts.ts`-ə əlavələr)

```ts
export interface UploadRecord {
  id: number;
  shopTitle: string;
  fileName: string;
  fileSizeBytes: number;
  versionLabel?: string;
  note?: string;
  status: UploadJobStatus;
  totalRows: number;
  processedRows: number;
  error?: string;
  createdAt: string;
}
```

## Əhatə xaricində

- İctimai kataloqda (`/hisseler`) upload-mənbəyinin göstərilməsi
- Versiya/qeyd sahələrinin struktur validasiyası (tam sərbəst mətn, format tələbi yoxdur)
- Köhnə yükləmələrin silinməsi/təmizlənməsi UI-si (tarixçə hazırda yalnız oxunur, silinmir)
