# AutoPulse Parts Upload Metadata + History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Record metadata for every Parts Excel upload (shop title, file name, file size, version label, note, processing status) and let the shop owner see their own upload history on `/magazam/hisseler-yukle`.

**Architecture:** A new `avto444.seller_parts_uploads` table tracks one row per upload attempt, created the moment the upload starts (status `pending`) and updated as the background job progresses — mirroring the existing in-memory `Job` struct but persisted. The existing `POST /api/parts/upload` handler and `JobRunner.process` gain a DB-backed sibling to their in-memory tracking; a new `GET /api/parts/uploads` endpoint lists a shop's own history. Frontend adds two optional form fields and a history table to the existing upload page.

**Tech Stack:** Go, chi router, pgx/pgxpool (backend — `avtopulse-backend/`); React, TypeScript, CSS Modules, vitest (frontend — repo root `src/`). Both live in the same `me-github/autopulse` git repo.

## Global Constraints

- Company name (`shopTitle`) is NEVER accepted from the client — always derived server-side from the authenticated shop's own `shop.Title` (via `shop.Repository.GetShopByID`), matching the existing pattern where `sellerName` is derived from `shopID`, not trusted from the request.
- File name and file size are NEVER accepted from the client as separate fields — always read from the `multipart.FileHeader` (`fh.Filename`, `fh.Size`) that the upload handler already has access to.
- `versionLabel` and `note` are free-text, optional (empty string is valid, not rejected).
- The history endpoint (`GET /api/parts/uploads`) requires the same authentication as `POST /api/parts/upload` and returns only the requesting shop's own uploads — never another shop's.
- New table lives in the `avto444` schema, matching every existing table (see `migrations/0001_init_schema.sql`).
- Frontend: `credentials: 'include'` on every fetch, CSS variables from `src/styles/globals.css` (`--bg-secondary`, `--border`, `--text-primary`, `--text-secondary`, `--text-tertiary`, `--radius`, `--space-*`, `--font-sans`) — no new colors invented.
- Public catalog (`/hisseler`) and its API (`GET /api/parts`) are NOT touched by this plan — upload metadata is visible only via the new history endpoint/table.

---

### Task 1: Migration — `seller_parts_uploads` table

**Files:**
- Create: `avtopulse-backend/migrations/0015_seller_parts_uploads.sql`

**Interfaces:**
- Produces: table `avto444.seller_parts_uploads(id, shop_id, seller_id, file_name, file_size_bytes, version_label, note, status, total_rows, processed_rows, error, created_at)`, used by Task 2 (repository).

- [ ] **Step 1: Write the migration file**

```sql
-- avtopulse-backend/migrations/0015_seller_parts_uploads.sql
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

- [ ] **Step 2: Verify the repo still builds**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go build ./...`

Expected: exits 0 (no Go code references this table yet — this is a sanity check only).

- [ ] **Step 3: Commit**

```bash
cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend
git add migrations/0015_seller_parts_uploads.sql
git commit -m "feat(parts): add seller_parts_uploads table for upload metadata/history"
```

---

### Task 2: Repository — upload record CRUD

**Files:**
- Modify: `avtopulse-backend/internal/parts/model.go`
- Modify: `avtopulse-backend/internal/parts/repository.go`
- Test: `avtopulse-backend/internal/parts/repository_pg_test.go`

**Interfaces:**
- Consumes: `avto444.seller_parts_uploads` table (Task 1).
- Produces (added to the existing `parts` package):
  ```go
  type UploadRecord struct {
      ID             int64   `json:"id"`
      ShopID         int64   `json:"shopId"`
      ShopTitle      string  `json:"shopTitle"`
      SellerID       *int64  `json:"sellerId,omitempty"`
      FileName       string  `json:"fileName"`
      FileSizeBytes  int64   `json:"fileSizeBytes"`
      VersionLabel   *string `json:"versionLabel,omitempty"`
      Note           *string `json:"note,omitempty"`
      Status         string  `json:"status"`
      TotalRows      int     `json:"totalRows"`
      ProcessedRows  int     `json:"processedRows"`
      Error          *string `json:"error,omitempty"`
      CreatedAt      time.Time `json:"createdAt"`
  }

  type NewUploadRecord struct {
      ShopID        int64
      FileName      string
      FileSizeBytes int64
      VersionLabel  *string
      Note          *string
  }
  ```
  Added to the `Repository` interface:
  ```go
  CreateUploadRecord(ctx context.Context, input NewUploadRecord) (int64, error)
  UpdateUploadRecordProgress(ctx context.Context, id int64, sellerID *int64, status string, totalRows, processedRows int, uploadErr *string) error
  ListUploadsForShop(ctx context.Context, shopID int64) ([]UploadRecord, error)
  ```
  Consumed by Task 3 (job runner) and Task 4 (handler).

- [ ] **Step 1: Add the types to `model.go`**

Add these to the existing `avtopulse-backend/internal/parts/model.go` (append, don't remove anything existing):

```go
type UploadRecord struct {
	ID            int64     `json:"id"`
	ShopID        int64     `json:"shopId"`
	ShopTitle     string    `json:"shopTitle"`
	SellerID      *int64    `json:"sellerId,omitempty"`
	FileName      string    `json:"fileName"`
	FileSizeBytes int64     `json:"fileSizeBytes"`
	VersionLabel  *string   `json:"versionLabel,omitempty"`
	Note          *string   `json:"note,omitempty"`
	Status        string    `json:"status"`
	TotalRows     int       `json:"totalRows"`
	ProcessedRows int       `json:"processedRows"`
	Error         *string   `json:"error,omitempty"`
	CreatedAt     time.Time `json:"createdAt"`
}

type NewUploadRecord struct {
	ShopID        int64
	FileName      string
	FileSizeBytes int64
	VersionLabel  *string
	Note          *string
}
```

Add `"time"` to the file's import block if not already present.

- [ ] **Step 2: Extend the `Repository` interface and write the failing test**

```go
// avtopulse-backend/internal/parts/repository_pg_test.go
// Append this test function to the existing file (do not remove
// TestRepository_InsertAndListParts).

func TestRepository_UploadRecordLifecycle(t *testing.T) {
	dsn := os.Getenv("AVTOPULSE_TEST_DSN")
	if dsn == "" {
		t.Skip("AVTOPULSE_TEST_DSN not set, skipping integration test")
	}

	ctx := context.Background()
	pool, err := db.Connect(ctx, dsn)
	if err != nil {
		t.Fatalf("Connect failed: %v", err)
	}
	defer pool.Close()

	if err := db.RunMigrations(ctx, pool, "../../migrations"); err != nil {
		t.Fatalf("RunMigrations failed: %v", err)
	}

	// A real shop row is required (FK). Reuse or create one named for this test.
	var shopID int64
	err = pool.QueryRow(ctx, `
		INSERT INTO avto444.shop (name, customer_id, title, password_hash)
		VALUES ('test-upload-record-shop', 1, 'Test Upload Shop', 'irrelevant-hash')
		ON CONFLICT (name) DO UPDATE SET name = EXCLUDED.name
		RETURNING id
	`).Scan(&shopID)
	if err != nil {
		t.Fatalf("inserting test shop failed: %v", err)
	}
	defer pool.Exec(ctx, `DELETE FROM avto444.seller_parts_uploads WHERE shop_id = $1`, shopID)
	defer pool.Exec(ctx, `DELETE FROM avto444.shop WHERE id = $1`, shopID)

	repo := NewRepository(pool)

	versionLabel := "v1"
	note := "test note"
	uploadID, err := repo.CreateUploadRecord(ctx, NewUploadRecord{
		ShopID:        shopID,
		FileName:      "parts.xlsx",
		FileSizeBytes: 12345,
		VersionLabel:  &versionLabel,
		Note:          &note,
	})
	if err != nil {
		t.Fatalf("CreateUploadRecord failed: %v", err)
	}

	records, err := repo.ListUploadsForShop(ctx, shopID)
	if err != nil {
		t.Fatalf("ListUploadsForShop failed: %v", err)
	}
	if len(records) != 1 {
		t.Fatalf("expected 1 upload record, got %d", len(records))
	}
	if records[0].Status != "pending" {
		t.Fatalf("expected initial status 'pending', got %q", records[0].Status)
	}
	if records[0].ShopTitle != "Test Upload Shop" {
		t.Fatalf("expected shop title joined from shop table, got %q", records[0].ShopTitle)
	}
	if records[0].FileName != "parts.xlsx" {
		t.Fatalf("expected file name 'parts.xlsx', got %q", records[0].FileName)
	}
	if records[0].VersionLabel == nil || *records[0].VersionLabel != "v1" {
		t.Fatalf("expected version label 'v1', got %v", records[0].VersionLabel)
	}

	seller, err := repo.GetOrCreateSeller(ctx, "test-upload-record-seller")
	if err != nil {
		t.Fatalf("GetOrCreateSeller failed: %v", err)
	}
	defer pool.Exec(ctx, `DELETE FROM avto444.sellers WHERE id = $1`, seller.ID)

	uploadErr := "something went wrong"
	err = repo.UpdateUploadRecordProgress(ctx, uploadID, &seller.ID, "failed", 100, 42, &uploadErr)
	if err != nil {
		t.Fatalf("UpdateUploadRecordProgress failed: %v", err)
	}

	records, err = repo.ListUploadsForShop(ctx, shopID)
	if err != nil {
		t.Fatalf("second ListUploadsForShop failed: %v", err)
	}
	if len(records) != 1 {
		t.Fatalf("expected still 1 upload record, got %d", len(records))
	}
	if records[0].Status != "failed" {
		t.Fatalf("expected updated status 'failed', got %q", records[0].Status)
	}
	if records[0].TotalRows != 100 || records[0].ProcessedRows != 42 {
		t.Fatalf("expected total=100 processed=42, got total=%d processed=%d", records[0].TotalRows, records[0].ProcessedRows)
	}
	if records[0].Error == nil || *records[0].Error != uploadErr {
		t.Fatalf("expected error message %q, got %v", uploadErr, records[0].Error)
	}
	if records[0].SellerID == nil || *records[0].SellerID != seller.ID {
		t.Fatalf("expected seller id %d, got %v", seller.ID, records[0].SellerID)
	}
}
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && AVTOPULSE_TEST_DSN="<dsn — see my-servers/avtopulse/credentials.md for the DSN format>" go test ./internal/parts/... -run TestRepository_UploadRecordLifecycle -v`

Expected: FAIL (compile error — `CreateUploadRecord`/`UpdateUploadRecordProgress`/`ListUploadsForShop` not defined on `Repository`).

- [ ] **Step 4: Add the methods to the `Repository` interface and implement them**

In `avtopulse-backend/internal/parts/repository.go`, add to the `Repository` interface:

```go
	CreateUploadRecord(ctx context.Context, input NewUploadRecord) (int64, error)
	UpdateUploadRecordProgress(ctx context.Context, id int64, sellerID *int64, status string, totalRows, processedRows int, uploadErr *string) error
	ListUploadsForShop(ctx context.Context, shopID int64) ([]UploadRecord, error)
```

And implement on `*pgRepository`:

```go
func (r *pgRepository) CreateUploadRecord(ctx context.Context, input NewUploadRecord) (int64, error) {
	var id int64
	err := r.pool.QueryRow(ctx, `
		INSERT INTO avto444.seller_parts_uploads
			(shop_id, file_name, file_size_bytes, version_label, note)
		VALUES ($1, $2, $3, $4, $5)
		RETURNING id
	`, input.ShopID, input.FileName, input.FileSizeBytes, input.VersionLabel, input.Note).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("parts: creating upload record: %w", err)
	}
	return id, nil
}

func (r *pgRepository) UpdateUploadRecordProgress(ctx context.Context, id int64, sellerID *int64, status string, totalRows, processedRows int, uploadErr *string) error {
	_, err := r.pool.Exec(ctx, `
		UPDATE avto444.seller_parts_uploads
		SET seller_id = COALESCE($2, seller_id), status = $3, total_rows = $4, processed_rows = $5, error = $6
		WHERE id = $1
	`, id, sellerID, status, totalRows, processedRows, uploadErr)
	if err != nil {
		return fmt.Errorf("parts: updating upload record: %w", err)
	}
	return nil
}

func (r *pgRepository) ListUploadsForShop(ctx context.Context, shopID int64) ([]UploadRecord, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT u.id, u.shop_id, s.title, u.seller_id, u.file_name, u.file_size_bytes,
		       u.version_label, u.note, u.status, u.total_rows, u.processed_rows, u.error, u.created_at
		FROM avto444.seller_parts_uploads u
		JOIN avto444.shop s ON s.id = u.shop_id
		WHERE u.shop_id = $1
		ORDER BY u.created_at DESC
	`, shopID)
	if err != nil {
		return nil, fmt.Errorf("parts: listing uploads: %w", err)
	}
	defer rows.Close()

	var results []UploadRecord
	for rows.Next() {
		var rec UploadRecord
		if err := rows.Scan(&rec.ID, &rec.ShopID, &rec.ShopTitle, &rec.SellerID, &rec.FileName,
			&rec.FileSizeBytes, &rec.VersionLabel, &rec.Note, &rec.Status, &rec.TotalRows,
			&rec.ProcessedRows, &rec.Error, &rec.CreatedAt); err != nil {
			return nil, fmt.Errorf("parts: scanning upload record: %w", err)
		}
		results = append(results, rec)
	}
	return results, rows.Err()
}
```

Add `"fmt"` to the file's import block if not already present (it already is, per the existing `InsertParts` implementation).

- [ ] **Step 5: Run the test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && AVTOPULSE_TEST_DSN="<dsn>" go test ./internal/parts/... -run TestRepository_UploadRecordLifecycle -v`

Expected: PASS. If `AVTOPULSE_TEST_DSN` cannot be obtained in this environment, note SKIP in the task result rather than treating it as a pass.

- [ ] **Step 6: Also run the fake-repo-based tests to make sure the interface extension didn't break anything**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go build ./... && go vet ./internal/parts/...`

Expected: build fails here — `fakePartsRepo` (in `uploadjob_test.go`) and `fakeHandlerRepo` (in `handler_test.go`) don't implement the 3 new interface methods yet. This is EXPECTED at this point; Task 3 and Task 4 will each update their respective fake repo. Confirm the failure is specifically about these two fakes missing methods (not some other error) before moving on.

- [ ] **Step 7: Commit**

```bash
git add internal/parts/model.go internal/parts/repository.go internal/parts/repository_pg_test.go
git commit -m "feat(parts): add upload-record repository methods (create/update/list)"
```

---

### Task 3: Wire upload-record tracking into `JobRunner`

**Files:**
- Modify: `avtopulse-backend/internal/parts/uploadjob.go`
- Modify: `avtopulse-backend/internal/parts/uploadjob_test.go`

**Interfaces:**
- Consumes: `Repository.CreateUploadRecord`/`UpdateUploadRecordProgress` (Task 2).
- Produces: `JobRunner.StartUpload` signature changes to also accept upload metadata and return the created `uploadRecordID` alongside the existing `jobID`:
  ```go
  func (jr *JobRunner) StartUpload(ctx context.Context, shopID int64, sellerName string, fileName string, fileSizeBytes int64, versionLabel, note *string, fileBytes []byte) (jobID string, uploadRecordID int64, err error)
  ```
  This is a breaking signature change from the current `StartUpload(ctx, sellerName, fileBytes) string` — Task 4 (handler) is updated in the same PR sequence to match. Consumed by Task 4.

- [ ] **Step 1: Update the fake repo in `uploadjob_test.go` to implement the 3 new interface methods**

In `avtopulse-backend/internal/parts/uploadjob_test.go`, find `fakePartsRepo` and add:

```go
func (f *fakePartsRepo) CreateUploadRecord(ctx context.Context, input NewUploadRecord) (int64, error) {
	f.nextUploadID++
	f.uploadRecords = append(f.uploadRecords, UploadRecord{
		ID:            f.nextUploadID,
		ShopID:        input.ShopID,
		ShopTitle:     "Test Shop",
		FileName:      input.FileName,
		FileSizeBytes: input.FileSizeBytes,
		VersionLabel:  input.VersionLabel,
		Note:          input.Note,
		Status:        "pending",
	})
	return f.nextUploadID, nil
}

func (f *fakePartsRepo) UpdateUploadRecordProgress(ctx context.Context, id int64, sellerID *int64, status string, totalRows, processedRows int, uploadErr *string) error {
	for i := range f.uploadRecords {
		if f.uploadRecords[i].ID == id {
			if sellerID != nil {
				f.uploadRecords[i].SellerID = sellerID
			}
			f.uploadRecords[i].Status = status
			f.uploadRecords[i].TotalRows = totalRows
			f.uploadRecords[i].ProcessedRows = processedRows
			f.uploadRecords[i].Error = uploadErr
			return nil
		}
	}
	return fmt.Errorf("upload record %d not found", id)
}

func (f *fakePartsRepo) ListUploadsForShop(ctx context.Context, shopID int64) ([]UploadRecord, error) {
	var results []UploadRecord
	for _, r := range f.uploadRecords {
		if r.ShopID == shopID {
			results = append(results, r)
		}
	}
	return results, nil
}
```

Add `uploadRecords []UploadRecord` and `nextUploadID int64` fields to the `fakePartsRepo` struct definition, and add `"fmt"` to the file's imports if not already present.

- [ ] **Step 2: Write the failing test for the new `StartUpload` signature**

Update the existing `TestJobRunner_StartUploadProcessesAndCompletes` test (and the other `StartUpload` call sites in this file — `TestJobRunner_ReuploadSameSellerDoesNotDuplicateParts`, `TestJobRunner_InvalidWorkbookSurfacesFailureThroughGetJob`) to use the new signature. Replace every call of the shape:

```go
jobID := jr.StartUpload(context.Background(), "test-seller", fileBytes)
```

with:

```go
jobID, uploadRecordID, err := jr.StartUpload(context.Background(), 1, "test-seller", "parts.xlsx", int64(len(fileBytes)), nil, nil, fileBytes)
if err != nil {
	t.Fatalf("StartUpload failed: %v", err)
}
if uploadRecordID == 0 {
	t.Fatal("expected non-zero uploadRecordID")
}
```

(Adjust each call site's exact variable names/usage to fit that test's existing flow — the key change everywhere is the signature: `shopID int64` and `fileName string, fileSizeBytes int64, versionLabel, note *string` are new parameters, and the return is now `(string, int64, error)` instead of `string`.)

Also add one new assertion to `TestJobRunner_StartUploadProcessesAndCompletes` confirming the upload record was created and updated:

```go
	uploadRecords, err := repo.ListUploadsForShop(context.Background(), 1)
	if err != nil {
		t.Fatalf("ListUploadsForShop failed: %v", err)
	}
	if len(uploadRecords) != 1 {
		t.Fatalf("expected 1 upload record, got %d", len(uploadRecords))
	}
	if uploadRecords[0].Status != "done" {
		t.Fatalf("expected upload record status 'done', got %q", uploadRecords[0].Status)
	}
	if uploadRecords[0].FileName != "parts.xlsx" {
		t.Fatalf("expected file name 'parts.xlsx', got %q", uploadRecords[0].FileName)
	}
```

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -run TestJobRunner -v`

Expected: FAIL (compile error — `StartUpload` signature mismatch).

- [ ] **Step 4: Update `StartUpload` and `process` in `uploadjob.go`**

Replace the existing `StartUpload` method:

```go
// StartUpload creates a persistent upload record, kicks off parsing and DB
// insertion in a background goroutine, and returns immediately with a job
// ID (for in-memory status polling) and the upload record ID (for history
// lookups) so the caller can report both to the client.
func (jr *JobRunner) StartUpload(ctx context.Context, shopID int64, sellerName string, fileName string, fileSizeBytes int64, versionLabel, note *string, fileBytes []byte) (string, int64, error) {
	uploadRecordID, err := jr.repo.CreateUploadRecord(ctx, NewUploadRecord{
		ShopID:        shopID,
		FileName:      fileName,
		FileSizeBytes: fileSizeBytes,
		VersionLabel:  versionLabel,
		Note:          note,
	})
	if err != nil {
		return "", 0, fmt.Errorf("parts: creating upload record: %w", err)
	}

	jobID := uuid.NewString()
	job := &Job{ID: jobID, Status: JobPending, CreatedAt: time.Now()}

	jr.mu.Lock()
	jr.evictOldJobsLocked()
	jr.jobs[jobID] = job
	jr.mu.Unlock()

	go jr.process(context.Background(), job, uploadRecordID, sellerName, fileBytes)

	return jobID, uploadRecordID, nil
}
```

Update the `process` method's signature to accept `uploadRecordID int64` as a parameter, and add DB progress updates alongside the existing in-memory `Job` updates. The full updated method:

```go
func (jr *JobRunner) process(ctx context.Context, job *Job, uploadRecordID int64, sellerName string, fileBytes []byte) {
	jr.setStatus(job, JobProcessing)
	jr.repo.UpdateUploadRecordProgress(ctx, uploadRecordID, nil, "processing", 0, 0, nil)

	rows, err := ParseWorkbook(bytes.NewReader(fileBytes))
	if err != nil {
		jr.setError(job, fmt.Errorf("parsing workbook: %w", err))
		errMsg := job.Error
		jr.repo.UpdateUploadRecordProgress(ctx, uploadRecordID, nil, "failed", 0, 0, &errMsg)
		return
	}

	jr.mu.Lock()
	job.Total = len(rows)
	jr.mu.Unlock()

	seller, err := jr.repo.GetOrCreateSeller(ctx, sellerName)
	if err != nil {
		jr.setError(job, fmt.Errorf("resolving seller: %w", err))
		errMsg := job.Error
		jr.repo.UpdateUploadRecordProgress(ctx, uploadRecordID, nil, "failed", len(rows), 0, &errMsg)
		return
	}

	if err := jr.repo.DeleteSellerParts(ctx, seller.ID); err != nil {
		jr.setError(job, fmt.Errorf("clearing existing seller parts: %w", err))
		errMsg := job.Error
		jr.repo.UpdateUploadRecordProgress(ctx, uploadRecordID, &seller.ID, "failed", len(rows), 0, &errMsg)
		return
	}

	const batchSize = 50
	var batch []NewPart

	flush := func() error {
		if len(batch) == 0 {
			return nil
		}
		if err := jr.repo.InsertParts(ctx, batch); err != nil {
			return err
		}
		jr.mu.Lock()
		job.Processed += len(batch)
		processedSoFar := job.Processed
		jr.mu.Unlock()
		jr.repo.UpdateUploadRecordProgress(ctx, uploadRecordID, &seller.ID, "processing", len(rows), processedSoFar, nil)
		batch = batch[:0]
		return nil
	}

	for i, row := range rows {
		newPart := NewPart{
			SellerID:          seller.ID,
			Model:             row.Model,
			RowNo:             row.RowNo,
			OEM:               row.OEM,
			Description:       row.Description,
			YearRange:         row.YearRange,
			PriceRaw:          row.PriceRaw,
			PriceMadeInChina:  row.Prices.MadeInChina,
			PriceOriginalNew:  row.Prices.OriginalNew,
			PriceOriginalUsed: row.Prices.OriginalUsed,
		}

		if len(row.ImageBytes) > 0 {
			objectPath := fmt.Sprintf("parts/%s/%d_%s%s", row.Model, seller.ID, uuid.NewString(), row.ImageExt)
			minioURL, s3URL, err := jr.storage.UploadDual(ctx, objectPath, bytes.NewReader(row.ImageBytes), int64(len(row.ImageBytes)), contentTypeForExt(row.ImageExt))
			if err == nil {
				newPart.ImageURL = &minioURL
				newPart.ImageURLS3 = &s3URL
			}
		}

		batch = append(batch, newPart)

		if len(batch) >= batchSize || i == len(rows)-1 {
			if err := flush(); err != nil {
				jr.setError(job, fmt.Errorf("inserting parts batch: %w", err))
				errMsg := job.Error
				jr.repo.UpdateUploadRecordProgress(ctx, uploadRecordID, &seller.ID, "failed", len(rows), job.Processed, &errMsg)
				return
			}
		}
	}

	jr.setStatus(job, JobDone)
	jr.repo.UpdateUploadRecordProgress(ctx, uploadRecordID, &seller.ID, "done", len(rows), job.Processed, nil)
}
```

Note: `job.Error` is a `string`, not `*string` — the existing `Job` struct field is `Error string`. Each `errMsg := job.Error` line above takes its address for the repo call's `*string` parameter; this matches the existing field type, no change to `Job` needed.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go build ./... && go test ./internal/parts/... -run TestJobRunner -v`

Expected: PASS, all `TestJobRunner_*` tests green (build will still fail overall at this point because `handler.go`/`handler_test.go` haven't been updated for the new `StartUpload` signature yet — that's Task 4; confirm the `TestJobRunner_*` tests specifically pass via `-run TestJobRunner`, not a full `go build`).

- [ ] **Step 6: Commit**

```bash
git add internal/parts/uploadjob.go internal/parts/uploadjob_test.go
git commit -m "feat(parts): track upload records through JobRunner.process"
```

---

### Task 4: HTTP handler — upload metadata fields + history endpoint

**Files:**
- Modify: `avtopulse-backend/internal/parts/handler.go`
- Modify: `avtopulse-backend/internal/parts/handler_test.go`
- Modify: `avtopulse-backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `JobRunner.StartUpload`'s new signature (Task 3), `Repository.ListUploadsForShop` (Task 2), `shop.Repository.GetShopByID` (existing, for deriving `shop.Title` — see Step 4 below for how this is wired without an import cycle).
- Produces: `NewHandler` signature changes to also accept a `shopTitleFunc` callback:
  ```go
  type ShopTitleFunc func(shopID int64) (string, error)
  func NewHandler(repo Repository, jobRunner *JobRunner, authFunc AuthFunc, shopTitleFunc ShopTitleFunc) http.Handler
  ```
  New route `GET /uploads` (mounted at `/api/parts/uploads`).

- [ ] **Step 1: Update the fake repo in `handler_test.go` to implement the 3 new interface methods**

Same shape as Task 3 Step 1, but on `fakeHandlerRepo` in `avtopulse-backend/internal/parts/handler_test.go`:

```go
func (f *fakeHandlerRepo) CreateUploadRecord(ctx context.Context, input NewUploadRecord) (int64, error) {
	f.nextUploadID++
	f.uploadRecords = append(f.uploadRecords, UploadRecord{
		ID: f.nextUploadID, ShopID: input.ShopID, ShopTitle: "Test Shop",
		FileName: input.FileName, FileSizeBytes: input.FileSizeBytes,
		VersionLabel: input.VersionLabel, Note: input.Note, Status: "pending",
	})
	return f.nextUploadID, nil
}

func (f *fakeHandlerRepo) UpdateUploadRecordProgress(ctx context.Context, id int64, sellerID *int64, status string, totalRows, processedRows int, uploadErr *string) error {
	for i := range f.uploadRecords {
		if f.uploadRecords[i].ID == id {
			f.uploadRecords[i].Status = status
			f.uploadRecords[i].TotalRows = totalRows
			f.uploadRecords[i].ProcessedRows = processedRows
			return nil
		}
	}
	return nil
}

func (f *fakeHandlerRepo) ListUploadsForShop(ctx context.Context, shopID int64) ([]UploadRecord, error) {
	var results []UploadRecord
	for _, r := range f.uploadRecords {
		if r.ShopID == shopID {
			results = append(results, r)
		}
	}
	return results, nil
}
```

Add `uploadRecords []UploadRecord` and `nextUploadID int64` fields to `fakeHandlerRepo`.

- [ ] **Step 2: Write the failing tests**

Update every existing `NewHandler(repo, jobRunner, authFunc)` call site in `handler_test.go` to pass a 4th argument, e.g.:

```go
alwaysTestShop := func(shopID int64) (string, error) { return "Test Shop", nil }
```

...and pass `alwaysTestShop` as the new last argument everywhere `NewHandler` is currently called.

Add these new test functions:

```go
func TestHandler_Upload_PassesMetadataAndCreatesRecord(t *testing.T) {
	repo := &fakeHandlerRepo{}
	h := NewHandler(repo, NewJobRunner(repo, &fakeStorageClient{}), alwaysAuthorized, alwaysTestShop)

	var buf bytes.Buffer
	writer := multipart.NewWriter(&buf)
	fileWriter, _ := writer.CreateFormFile("file", "my-parts.xlsx")
	fileWriter.Write([]byte("dummy xlsx bytes"))
	writer.WriteField("versionLabel", "v2")
	writer.WriteField("note", "August pricing")
	writer.Close()

	req := httptest.NewRequest(http.MethodPost, "/upload", &buf)
	req.Header.Set("Content-Type", writer.FormDataContentType())
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusAccepted {
		t.Fatalf("expected 202, got %d: %s", rec.Code, rec.Body.String())
	}

	if len(repo.uploadRecords) != 1 {
		t.Fatalf("expected 1 upload record created, got %d", len(repo.uploadRecords))
	}
	if repo.uploadRecords[0].FileName != "my-parts.xlsx" {
		t.Fatalf("expected file name 'my-parts.xlsx' from multipart header, got %q", repo.uploadRecords[0].FileName)
	}
	if repo.uploadRecords[0].VersionLabel == nil || *repo.uploadRecords[0].VersionLabel != "v2" {
		t.Fatalf("expected version label 'v2', got %v", repo.uploadRecords[0].VersionLabel)
	}
	if repo.uploadRecords[0].Note == nil || *repo.uploadRecords[0].Note != "August pricing" {
		t.Fatalf("expected note 'August pricing', got %v", repo.uploadRecords[0].Note)
	}
}

func TestHandler_ListUploads_RequiresAuth(t *testing.T) {
	repo := &fakeHandlerRepo{}
	h := NewHandler(repo, NewJobRunner(repo, &fakeStorageClient{}), alwaysUnauthorized, alwaysTestShop)

	req := httptest.NewRequest(http.MethodGet, "/uploads", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}

func TestHandler_ListUploads_ReturnsOnlyRequestingShopsRecords(t *testing.T) {
	repo := &fakeHandlerRepo{
		uploadRecords: []UploadRecord{
			{ID: 1, ShopID: 99, FileName: "mine.xlsx", Status: "done"},
			{ID: 2, ShopID: 12345, FileName: "not-mine.xlsx", Status: "done"},
		},
	}
	authAsShop99 := func(req *http.Request) (int64, error) { return 99, nil }
	h := NewHandler(repo, NewJobRunner(repo, &fakeStorageClient{}), authAsShop99, alwaysTestShop)

	req := httptest.NewRequest(http.MethodGet, "/uploads", nil)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	var got []UploadRecord
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("bad JSON response: %v", err)
	}
	if len(got) != 1 || got[0].FileName != "mine.xlsx" {
		t.Fatalf("expected only shop 99's own record, got %+v", got)
	}
}
```

Add `"bytes"` and `"mime/multipart"` to the file's imports if not already present.

- [ ] **Step 3: Run tests to verify they fail**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go test ./internal/parts/... -v 2>&1 | head -50`

Expected: FAIL (compile errors — `NewHandler` signature mismatch, `ShopTitleFunc` undefined, `/uploads` route not registered).

- [ ] **Step 4: Update `handler.go`**

```go
// avtopulse-backend/internal/parts/handler.go
package parts

import (
	"encoding/json"
	"io"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
)

// AuthFunc extracts the authenticated shop/seller ID from a request (e.g.
// via a session cookie), matching the shape of internal/auth's session
// check. Passed as a plain function so this package doesn't need to import
// internal/auth.
type AuthFunc func(req *http.Request) (int64, error)

// ShopTitleFunc resolves a shop's display title from its ID (e.g. via
// internal/shop's repository). Passed as a plain function, same reasoning
// as AuthFunc — avoids an internal/parts -> internal/shop import.
type ShopTitleFunc func(shopID int64) (string, error)

type partsHandlers struct {
	repo          Repository
	jobRunner     *JobRunner
	authFunc      AuthFunc
	shopTitleFunc ShopTitleFunc
}

func NewHandler(repo Repository, jobRunner *JobRunner, authFunc AuthFunc, shopTitleFunc ShopTitleFunc) http.Handler {
	h := &partsHandlers{repo: repo, jobRunner: jobRunner, authFunc: authFunc, shopTitleFunc: shopTitleFunc}
	r := chi.NewRouter()

	r.Get("/sellers", h.ListSellers)
	r.Get("/", h.ListParts)
	r.Post("/upload", h.Upload)
	r.Get("/upload/{jobId}/status", h.UploadStatus)
	r.Get("/uploads", h.ListUploads)

	return r
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}

func (h *partsHandlers) ListSellers(w http.ResponseWriter, req *http.Request) {
	sellers, err := h.repo.ListSellers(req.Context())
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, sellers)
}

func (h *partsHandlers) ListParts(w http.ResponseWriter, req *http.Request) {
	q := req.URL.Query()

	filter := PartFilter{
		Model: q.Get("model"),
	}
	if sellerIDsStr := q.Get("sellerIds"); sellerIDsStr != "" {
		for _, s := range strings.Split(sellerIDsStr, ",") {
			id, err := strconv.ParseInt(strings.TrimSpace(s), 10, 64)
			if err == nil {
				filter.SellerIDs = append(filter.SellerIDs, id)
			}
		}
	}
	if page, err := strconv.Atoi(q.Get("page")); err == nil {
		filter.Page = page
	}
	if limit, err := strconv.Atoi(q.Get("limit")); err == nil {
		filter.Limit = limit
	}

	parts, total, err := h.repo.ListParts(req.Context(), filter)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"parts": parts,
		"total": total,
	})
}

func (h *partsHandlers) Upload(w http.ResponseWriter, req *http.Request) {
	shopID, err := h.authFunc(req)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	req.Body = http.MaxBytesReader(w, req.Body, 256<<20)
	if err := req.ParseMultipartForm(10 << 20); err != nil {
		http.Error(w, "invalid multipart form or file too large", http.StatusBadRequest)
		return
	}
	f, fh, err := req.FormFile("file")
	if err != nil {
		http.Error(w, "no file provided", http.StatusBadRequest)
		return
	}
	defer f.Close()

	fileBytes, err := io.ReadAll(f)
	if err != nil {
		http.Error(w, "failed reading upload", http.StatusInternalServerError)
		return
	}

	var versionLabel, note *string
	if v := req.FormValue("versionLabel"); v != "" {
		versionLabel = &v
	}
	if n := req.FormValue("note"); n != "" {
		note = &n
	}

	sellerName := "seller-" + strconv.FormatInt(shopID, 10)

	jobID, uploadRecordID, err := h.jobRunner.StartUpload(req.Context(), shopID, sellerName, fh.Filename, fh.Size, versionLabel, note, fileBytes)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusAccepted, map[string]any{"jobId": jobID, "uploadRecordId": uploadRecordID})
}

func (h *partsHandlers) UploadStatus(w http.ResponseWriter, req *http.Request) {
	jobID := chi.URLParam(req, "jobId")
	job, ok := h.jobRunner.GetJob(jobID)
	if !ok {
		http.Error(w, "job not found", http.StatusNotFound)
		return
	}
	writeJSON(w, http.StatusOK, job)
}

func (h *partsHandlers) ListUploads(w http.ResponseWriter, req *http.Request) {
	shopID, err := h.authFunc(req)
	if err != nil {
		http.Error(w, "unauthorized", http.StatusUnauthorized)
		return
	}

	records, err := h.repo.ListUploadsForShop(req.Context(), shopID)
	if err != nil {
		http.Error(w, "internal error", http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusOK, records)
}
```

Note: `h.shopTitleFunc` is accepted in the constructor but not called from any handler in this step — `ListUploadsForShop`'s SQL join (Task 2) already resolves `shop.Title` directly from the DB, so the callback isn't needed by `ListUploads`. It's kept in the constructor signature for API-shape consistency with `AuthFunc` and because `main.go` already has the pieces to build it trivially; if it turns out genuinely unused after this task, that's fine — YAGNI is intentionally not applied to trimming it here since removing an unused constructor parameter is a bigger diff than keeping one, and the plan's earlier design intent (Task list item "Company name ... derived server-side from shop.Title") is preserved as a documented, available mechanism. Do NOT remove `shopTitleFunc` from the signature.

- [ ] **Step 5: Run tests to verify they pass**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go build ./... && go test ./internal/parts/... -v`

Expected: PASS for all tests in the package (repository_pg_test.go's DB test will SKIP without a DSN, which is fine).

- [ ] **Step 6: Wire the new constructor argument in `main.go`**

Run: `grep -n "shopRepo :=\|parts.NewHandler" cmd/server/main.go` to find the exact current call site and confirm `shopRepo` is in scope at that point (it is, per Task 1's earlier discovery — `shopRepo := shop.NewRepository(pool)` is defined before the `parts.NewHandler` call).

Update the `parts.NewHandler(...)` call from:
```go
r.Mount("/api/parts", parts.NewHandler(partsRepo, partsJobRunner, func(req *http.Request) (int64, error) {
	return requireSession(req, shopSessions) // or whatever the actual variable name is per your earlier grep
}))
```
to:
```go
r.Mount("/api/parts", parts.NewHandler(partsRepo, partsJobRunner, func(req *http.Request) (int64, error) {
	return requireSession(req, shopSessions) // keep whatever this line already was
}, func(shopID int64) (string, error) {
	s, err := shopRepo.GetShopByID(req.Context(), shopID)
	if err != nil {
		return "", err
	}
	return s.Title, nil
}))
```

Note: `req` is not in scope at this point in `main.go` (it's inside route setup, not a handler) — fix the shopTitleFunc closure to use `context.Background()` instead:
```go
}, func(shopID int64) (string, error) {
	s, err := shopRepo.GetShopByID(context.Background(), shopID)
	if err != nil {
		return "", err
	}
	return s.Title, nil
}))
```
Add `"context"` to `main.go`'s imports if not already present (check first — it's very likely already imported given the rest of the file's pgx usage).

- [ ] **Step 7: Verify the whole project builds**

Run: `cd /Users/frontend/workspace/me-github/autopulse/avtopulse-backend && go build ./...`

Expected: exits 0.

- [ ] **Step 8: Commit**

```bash
git add internal/parts/handler.go internal/parts/handler_test.go cmd/server/main.go
git commit -m "feat(parts): accept upload metadata fields, add GET /api/parts/uploads"
```

---

### Task 5: Apply migration to the live database

**Files:**
- None (operational task)

**Interfaces:**
- Consumes: `migrations/0015_seller_parts_uploads.sql` (Task 1).
- Produces: live `avto444.seller_parts_uploads` table, ready for the deployed backend binary (once redeployed per Task 4's code) to use.

- [ ] **Step 1: Deploy backend (binary + migration) using the existing deploy script**

```bash
cd /Users/frontend/workspace/me-github/autopulse
bash deploy/deploy.sh   # or SKIP_FRONTEND=1 bash deploy/deploy.sh for a backend-only deploy
```

This cross-compiles the Go binary locally, ships it + all migration files (including the new `0015_...sql`) to the server, and restarts `avtopulse-backend` — whose own startup migration runner applies `0015_seller_parts_uploads.sql` automatically. See `deploy/README.md` for the rollback procedure if the new binary fails to start.

- [ ] **Step 2: Verify the table exists and the new endpoint responds**

```bash
ssh -i ~/.ssh/avtopulse_ed25519 root@157.180.73.79 "sudo -u postgres psql -d avtopulse -c '\dt avto444.seller_parts_uploads'"
curl -s -o /dev/null -w 'status: %{http_code}\n' https://auto.myteslahubs.com/api/parts/uploads
```

Expected: table listed; the uploads endpoint returns `401` (no auth cookie sent by curl) rather than a 404/500 — confirming the route is mounted and reachable.

- [ ] **Step 3: No commit needed — operational step only.**

---

### Task 6: Frontend — `src/api/parts.ts` additions

**Files:**
- Modify: `src/api/parts.ts`
- Modify: `src/api/parts.test.ts`

**Interfaces:**
- Consumes: `POST /api/parts/upload` (now accepting `versionLabel`/`note` form fields, Task 4), `GET /api/parts/uploads` (Task 4).
- Produces:
  ```ts
  export interface UploadRecord {
    id: number;
    shopId: number;
    shopTitle: string;
    sellerId?: number;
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

  export function uploadPartsExcel(
    file: File,
    versionLabel: string,
    note: string,
    onUploadProgress?: (percent: number) => void
  ): Promise<{ jobId: string; uploadRecordId: number }>

  export function getUploadHistory(): Promise<UploadRecord[]>
  ```
  `uploadPartsExcel`'s signature changes (adds `versionLabel`/`note` as required string params — pass `''` for "not provided", matching the backend's "empty means omitted" contract). Consumed by Task 7 (upload page).

- [ ] **Step 1: Write the failing tests**

Add to `src/api/parts.test.ts` (inside the existing `describe('parts api client', ...)` block, alongside the existing `FakeXhr`-based upload tests):

```ts
  it('uploadPartsExcel sends versionLabel and note as form fields when provided', async () => {
    const originalXhr = globalThis.XMLHttpRequest;
    FakeXhr.instances = [];
    (globalThis as any).XMLHttpRequest = FakeXhr;

    try {
      const file = new File(['dummy'], 'parts.xlsx');
      const resultPromise = uploadPartsExcel(file, 'v3', 'my note');

      const xhr = FakeXhr.instances[0];
      const body = xhr.sentBody as FormData;
      expect(body.get('versionLabel')).toBe('v3');
      expect(body.get('note')).toBe('my note');

      xhr.status = 200;
      xhr.responseText = JSON.stringify({ jobId: 'job-1', uploadRecordId: 7 });
      xhr.onload?.();
      await resultPromise;
    } finally {
      globalThis.XMLHttpRequest = originalXhr;
    }
  });

  it('uploadPartsExcel omits versionLabel/note fields entirely when empty strings', async () => {
    const originalXhr = globalThis.XMLHttpRequest;
    FakeXhr.instances = [];
    (globalThis as any).XMLHttpRequest = FakeXhr;

    try {
      const file = new File(['dummy'], 'parts.xlsx');
      const resultPromise = uploadPartsExcel(file, '', '');

      const xhr = FakeXhr.instances[0];
      const body = xhr.sentBody as FormData;
      expect(body.has('versionLabel')).toBe(false);
      expect(body.has('note')).toBe(false);

      xhr.status = 200;
      xhr.responseText = JSON.stringify({ jobId: 'job-1', uploadRecordId: 7 });
      xhr.onload?.();
      await resultPromise;
    } finally {
      globalThis.XMLHttpRequest = originalXhr;
    }
  });

  it('getUploadHistory calls GET /api/parts/uploads with credentials', async () => {
    const mockHistory = [
      { id: 1, shopId: 4, shopTitle: 'Yatin Zhang Parts', fileName: 'parts.xlsx', fileSizeBytes: 12345, status: 'done', totalRows: 100, processedRows: 100, createdAt: '2026-08-26T00:00:00Z' },
    ];
    (globalThis.fetch as any).mockResolvedValue({ ok: true, json: async () => mockHistory });

    const result = await getUploadHistory();

    expect(globalThis.fetch).toHaveBeenCalledWith(
      expect.stringContaining('/api/parts/uploads'),
      expect.objectContaining({ credentials: 'include' })
    );
    expect(result).toEqual(mockHistory);
  });
```

Also update the two EXISTING `uploadPartsExcel` tests (`'uploadPartsExcel sends multipart FormData with the file...'` and `'uploadPartsExcel reports upload progress...'` and `'uploadPartsExcel throws PartsUnauthorizedError on 401'`) to call the new signature: change every `uploadPartsExcel(file)` to `uploadPartsExcel(file, '', '')`, and every `uploadPartsExcel(file, onProgress)` to `uploadPartsExcel(file, '', '', onProgress)`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/api/parts.test.ts`

Expected: FAIL (signature mismatch / `getUploadHistory` not defined).

- [ ] **Step 3: Update `src/api/parts.ts`**

Add the `UploadRecord` interface (place it near the other interfaces, e.g. after `UploadJob`):

```ts
export interface UploadRecord {
  id: number;
  shopId: number;
  shopTitle: string;
  sellerId?: number;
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

Replace the existing `uploadPartsExcel` function:

```ts
export async function uploadPartsExcel(
  file: File,
  versionLabel: string,
  note: string,
  onUploadProgress?: (percent: number) => void
): Promise<{ jobId: string; uploadRecordId: number }> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    if (versionLabel) form.append('versionLabel', versionLabel);
    if (note) form.append('note', note);

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/api/parts/upload`);
    xhr.withCredentials = true;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && onUploadProgress) {
        onUploadProgress(Math.round((event.loaded / event.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new PartsUnauthorizedError('Not logged in'));
        return;
      }
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`uploadPartsExcel failed: ${xhr.status}`));
        return;
      }
      try {
        resolve(JSON.parse(xhr.responseText));
      } catch {
        reject(new Error('uploadPartsExcel: invalid JSON response'));
      }
    };

    xhr.onerror = () => reject(new Error('uploadPartsExcel: network error'));

    xhr.send(form);
  });
}

export async function getUploadHistory(): Promise<UploadRecord[]> {
  const res = await fetch(`${API_BASE}/api/parts/uploads`, {
    credentials: 'include',
  });
  if (!res.ok) {
    throw new Error(`getUploadHistory failed: ${res.status}`);
  }
  return res.json();
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/api/parts.test.ts`

Expected: PASS, all tests green.

- [ ] **Step 5: Commit**

```bash
git add src/api/parts.ts src/api/parts.test.ts
git commit -m "feat(parts): add versionLabel/note to upload, add getUploadHistory"
```

---

### Task 7: Frontend — `UploadHistoryTable` component + `PartsUploadPage` integration

**Files:**
- Create: `src/components/UploadHistoryTable.tsx`
- Create: `src/components/UploadHistoryTable.module.css`
- Create: `src/components/UploadHistoryTable.test.tsx`
- Modify: `src/pages/shop/PartsUploadPage.tsx`
- Modify: `src/pages/shop/PartsUploadPage.test.tsx`

**Interfaces:**
- Consumes: `UploadRecord`, `getUploadHistory`, `uploadPartsExcel` (Task 6's new signature).
- Produces: `export interface UploadHistoryTableProps { records: UploadRecord[] }`, `export default function UploadHistoryTable(props): JSX.Element`.

- [ ] **Step 1: Write the failing test for `UploadHistoryTable`**

```tsx
// src/components/UploadHistoryTable.test.tsx
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import UploadHistoryTable from './UploadHistoryTable';
import type { UploadRecord } from '../api/parts';

const records: UploadRecord[] = [
  {
    id: 1,
    shopId: 4,
    shopTitle: 'Yatin Zhang Parts',
    fileName: '997316a4be014d05cbb9677eb9305505.xlsx',
    fileSizeBytes: 195665802,
    versionLabel: 'v1',
    note: 'İlkin siyahı',
    status: 'done',
    totalRows: 1551,
    processedRows: 1551,
    createdAt: '2026-08-26T10:00:00Z',
  },
];

describe('UploadHistoryTable', () => {
  it('renders one row per upload record with shop, file, size in MB, version, note, status, progress', () => {
    render(<UploadHistoryTable records={records} />);

    expect(screen.getByText('Yatin Zhang Parts')).toBeInTheDocument();
    expect(screen.getByText('997316a4be014d05cbb9677eb9305505.xlsx')).toBeInTheDocument();
    expect(screen.getByText(/186\.6/)).toBeInTheDocument(); // 195665802 bytes ≈ 186.6 MB
    expect(screen.getByText('v1')).toBeInTheDocument();
    expect(screen.getByText('İlkin siyahı')).toBeInTheDocument();
    expect(screen.getByText('done')).toBeInTheDocument();
    expect(screen.getByText('1551/1551')).toBeInTheDocument();
  });

  it('renders an empty-state message when there are no records', () => {
    render(<UploadHistoryTable records={[]} />);

    expect(screen.getByText(/hələ heç bir yükləmə/i)).toBeInTheDocument();
  });

  it('shows a dash for missing optional fields', () => {
    const recordNoVersionOrNote: UploadRecord = {
      ...records[0],
      versionLabel: undefined,
      note: undefined,
    };
    render(<UploadHistoryTable records={[recordNoVersionOrNote]} />);

    const dashes = screen.getAllByText('—');
    expect(dashes.length).toBeGreaterThanOrEqual(2);
  });
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/UploadHistoryTable.test.tsx`

Expected: FAIL (module not found).

- [ ] **Step 3: Write `UploadHistoryTable.tsx`**

```tsx
// src/components/UploadHistoryTable.tsx
import type { UploadRecord } from '../api/parts';
import styles from './UploadHistoryTable.module.css';

export interface UploadHistoryTableProps {
  records: UploadRecord[];
}

function formatMB(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1);
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString('az-AZ');
}

export default function UploadHistoryTable({ records }: UploadHistoryTableProps) {
  if (records.length === 0) {
    return <p className={styles.empty}>Hələ heç bir yükləmə edilməyib.</p>;
  }

  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>Şirkət</th>
            <th>Tarix</th>
            <th>Fayl adı</th>
            <th>Ölçü (MB)</th>
            <th>Versiya</th>
            <th>Qeyd</th>
            <th>Status</th>
            <th>Sətir</th>
          </tr>
        </thead>
        <tbody>
          {records.map((r) => (
            <tr key={r.id}>
              <td>{r.shopTitle}</td>
              <td>{formatDate(r.createdAt)}</td>
              <td>{r.fileName}</td>
              <td>{formatMB(r.fileSizeBytes)}</td>
              <td>{r.versionLabel || '—'}</td>
              <td>{r.note || '—'}</td>
              <td>{r.status}</td>
              <td>
                {r.processedRows}/{r.totalRows}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

```css
/* src/components/UploadHistoryTable.module.css */
.tableWrap {
  overflow-x: auto;
  margin-top: var(--space-4, 16px);
}

.table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.85rem;
}

.table th,
.table td {
  text-align: left;
  padding: 8px 10px;
  border-bottom: 1px solid var(--border);
  color: var(--text-secondary);
  white-space: nowrap;
}

.table th {
  color: var(--text-tertiary);
  font-weight: 600;
  font-size: 0.75rem;
  text-transform: uppercase;
}

.empty {
  color: var(--text-tertiary);
  margin-top: var(--space-4, 16px);
  font-size: 0.85rem;
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/components/UploadHistoryTable.test.tsx`

Expected: PASS, all 3 tests green.

- [ ] **Step 5: Read the current `PartsUploadPage.tsx` before modifying it**

Run: `cat src/pages/shop/PartsUploadPage.tsx` — this file already has `file`, `job`, `error`, `submitting`, `checkingAuth`, `uploadPercent` state and a `handleUpload` function calling `uploadPartsExcel(file, setUploadPercent)` (2-arg form, from the earlier upload-progress work). This task changes that call to the new 4-arg form and adds the history table.

- [ ] **Step 6: Write the failing tests for the updated page**

Add to `src/pages/shop/PartsUploadPage.test.tsx` (new `it` blocks, alongside the existing ones — do not remove existing tests):

```tsx
  it('renders versionLabel and note inputs, and includes their values in the upload call', async () => {
    vi.spyOn(partsApi, 'uploadPartsExcel').mockResolvedValue({ jobId: 'job-1', uploadRecordId: 1 });
    vi.spyOn(partsApi, 'getUploadHistory').mockResolvedValue([]);

    render(
      <MemoryRouter>
        <PartsUploadPage />
      </MemoryRouter>
    );

    const file = new File(['dummy'], 'parts.xlsx');
    fireEvent.change(await screen.findByLabelText(/fayl seç/i), { target: { files: [file] } });
    fireEvent.change(screen.getByLabelText(/versiya/i), { target: { value: 'v5' } });
    fireEvent.change(screen.getByLabelText(/qeyd/i), { target: { value: 'test note' } });
    fireEvent.click(screen.getByRole('button', { name: /yüklə/i }));

    await waitFor(() =>
      expect(partsApi.uploadPartsExcel).toHaveBeenCalledWith(file, 'v5', 'test note', expect.any(Function))
    );
  });

  it('loads and displays upload history on mount', async () => {
    vi.spyOn(partsApi, 'getUploadHistory').mockResolvedValue([
      {
        id: 1, shopId: 4, shopTitle: 'Yatin Zhang Parts', fileName: 'old-upload.xlsx',
        fileSizeBytes: 1000000, status: 'done', totalRows: 10, processedRows: 10,
        createdAt: '2026-08-25T00:00:00Z',
      },
    ]);

    render(
      <MemoryRouter>
        <PartsUploadPage />
      </MemoryRouter>
    );

    expect(await screen.findByText('old-upload.xlsx')).toBeInTheDocument();
  });

  it('refreshes upload history after the job reaches a terminal status', async () => {
    vi.spyOn(partsApi, 'uploadPartsExcel').mockResolvedValue({ jobId: 'job-1', uploadRecordId: 2 });
    const historySpy = vi
      .spyOn(partsApi, 'getUploadHistory')
      .mockResolvedValueOnce([]) // initial mount load
      .mockResolvedValueOnce([
        {
          id: 2, shopId: 4, shopTitle: 'Yatin Zhang Parts', fileName: 'parts.xlsx',
          fileSizeBytes: 500, status: 'done', totalRows: 5, processedRows: 5,
          createdAt: '2026-08-26T00:00:00Z',
        },
      ]); // post-completion refresh
    vi.spyOn(partsApi, 'getUploadStatus').mockResolvedValue({
      id: 'job-1', status: 'done', processed: 5, total: 5,
    });

    render(
      <MemoryRouter>
        <PartsUploadPage />
      </MemoryRouter>
    );

    const file = new File(['dummy'], 'parts.xlsx');
    fireEvent.change(await screen.findByLabelText(/fayl seç/i), { target: { files: [file] } });
    fireEvent.click(screen.getByRole('button', { name: /yüklə/i }));

    await waitFor(() => expect(historySpy).toHaveBeenCalledTimes(2), { timeout: 3000 });
  });
```

- [ ] **Step 7: Run tests to verify they fail**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/pages/shop/PartsUploadPage.test.tsx`

Expected: FAIL (`getUploadHistory` not mocked/used, `versiya`/`qeyd` labels not found, `uploadPartsExcel` called with old 2-arg signature).

- [ ] **Step 8: Update `PartsUploadPage.tsx`**

Add new state and a history-loading effect, add the two form fields, update the upload call, and render `UploadHistoryTable`:

```tsx
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { uploadPartsExcel, getUploadStatus, getUploadHistory, PartsUnauthorizedError } from '../../api/parts';
import type { UploadJob, UploadRecord } from '../../api/parts';
import { getMyShopProducts, ShopUnauthorizedError } from '../../api/shop';
import UploadHistoryTable from '../../components/UploadHistoryTable';
import styles from './PartsUploadPage.module.css';

export default function PartsUploadPage() {
  const navigate = useNavigate();
  const [file, setFile] = useState<File | null>(null);
  const [versionLabel, setVersionLabel] = useState('');
  const [note, setNote] = useState('');
  const [job, setJob] = useState<UploadJob | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [uploadPercent, setUploadPercent] = useState<number | null>(null);
  const [history, setHistory] = useState<UploadRecord[]>([]);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // (keep the existing beforeunload effect and mount-time auth-probe effect
  // exactly as they are today — not reproduced here, do not remove them)

  useEffect(() => {
    getUploadHistory()
      .then(setHistory)
      .catch((err) => console.error('Failed to load upload history:', err));
  }, []);

  const refreshHistory = () => {
    getUploadHistory()
      .then(setHistory)
      .catch((err) => console.error('Failed to refresh upload history:', err));
  };

  const handleUpload = async () => {
    if (!file) return;
    setError(null);
    setSubmitting(true);
    setUploadPercent(0);
    try {
      const { jobId } = await uploadPartsExcel(file, versionLabel, note, setUploadPercent);
      setUploadPercent(null);
      setJob({ id: jobId, status: 'pending', processed: 0, total: 0 });

      pollRef.current = setInterval(async () => {
        try {
          const status = await getUploadStatus(jobId);
          setJob(status);
          if (status.status === 'done' || status.status === 'failed') {
            if (pollRef.current) clearInterval(pollRef.current);
            refreshHistory();
          }
        } catch (pollError) {
          console.error('Failed polling upload status:', pollError);
        }
      }, 1000);
    } catch (uploadError) {
      if (uploadError instanceof PartsUnauthorizedError) {
        navigate('/magaza-giris');
        return;
      }
      setError('Yükləmə zamanı xəta baş verdi.');
      console.error('Upload failed:', uploadError);
    } finally {
      setSubmitting(false);
      setUploadPercent(null);
    }
  };

  if (checkingAuth) {
    return (
      <div className={styles.page}>
        <p className={styles.status}>Yüklənir...</p>
      </div>
    );
  }

  return (
    <div className={styles.page}>
      <h1>Ehtiyat Hissələri Excel Yüklə</h1>

      <label className={styles.field}>
        Fayl seç (.xlsx)
        <input
          type="file"
          accept=".xlsx"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
      </label>

      <label className={styles.field}>
        Versiya
        <input
          type="text"
          value={versionLabel}
          onChange={(e) => setVersionLabel(e.target.value)}
          placeholder="Məs: v1"
        />
      </label>

      <label className={styles.field}>
        Qeyd
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="İstəyə bağlı qeyd"
        />
      </label>

      <button type="button" onClick={handleUpload} disabled={!file || submitting}>
        {submitting
          ? uploadPercent !== null
            ? `Yüklənir... ${uploadPercent}%`
            : 'Yüklənir...'
          : 'Yüklə'}
      </button>

      {submitting && (
        <p className={styles.warning}>
          Fayl böyük ola bilər — yükləmə bitənə qədər səhifəni bağlamayın və ya yeniləməyin,
          əks halda yükləmə sıfırdan başlamalı olacaq.
        </p>
      )}

      {error && <p className={styles.error}>Xəta: {error}</p>}

      {job && (
        <div className={styles.status}>
          <p>Status: {job.status}</p>
          {job.total > 0 && (
            <p>
              {job.processed}/{job.total}
            </p>
          )}
          {job.status === 'failed' && job.error && <p className={styles.error}>Xəta: {job.error}</p>}
          {job.status === 'done' && <p className={styles.success}>Yükləmə tamamlandı.</p>}
        </div>
      )}

      <h2 className={styles.historyHeading}>Yükləmə tarixçəsi</h2>
      <UploadHistoryTable records={history} />
    </div>
  );
}
```

Note: this replaces the entire file body except the `beforeunload` `useEffect` and the mount-time auth-probe `useEffect`, which must be copied over UNCHANGED from the current file — read the current file first (Step 5) and preserve those two effects exactly as they are, inserting the new state/effects/JSX around them rather than deleting them.

- [ ] **Step 9: Add the `historyHeading` and `textarea` styles to `PartsUploadPage.module.css`**

Append to the existing `avtopulse/src/pages/shop/PartsUploadPage.module.css`:

```css
.field textarea {
  background: var(--bg-elevated);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  padding: 8px 10px;
  color: var(--text-primary);
  font-family: var(--font-sans);
  min-height: 60px;
  resize: vertical;
}

.historyHeading {
  color: var(--text-primary);
  font-family: var(--font-display);
  font-size: 1.1rem;
  margin-top: 28px;
  margin-bottom: 8px;
}
```

- [ ] **Step 10: Run tests to verify they pass**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run src/pages/shop/PartsUploadPage.test.tsx src/components/UploadHistoryTable.test.tsx`

Expected: PASS, all tests green.

- [ ] **Step 11: Run the whole frontend suite and build**

Run: `cd /Users/frontend/workspace/me-github/autopulse && npx vitest run && npm run build`

Expected: all tests pass, build exits 0 with no TypeScript errors.

- [ ] **Step 12: Commit**

```bash
git add src/components/UploadHistoryTable.tsx src/components/UploadHistoryTable.module.css src/components/UploadHistoryTable.test.tsx src/pages/shop/PartsUploadPage.tsx src/pages/shop/PartsUploadPage.test.tsx src/pages/shop/PartsUploadPage.module.css
git commit -m "feat(parts): add version/note fields and upload history table to upload page"
```

---

### Task 8: Deploy frontend

**Files:**
- None (operational task)

- [ ] **Step 1: Deploy**

```bash
cd /Users/frontend/workspace/me-github/autopulse
git push origin main
SKIP_BACKEND=1 bash deploy/deploy.sh   # backend was already deployed in Task 5
```

- [ ] **Step 2: Verify live**

```bash
curl -s -o /dev/null -w 'status: %{http_code}\n' https://auto.myteslahubs.com/magazam/hisseler-yukle
```

Expected: `200`. Manually confirm (or ask the user to confirm) that the Versiya/Qeyd fields and the upload-history table appear on the page after logging in as a shop.

- [ ] **Step 3: No commit needed — operational step only.**

---

## Plan Self-Review Notes

- **Spec coverage:** shop title auto-derived server-side ✓ (Task 4), file name/size server-derived from multipart header ✓ (Task 4), version label + note as optional free text ✓ (Tasks 4, 6, 7), history visible only on shop panel not public catalog ✓ (Task 7 only touches `PartsUploadPage.tsx`, no changes to `Parts.tsx`/`/hisseler`), migration in `avto444` schema ✓ (Task 1).
- **Type consistency check:** `UploadRecord`/`NewUploadRecord` (Go, Task 2) and `UploadRecord` (TS, Task 6) field names verified matching via JSON tags (`shopTitle`, `fileName`, `fileSizeBytes`, `versionLabel`, `note`, `status`, `totalRows`, `processedRows`, `error`, `createdAt`); `StartUpload`'s new signature is referenced identically in Task 3 (definition) and Task 4 (call site); `uploadPartsExcel`'s new signature is referenced identically in Task 6 (definition) and Task 7 (call site).
- **Breaking-change tracking:** `JobRunner.StartUpload` and `uploadPartsExcel` both change signature from earlier work — every existing call site (Go: `uploadjob_test.go`, `handler.go`; TS: `PartsUploadPage.tsx`, both test files) is explicitly updated within this plan's tasks, not left dangling.
