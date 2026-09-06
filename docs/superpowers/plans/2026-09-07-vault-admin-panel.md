# Vault Admin Panel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Vault, a single-admin credentials/secrets manager (React + Go + Postgres) in a new standalone repo, deployed at `vault.myteslahubs.com`.

**Architecture:** Go backend (chi router + pgx/database-sql for Postgres) exposes a session-cookie-authenticated REST API; all credential payloads are serialized to JSON and AES-256-GCM encrypted before hitting the DB. React (Vite) SPA consumes the API. Caddy + systemd serve both in production, matching the existing AutoPulse/esound deployment pattern on 157.180.73.79.

**Tech Stack:** Go 1.22+, chi router, `lib/pq` or `pgx` for Postgres, `golang.org/x/crypto/bcrypt`, standard `crypto/aes` + `crypto/cipher` (AES-GCM), React 18 + Vite + TypeScript, Postgres 16.

## Global Constraints

- Single hardcoded admin account only (no multi-user, no roles) — per spec.
- All secret payloads encrypted as one JSON blob per credential row with AES-256-GCM; key from `VAULT_ENCRYPTION_KEY` env var, never committed.
- List endpoints never return decrypted payloads; only `POST /api/credentials/:id/reveal` does.
- QR images stored as base64 inside the encrypted payload (DB, not filesystem).
- Repo name: `vault`. Production subdomain: `vault.myteslahubs.com`. Never expose the raw server IP.
- New repo lives outside `react-practice` — create it under `/Users/frontend/workspace/me-github/vault`.

---

## File Structure

```
vault/
  backend/
    go.mod
    cmd/server/main.go
    internal/crypto/crypto.go
    internal/crypto/crypto_test.go
    internal/db/db.go
    internal/db/migrations/0001_init.sql
    internal/models/models.go
    internal/auth/auth.go
    internal/auth/auth_test.go
    internal/handlers/companies.go
    internal/handlers/companies_test.go
    internal/handlers/credentials.go
    internal/handlers/credentials_test.go
    internal/handlers/router.go
  frontend/
    package.json
    vite.config.ts
    src/main.tsx
    src/api/client.ts
    src/pages/Login.tsx
    src/pages/Dashboard.tsx
    src/components/CredentialForm.tsx
    src/components/CredentialCard.tsx
  deploy/
    vault.service
    Caddyfile.snippet
  .env.example
  .gitignore
  README.md
```

---

### Task 1: Repo scaffold

**Files:**
- Create: `/Users/frontend/workspace/me-github/vault/.gitignore`
- Create: `/Users/frontend/workspace/me-github/vault/.env.example`
- Create: `/Users/frontend/workspace/me-github/vault/README.md`

**Interfaces:** none (no code dependencies yet)

- [ ] **Step 1: Create the repo directory and git init**

```bash
mkdir -p /Users/frontend/workspace/me-github/vault
cd /Users/frontend/workspace/me-github/vault
git init
```

- [ ] **Step 2: Write `.gitignore`**

```
backend/vault-server
backend/*.env
.env
node_modules/
frontend/dist/
*.log
```

- [ ] **Step 3: Write `.env.example`**

```
VAULT_ADMIN_USERNAME=admin
VAULT_ADMIN_PASSWORD_HASH=
VAULT_ENCRYPTION_KEY=
VAULT_DB_DSN=postgres://vault:vault@localhost:5432/vault?sslmode=disable
VAULT_PORT=8090
```

- [ ] **Step 4: Write `README.md`**

```markdown
# Vault

Single-admin credentials/secrets manager. Go backend + React frontend + Postgres.

## Local dev

1. Copy `.env.example` to `backend/.env` and fill in `VAULT_ENCRYPTION_KEY` (32 random
   bytes, base64-encoded: `openssl rand -base64 32`) and `VAULT_ADMIN_PASSWORD_HASH`
   (bcrypt hash, generate via the `hashpw` helper described in the auth package).
2. `cd backend && go run ./cmd/server`
3. `cd frontend && npm install && npm run dev`
```

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add .gitignore .env.example README.md
git commit -m "chore: scaffold vault repo"
```

---

### Task 2: Go module, DB connection, migration

**Files:**
- Create: `backend/go.mod`
- Create: `backend/internal/db/db.go`
- Create: `backend/internal/db/migrations/0001_init.sql`

**Interfaces:**
- Produces: `db.Connect(dsn string) (*sql.DB, error)`, `db.RunMigrations(conn *sql.DB, dir string) error`

- [ ] **Step 1: Init Go module and add deps**

```bash
cd /Users/frontend/workspace/me-github/vault/backend
go mod init github.com/cavadjava/vault-backend
go get github.com/go-chi/chi/v5
go get github.com/lib/pq
go get golang.org/x/crypto/bcrypt
```

- [ ] **Step 2: Write the migration SQL**

`backend/internal/db/migrations/0001_init.sql`:

```sql
CREATE TABLE IF NOT EXISTS companies (
    id         BIGSERIAL PRIMARY KEY,
    name       TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS credentials (
    id         BIGSERIAL PRIMARY KEY,
    company_id BIGINT NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
    type       TEXT NOT NULL,
    label      TEXT NOT NULL,
    payload    BYTEA NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
    id         TEXT PRIMARY KEY,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_credentials_company_id ON credentials(company_id);
```

- [ ] **Step 3: Write `db.go`**

```go
package db

import (
	"database/sql"
	"os"
	"path/filepath"

	_ "github.com/lib/pq"
)

func Connect(dsn string) (*sql.DB, error) {
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		return nil, err
	}
	if err := conn.Ping(); err != nil {
		return nil, err
	}
	return conn, nil
}

func RunMigrations(conn *sql.DB, dir string) error {
	files, err := filepath.Glob(filepath.Join(dir, "*.sql"))
	if err != nil {
		return err
	}
	for _, f := range files {
		content, err := os.ReadFile(f)
		if err != nil {
			return err
		}
		if _, err := conn.Exec(string(content)); err != nil {
			return err
		}
	}
	return nil
}
```

- [ ] **Step 4: Verify it compiles**

Run: `cd backend && go build ./...`
Expected: no errors (no `main` package yet, so build `./internal/...` explicitly if `./...` complains about missing main)

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add backend/go.mod backend/go.sum backend/internal/db
git commit -m "feat: add db connection and migrations"
```

---

### Task 3: Crypto package (AES-256-GCM)

**Files:**
- Create: `backend/internal/crypto/crypto.go`
- Test: `backend/internal/crypto/crypto_test.go`

**Interfaces:**
- Produces: `crypto.Encrypt(key []byte, plaintext []byte) ([]byte, error)`, `crypto.Decrypt(key []byte, ciphertext []byte) ([]byte, error)`, `crypto.DecodeKey(base64Key string) ([]byte, error)`

- [ ] **Step 1: Write the failing test**

```go
package crypto

import (
	"bytes"
	"testing"
)

func TestEncryptDecryptRoundTrip(t *testing.T) {
	key, err := DecodeKey("MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=") // 32 bytes base64
	if err != nil {
		t.Fatalf("DecodeKey failed: %v", err)
	}
	plaintext := []byte(`{"username":"a","password":"b"}`)

	ciphertext, err := Encrypt(key, plaintext)
	if err != nil {
		t.Fatalf("Encrypt failed: %v", err)
	}
	if bytes.Equal(ciphertext, plaintext) {
		t.Fatal("ciphertext must not equal plaintext")
	}

	decrypted, err := Decrypt(key, ciphertext)
	if err != nil {
		t.Fatalf("Decrypt failed: %v", err)
	}
	if !bytes.Equal(decrypted, plaintext) {
		t.Fatalf("got %s, want %s", decrypted, plaintext)
	}
}

func TestDecryptWrongKeyFails(t *testing.T) {
	key1, _ := DecodeKey("MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=")
	key2, _ := DecodeKey("OTA5ODc2NTQzMjEwOTg3NjU0MzIxMDk4NzY1NDMyMTA=")
	ciphertext, _ := Encrypt(key1, []byte("secret"))
	if _, err := Decrypt(key2, ciphertext); err == nil {
		t.Fatal("expected decryption with wrong key to fail")
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && go test ./internal/crypto/... -v`
Expected: FAIL (undefined: DecodeKey, Encrypt, Decrypt)

- [ ] **Step 3: Write the implementation**

```go
package crypto

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"io"
)

func DecodeKey(base64Key string) ([]byte, error) {
	key, err := base64.StdEncoding.DecodeString(base64Key)
	if err != nil {
		return nil, err
	}
	if len(key) != 32 {
		return nil, errors.New("encryption key must decode to 32 bytes")
	}
	return key, nil
}

func Encrypt(key []byte, plaintext []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return gcm.Seal(nonce, nonce, plaintext, nil), nil
}

func Decrypt(key []byte, ciphertext []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonceSize := gcm.NonceSize()
	if len(ciphertext) < nonceSize {
		return nil, errors.New("ciphertext too short")
	}
	nonce, data := ciphertext[:nonceSize], ciphertext[nonceSize:]
	return gcm.Open(nil, nonce, data, nil)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && go test ./internal/crypto/... -v`
Expected: PASS (both tests)

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add backend/internal/crypto
git commit -m "feat: add AES-256-GCM crypto package"
```

---

### Task 4: Models

**Files:**
- Create: `backend/internal/models/models.go`

**Interfaces:**
- Produces: `models.Company{ID int64, Name string, CreatedAt time.Time}`, `models.Credential{ID int64, CompanyID int64, Type string, Label string, Payload json.RawMessage, CreatedAt, UpdatedAt time.Time}`, `models.CredentialType` constants: `TypeDatabase`, `TypeGmail`, `TypeEmail`, `TypeGoogleAuth`, `TypeTesla`, `TypeServerEnv`, `TypeQR`

- [ ] **Step 1: Write `models.go`**

```go
package models

import (
	"encoding/json"
	"time"
)

type CredentialType string

const (
	TypeDatabase   CredentialType = "database"
	TypeGmail      CredentialType = "gmail"
	TypeEmail      CredentialType = "email"
	TypeGoogleAuth CredentialType = "google_auth"
	TypeTesla      CredentialType = "tesla"
	TypeServerEnv  CredentialType = "server_env"
	TypeQR         CredentialType = "qr"
)

var ValidTypes = map[CredentialType]bool{
	TypeDatabase: true, TypeGmail: true, TypeEmail: true,
	TypeGoogleAuth: true, TypeTesla: true, TypeServerEnv: true, TypeQR: true,
}

type Company struct {
	ID        int64     `json:"id"`
	Name      string    `json:"name"`
	CreatedAt time.Time `json:"created_at"`
}

type Credential struct {
	ID        int64           `json:"id"`
	CompanyID int64           `json:"company_id"`
	Type      CredentialType  `json:"type"`
	Label     string          `json:"label"`
	Payload   json.RawMessage `json:"payload,omitempty"`
	CreatedAt time.Time       `json:"created_at"`
	UpdatedAt time.Time       `json:"updated_at"`
}
```

- [ ] **Step 2: Verify it compiles**

Run: `cd backend && go build ./internal/models/...`
Expected: no errors

- [ ] **Step 3: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add backend/internal/models
git commit -m "feat: add company and credential models"
```

---

### Task 5: Auth (login, session middleware)

**Files:**
- Create: `backend/internal/auth/auth.go`
- Test: `backend/internal/auth/auth_test.go`

**Interfaces:**
- Consumes: `database/sql.DB` for session storage
- Produces: `auth.Service{AdminUsername string, AdminPasswordHash string, DB *sql.DB}`, `(*auth.Service).Login(username, password string) (sessionID string, err error)`, `(*auth.Service).Middleware(next http.Handler) http.Handler` (rejects with 401 if no valid session cookie named `vault_session`), `(*auth.Service).Logout(sessionID string) error`

- [ ] **Step 1: Write the failing test**

```go
package auth

import (
	"database/sql"
	"net/http"
	"net/http/httptest"
	"testing"

	_ "github.com/lib/pq"
	"golang.org/x/crypto/bcrypt"
)

func setupTestDB(t *testing.T) *sql.DB {
	dsn := "postgres://vault:vault@localhost:5432/vault_test?sslmode=disable"
	conn, err := sql.Open("postgres", dsn)
	if err != nil {
		t.Fatalf("open failed: %v", err)
	}
	conn.Exec(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL)`)
	conn.Exec(`TRUNCATE sessions`)
	return conn
}

func TestLoginSuccessAndMiddleware(t *testing.T) {
	db := setupTestDB(t)
	hash, _ := bcrypt.GenerateFromPassword([]byte("correcthorse"), bcrypt.DefaultCost)
	svc := &Service{AdminUsername: "admin", AdminPasswordHash: string(hash), DB: db}

	sessionID, err := svc.Login("admin", "correcthorse")
	if err != nil {
		t.Fatalf("Login failed: %v", err)
	}
	if sessionID == "" {
		t.Fatal("expected non-empty session id")
	}

	called := false
	handler := svc.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = true
		w.WriteHeader(http.StatusOK)
	}))

	req := httptest.NewRequest("GET", "/api/companies", nil)
	req.AddCookie(&http.Cookie{Name: "vault_session", Value: sessionID})
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)

	if !called {
		t.Fatal("expected handler to be called with valid session")
	}
	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
}

func TestLoginWrongPasswordFails(t *testing.T) {
	db := setupTestDB(t)
	hash, _ := bcrypt.GenerateFromPassword([]byte("correcthorse"), bcrypt.DefaultCost)
	svc := &Service{AdminUsername: "admin", AdminPasswordHash: string(hash), DB: db}

	if _, err := svc.Login("admin", "wrong"); err == nil {
		t.Fatal("expected error for wrong password")
	}
}

func TestMiddlewareRejectsMissingCookie(t *testing.T) {
	db := setupTestDB(t)
	svc := &Service{AdminUsername: "admin", AdminPasswordHash: "x", DB: db}
	handler := svc.Middleware(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		t.Fatal("handler should not be called without a session")
	}))
	req := httptest.NewRequest("GET", "/api/companies", nil)
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, req)
	if rec.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401, got %d", rec.Code)
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && go test ./internal/auth/... -v`
Expected: FAIL (undefined: Service). Note: requires a local Postgres with a `vault_test` DB — create it with `createdb vault_test` if missing (skip DB-dependent tests locally with `-short` if Postgres isn't available; document this in README).

- [ ] **Step 3: Write the implementation**

```go
package auth

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"errors"
	"net/http"
	"time"

	"golang.org/x/crypto/bcrypt"
)

type Service struct {
	AdminUsername     string
	AdminPasswordHash string
	DB                *sql.DB
}

const sessionTTL = 24 * time.Hour

func (s *Service) Login(username, password string) (string, error) {
	if username != s.AdminUsername {
		return "", errors.New("invalid credentials")
	}
	if err := bcrypt.CompareHashAndPassword([]byte(s.AdminPasswordHash), []byte(password)); err != nil {
		return "", errors.New("invalid credentials")
	}

	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	sessionID := hex.EncodeToString(raw)

	_, err := s.DB.Exec(
		`INSERT INTO sessions (id, expires_at) VALUES ($1, $2)`,
		sessionID, time.Now().Add(sessionTTL),
	)
	if err != nil {
		return "", err
	}
	return sessionID, nil
}

func (s *Service) Logout(sessionID string) error {
	_, err := s.DB.Exec(`DELETE FROM sessions WHERE id = $1`, sessionID)
	return err
}

func (s *Service) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie("vault_session")
		if err != nil {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		var expiresAt time.Time
		err = s.DB.QueryRow(`SELECT expires_at FROM sessions WHERE id = $1`, cookie.Value).Scan(&expiresAt)
		if err != nil || time.Now().After(expiresAt) {
			http.Error(w, "unauthorized", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && go test ./internal/auth/... -v`
Expected: PASS (all three tests)

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add backend/internal/auth
git commit -m "feat: add session-based auth service and middleware"
```

---

### Task 6: Companies handlers

**Files:**
- Create: `backend/internal/handlers/companies.go`
- Test: `backend/internal/handlers/companies_test.go`

**Interfaces:**
- Consumes: `*sql.DB`, `models.Company`
- Produces: `handlers.CompaniesHandler{DB *sql.DB}` with methods `List`, `Create`, `Update`, `Delete` (all `http.HandlerFunc`-compatible via chi, `Update`/`Delete` read `chi.URLParam(r, "id")`)

- [ ] **Step 1: Write the failing test**

```go
package handlers

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	_ "github.com/lib/pq"
)

func testDB(t *testing.T) *sql.DB {
	conn, err := sql.Open("postgres", "postgres://vault:vault@localhost:5432/vault_test?sslmode=disable")
	if err != nil {
		t.Fatalf("open failed: %v", err)
	}
	conn.Exec(`CREATE TABLE IF NOT EXISTS companies (id BIGSERIAL PRIMARY KEY, name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
	conn.Exec(`TRUNCATE companies RESTART IDENTITY CASCADE`)
	return conn
}

func TestCompaniesCreateAndList(t *testing.T) {
	db := testDB(t)
	h := &CompaniesHandler{DB: db}

	body, _ := json.Marshal(map[string]string{"name": "Acme Corp"})
	req := httptest.NewRequest("POST", "/api/companies", bytes.NewReader(body))
	rec := httptest.NewRecorder()
	h.Create(rec, req)
	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
	}

	listReq := httptest.NewRequest("GET", "/api/companies", nil)
	listRec := httptest.NewRecorder()
	h.List(listRec, listReq)
	if listRec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", listRec.Code)
	}
	var companies []map[string]interface{}
	json.Unmarshal(listRec.Body.Bytes(), &companies)
	if len(companies) != 1 || companies[0]["name"] != "Acme Corp" {
		t.Fatalf("unexpected companies list: %v", companies)
	}
}

func TestCompaniesDelete(t *testing.T) {
	db := testDB(t)
	h := &CompaniesHandler{DB: db}
	var id int64
	db.QueryRow(`INSERT INTO companies (name) VALUES ('ToDelete') RETURNING id`).Scan(&id)

	r := chi.NewRouter()
	r.Delete("/api/companies/{id}", h.Delete)
	req := httptest.NewRequest("DELETE", "/api/companies/"+itoa(id), nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204, got %d", rec.Code)
	}
}

func itoa(id int64) string {
	return json.Number(rune(id) + '0').String()
}
```

Note: `itoa` above is a placeholder-looking helper — replace it before running with `strconv.FormatInt(id, 10)` (import `strconv`) since `json.Number` arithmetic on a rune does not produce the decimal string. Use:

```go
import "strconv"
func itoa(id int64) string { return strconv.FormatInt(id, 10) }
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && go test ./internal/handlers/... -run TestCompanies -v`
Expected: FAIL (undefined: CompaniesHandler)

- [ ] **Step 3: Write the implementation**

```go
package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"

	"github.com/go-chi/chi/v5"
	"github.com/cavadjava/vault-backend/internal/models"
)

type CompaniesHandler struct {
	DB *sql.DB
}

func (h *CompaniesHandler) List(w http.ResponseWriter, r *http.Request) {
	rows, err := h.DB.Query(`SELECT id, name, created_at FROM companies ORDER BY name`)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	companies := []models.Company{}
	for rows.Next() {
		var c models.Company
		if err := rows.Scan(&c.ID, &c.Name, &c.CreatedAt); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		companies = append(companies, c)
	}
	writeJSON(w, http.StatusOK, companies)
}

func (h *CompaniesHandler) Create(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" {
		http.Error(w, "name is required", http.StatusBadRequest)
		return
	}
	var c models.Company
	err := h.DB.QueryRow(
		`INSERT INTO companies (name) VALUES ($1) RETURNING id, name, created_at`,
		body.Name,
	).Scan(&c.ID, &c.Name, &c.CreatedAt)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusCreated, c)
}

func (h *CompaniesHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Name == "" {
		http.Error(w, "name is required", http.StatusBadRequest)
		return
	}
	res, err := h.DB.Exec(`UPDATE companies SET name = $1 WHERE id = $2`, body.Name, id)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h *CompaniesHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}
	if _, err := h.DB.Exec(`DELETE FROM companies WHERE id = $1`, id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func writeJSON(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(v)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && go test ./internal/handlers/... -run TestCompanies -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add backend/internal/handlers/companies.go backend/internal/handlers/companies_test.go
git commit -m "feat: add companies CRUD handlers"
```

---

### Task 7: Credentials handlers (create/list/update/delete, encrypted)

**Files:**
- Create: `backend/internal/handlers/credentials.go`
- Test: `backend/internal/handlers/credentials_test.go`

**Interfaces:**
- Consumes: `crypto.Encrypt`, `crypto.Decrypt` (Task 3), `models.Credential`, `models.ValidTypes` (Task 4)
- Produces: `handlers.CredentialsHandler{DB *sql.DB, EncKey []byte}` with methods `List` (by `chi.URLParam(r, "companyId")`, returns credentials with `Payload` omitted), `Create`, `Update`, `Delete`, `Reveal` (decrypts and returns payload for `chi.URLParam(r, "id")`)

- [ ] **Step 1: Write the failing test**

```go
package handlers

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/cavadjava/vault-backend/internal/crypto"
)

func testKey() []byte {
	key, _ := crypto.DecodeKey("MDEyMzQ1Njc4OTAxMjM0NTY3ODkwMTIzNDU2Nzg5MDE=")
	return key
}

func testCredDB(t *testing.T) (*sql.DB, int64) {
	db := testDB(t)
	db.Exec(`CREATE TABLE IF NOT EXISTS credentials (id BIGSERIAL PRIMARY KEY, company_id BIGINT NOT NULL, type TEXT NOT NULL, label TEXT NOT NULL, payload BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`)
	db.Exec(`TRUNCATE credentials RESTART IDENTITY`)
	var companyID int64
	db.QueryRow(`INSERT INTO companies (name) VALUES ('Acme') RETURNING id`).Scan(&companyID)
	return db, companyID
}

func TestCredentialsCreateListRevealDoNotLeakPayloadOnList(t *testing.T) {
	db, companyID := testCredDB(t)
	h := &CredentialsHandler{DB: db, EncKey: testKey()}

	createBody, _ := json.Marshal(map[string]interface{}{
		"type":    "gmail",
		"label":   "Support inbox",
		"payload": map[string]string{"username_or_email": "a@b.com", "password": "secret123"},
	})
	r := chi.NewRouter()
	r.Post("/api/companies/{companyId}/credentials", h.Create)
	r.Get("/api/companies/{companyId}/credentials", h.List)
	r.Post("/api/credentials/{id}/reveal", h.Reveal)

	createReq := httptest.NewRequest("POST", "/api/companies/"+itoa(companyID)+"/credentials", bytes.NewReader(createBody))
	createRec := httptest.NewRecorder()
	r.ServeHTTP(createRec, createReq)
	if createRec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", createRec.Code, createRec.Body.String())
	}
	var created map[string]interface{}
	json.Unmarshal(createRec.Body.Bytes(), &created)
	credID := int64(created["id"].(float64))

	listReq := httptest.NewRequest("GET", "/api/companies/"+itoa(companyID)+"/credentials", nil)
	listRec := httptest.NewRecorder()
	r.ServeHTTP(listRec, listReq)
	if bytes.Contains(listRec.Body.Bytes(), []byte("secret123")) {
		t.Fatal("list response must not contain decrypted secret")
	}

	revealReq := httptest.NewRequest("POST", "/api/credentials/"+itoa(credID)+"/reveal", nil)
	revealRec := httptest.NewRecorder()
	r.ServeHTTP(revealRec, revealReq)
	if !bytes.Contains(revealRec.Body.Bytes(), []byte("secret123")) {
		t.Fatalf("reveal response must contain decrypted secret, got: %s", revealRec.Body.String())
	}
}

func TestCredentialsCreateRejectsInvalidType(t *testing.T) {
	db, companyID := testCredDB(t)
	h := &CredentialsHandler{DB: db, EncKey: testKey()}
	body, _ := json.Marshal(map[string]interface{}{"type": "bogus", "label": "x", "payload": map[string]string{}})
	r := chi.NewRouter()
	r.Post("/api/companies/{companyId}/credentials", h.Create)
	req := httptest.NewRequest("POST", "/api/companies/"+itoa(companyID)+"/credentials", bytes.NewReader(body))
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend && go test ./internal/handlers/... -run TestCredentials -v`
Expected: FAIL (undefined: CredentialsHandler)

- [ ] **Step 3: Write the implementation**

```go
package handlers

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/cavadjava/vault-backend/internal/crypto"
	"github.com/cavadjava/vault-backend/internal/models"
)

type CredentialsHandler struct {
	DB     *sql.DB
	EncKey []byte
}

func (h *CredentialsHandler) List(w http.ResponseWriter, r *http.Request) {
	companyID, err := strconv.ParseInt(chi.URLParam(r, "companyId"), 10, 64)
	if err != nil {
		http.Error(w, "invalid company id", http.StatusBadRequest)
		return
	}
	rows, err := h.DB.Query(
		`SELECT id, company_id, type, label, created_at, updated_at FROM credentials WHERE company_id = $1 ORDER BY label`,
		companyID,
	)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	defer rows.Close()

	creds := []models.Credential{}
	for rows.Next() {
		var c models.Credential
		if err := rows.Scan(&c.ID, &c.CompanyID, &c.Type, &c.Label, &c.CreatedAt, &c.UpdatedAt); err != nil {
			http.Error(w, err.Error(), http.StatusInternalServerError)
			return
		}
		creds = append(creds, c)
	}
	writeJSON(w, http.StatusOK, creds)
}

func (h *CredentialsHandler) Create(w http.ResponseWriter, r *http.Request) {
	companyID, err := strconv.ParseInt(chi.URLParam(r, "companyId"), 10, 64)
	if err != nil {
		http.Error(w, "invalid company id", http.StatusBadRequest)
		return
	}
	var body struct {
		Type    models.CredentialType `json:"type"`
		Label   string                 `json:"label"`
		Payload json.RawMessage        `json:"payload"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	if !models.ValidTypes[body.Type] {
		http.Error(w, "invalid credential type", http.StatusBadRequest)
		return
	}
	if body.Label == "" {
		http.Error(w, "label is required", http.StatusBadRequest)
		return
	}

	encrypted, err := crypto.Encrypt(h.EncKey, body.Payload)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	var c models.Credential
	err = h.DB.QueryRow(
		`INSERT INTO credentials (company_id, type, label, payload) VALUES ($1, $2, $3, $4)
		 RETURNING id, company_id, type, label, created_at, updated_at`,
		companyID, body.Type, body.Label, encrypted,
	).Scan(&c.ID, &c.CompanyID, &c.Type, &c.Label, &c.CreatedAt, &c.UpdatedAt)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	writeJSON(w, http.StatusCreated, c)
}

func (h *CredentialsHandler) Update(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}
	var body struct {
		Label   string          `json:"label"`
		Payload json.RawMessage `json:"payload"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		http.Error(w, "invalid body", http.StatusBadRequest)
		return
	}
	encrypted, err := crypto.Encrypt(h.EncKey, body.Payload)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	res, err := h.DB.Exec(
		`UPDATE credentials SET label = $1, payload = $2, updated_at = $3 WHERE id = $4`,
		body.Label, encrypted, time.Now(), id,
	)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	if n, _ := res.RowsAffected(); n == 0 {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	w.WriteHeader(http.StatusOK)
}

func (h *CredentialsHandler) Delete(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}
	if _, err := h.DB.Exec(`DELETE FROM credentials WHERE id = $1`, id); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (h *CredentialsHandler) Reveal(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil {
		http.Error(w, "invalid id", http.StatusBadRequest)
		return
	}
	var encrypted []byte
	if err := h.DB.QueryRow(`SELECT payload FROM credentials WHERE id = $1`, id).Scan(&encrypted); err != nil {
		http.Error(w, "not found", http.StatusNotFound)
		return
	}
	decrypted, err := crypto.Decrypt(h.EncKey, encrypted)
	if err != nil {
		http.Error(w, "decryption failed", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusOK)
	w.Write(decrypted)
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend && go test ./internal/handlers/... -run TestCredentials -v`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add backend/internal/handlers/credentials.go backend/internal/handlers/credentials_test.go
git commit -m "feat: add encrypted credentials CRUD and reveal endpoint"
```

---

### Task 8: Router and main.go

**Files:**
- Create: `backend/internal/handlers/router.go`
- Create: `backend/cmd/server/main.go`

**Interfaces:**
- Consumes: `auth.Service` (Task 5), `CompaniesHandler`, `CredentialsHandler` (Tasks 6-7), `db.Connect`, `db.RunMigrations` (Task 2), `crypto.DecodeKey` (Task 3)
- Produces: `handlers.NewRouter(authSvc *auth.Service, companies *CompaniesHandler, credentials *CredentialsHandler) http.Handler`

- [ ] **Step 1: Write `router.go`**

```go
package handlers

import (
	"encoding/json"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/cavadjava/vault-backend/internal/auth"
)

func NewRouter(authSvc *auth.Service, companies *CompaniesHandler, credentials *CredentialsHandler) http.Handler {
	r := chi.NewRouter()

	r.Post("/api/login", func(w http.ResponseWriter, req *http.Request) {
		var body struct{ Username, Password string }
		if err := json.NewDecoder(req.Body).Decode(&body); err != nil {
			http.Error(w, "invalid body", http.StatusBadRequest)
			return
		}
		sessionID, err := authSvc.Login(body.Username, body.Password)
		if err != nil {
			http.Error(w, "invalid credentials", http.StatusUnauthorized)
			return
		}
		http.SetCookie(w, &http.Cookie{
			Name: "vault_session", Value: sessionID, Path: "/",
			HttpOnly: true, Secure: true, SameSite: http.SameSiteStrictMode,
		})
		w.WriteHeader(http.StatusOK)
	})

	r.Group(func(pr chi.Router) {
		pr.Use(authSvc.Middleware)

		pr.Post("/api/logout", func(w http.ResponseWriter, req *http.Request) {
			if cookie, err := req.Cookie("vault_session"); err == nil {
				authSvc.Logout(cookie.Value)
			}
			w.WriteHeader(http.StatusOK)
		})

		pr.Get("/api/companies", companies.List)
		pr.Post("/api/companies", companies.Create)
		pr.Put("/api/companies/{id}", companies.Update)
		pr.Delete("/api/companies/{id}", companies.Delete)

		pr.Get("/api/companies/{companyId}/credentials", credentials.List)
		pr.Post("/api/companies/{companyId}/credentials", credentials.Create)
		pr.Put("/api/credentials/{id}", credentials.Update)
		pr.Delete("/api/credentials/{id}", credentials.Delete)
		pr.Post("/api/credentials/{id}/reveal", credentials.Reveal)
	})

	return r
}
```

- [ ] **Step 2: Write `main.go`**

```go
package main

import (
	"log"
	"net/http"
	"os"

	"github.com/cavadjava/vault-backend/internal/auth"
	"github.com/cavadjava/vault-backend/internal/crypto"
	"github.com/cavadjava/vault-backend/internal/db"
	"github.com/cavadjava/vault-backend/internal/handlers"
)

func main() {
	dsn := os.Getenv("VAULT_DB_DSN")
	conn, err := db.Connect(dsn)
	if err != nil {
		log.Fatalf("db connect failed: %v", err)
	}
	if err := db.RunMigrations(conn, "internal/db/migrations"); err != nil {
		log.Fatalf("migrations failed: %v", err)
	}

	encKey, err := crypto.DecodeKey(os.Getenv("VAULT_ENCRYPTION_KEY"))
	if err != nil {
		log.Fatalf("invalid VAULT_ENCRYPTION_KEY: %v", err)
	}

	authSvc := &auth.Service{
		AdminUsername:     os.Getenv("VAULT_ADMIN_USERNAME"),
		AdminPasswordHash: os.Getenv("VAULT_ADMIN_PASSWORD_HASH"),
		DB:                conn,
	}
	companiesHandler := &handlers.CompaniesHandler{DB: conn}
	credentialsHandler := &handlers.CredentialsHandler{DB: conn, EncKey: encKey}

	router := handlers.NewRouter(authSvc, companiesHandler, credentialsHandler)

	port := os.Getenv("VAULT_PORT")
	if port == "" {
		port = "8090"
	}
	log.Printf("vault backend listening on :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, router))
}
```

- [ ] **Step 3: Verify it builds and boots**

Run:
```bash
cd backend
go build ./...
export VAULT_DB_DSN="postgres://vault:vault@localhost:5432/vault?sslmode=disable"
export VAULT_ENCRYPTION_KEY=$(openssl rand -base64 32)
export VAULT_ADMIN_USERNAME=admin
export VAULT_ADMIN_PASSWORD_HASH=$(go run ./cmd/hashpw admin123 2>/dev/null || echo "")
go run ./cmd/server
```
Expected: builds cleanly; server logs "vault backend listening on :8090" (requires a local Postgres `vault` DB to exist — `createdb vault` first). If `VAULT_ADMIN_PASSWORD_HASH` generation has no helper yet, hardcode a bcrypt hash generated via a one-off `go run` snippet using `bcrypt.GenerateFromPassword` for local testing.

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add backend/internal/handlers/router.go backend/cmd/server/main.go
git commit -m "feat: wire up router and main entrypoint"
```

---

### Task 9: Frontend scaffold, API client, login page

**Files:**
- Create: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/src/main.tsx`, `frontend/src/api/client.ts`, `frontend/src/pages/Login.tsx`

**Interfaces:**
- Produces: `api.login(username: string, password: string): Promise<void>`, `api.get<T>(path: string): Promise<T>`, `api.post<T>(path: string, body: unknown): Promise<T>` — all using `credentials: 'include'` fetch so the session cookie is sent

- [ ] **Step 1: Scaffold Vite React-TS app**

```bash
cd /Users/frontend/workspace/me-github/vault
npm create vite@latest frontend -- --template react-ts
cd frontend
npm install
```

- [ ] **Step 2: Write `src/api/client.ts`**

```typescript
const BASE = "/api";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
  });
  if (!res.ok) {
    throw new Error(`Request to ${path} failed: ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  login: (username: string, password: string) =>
    request<void>("/login", { method: "POST", body: JSON.stringify({ username, password }) }),
  logout: () => request<void>("/logout", { method: "POST" }),
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) =>
    request<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  del: (path: string) => request<void>(path, { method: "DELETE" }),
};
```

- [ ] **Step 3: Write `src/pages/Login.tsx`**

```tsx
import { useState } from "react";
import { api } from "../api/client";

export function Login({ onSuccess }: { onSuccess: () => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      await api.login(username, password);
      onSuccess();
    } catch {
      setError("Invalid credentials");
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <h1>Vault</h1>
      <input placeholder="Username" value={username} onChange={(e) => setUsername(e.target.value)} />
      <input placeholder="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
      {error && <p role="alert">{error}</p>}
      <button type="submit">Log in</button>
    </form>
  );
}
```

- [ ] **Step 4: Verify dev server boots**

Run: `cd frontend && npm run dev`
Expected: Vite dev server starts on localhost, page renders the login form with no console errors (proxy `/api` to `localhost:8090` in `vite.config.ts` via `server.proxy`)

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add frontend
git commit -m "feat: scaffold frontend with API client and login page"
```

---

### Task 10: Dashboard — companies list/create/delete

**Files:**
- Create: `frontend/src/pages/Dashboard.tsx`
- Modify: `frontend/src/main.tsx` (wire Login -> Dashboard on success, session-check on load)

**Interfaces:**
- Consumes: `api.get`, `api.post`, `api.del` (Task 9)
- Produces: `Dashboard` component rendering a company list with add/delete controls, and a "selected company" state passed to Task 11's credentials view

- [ ] **Step 1: Write `Dashboard.tsx`**

```tsx
import { useEffect, useState } from "react";
import { api } from "../api/client";

interface Company {
  id: number;
  name: string;
}

export function Dashboard() {
  const [companies, setCompanies] = useState<Company[]>([]);
  const [newName, setNewName] = useState("");
  const [selected, setSelected] = useState<Company | null>(null);

  async function refresh() {
    setCompanies(await api.get<Company[]>("/companies"));
  }

  useEffect(() => {
    refresh();
  }, []);

  async function addCompany(e: React.FormEvent) {
    e.preventDefault();
    if (!newName.trim()) return;
    await api.post("/companies", { name: newName });
    setNewName("");
    refresh();
  }

  async function deleteCompany(id: number) {
    await api.del(`/companies/${id}`);
    if (selected?.id === id) setSelected(null);
    refresh();
  }

  return (
    <div>
      <h2>Companies</h2>
      <form onSubmit={addCompany}>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Company name" />
        <button type="submit">Add</button>
      </form>
      <ul>
        {companies.map((c) => (
          <li key={c.id}>
            <button onClick={() => setSelected(c)}>{c.name}</button>
            <button onClick={() => deleteCompany(c.id)}>Delete</button>
          </li>
        ))}
      </ul>
      {selected && <p>Selected: {selected.name} (credentials view added in Task 11)</p>}
    </div>
  );
}
```

- [ ] **Step 2: Wire it up in `main.tsx`**

```tsx
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";

function App() {
  const [loggedIn, setLoggedIn] = useState(false);
  return loggedIn ? <Dashboard /> : <Login onSuccess={() => setLoggedIn(true)} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
```

- [ ] **Step 3: Manual verification**

Run: `cd frontend && npm run dev` (with backend running from Task 8)
Expected: log in, add a company, see it in the list, delete it, list updates

- [ ] **Step 4: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add frontend/src/pages/Dashboard.tsx frontend/src/main.tsx
git commit -m "feat: add dashboard with company list/create/delete"
```

---

### Task 11: Credential list and type-specific forms (incl. QR paste/drop)

**Files:**
- Create: `frontend/src/components/CredentialForm.tsx`
- Create: `frontend/src/components/CredentialCard.tsx`
- Modify: `frontend/src/pages/Dashboard.tsx` (render `CredentialCard` list + `CredentialForm` for the selected company)

**Interfaces:**
- Consumes: `api.get/post/put/del` (Task 9), selected `Company` (Task 10)
- Produces: `CredentialForm({ companyId, onSaved }: { companyId: number; onSaved: () => void })`, `CredentialCard({ credential }: { credential: Credential })` with a reveal button calling `POST /credentials/:id/reveal`

- [ ] **Step 1: Write `CredentialForm.tsx`**

```tsx
import { useState } from "react";
import { api } from "../api/client";

type CredType = "database" | "gmail" | "email" | "google_auth" | "tesla" | "server_env" | "qr";

export function CredentialForm({ companyId, onSaved }: { companyId: number; onSaved: () => void }) {
  const [type, setType] = useState<CredType>("gmail");
  const [label, setLabel] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});

  function setField(key: string, value: string) {
    setFields((f) => ({ ...f, [key]: value }));
  }

  function handlePaste(e: React.ClipboardEvent) {
    const item = Array.from(e.clipboardData.items).find((i) => i.type.startsWith("image/"));
    if (!item) return;
    const file = item.getAsFile();
    if (!file) return;
    readImageAsBase64(file);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) readImageAsBase64(file);
  }

  function readImageAsBase64(file: File) {
    const reader = new FileReader();
    reader.onload = () => setField("image_base64", (reader.result as string).split(",")[1]);
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await api.post(`/companies/${companyId}/credentials`, { type, label, payload: fields });
    setLabel("");
    setFields({});
    onSaved();
  }

  return (
    <form onSubmit={handleSubmit}>
      <select value={type} onChange={(e) => setType(e.target.value as CredType)}>
        <option value="database">Database</option>
        <option value="gmail">Gmail</option>
        <option value="email">Email</option>
        <option value="google_auth">Google Auth</option>
        <option value="tesla">Tesla</option>
        <option value="server_env">Server / Env</option>
        <option value="qr">QR Code</option>
      </select>
      <input placeholder="Label" value={label} onChange={(e) => setLabel(e.target.value)} />

      {type === "database" && (
        <>
          <input placeholder="DB type (postgres/cassandra/oracle)" onChange={(e) => setField("db_type", e.target.value)} />
          <input placeholder="Host" onChange={(e) => setField("host", e.target.value)} />
          <input placeholder="Port" onChange={(e) => setField("port", e.target.value)} />
          <input placeholder="Database name" onChange={(e) => setField("db_name", e.target.value)} />
          <input placeholder="Schema" onChange={(e) => setField("schema", e.target.value)} />
          <input placeholder="Username" onChange={(e) => setField("username", e.target.value)} />
          <input placeholder="Password" type="password" onChange={(e) => setField("password", e.target.value)} />
        </>
      )}

      {["gmail", "email", "google_auth", "tesla"].includes(type) && (
        <>
          <input placeholder="Username / Email" onChange={(e) => setField("username_or_email", e.target.value)} />
          <input placeholder="Password" type="password" onChange={(e) => setField("password", e.target.value)} />
        </>
      )}

      {type === "server_env" && (
        <>
          <input placeholder="Server name" onChange={(e) => setField("server_name", e.target.value)} />
          <input placeholder="Environment" onChange={(e) => setField("environment", e.target.value)} />
          <textarea placeholder="Env file contents" onChange={(e) => setField("env_file_contents", e.target.value)} />
        </>
      )}

      {type === "qr" && (
        <div onPaste={handlePaste} onDrop={handleDrop} onDragOver={(e) => e.preventDefault()} tabIndex={0}>
          {fields.image_base64 ? "Image ready" : "Paste or drop a QR PNG here"}
        </div>
      )}

      <button type="submit">Save</button>
    </form>
  );
}
```

- [ ] **Step 2: Write `CredentialCard.tsx`**

```tsx
import { useState } from "react";
import { api } from "../api/client";

interface Credential {
  id: number;
  type: string;
  label: string;
}

export function CredentialCard({ credential }: { credential: Credential }) {
  const [revealed, setRevealed] = useState<Record<string, string> | null>(null);

  async function reveal() {
    const payload = await api.post<Record<string, string>>(`/credentials/${credential.id}/reveal`, {});
    setRevealed(payload);
  }

  function copy(value: string) {
    navigator.clipboard.writeText(value);
  }

  return (
    <div>
      <strong>{credential.label}</strong> ({credential.type})
      {!revealed && <button onClick={reveal}>Reveal</button>}
      {revealed && (
        <ul>
          {Object.entries(revealed).map(([k, v]) => (
            <li key={k}>
              {k}: {v} <button onClick={() => copy(v)}>Copy</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Wire into `Dashboard.tsx`**

Replace the `{selected && <p>...</p>}` block from Task 10 with:

```tsx
{selected && <CredentialsPanel companyId={selected.id} />}
```

Add above the `Dashboard` component:

```tsx
function CredentialsPanel({ companyId }: { companyId: number }) {
  const [credentials, setCredentials] = useState<{ id: number; type: string; label: string }[]>([]);

  async function refresh() {
    setCredentials(await api.get(`/companies/${companyId}/credentials`));
  }

  useEffect(() => {
    refresh();
  }, [companyId]);

  return (
    <div>
      <h3>Credentials</h3>
      {credentials.map((c) => (
        <CredentialCard key={c.id} credential={c} />
      ))}
      <CredentialForm companyId={companyId} onSaved={refresh} />
    </div>
  );
}
```

Add the imports: `import { CredentialForm } from "../components/CredentialForm";` and `import { CredentialCard } from "../components/CredentialCard";`.

- [ ] **Step 4: Manual verification**

Run: `npm run dev` (frontend + backend both running)
Expected: select a company, add a `gmail` credential, see it listed without the password showing, click Reveal, see the password, click Copy, paste elsewhere to confirm it copied. Repeat once for `qr` type by pasting a screenshot.

- [ ] **Step 5: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add frontend/src/components frontend/src/pages/Dashboard.tsx
git commit -m "feat: add credential list, type-specific forms, and reveal/copy"
```

---

### Task 12: Deployment configuration

**Files:**
- Create: `deploy/vault.service`
- Create: `deploy/Caddyfile.snippet`

**Interfaces:** none (ops artifacts, not consumed by app code)

- [ ] **Step 1: Write the systemd unit**

`deploy/vault.service`:

```ini
[Unit]
Description=Vault backend
After=network.target postgresql.service

[Service]
Type=simple
User=vault
WorkingDirectory=/opt/vault/backend
EnvironmentFile=/opt/vault/backend/.env
ExecStart=/opt/vault/backend/vault-server
Restart=on-failure

[Install]
WantedBy=multi-user.target
```

- [ ] **Step 2: Write the Caddy snippet**

`deploy/Caddyfile.snippet`:

```
vault.myteslahubs.com {
	handle /api/* {
		reverse_proxy localhost:8090
	}
	handle {
		root * /opt/vault/frontend/dist
		try_files {path} /index.html
		file_server
	}
}
```

- [ ] **Step 3: Commit**

```bash
cd /Users/frontend/workspace/me-github/vault
git add deploy
git commit -m "chore: add systemd unit and Caddy config for deployment"
```

*(Actual deployment to 157.180.73.79 — copying the binary/build, installing the systemd unit, adding the Caddy block, and pointing DNS/Cloudflare at `vault.myteslahubs.com` — is a manual follow-up step once this plan's tasks are done and reviewed, not automated as part of this plan.)*

---

## Self-Review Notes

- **Spec coverage:** single-admin login (Task 5), AES-256-GCM encryption (Task 3, used in Task 7), companies + credentials data model (Task 4, migration in Task 2), all 7 credential types supported in the frontend form (Task 11) and backend `ValidTypes` (Task 4), QR base64-in-DB (Task 7 payload, Task 11 paste/drop), reveal-on-demand with masked list (Task 7 `Reveal` + test asserting list never leaks payload), copy-to-clipboard (Task 11 `CredentialCard`), deployment artifacts (Task 12). All spec sections have a task.
- **Placeholder fix applied:** the first draft of Task 6's test used a bogus `itoa` implementation; corrected inline in Step 1 to use `strconv.FormatInt`.
- **Type consistency:** `models.CredentialType` (Task 4) is used identically in Task 7's `Create` handler and Task 11's frontend `CredType` union (same seven string values). `auth.Service`'s method names (`Login`, `Logout`, `Middleware`) match their usage in Task 8's `router.go`.
