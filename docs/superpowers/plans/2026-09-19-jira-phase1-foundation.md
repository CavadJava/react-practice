# Jira Phase 1 — Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the `jira` monorepo skeleton with a shared Postgres schema, and implement JWT verification + Project CRUD + project membership/roles twice — once in a Go backend, once in a Java (Spring Boot) backend — against the identical API contract.

**Architecture:** Monorepo (`frontend/`, `backend-java/`, `backend-go/`, `db/`). Both backends read/write the same Postgres database and schema. Authentication is delegated to the existing `platform-identity-service` (identity.myteslahubs.com) — jira never issues its own JWTs. Each jira backend verifies the JWT locally using a shared HS256 secret (same approach platform-identity-service itself uses), then manages its own project-scoped roles (admin/member) independently of identity-service.

**Tech Stack:**
- Frontend: React (Vite), plain fetch, no state library yet
- Java backend: Gradle, Spring Boot 3.x, Spring Data JPA, Spring Security (JWT filter, not Spring Security's own login), Postgres driver
- Go backend: chi router, `database/sql` + `pgx` driver, `golang-jwt/jwt/v5`
- Database: Postgres, single shared schema, plain SQL migration files (no ORM-generated migrations, so both backends stay honest about schema)

## Global Constraints

- Both backends MUST implement the identical REST contract defined in Task 1 (same paths, same request/response JSON shapes, same status codes) — this is the entire point of the project.
- Both backends MUST connect to the same Postgres database/schema. Never let one backend's migrations diverge from the other's.
- JWT verification MUST be local (no network call to identity-service per request) using a shared secret placed in each backend's own `.env` — mirrors how platform-identity-service signs its own tokens (HS256, claims `user_id` and `system_role`, see `internal/auth/jwt.go` in `go-project-practices`).
- jira manages its own project-scoped roles (`admin`/`member`) in its own tables — identity-service is never consulted for jira-specific authorization, only for "who is this user."
- No feature outside Project CRUD + membership/roles + JWT verification belongs in Phase 1 (no issues, no boards — that's Phase 2).

---

## File Structure

```
jira/
  db/
    migrations/
      001_init.sql              # projects, project_members tables
  backend-go/
    go.mod
    cmd/api/main.go             # wiring, router, env loading
    internal/
      config/config.go          # env vars: DB_URL, JWT_SECRET, PORT
      auth/
        claims.go               # Claims struct + Verify(secret, token)
        claims_test.go
      middleware/
        auth.go                 # RequireAuth chi middleware
        auth_test.go
      models/
        project.go               # Project, ProjectMember structs
      repository/
        project_repository.go
        project_repository_test.go
        membership_repository.go
        membership_repository_test.go
      handler/
        project_handler.go
        project_handler_test.go
        membership_handler.go
        membership_handler_test.go
    .env.example
  backend-java/
    build.gradle
    settings.gradle
    src/main/java/com/jira/
      JiraApplication.java
      config/SecurityConfig.java       # disables default login, wires JwtAuthFilter
      auth/JwtService.java             # verify(token) -> Claims
      auth/Claims.java
      auth/JwtAuthFilter.java
      model/Project.java
      model/ProjectMember.java
      repository/ProjectRepository.java
      repository/ProjectMemberRepository.java
      service/ProjectService.java
      service/MembershipService.java
      web/ProjectController.java
      web/MembershipController.java
      web/dto/*.java                    # request/response DTOs matching the contract
    src/test/java/com/jira/
      auth/JwtServiceTest.java
      service/ProjectServiceTest.java
      service/MembershipServiceTest.java
      web/ProjectControllerTest.java
      web/MembershipControllerTest.java
    src/main/resources/application.yml
    .env.example
  frontend/
    (not touched in Phase 1 — Phase 2 wires the board UI against this API)
```

---

## API Contract (both backends implement this identically)

All endpoints except `/health` require `Authorization: Bearer <jwt>`.

### `GET /health`
200 `{"status":"ok"}` — no auth.

### `POST /api/v1/projects`
Request: `{"name": "string", "key": "string"}` (key = short uppercase project code, e.g. "JIRA")
Response 201: `{"id":"uuid","name":"string","key":"string","created_by":"user-id","created_at":"RFC3339"}`
- Creates the project.
- Creates a `project_members` row for the caller with role `admin`.
Errors: 400 if name/key blank, 409 if key already exists, 401 if no/invalid token.

### `GET /api/v1/projects`
Response 200: `[{"id":...,"name":...,"key":...,"created_by":...,"created_at":...}, ...]`
- Returns only projects the caller is a member of.

### `GET /api/v1/projects/{id}`
Response 200: same shape as above single object.
Errors: 404 if not found or caller is not a member (don't leak existence).

### `POST /api/v1/projects/{id}/members`
Caller must be `admin` on that project.
Request: `{"user_id": "string", "role": "admin"|"member"}`
Response 201: `{"project_id":"uuid","user_id":"string","role":"string","created_at":"RFC3339"}`
Errors: 403 if caller isn't admin, 400 if role invalid, 409 if already a member, 404 if project not found.

### `GET /api/v1/projects/{id}/members`
Caller must be a member (any role).
Response 200: `[{"project_id":...,"user_id":...,"role":...,"created_at":...}, ...]`

### `PATCH /api/v1/projects/{id}/members/{userId}`
Caller must be `admin`.
Request: `{"role": "admin"|"member"}`
Response 200: updated member row.
Errors: 403 if not admin, 404 if member not found, 400 if this would leave the project with zero admins.

### `DELETE /api/v1/projects/{id}/members/{userId}`
Caller must be `admin`.
Response 204.
Errors: 403 if not admin, 404 if not found, 400 if removing the last admin.

---

## Task 1: Shared DB migration

**Files:**
- Create: `db/migrations/001_init.sql`

**Interfaces:**
- Produces: `projects` and `project_members` tables both backends read/write.

- [ ] **Step 1: Write the migration SQL**

```sql
-- db/migrations/001_init.sql
CREATE TABLE projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL,
    key TEXT NOT NULL UNIQUE,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE project_members (
    project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'member')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (project_id, user_id)
);

CREATE INDEX idx_project_members_user_id ON project_members(user_id);
```

- [ ] **Step 2: Apply it to a local Postgres instance to verify it runs clean**

Run: `psql "$DB_URL" -f db/migrations/001_init.sql`
Expected: `CREATE TABLE` x2, `CREATE INDEX` x1, no errors. If `gen_random_uuid()` errors with "function does not exist", run `CREATE EXTENSION IF NOT EXISTS pgcrypto;` first and add that line to the top of the migration file.

- [ ] **Step 3: Commit**

```bash
git add db/migrations/001_init.sql
git commit -m "feat(db): add projects and project_members schema"
```

---

## Task 2: Go backend — JWT verification

**Files:**
- Create: `backend-go/go.mod`
- Create: `backend-go/internal/auth/claims.go`
- Create: `backend-go/internal/auth/claims_test.go`
- Create: `backend-go/internal/middleware/auth.go`
- Create: `backend-go/internal/middleware/auth_test.go`
- Create: `backend-go/internal/config/config.go`

**Interfaces:**
- Produces: `auth.VerifyToken(secret string, tokenStr string) (*auth.Claims, error)`, `auth.Claims{UserID string, SystemRole string}`, `middleware.RequireAuth(secret string) func(http.Handler) http.Handler` which stores `*auth.Claims` in the request context under `middleware.CallerKey`, and `middleware.CallerFromContext(ctx context.Context) (*auth.Claims, bool)`.

- [ ] **Step 1: Init the Go module**

```bash
cd backend-go
go mod init jira/backend-go
go get github.com/golang-jwt/jwt/v5
go get github.com/go-chi/chi/v5
go get github.com/jackc/pgx/v5/stdlib
```

- [ ] **Step 2: Write the failing test for claims verification**

```go
// backend-go/internal/auth/claims_test.go
package auth

import (
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

func signToken(t *testing.T, secret string, claims Claims) string {
	t.Helper()
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	signed, err := token.SignedString([]byte(secret))
	if err != nil {
		t.Fatalf("failed to sign test token: %v", err)
	}
	return signed
}

func TestVerifyToken_ValidToken_ReturnsClaims(t *testing.T) {
	secret := "test-secret"
	claims := Claims{
		UserID:     "user-123",
		SystemRole: "user",
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
		},
	}
	tokenStr := signToken(t, secret, claims)

	got, err := VerifyToken(secret, tokenStr)
	if err != nil {
		t.Fatalf("expected no error, got %v", err)
	}
	if got.UserID != "user-123" {
		t.Errorf("expected UserID user-123, got %s", got.UserID)
	}
}

func TestVerifyToken_ExpiredToken_ReturnsError(t *testing.T) {
	secret := "test-secret"
	claims := Claims{
		UserID: "user-123",
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(-time.Hour)),
		},
	}
	tokenStr := signToken(t, secret, claims)

	_, err := VerifyToken(secret, tokenStr)
	if err == nil {
		t.Fatal("expected error for expired token, got nil")
	}
}

func TestVerifyToken_WrongSecret_ReturnsError(t *testing.T) {
	tokenStr := signToken(t, "correct-secret", Claims{UserID: "user-123"})

	_, err := VerifyToken("wrong-secret", tokenStr)
	if err == nil {
		t.Fatal("expected error for wrong secret, got nil")
	}
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend-go && go test ./internal/auth/... -v`
Expected: FAIL — `VerifyToken` and `Claims` undefined.

- [ ] **Step 4: Implement claims.go**

```go
// backend-go/internal/auth/claims.go
package auth

import (
	"errors"

	"github.com/golang-jwt/jwt/v5"
)

var ErrInvalidToken = errors.New("invalid or expired token")

// Claims mirrors the token shape issued by platform-identity-service:
// user_id identifies the caller, system_role is their platform-wide role
// (not to be confused with jira's own per-project admin/member role).
type Claims struct {
	UserID     string `json:"user_id"`
	SystemRole string `json:"system_role"`
	jwt.RegisteredClaims
}

// VerifyToken verifies a JWT signed by platform-identity-service using the
// shared HS256 secret. This never calls identity-service over the network —
// the secret is provisioned into this service's own environment.
func VerifyToken(secret string, tokenStr string) (*Claims, error) {
	claims := &Claims{}
	token, err := jwt.ParseWithClaims(tokenStr, claims, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, ErrInvalidToken
		}
		return []byte(secret), nil
	})
	if err != nil || !token.Valid {
		return nil, ErrInvalidToken
	}
	return claims, nil
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend-go && go test ./internal/auth/... -v`
Expected: PASS (all 3 tests)

- [ ] **Step 6: Write the failing test for RequireAuth middleware**

```go
// backend-go/internal/middleware/auth_test.go
package middleware

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"jira/backend-go/internal/auth"
	"github.com/golang-jwt/jwt/v5"
)

func TestRequireAuth_MissingHeader_Returns401(t *testing.T) {
	handler := RequireAuth("secret")(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
	}))
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusUnauthorized {
		t.Errorf("expected 401, got %d", rec.Code)
	}
}

func TestRequireAuth_ValidToken_CallsNextWithCallerInContext(t *testing.T) {
	secret := "secret"
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, auth.Claims{
		UserID: "user-123",
		RegisteredClaims: jwt.RegisteredClaims{
			ExpiresAt: jwt.NewNumericDate(time.Now().Add(time.Hour)),
		},
	})
	signed, _ := token.SignedString([]byte(secret))

	var gotUserID string
	handler := RequireAuth(secret)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		caller, ok := CallerFromContext(r.Context())
		if ok {
			gotUserID = caller.UserID
		}
		w.WriteHeader(http.StatusOK)
	}))
	req := httptest.NewRequest(http.MethodGet, "/", nil)
	req.Header.Set("Authorization", "Bearer "+signed)
	rec := httptest.NewRecorder()

	handler.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if gotUserID != "user-123" {
		t.Errorf("expected caller user-123 in context, got %q", gotUserID)
	}
}
```

- [ ] **Step 7: Run test to verify it fails**

Run: `cd backend-go && go test ./internal/middleware/... -v`
Expected: FAIL — `RequireAuth` and `CallerFromContext` undefined.

- [ ] **Step 8: Implement middleware/auth.go**

```go
// backend-go/internal/middleware/auth.go
package middleware

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"jira/backend-go/internal/auth"
)

type contextKey string

const CallerKey contextKey = "caller"

// RequireAuth verifies the bearer JWT locally against the shared secret
// and stores the resulting claims in the request context.
func RequireAuth(secret string) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			header := r.Header.Get("Authorization")
			token := strings.TrimPrefix(header, "Bearer ")
			if header == "" || token == header {
				writeAuthError(w, "missing or invalid authorization header")
				return
			}

			claims, err := auth.VerifyToken(secret, token)
			if err != nil {
				writeAuthError(w, "invalid or expired token")
				return
			}

			ctx := context.WithValue(r.Context(), CallerKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func CallerFromContext(ctx context.Context) (*auth.Claims, bool) {
	claims, ok := ctx.Value(CallerKey).(*auth.Claims)
	return claims, ok
}

func writeAuthError(w http.ResponseWriter, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusUnauthorized)
	json.NewEncoder(w).Encode(map[string]string{"error": "unauthorized", "message": message})
}
```

- [ ] **Step 9: Run test to verify it passes**

Run: `cd backend-go && go test ./internal/middleware/... -v`
Expected: PASS (both tests)

- [ ] **Step 10: Write config.go for env loading**

```go
// backend-go/internal/config/config.go
package config

import "os"

type Config struct {
	Port      string
	DBURL     string
	JWTSecret string
}

func Load() Config {
	return Config{
		Port:      getEnv("PORT", "8080"),
		DBURL:     getEnv("DB_URL", ""),
		JWTSecret: getEnv("JWT_SECRET", ""),
	}
}

func getEnv(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
```

- [ ] **Step 11: Commit**

```bash
git add backend-go/go.mod backend-go/go.sum backend-go/internal/auth backend-go/internal/middleware backend-go/internal/config
git commit -m "feat(go): add JWT verification and auth middleware"
```

---

## Task 3: Go backend — Project CRUD + membership

**Files:**
- Create: `backend-go/internal/models/project.go`
- Create: `backend-go/internal/repository/project_repository.go`
- Create: `backend-go/internal/repository/project_repository_test.go`
- Create: `backend-go/internal/repository/membership_repository.go`
- Create: `backend-go/internal/repository/membership_repository_test.go`
- Create: `backend-go/internal/handler/project_handler.go`
- Create: `backend-go/internal/handler/project_handler_test.go`
- Create: `backend-go/internal/handler/membership_handler.go`
- Create: `backend-go/internal/handler/membership_handler_test.go`
- Create: `backend-go/cmd/api/main.go`
- Create: `backend-go/.env.example`

**Interfaces:**
- Consumes: `middleware.RequireAuth(secret string) func(http.Handler) http.Handler`, `middleware.CallerFromContext(ctx) (*auth.Claims, bool)` from Task 2.
- Produces: `models.Project{ID, Name, Key, CreatedBy string, CreatedAt time.Time}`, `models.ProjectMember{ProjectID, UserID, Role string, CreatedAt time.Time}`, `repository.ProjectRepository` with `Create`, `List(userID string)`, `GetByID(id string)`, `repository.MembershipRepository` with `Add`, `List(projectID string)`, `Get(projectID, userID string)`, `UpdateRole`, `Remove`, `CountAdmins(projectID string)`.

Repository tests require a real Postgres connection (set `TEST_DB_URL` env var pointing at a scratch database with migration 001 applied) — this project tests repositories against real Postgres rather than mocking `database/sql`, since the whole point of Phase 1 is behavioral parity with the Java side against the same DB.

- [ ] **Step 1: Write models/project.go**

```go
// backend-go/internal/models/project.go
package models

import "time"

type Project struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Key       string    `json:"key"`
	CreatedBy string    `json:"created_by"`
	CreatedAt time.Time `json:"created_at"`
}

type ProjectMember struct {
	ProjectID string    `json:"project_id"`
	UserID    string    `json:"user_id"`
	Role      string    `json:"role"`
	CreatedAt time.Time `json:"created_at"`
}

const (
	RoleAdmin  = "admin"
	RoleMember = "member"
)
```

- [ ] **Step 2: Write the failing test for ProjectRepository**

```go
// backend-go/internal/repository/project_repository_test.go
package repository

import (
	"context"
	"database/sql"
	"os"
	"testing"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func openTestDB(t *testing.T) *sql.DB {
	t.Helper()
	url := os.Getenv("TEST_DB_URL")
	if url == "" {
		t.Skip("TEST_DB_URL not set, skipping repository test")
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatalf("failed to open test db: %v", err)
	}
	t.Cleanup(func() {
		db.Exec("DELETE FROM project_members")
		db.Exec("DELETE FROM projects")
		db.Close()
	})
	return db
}

func TestProjectRepository_CreateAndGetByID(t *testing.T) {
	db := openTestDB(t)
	repo := NewProjectRepository(db)
	ctx := context.Background()

	created, err := repo.Create(ctx, "Test Project", "TEST", "user-1")
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}
	if created.ID == "" {
		t.Fatal("expected generated ID, got empty string")
	}

	got, err := repo.GetByID(ctx, created.ID)
	if err != nil {
		t.Fatalf("GetByID failed: %v", err)
	}
	if got.Name != "Test Project" || got.Key != "TEST" {
		t.Errorf("got %+v, want name=Test Project key=TEST", got)
	}
}

func TestProjectRepository_Create_DuplicateKey_ReturnsError(t *testing.T) {
	db := openTestDB(t)
	repo := NewProjectRepository(db)
	ctx := context.Background()

	if _, err := repo.Create(ctx, "First", "DUP", "user-1"); err != nil {
		t.Fatalf("first Create failed: %v", err)
	}
	if _, err := repo.Create(ctx, "Second", "DUP", "user-1"); err == nil {
		t.Fatal("expected error for duplicate key, got nil")
	}
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend-go && TEST_DB_URL=postgres://... go test ./internal/repository/... -run ProjectRepository -v`
Expected: FAIL — `NewProjectRepository` undefined. (If `TEST_DB_URL` isn't set yet, set up a local scratch Postgres db first and apply `db/migrations/001_init.sql` to it.)

- [ ] **Step 4: Implement project_repository.go**

```go
// backend-go/internal/repository/project_repository.go
package repository

import (
	"context"
	"database/sql"

	"jira/backend-go/internal/models"
)

type ProjectRepository struct {
	db *sql.DB
}

func NewProjectRepository(db *sql.DB) *ProjectRepository {
	return &ProjectRepository{db: db}
}

func (r *ProjectRepository) Create(ctx context.Context, name, key, createdBy string) (*models.Project, error) {
	row := r.db.QueryRowContext(ctx,
		`INSERT INTO projects (name, key, created_by) VALUES ($1, $2, $3)
		 RETURNING id, name, key, created_by, created_at`,
		name, key, createdBy,
	)
	var p models.Project
	if err := row.Scan(&p.ID, &p.Name, &p.Key, &p.CreatedBy, &p.CreatedAt); err != nil {
		return nil, err
	}
	return &p, nil
}

func (r *ProjectRepository) GetByID(ctx context.Context, id string) (*models.Project, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT id, name, key, created_by, created_at FROM projects WHERE id = $1`, id,
	)
	var p models.Project
	if err := row.Scan(&p.ID, &p.Name, &p.Key, &p.CreatedBy, &p.CreatedAt); err != nil {
		return nil, err
	}
	return &p, nil
}

// List returns only projects the given user is a member of.
func (r *ProjectRepository) List(ctx context.Context, userID string) ([]models.Project, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT p.id, p.name, p.key, p.created_by, p.created_at
		 FROM projects p
		 JOIN project_members m ON m.project_id = p.id
		 WHERE m.user_id = $1
		 ORDER BY p.created_at DESC`, userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	projects := []models.Project{}
	for rows.Next() {
		var p models.Project
		if err := rows.Scan(&p.ID, &p.Name, &p.Key, &p.CreatedBy, &p.CreatedAt); err != nil {
			return nil, err
		}
		projects = append(projects, p)
	}
	return projects, rows.Err()
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend-go && TEST_DB_URL=postgres://... go test ./internal/repository/... -run ProjectRepository -v`
Expected: PASS (both tests)

- [ ] **Step 6: Write the failing test for MembershipRepository**

```go
// backend-go/internal/repository/membership_repository_test.go
package repository

import (
	"context"
	"testing"

	"jira/backend-go/internal/models"
)

func TestMembershipRepository_AddAndGet(t *testing.T) {
	db := openTestDB(t)
	projectRepo := NewProjectRepository(db)
	memberRepo := NewMembershipRepository(db)
	ctx := context.Background()

	project, _ := projectRepo.Create(ctx, "Test", "MTEST", "user-1")

	if err := memberRepo.Add(ctx, project.ID, "user-1", models.RoleAdmin); err != nil {
		t.Fatalf("Add failed: %v", err)
	}

	member, err := memberRepo.Get(ctx, project.ID, "user-1")
	if err != nil {
		t.Fatalf("Get failed: %v", err)
	}
	if member.Role != models.RoleAdmin {
		t.Errorf("expected role admin, got %s", member.Role)
	}
}

func TestMembershipRepository_CountAdmins(t *testing.T) {
	db := openTestDB(t)
	projectRepo := NewProjectRepository(db)
	memberRepo := NewMembershipRepository(db)
	ctx := context.Background()

	project, _ := projectRepo.Create(ctx, "Test", "CTEST", "user-1")
	memberRepo.Add(ctx, project.ID, "user-1", models.RoleAdmin)
	memberRepo.Add(ctx, project.ID, "user-2", models.RoleMember)

	count, err := memberRepo.CountAdmins(ctx, project.ID)
	if err != nil {
		t.Fatalf("CountAdmins failed: %v", err)
	}
	if count != 1 {
		t.Errorf("expected 1 admin, got %d", count)
	}
}
```

- [ ] **Step 7: Run test to verify it fails**

Run: `cd backend-go && TEST_DB_URL=postgres://... go test ./internal/repository/... -run MembershipRepository -v`
Expected: FAIL — `NewMembershipRepository` undefined.

- [ ] **Step 8: Implement membership_repository.go**

```go
// backend-go/internal/repository/membership_repository.go
package repository

import (
	"context"
	"database/sql"

	"jira/backend-go/internal/models"
)

type MembershipRepository struct {
	db *sql.DB
}

func NewMembershipRepository(db *sql.DB) *MembershipRepository {
	return &MembershipRepository{db: db}
}

func (r *MembershipRepository) Add(ctx context.Context, projectID, userID, role string) error {
	_, err := r.db.ExecContext(ctx,
		`INSERT INTO project_members (project_id, user_id, role) VALUES ($1, $2, $3)`,
		projectID, userID, role,
	)
	return err
}

func (r *MembershipRepository) Get(ctx context.Context, projectID, userID string) (*models.ProjectMember, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT project_id, user_id, role, created_at FROM project_members
		 WHERE project_id = $1 AND user_id = $2`, projectID, userID,
	)
	var m models.ProjectMember
	if err := row.Scan(&m.ProjectID, &m.UserID, &m.Role, &m.CreatedAt); err != nil {
		return nil, err
	}
	return &m, nil
}

func (r *MembershipRepository) List(ctx context.Context, projectID string) ([]models.ProjectMember, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT project_id, user_id, role, created_at FROM project_members
		 WHERE project_id = $1 ORDER BY created_at`, projectID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	members := []models.ProjectMember{}
	for rows.Next() {
		var m models.ProjectMember
		if err := rows.Scan(&m.ProjectID, &m.UserID, &m.Role, &m.CreatedAt); err != nil {
			return nil, err
		}
		members = append(members, m)
	}
	return members, rows.Err()
}

func (r *MembershipRepository) UpdateRole(ctx context.Context, projectID, userID, role string) error {
	_, err := r.db.ExecContext(ctx,
		`UPDATE project_members SET role = $1 WHERE project_id = $2 AND user_id = $3`,
		role, projectID, userID,
	)
	return err
}

func (r *MembershipRepository) Remove(ctx context.Context, projectID, userID string) error {
	_, err := r.db.ExecContext(ctx,
		`DELETE FROM project_members WHERE project_id = $1 AND user_id = $2`,
		projectID, userID,
	)
	return err
}

func (r *MembershipRepository) CountAdmins(ctx context.Context, projectID string) (int, error) {
	var count int
	err := r.db.QueryRowContext(ctx,
		`SELECT COUNT(*) FROM project_members WHERE project_id = $1 AND role = $2`,
		projectID, models.RoleAdmin,
	).Scan(&count)
	return count, err
}
```

- [ ] **Step 9: Run test to verify it passes**

Run: `cd backend-go && TEST_DB_URL=postgres://... go test ./internal/repository/... -run MembershipRepository -v`
Expected: PASS (both tests)

- [ ] **Step 10: Write the failing test for ProjectHandler.Create**

```go
// backend-go/internal/handler/project_handler_test.go
package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"jira/backend-go/internal/auth"
	"jira/backend-go/internal/middleware"
)

// fakeProjectService lets the handler test run without a real DB.
type fakeProjectService struct {
	createFn func(ctx context.Context, name, key, createdBy string) (*ProjectResponse, error)
}

func (f *fakeProjectService) Create(ctx context.Context, name, key, createdBy string) (*ProjectResponse, error) {
	return f.createFn(ctx, name, key, createdBy)
}

func withCaller(req *http.Request, userID string) *http.Request {
	ctx := context.WithValue(req.Context(), middleware.CallerKey, &auth.Claims{UserID: userID})
	return req.WithContext(ctx)
}

func TestProjectHandler_Create_ValidRequest_Returns201(t *testing.T) {
	svc := &fakeProjectService{
		createFn: func(ctx context.Context, name, key, createdBy string) (*ProjectResponse, error) {
			return &ProjectResponse{ID: "proj-1", Name: name, Key: key, CreatedBy: createdBy}, nil
		},
	}
	h := NewProjectHandler(svc)

	body, _ := json.Marshal(map[string]string{"name": "My Project", "key": "MP"})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects", bytes.NewReader(body))
	req = withCaller(req, "user-1")
	rec := httptest.NewRecorder()

	h.Create(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
	}
	var resp ProjectResponse
	json.Unmarshal(rec.Body.Bytes(), &resp)
	if resp.Key != "MP" {
		t.Errorf("expected key MP, got %s", resp.Key)
	}
}

func TestProjectHandler_Create_BlankName_Returns400(t *testing.T) {
	svc := &fakeProjectService{}
	h := NewProjectHandler(svc)

	body, _ := json.Marshal(map[string]string{"name": "", "key": "MP"})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects", bytes.NewReader(body))
	req = withCaller(req, "user-1")
	rec := httptest.NewRecorder()

	h.Create(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}
```

- [ ] **Step 11: Run test to verify it fails**

Run: `cd backend-go && go test ./internal/handler/... -run ProjectHandler -v`
Expected: FAIL — `ProjectResponse`, `NewProjectHandler` undefined.

- [ ] **Step 12: Implement project_handler.go (handler + inline service interface)**

```go
// backend-go/internal/handler/project_handler.go
package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"jira/backend-go/internal/middleware"
)

type ProjectResponse struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Key       string `json:"key"`
	CreatedBy string `json:"created_by"`
	CreatedAt string `json:"created_at"`
}

var ErrDuplicateKey = errors.New("project key already exists")
var ErrNotFound = errors.New("project not found")
var ErrForbidden = errors.New("caller lacks permission")

// ProjectService is the interface the handler depends on — implemented by
// service.ProjectService in production, faked in tests.
type ProjectService interface {
	Create(ctx context.Context, name, key, createdBy string) (*ProjectResponse, error)
	List(ctx context.Context, userID string) ([]ProjectResponse, error)
	Get(ctx context.Context, id, userID string) (*ProjectResponse, error)
}

type ProjectHandler struct {
	svc ProjectService
}

func NewProjectHandler(svc ProjectService) *ProjectHandler {
	return &ProjectHandler{svc: svc}
}

type createProjectRequest struct {
	Name string `json:"name"`
	Key  string `json:"key"`
}

func (h *ProjectHandler) Create(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req createProjectRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Name == "" || req.Key == "" {
		writeError(w, http.StatusBadRequest, "name and key are required")
		return
	}

	project, err := h.svc.Create(r.Context(), req.Name, req.Key, caller.UserID)
	if errors.Is(err, ErrDuplicateKey) {
		writeError(w, http.StatusConflict, "project key already exists")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create project")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(project)
}

func (h *ProjectHandler) List(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	projects, err := h.svc.List(r.Context(), caller.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list projects")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(projects)
}

func (h *ProjectHandler) Get(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	id := chi.URLParam(r, "id")

	project, err := h.svc.Get(r.Context(), id, caller.UserID)
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "project not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to get project")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(project)
}

func writeError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(map[string]string{"error": message})
}
```

- [ ] **Step 13: Run test to verify it passes**

Run: `cd backend-go && go test ./internal/handler/... -run ProjectHandler -v`
Expected: PASS (both tests)

- [ ] **Step 14: Write the failing test for MembershipHandler (admin-only enforcement)**

```go
// backend-go/internal/handler/membership_handler_test.go
package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

type fakeMembershipService struct {
	addFn func(ctx context.Context, projectID, callerID, targetUserID, role string) (*MemberResponse, error)
}

func (f *fakeMembershipService) Add(ctx context.Context, projectID, callerID, targetUserID, role string) (*MemberResponse, error) {
	return f.addFn(ctx, projectID, callerID, targetUserID, role)
}
func (f *fakeMembershipService) List(ctx context.Context, projectID, callerID string) ([]MemberResponse, error) {
	return nil, nil
}
func (f *fakeMembershipService) UpdateRole(ctx context.Context, projectID, callerID, targetUserID, role string) (*MemberResponse, error) {
	return nil, nil
}
func (f *fakeMembershipService) Remove(ctx context.Context, projectID, callerID, targetUserID string) error {
	return nil
}

func TestMembershipHandler_Add_CallerNotAdmin_Returns403(t *testing.T) {
	svc := &fakeMembershipService{
		addFn: func(ctx context.Context, projectID, callerID, targetUserID, role string) (*MemberResponse, error) {
			return nil, ErrForbidden
		},
	}
	h := NewMembershipHandler(svc)

	body, _ := json.Marshal(map[string]string{"user_id": "user-2", "role": "member"})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/members", bytes.NewReader(body))
	req = withCaller(req, "user-1")
	rec := httptest.NewRecorder()

	h.Add(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d", rec.Code)
	}
}

func TestMembershipHandler_Add_CallerIsAdmin_Returns201(t *testing.T) {
	svc := &fakeMembershipService{
		addFn: func(ctx context.Context, projectID, callerID, targetUserID, role string) (*MemberResponse, error) {
			return &MemberResponse{ProjectID: projectID, UserID: targetUserID, Role: role}, nil
		},
	}
	h := NewMembershipHandler(svc)

	body, _ := json.Marshal(map[string]string{"user_id": "user-2", "role": "member"})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/projects/proj-1/members", bytes.NewReader(body))
	req = withCaller(req, "user-1")
	rec := httptest.NewRecorder()

	h.Add(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
	}
}

var _ = errors.New // keep errors import used if fakeMembershipService grows
```

- [ ] **Step 15: Run test to verify it fails**

Run: `cd backend-go && go test ./internal/handler/... -run MembershipHandler -v`
Expected: FAIL — `MemberResponse`, `NewMembershipHandler` undefined.

- [ ] **Step 16: Implement membership_handler.go**

```go
// backend-go/internal/handler/membership_handler.go
package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"jira/backend-go/internal/middleware"
)

type MemberResponse struct {
	ProjectID string `json:"project_id"`
	UserID    string `json:"user_id"`
	Role      string `json:"role"`
	CreatedAt string `json:"created_at"`
}

// MembershipService is the interface the handler depends on. Each method
// takes callerID so the service can enforce "caller must be admin" —
// the handler itself makes no authorization decisions.
type MembershipService interface {
	Add(ctx context.Context, projectID, callerID, targetUserID, role string) (*MemberResponse, error)
	List(ctx context.Context, projectID, callerID string) ([]MemberResponse, error)
	UpdateRole(ctx context.Context, projectID, callerID, targetUserID, role string) (*MemberResponse, error)
	Remove(ctx context.Context, projectID, callerID, targetUserID string) error
}

type MembershipHandler struct {
	svc MembershipService
}

func NewMembershipHandler(svc MembershipService) *MembershipHandler {
	return &MembershipHandler{svc: svc}
}

type addMemberRequest struct {
	UserID string `json:"user_id"`
	Role   string `json:"role"`
}

func (h *MembershipHandler) Add(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	projectID := chi.URLParam(r, "id")

	var req addMemberRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Role != "admin" && req.Role != "member" {
		writeError(w, http.StatusBadRequest, "role must be admin or member")
		return
	}

	member, err := h.svc.Add(r.Context(), projectID, caller.UserID, req.UserID, req.Role)
	if errors.Is(err, ErrForbidden) {
		writeError(w, http.StatusForbidden, "caller is not a project admin")
		return
	}
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "project not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to add member")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(member)
}

func (h *MembershipHandler) List(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	projectID := chi.URLParam(r, "id")

	members, err := h.svc.List(r.Context(), projectID, caller.UserID)
	if errors.Is(err, ErrForbidden) {
		writeError(w, http.StatusForbidden, "caller is not a project member")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list members")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(members)
}

type updateRoleRequest struct {
	Role string `json:"role"`
}

func (h *MembershipHandler) UpdateRole(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	projectID := chi.URLParam(r, "id")
	targetUserID := chi.URLParam(r, "userId")

	var req updateRoleRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	member, err := h.svc.UpdateRole(r.Context(), projectID, caller.UserID, targetUserID, req.Role)
	if errors.Is(err, ErrForbidden) {
		writeError(w, http.StatusForbidden, "caller is not a project admin")
		return
	}
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "member not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(member)
}

func (h *MembershipHandler) Remove(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	projectID := chi.URLParam(r, "id")
	targetUserID := chi.URLParam(r, "userId")

	err := h.svc.Remove(r.Context(), projectID, caller.UserID, targetUserID)
	if errors.Is(err, ErrForbidden) {
		writeError(w, http.StatusForbidden, "caller is not a project admin")
		return
	}
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "member not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
```

- [ ] **Step 17: Run test to verify it passes**

Run: `cd backend-go && go test ./internal/handler/... -run MembershipHandler -v`
Expected: PASS (both tests)

- [ ] **Step 18: Write the service layer that implements ProjectService and MembershipService (wires repositories, enforces admin checks)**

Create `backend-go/internal/service/project_service.go`:

```go
// backend-go/internal/service/project_service.go
package service

import (
	"context"

	"jira/backend-go/internal/handler"
	"jira/backend-go/internal/models"
	"jira/backend-go/internal/repository"
)

type ProjectService struct {
	projects *repository.ProjectRepository
	members  *repository.MembershipRepository
}

func NewProjectService(projects *repository.ProjectRepository, members *repository.MembershipRepository) *ProjectService {
	return &ProjectService{projects: projects, members: members}
}

func (s *ProjectService) Create(ctx context.Context, name, key, createdBy string) (*handler.ProjectResponse, error) {
	p, err := s.projects.Create(ctx, name, key, createdBy)
	if err != nil {
		return nil, handler.ErrDuplicateKey
	}
	if err := s.members.Add(ctx, p.ID, createdBy, models.RoleAdmin); err != nil {
		return nil, err
	}
	return toProjectResponse(p), nil
}

func (s *ProjectService) List(ctx context.Context, userID string) ([]handler.ProjectResponse, error) {
	projects, err := s.projects.List(ctx, userID)
	if err != nil {
		return nil, err
	}
	responses := make([]handler.ProjectResponse, len(projects))
	for i, p := range projects {
		responses[i] = *toProjectResponse(&p)
	}
	return responses, nil
}

func (s *ProjectService) Get(ctx context.Context, id, userID string) (*handler.ProjectResponse, error) {
	if _, err := s.members.Get(ctx, id, userID); err != nil {
		return nil, handler.ErrNotFound
	}
	p, err := s.projects.GetByID(ctx, id)
	if err != nil {
		return nil, handler.ErrNotFound
	}
	return toProjectResponse(p), nil
}

func toProjectResponse(p *models.Project) *handler.ProjectResponse {
	return &handler.ProjectResponse{
		ID:        p.ID,
		Name:      p.Name,
		Key:       p.Key,
		CreatedBy: p.CreatedBy,
		CreatedAt: p.CreatedAt.Format("2006-01-02T15:04:05Z07:00"),
	}
}
```

Create `backend-go/internal/service/membership_service.go`:

```go
// backend-go/internal/service/membership_service.go
package service

import (
	"context"
	"errors"

	"jira/backend-go/internal/handler"
	"jira/backend-go/internal/models"
	"jira/backend-go/internal/repository"
)

var ErrLastAdmin = errors.New("cannot leave project with zero admins")

type MembershipService struct {
	members *repository.MembershipRepository
}

func NewMembershipService(members *repository.MembershipRepository) *MembershipService {
	return &MembershipService{members: members}
}

func (s *MembershipService) requireAdmin(ctx context.Context, projectID, callerID string) error {
	caller, err := s.members.Get(ctx, projectID, callerID)
	if err != nil {
		return handler.ErrNotFound
	}
	if caller.Role != models.RoleAdmin {
		return handler.ErrForbidden
	}
	return nil
}

func (s *MembershipService) Add(ctx context.Context, projectID, callerID, targetUserID, role string) (*handler.MemberResponse, error) {
	if err := s.requireAdmin(ctx, projectID, callerID); err != nil {
		return nil, err
	}
	if err := s.members.Add(ctx, projectID, targetUserID, role); err != nil {
		return nil, err
	}
	m, err := s.members.Get(ctx, projectID, targetUserID)
	if err != nil {
		return nil, err
	}
	return toMemberResponse(m), nil
}

func (s *MembershipService) List(ctx context.Context, projectID, callerID string) ([]handler.MemberResponse, error) {
	if _, err := s.members.Get(ctx, projectID, callerID); err != nil {
		return nil, handler.ErrForbidden
	}
	members, err := s.members.List(ctx, projectID)
	if err != nil {
		return nil, err
	}
	responses := make([]handler.MemberResponse, len(members))
	for i, m := range members {
		responses[i] = *toMemberResponse(&m)
	}
	return responses, nil
}

func (s *MembershipService) UpdateRole(ctx context.Context, projectID, callerID, targetUserID, role string) (*handler.MemberResponse, error) {
	if err := s.requireAdmin(ctx, projectID, callerID); err != nil {
		return nil, err
	}
	if role != models.RoleAdmin && role != models.RoleMember {
		return nil, errors.New("role must be admin or member")
	}
	if role == models.RoleMember {
		if err := s.guardLastAdmin(ctx, projectID, targetUserID); err != nil {
			return nil, err
		}
	}
	if err := s.members.UpdateRole(ctx, projectID, targetUserID, role); err != nil {
		return nil, err
	}
	m, err := s.members.Get(ctx, projectID, targetUserID)
	if err != nil {
		return nil, handler.ErrNotFound
	}
	return toMemberResponse(m), nil
}

func (s *MembershipService) Remove(ctx context.Context, projectID, callerID, targetUserID string) error {
	if err := s.requireAdmin(ctx, projectID, callerID); err != nil {
		return err
	}
	if err := s.guardLastAdmin(ctx, projectID, targetUserID); err != nil {
		return err
	}
	return s.members.Remove(ctx, projectID, targetUserID)
}

// guardLastAdmin refuses to demote/remove targetUserID if they are
// currently the project's only admin.
func (s *MembershipService) guardLastAdmin(ctx context.Context, projectID, targetUserID string) error {
	target, err := s.members.Get(ctx, projectID, targetUserID)
	if err != nil {
		return handler.ErrNotFound
	}
	if target.Role != models.RoleAdmin {
		return nil
	}
	count, err := s.members.CountAdmins(ctx, projectID)
	if err != nil {
		return err
	}
	if count <= 1 {
		return ErrLastAdmin
	}
	return nil
}

func toMemberResponse(m *models.ProjectMember) *handler.MemberResponse {
	return &handler.MemberResponse{
		ProjectID: m.ProjectID,
		UserID:    m.UserID,
		Role:      m.Role,
		CreatedAt: m.CreatedAt.Format("2006-01-02T15:04:05Z07:00"),
	}
}
```

- [ ] **Step 19: Write cmd/api/main.go wiring it all together**

```go
// backend-go/cmd/api/main.go
package main

import (
	"database/sql"
	"encoding/json"
	"log"
	"net/http"

	"github.com/go-chi/chi/v5"
	_ "github.com/jackc/pgx/v5/stdlib"

	"jira/backend-go/internal/config"
	appmiddleware "jira/backend-go/internal/handler"
	"jira/backend-go/internal/middleware"
	"jira/backend-go/internal/repository"
	"jira/backend-go/internal/service"
)

func main() {
	cfg := config.Load()

	db, err := sql.Open("pgx", cfg.DBURL)
	if err != nil {
		log.Fatalf("failed to connect to db: %v", err)
	}
	defer db.Close()

	projectRepo := repository.NewProjectRepository(db)
	membershipRepo := repository.NewMembershipRepository(db)
	projectSvc := service.NewProjectService(projectRepo, membershipRepo)
	membershipSvc := service.NewMembershipService(membershipRepo)
	projectHandler := appmiddleware.NewProjectHandler(projectSvc)
	membershipHandler := appmiddleware.NewMembershipHandler(membershipSvc)

	r := chi.NewRouter()
	r.Get("/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	})

	r.Route("/api/v1", func(r chi.Router) {
		r.Use(middleware.RequireAuth(cfg.JWTSecret))
		r.Post("/projects", projectHandler.Create)
		r.Get("/projects", projectHandler.List)
		r.Get("/projects/{id}", projectHandler.Get)
		r.Post("/projects/{id}/members", membershipHandler.Add)
		r.Get("/projects/{id}/members", membershipHandler.List)
		r.Patch("/projects/{id}/members/{userId}", membershipHandler.UpdateRole)
		r.Delete("/projects/{id}/members/{userId}", membershipHandler.Remove)
	})

	log.Printf("jira backend-go listening on :%s", cfg.Port)
	log.Fatal(http.ListenAndServe(":"+cfg.Port, r))
}
```

- [ ] **Step 20: Write .env.example**

```
# backend-go/.env.example
PORT=8080
DB_URL=postgres://user:password@localhost:5432/jira?sslmode=disable
JWT_SECRET=replace-with-the-same-secret-as-platform-identity-service
```

- [ ] **Step 21: Build to catch wiring errors**

Run: `cd backend-go && go build ./...`
Expected: builds clean, no errors.

- [ ] **Step 22: Run the full Go test suite**

Run: `cd backend-go && go test ./... -v`
Expected: all tests pass (repository tests skip if `TEST_DB_URL` unset, everything else runs).

- [ ] **Step 23: Commit**

```bash
git add backend-go/
git commit -m "feat(go): add project CRUD and membership endpoints"
```

---

## Task 4: Java backend — JWT verification

**Files:**
- Create: `backend-java/build.gradle`
- Create: `backend-java/settings.gradle`
- Create: `backend-java/src/main/java/com/jira/JiraApplication.java`
- Create: `backend-java/src/main/java/com/jira/auth/Claims.java`
- Create: `backend-java/src/main/java/com/jira/auth/JwtService.java`
- Create: `backend-java/src/test/java/com/jira/auth/JwtServiceTest.java`
- Create: `backend-java/src/main/java/com/jira/auth/JwtAuthFilter.java`
- Create: `backend-java/src/main/java/com/jira/config/SecurityConfig.java`
- Create: `backend-java/src/main/resources/application.yml`
- Create: `backend-java/.env.example`

**Interfaces:**
- Produces: `com.jira.auth.Claims{String userId, String systemRole}`, `com.jira.auth.JwtService.verify(String token) -> Claims` (throws `JwtException`/`InvalidTokenException`), a `JwtAuthFilter` that populates Spring Security's `SecurityContext` with the caller so controllers can read it via `@AuthenticationPrincipal` or `SecurityContextHolder`.

- [ ] **Step 1: Write build.gradle**

```groovy
// backend-java/build.gradle
plugins {
    id 'java'
    id 'org.springframework.boot' version '3.3.0'
    id 'io.spring.dependency-management' version '1.1.5'
}

group = 'com.jira'
version = '0.0.1'
sourceCompatibility = '21'

repositories {
    mavenCentral()
}

dependencies {
    implementation 'org.springframework.boot:spring-boot-starter-web'
    implementation 'org.springframework.boot:spring-boot-starter-data-jpa'
    implementation 'org.springframework.boot:spring-boot-starter-security'
    implementation 'org.postgresql:postgresql'
    implementation 'io.jsonwebtoken:jjwt-api:0.12.6'
    runtimeOnly 'io.jsonwebtoken:jjwt-impl:0.12.6'
    runtimeOnly 'io.jsonwebtoken:jjwt-jackson:0.12.6'
    testImplementation 'org.springframework.boot:spring-boot-starter-test'
    testImplementation 'org.springframework.security:spring-security-test'
}

tasks.named('test') {
    useJUnitPlatform()
}
```

```groovy
// backend-java/settings.gradle
rootProject.name = 'jira-backend'
```

- [ ] **Step 2: Write the failing test for JwtService**

```java
// backend-java/src/test/java/com/jira/auth/JwtServiceTest.java
package com.jira.auth;

import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.Test;

import javax.crypto.SecretKey;
import java.time.Instant;
import java.util.Date;

import static org.junit.jupiter.api.Assertions.*;

class JwtServiceTest {

    private static final String SECRET = "test-secret-value-needs-32-bytes-min";

    private String signToken(String userId, String systemRole, Instant expiresAt) {
        SecretKey key = Keys.hmacShaKeyFor(SECRET.getBytes());
        return Jwts.builder()
                .claim("user_id", userId)
                .claim("system_role", systemRole)
                .expiration(Date.from(expiresAt))
                .signWith(key)
                .compact();
    }

    @Test
    void verify_validToken_returnsClaims() {
        JwtService service = new JwtService(SECRET);
        String token = signToken("user-123", "user", Instant.now().plusSeconds(3600));

        Claims claims = service.verify(token);

        assertEquals("user-123", claims.userId());
        assertEquals("user", claims.systemRole());
    }

    @Test
    void verify_expiredToken_throws() {
        JwtService service = new JwtService(SECRET);
        String token = signToken("user-123", "user", Instant.now().minusSeconds(3600));

        assertThrows(InvalidTokenException.class, () -> service.verify(token));
    }

    @Test
    void verify_wrongSecret_throws() {
        JwtService signer = new JwtService("a-completely-different-secret-32bytes");
        String token = signToken("user-123", "user", Instant.now().plusSeconds(3600));
        JwtService verifier = new JwtService(SECRET);

        assertThrows(InvalidTokenException.class, () -> verifier.verify(token));
    }
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.auth.JwtServiceTest"`
Expected: FAIL — compilation error, `Claims`, `JwtService`, `InvalidTokenException` don't exist.

- [ ] **Step 4: Implement Claims.java**

```java
// backend-java/src/main/java/com/jira/auth/Claims.java
package com.jira.auth;

/**
 * Mirrors the token shape issued by platform-identity-service: userId
 * identifies the caller, systemRole is their platform-wide role (distinct
 * from jira's own per-project admin/member role).
 */
public record Claims(String userId, String systemRole) {
}
```

- [ ] **Step 5: Implement InvalidTokenException.java**

```java
// backend-java/src/main/java/com/jira/auth/InvalidTokenException.java
package com.jira.auth;

public class InvalidTokenException extends RuntimeException {
    public InvalidTokenException(String message, Throwable cause) {
        super(message, cause);
    }
}
```

- [ ] **Step 6: Implement JwtService.java**

```java
// backend-java/src/main/java/com/jira/auth/JwtService.java
package com.jira.auth;

import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import javax.crypto.SecretKey;

/**
 * Verifies JWTs signed by platform-identity-service using the shared
 * HS256 secret. This never calls identity-service over the network — the
 * secret is provisioned into this service's own environment.
 */
@Service
public class JwtService {

    private final SecretKey key;

    public JwtService(@Value("${jira.jwt-secret}") String secret) {
        this.key = Keys.hmacShaKeyFor(secret.getBytes());
    }

    public Claims verify(String token) {
        try {
            var jws = Jwts.parser().verifyWith(key).build().parseSignedClaims(token);
            var body = jws.getPayload();
            String userId = body.get("user_id", String.class);
            String systemRole = body.get("system_role", String.class);
            return new Claims(userId, systemRole);
        } catch (JwtException | IllegalArgumentException e) {
            throw new InvalidTokenException("invalid or expired token", e);
        }
    }
}
```

- [ ] **Step 7: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.auth.JwtServiceTest"`
Expected: PASS (all 3 tests)

- [ ] **Step 8: Implement JwtAuthFilter.java**

```java
// backend-java/src/main/java/com/jira/auth/JwtAuthFilter.java
package com.jira.auth;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.List;

/**
 * Verifies the bearer JWT locally and, on success, populates Spring
 * Security's context with the caller's Claims as the authentication
 * principal. Controllers read the caller via
 * (Claims) SecurityContextHolder.getContext().getAuthentication().getPrincipal().
 */
@Component
public class JwtAuthFilter extends OncePerRequestFilter {

    private final JwtService jwtService;

    public JwtAuthFilter(JwtService jwtService) {
        this.jwtService = jwtService;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        String header = request.getHeader("Authorization");
        if (header != null && header.startsWith("Bearer ")) {
            String token = header.substring("Bearer ".length());
            try {
                Claims claims = jwtService.verify(token);
                var authentication = new UsernamePasswordAuthenticationToken(claims, null, List.of());
                SecurityContextHolder.getContext().setAuthentication(authentication);
            } catch (InvalidTokenException e) {
                // leave unauthenticated; SecurityConfig's authorizeHttpRequests
                // will reject with 401 for endpoints that require auth.
            }
        }
        chain.doFilter(request, response);
    }
}
```

- [ ] **Step 9: Implement SecurityConfig.java**

```java
// backend-java/src/main/java/com/jira/config/SecurityConfig.java
package com.jira.config;

import com.jira.auth.JwtAuthFilter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

    private final JwtAuthFilter jwtAuthFilter;

    public SecurityConfig(JwtAuthFilter jwtAuthFilter) {
        this.jwtAuthFilter = jwtAuthFilter;
    }

    @Bean
    public SecurityFilterChain filterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .sessionManagement(sm -> sm.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/health").permitAll()
                .anyRequest().authenticated()
            )
            .addFilterBefore(jwtAuthFilter, UsernamePasswordAuthenticationFilter.class);
        return http.build();
    }
}
```

- [ ] **Step 10: Write application.yml**

```yaml
# backend-java/src/main/resources/application.yml
server:
  port: ${PORT:8081}

spring:
  datasource:
    url: ${DB_URL:jdbc:postgresql://localhost:5432/jira}
    username: ${DB_USER:postgres}
    password: ${DB_PASSWORD:postgres}
  jpa:
    hibernate:
      ddl-auto: none
    open-in-view: false

jira:
  jwt-secret: ${JWT_SECRET:replace-with-the-same-secret-as-platform-identity-service}

spring.jackson.property-naming-strategy: SNAKE_CASE
```

Note `ddl-auto: none` — the schema is owned by `db/migrations/`, not by Hibernate. Both backends read the same hand-written schema.

Note `spring.jackson.property-naming-strategy: SNAKE_CASE` — the API contract in this plan uses snake_case JSON fields (`created_by`, `project_id`, `user_id`) to match the Go backend's struct tags exactly. Without this, Spring's default Jackson config serializes Java records as camelCase (`createdBy`) and the two backends would diverge on response shape, defeating the entire point of Phase 1.

- [ ] **Step 11: Write .env.example**

```
# backend-java/.env.example
PORT=8081
DB_URL=jdbc:postgresql://localhost:5432/jira
DB_USER=postgres
DB_PASSWORD=postgres
JWT_SECRET=replace-with-the-same-secret-as-platform-identity-service
```

- [ ] **Step 12: Write JiraApplication.java (entry point)**

```java
// backend-java/src/main/java/com/jira/JiraApplication.java
package com.jira;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class JiraApplication {
    public static void main(String[] args) {
        SpringApplication.run(JiraApplication.class, args);
    }
}
```

- [ ] **Step 13: Run the full test suite to confirm nothing else broke**

Run: `cd backend-java && ./gradlew test`
Expected: BUILD SUCCESSFUL, all tests pass.

- [ ] **Step 14: Commit**

```bash
git add backend-java/
git commit -m "feat(java): add JWT verification filter and security config"
```

---

## Task 5: Java backend — Project CRUD + membership

**Files:**
- Create: `backend-java/src/main/java/com/jira/model/Project.java`
- Create: `backend-java/src/main/java/com/jira/model/ProjectMember.java`
- Create: `backend-java/src/main/java/com/jira/model/ProjectMemberId.java`
- Create: `backend-java/src/main/java/com/jira/repository/ProjectRepository.java`
- Create: `backend-java/src/main/java/com/jira/repository/ProjectMemberRepository.java`
- Create: `backend-java/src/main/java/com/jira/service/ProjectService.java`
- Create: `backend-java/src/test/java/com/jira/service/ProjectServiceTest.java`
- Create: `backend-java/src/main/java/com/jira/service/MembershipService.java`
- Create: `backend-java/src/test/java/com/jira/service/MembershipServiceTest.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/ProjectResponse.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/MemberResponse.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/CreateProjectRequest.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/AddMemberRequest.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/UpdateRoleRequest.java`
- Create: `backend-java/src/main/java/com/jira/web/ProjectController.java`
- Create: `backend-java/src/test/java/com/jira/web/ProjectControllerTest.java`
- Create: `backend-java/src/main/java/com/jira/web/MembershipController.java`
- Create: `backend-java/src/test/java/com/jira/web/MembershipControllerTest.java`
- Create: `backend-java/src/main/java/com/jira/web/GlobalExceptionHandler.java`
- Create: `backend-java/src/main/java/com/jira/web/CallerContext.java`

**Interfaces:**
- Consumes: `JwtAuthFilter` populating `SecurityContextHolder` with `Claims` from Task 4.
- Produces: JPA entities `Project`, `ProjectMember` mapped onto the `projects`/`project_members` tables from Task 1; `ProjectService.create/list/get`, `MembershipService.add/list/updateRole/remove` throwing `ForbiddenException`/`NotFoundException`/`ConflictException`/`IllegalArgumentException` — same exception-to-HTTP-status mapping the Go handlers use.

- [ ] **Step 1: Write the JPA entities**

```java
// backend-java/src/main/java/com/jira/model/Project.java
package com.jira.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "projects")
public class Project {

    @Id
    @GeneratedValue
    private UUID id;

    @Column(nullable = false)
    private String name;

    @Column(nullable = false, unique = true)
    private String key;

    @Column(name = "created_by", nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    protected Project() {
    }

    public Project(String name, String key, String createdBy) {
        this.name = name;
        this.key = key;
        this.createdBy = createdBy;
        this.createdAt = OffsetDateTime.now();
    }

    public UUID getId() { return id; }
    public String getName() { return name; }
    public String getKey() { return key; }
    public String getCreatedBy() { return createdBy; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
```

```java
// backend-java/src/main/java/com/jira/model/ProjectMemberId.java
package com.jira.model;

import java.io.Serializable;
import java.util.Objects;
import java.util.UUID;

public class ProjectMemberId implements Serializable {
    private UUID projectId;
    private String userId;

    public ProjectMemberId() {
    }

    public ProjectMemberId(UUID projectId, String userId) {
        this.projectId = projectId;
        this.userId = userId;
    }

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (!(o instanceof ProjectMemberId that)) return false;
        return Objects.equals(projectId, that.projectId) && Objects.equals(userId, that.userId);
    }

    @Override
    public int hashCode() {
        return Objects.hash(projectId, userId);
    }
}
```

```java
// backend-java/src/main/java/com/jira/model/ProjectMember.java
package com.jira.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "project_members")
@IdClass(ProjectMemberId.class)
public class ProjectMember {

    public static final String ROLE_ADMIN = "admin";
    public static final String ROLE_MEMBER = "member";

    @Id
    @Column(name = "project_id")
    private UUID projectId;

    @Id
    @Column(name = "user_id")
    private String userId;

    @Column(nullable = false)
    private String role;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    protected ProjectMember() {
    }

    public ProjectMember(UUID projectId, String userId, String role) {
        this.projectId = projectId;
        this.userId = userId;
        this.role = role;
        this.createdAt = OffsetDateTime.now();
    }

    public UUID getProjectId() { return projectId; }
    public String getUserId() { return userId; }
    public String getRole() { return role; }
    public void setRole(String role) { this.role = role; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
}
```

- [ ] **Step 2: Write the repositories**

```java
// backend-java/src/main/java/com/jira/repository/ProjectRepository.java
package com.jira.repository;

import com.jira.model.Project;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.UUID;

public interface ProjectRepository extends JpaRepository<Project, UUID> {

    boolean existsByKey(String key);

    @Query("""
        SELECT p FROM Project p
        JOIN ProjectMember m ON m.projectId = p.id
        WHERE m.userId = :userId
        ORDER BY p.createdAt DESC
        """)
    List<Project> findAllForUser(String userId);
}
```

```java
// backend-java/src/main/java/com/jira/repository/ProjectMemberRepository.java
package com.jira.repository;

import com.jira.model.ProjectMember;
import com.jira.model.ProjectMemberId;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ProjectMemberRepository extends JpaRepository<ProjectMember, ProjectMemberId> {

    Optional<ProjectMember> findByProjectIdAndUserId(UUID projectId, String userId);

    List<ProjectMember> findByProjectId(UUID projectId);

    long countByProjectIdAndRole(UUID projectId, String role);
}
```

- [ ] **Step 3: Write DTOs**

```java
// backend-java/src/main/java/com/jira/web/dto/ProjectResponse.java
package com.jira.web.dto;

import com.jira.model.Project;
import java.time.OffsetDateTime;
import java.util.UUID;

public record ProjectResponse(UUID id, String name, String key, String createdBy, OffsetDateTime createdAt) {
    public static ProjectResponse from(Project p) {
        return new ProjectResponse(p.getId(), p.getName(), p.getKey(), p.getCreatedBy(), p.getCreatedAt());
    }
}
```

```java
// backend-java/src/main/java/com/jira/web/dto/MemberResponse.java
package com.jira.web.dto;

import com.jira.model.ProjectMember;
import java.time.OffsetDateTime;
import java.util.UUID;

public record MemberResponse(UUID projectId, String userId, String role, OffsetDateTime createdAt) {
    public static MemberResponse from(ProjectMember m) {
        return new MemberResponse(m.getProjectId(), m.getUserId(), m.getRole(), m.getCreatedAt());
    }
}
```

```java
// backend-java/src/main/java/com/jira/web/dto/CreateProjectRequest.java
package com.jira.web.dto;

public record CreateProjectRequest(String name, String key) {
}
```

```java
// backend-java/src/main/java/com/jira/web/dto/AddMemberRequest.java
package com.jira.web.dto;

public record AddMemberRequest(String userId, String role) {
}
```

```java
// backend-java/src/main/java/com/jira/web/dto/UpdateRoleRequest.java
package com.jira.web.dto;

public record UpdateRoleRequest(String role) {
}
```

- [ ] **Step 4: Write exception types**

```java
// backend-java/src/main/java/com/jira/service/ForbiddenException.java
package com.jira.service;

public class ForbiddenException extends RuntimeException {
    public ForbiddenException(String message) { super(message); }
}
```

```java
// backend-java/src/main/java/com/jira/service/NotFoundException.java
package com.jira.service;

public class NotFoundException extends RuntimeException {
    public NotFoundException(String message) { super(message); }
}
```

```java
// backend-java/src/main/java/com/jira/service/ConflictException.java
package com.jira.service;

public class ConflictException extends RuntimeException {
    public ConflictException(String message) { super(message); }
}
```

- [ ] **Step 5: Write the failing test for ProjectService**

```java
// backend-java/src/test/java/com/jira/service/ProjectServiceTest.java
package com.jira.service;

import com.jira.model.Project;
import com.jira.model.ProjectMember;
import com.jira.repository.ProjectMemberRepository;
import com.jira.repository.ProjectRepository;
import com.jira.web.dto.ProjectResponse;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ProjectServiceTest {

    private final ProjectRepository projectRepository = mock(ProjectRepository.class);
    private final ProjectMemberRepository memberRepository = mock(ProjectMemberRepository.class);
    private final ProjectService service = new ProjectService(projectRepository, memberRepository);

    @Test
    void create_newProject_addsCreatorAsAdmin() {
        when(projectRepository.existsByKey("JIRA")).thenReturn(false);
        when(projectRepository.save(any(Project.class))).thenAnswer(inv -> inv.getArgument(0));

        ProjectResponse response = service.create("Jira Clone", "JIRA", "user-1");

        assertEquals("JIRA", response.key());
        verify(memberRepository).save(argThat(m ->
            m.getUserId().equals("user-1") && m.getRole().equals(ProjectMember.ROLE_ADMIN)
        ));
    }

    @Test
    void create_duplicateKey_throwsConflict() {
        when(projectRepository.existsByKey("DUP")).thenReturn(true);

        assertThrows(ConflictException.class, () -> service.create("Name", "DUP", "user-1"));
    }

    @Test
    void list_returnsOnlyProjectsForUser() {
        Project p = new Project("Name", "KEY", "user-1");
        when(projectRepository.findAllForUser("user-1")).thenReturn(List.of(p));

        List<ProjectResponse> result = service.list("user-1");

        assertEquals(1, result.size());
        assertEquals("KEY", result.get(0).key());
    }
}
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.ProjectServiceTest"`
Expected: FAIL — `ProjectService` doesn't exist. (Add `testImplementation 'org.mockito:mockito-core:5.12.0'` to `build.gradle` dependencies if it's not already pulled in transitively by `spring-boot-starter-test` — it is by default, so this should already work.)

- [ ] **Step 7: Implement ProjectService.java**

```java
// backend-java/src/main/java/com/jira/service/ProjectService.java
package com.jira.service;

import com.jira.model.Project;
import com.jira.model.ProjectMember;
import com.jira.repository.ProjectMemberRepository;
import com.jira.repository.ProjectRepository;
import com.jira.web.dto.ProjectResponse;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
public class ProjectService {

    private final ProjectRepository projectRepository;
    private final ProjectMemberRepository memberRepository;

    public ProjectService(ProjectRepository projectRepository, ProjectMemberRepository memberRepository) {
        this.projectRepository = projectRepository;
        this.memberRepository = memberRepository;
    }

    public ProjectResponse create(String name, String key, String createdBy) {
        if (name == null || name.isBlank() || key == null || key.isBlank()) {
            throw new IllegalArgumentException("name and key are required");
        }
        if (projectRepository.existsByKey(key)) {
            throw new ConflictException("project key already exists");
        }
        Project project = projectRepository.save(new Project(name, key, createdBy));
        memberRepository.save(new ProjectMember(project.getId(), createdBy, ProjectMember.ROLE_ADMIN));
        return ProjectResponse.from(project);
    }

    public List<ProjectResponse> list(String userId) {
        return projectRepository.findAllForUser(userId).stream()
                .map(ProjectResponse::from)
                .toList();
    }

    public ProjectResponse get(UUID id, String userId) {
        memberRepository.findByProjectIdAndUserId(id, userId)
                .orElseThrow(() -> new NotFoundException("project not found"));
        Project project = projectRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("project not found"));
        return ProjectResponse.from(project);
    }
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.ProjectServiceTest"`
Expected: PASS (all 3 tests)

- [ ] **Step 9: Write the failing test for MembershipService**

```java
// backend-java/src/test/java/com/jira/service/MembershipServiceTest.java
package com.jira.service;

import com.jira.model.ProjectMember;
import com.jira.repository.ProjectMemberRepository;
import org.junit.jupiter.api.Test;

import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class MembershipServiceTest {

    private final ProjectMemberRepository memberRepository = mock(ProjectMemberRepository.class);
    private final MembershipService service = new MembershipService(memberRepository);

    private final UUID projectId = UUID.randomUUID();

    @Test
    void add_callerNotAdmin_throwsForbidden() {
        when(memberRepository.findByProjectIdAndUserId(projectId, "caller"))
                .thenReturn(Optional.of(new ProjectMember(projectId, "caller", ProjectMember.ROLE_MEMBER)));

        assertThrows(ForbiddenException.class,
                () -> service.add(projectId, "caller", "target", ProjectMember.ROLE_MEMBER));
    }

    @Test
    void add_callerIsAdmin_savesMember() {
        when(memberRepository.findByProjectIdAndUserId(projectId, "caller"))
                .thenReturn(Optional.of(new ProjectMember(projectId, "caller", ProjectMember.ROLE_ADMIN)));
        when(memberRepository.findByProjectIdAndUserId(projectId, "target"))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(new ProjectMember(projectId, "target", ProjectMember.ROLE_MEMBER)));

        var response = service.add(projectId, "caller", "target", ProjectMember.ROLE_MEMBER);

        assertEquals("target", response.userId());
        verify(memberRepository).save(any(ProjectMember.class));
    }

    @Test
    void remove_lastAdmin_throwsIllegalArgument() {
        when(memberRepository.findByProjectIdAndUserId(projectId, "caller"))
                .thenReturn(Optional.of(new ProjectMember(projectId, "caller", ProjectMember.ROLE_ADMIN)));
        when(memberRepository.findByProjectIdAndUserId(projectId, "caller"))
                .thenReturn(Optional.of(new ProjectMember(projectId, "caller", ProjectMember.ROLE_ADMIN)));
        when(memberRepository.countByProjectIdAndRole(projectId, ProjectMember.ROLE_ADMIN)).thenReturn(1L);

        assertThrows(IllegalArgumentException.class,
                () -> service.remove(projectId, "caller", "caller"));
    }
}
```

- [ ] **Step 10: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.MembershipServiceTest"`
Expected: FAIL — `MembershipService` doesn't exist.

- [ ] **Step 11: Implement MembershipService.java**

```java
// backend-java/src/main/java/com/jira/service/MembershipService.java
package com.jira.service;

import com.jira.model.ProjectMember;
import com.jira.repository.ProjectMemberRepository;
import com.jira.web.dto.MemberResponse;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
public class MembershipService {

    private final ProjectMemberRepository memberRepository;

    public MembershipService(ProjectMemberRepository memberRepository) {
        this.memberRepository = memberRepository;
    }

    private ProjectMember requireAdmin(UUID projectId, String callerId) {
        ProjectMember caller = memberRepository.findByProjectIdAndUserId(projectId, callerId)
                .orElseThrow(() -> new NotFoundException("project not found"));
        if (!ProjectMember.ROLE_ADMIN.equals(caller.getRole())) {
            throw new ForbiddenException("caller is not a project admin");
        }
        return caller;
    }

    public MemberResponse add(UUID projectId, String callerId, String targetUserId, String role) {
        requireAdmin(projectId, callerId);
        if (!ProjectMember.ROLE_ADMIN.equals(role) && !ProjectMember.ROLE_MEMBER.equals(role)) {
            throw new IllegalArgumentException("role must be admin or member");
        }
        memberRepository.findByProjectIdAndUserId(projectId, targetUserId).ifPresent(m -> {
            throw new ConflictException("user is already a member");
        });
        memberRepository.save(new ProjectMember(projectId, targetUserId, role));
        return MemberResponse.from(memberRepository.findByProjectIdAndUserId(projectId, targetUserId).orElseThrow());
    }

    public List<MemberResponse> list(UUID projectId, String callerId) {
        memberRepository.findByProjectIdAndUserId(projectId, callerId)
                .orElseThrow(() -> new ForbiddenException("caller is not a project member"));
        return memberRepository.findByProjectId(projectId).stream()
                .map(MemberResponse::from)
                .toList();
    }

    public MemberResponse updateRole(UUID projectId, String callerId, String targetUserId, String role) {
        requireAdmin(projectId, callerId);
        if (!ProjectMember.ROLE_ADMIN.equals(role) && !ProjectMember.ROLE_MEMBER.equals(role)) {
            throw new IllegalArgumentException("role must be admin or member");
        }
        ProjectMember target = memberRepository.findByProjectIdAndUserId(projectId, targetUserId)
                .orElseThrow(() -> new NotFoundException("member not found"));
        if (ProjectMember.ROLE_MEMBER.equals(role)) {
            guardLastAdmin(projectId, target);
        }
        target.setRole(role);
        memberRepository.save(target);
        return MemberResponse.from(target);
    }

    public void remove(UUID projectId, String callerId, String targetUserId) {
        requireAdmin(projectId, callerId);
        ProjectMember target = memberRepository.findByProjectIdAndUserId(projectId, targetUserId)
                .orElseThrow(() -> new NotFoundException("member not found"));
        guardLastAdmin(projectId, target);
        memberRepository.delete(target);
    }

    private void guardLastAdmin(UUID projectId, ProjectMember target) {
        if (!ProjectMember.ROLE_ADMIN.equals(target.getRole())) {
            return;
        }
        long adminCount = memberRepository.countByProjectIdAndRole(projectId, ProjectMember.ROLE_ADMIN);
        if (adminCount <= 1) {
            throw new IllegalArgumentException("cannot leave project with zero admins");
        }
    }
}
```

- [ ] **Step 12: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.MembershipServiceTest"`
Expected: PASS (all 3 tests)

- [ ] **Step 13: Write CallerContext helper (reads Claims out of SecurityContextHolder)**

```java
// backend-java/src/main/java/com/jira/web/CallerContext.java
package com.jira.web;

import com.jira.auth.Claims;
import org.springframework.security.core.context.SecurityContextHolder;

public final class CallerContext {
    private CallerContext() {
    }

    public static Claims current() {
        Object principal = SecurityContextHolder.getContext().getAuthentication().getPrincipal();
        if (!(principal instanceof Claims claims)) {
            throw new IllegalStateException("no authenticated caller in context");
        }
        return claims;
    }
}
```

- [ ] **Step 14: Write GlobalExceptionHandler.java (maps service exceptions to HTTP status, matching the Go handler's status codes)**

```java
// backend-java/src/main/java/com/jira/web/GlobalExceptionHandler.java
package com.jira.web;

import com.jira.service.ConflictException;
import com.jira.service.ForbiddenException;
import com.jira.service.NotFoundException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    @ExceptionHandler(NotFoundException.class)
    public ResponseEntity<Map<String, String>> handleNotFound(NotFoundException e) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", e.getMessage()));
    }

    @ExceptionHandler(ForbiddenException.class)
    public ResponseEntity<Map<String, String>> handleForbidden(ForbiddenException e) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("error", e.getMessage()));
    }

    @ExceptionHandler(ConflictException.class)
    public ResponseEntity<Map<String, String>> handleConflict(ConflictException e) {
        return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error", e.getMessage()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ResponseEntity<Map<String, String>> handleBadRequest(IllegalArgumentException e) {
        return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error", e.getMessage()));
    }
}
```

- [ ] **Step 15: Write the failing test for ProjectController (MockMvc, security filter enabled)**

```java
// backend-java/src/test/java/com/jira/web/ProjectControllerTest.java
package com.jira.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.jira.auth.Claims;
import com.jira.service.ConflictException;
import com.jira.service.ProjectService;
import com.jira.web.dto.ProjectResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.test.context.support.WithSecurityContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.security.core.context.SecurityContextHolder;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = ProjectController.class, excludeAutoConfiguration = {
    org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration.class
})
class ProjectControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private ProjectService projectService;

    private void authenticateAs(String userId) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new Claims(userId, "user"), null, List.of())
        );
    }

    @Test
    void create_validRequest_returns201() throws Exception {
        authenticateAs("user-1");
        UUID id = UUID.randomUUID();
        when(projectService.create(eq("My Project"), eq("MP"), eq("user-1")))
                .thenReturn(new ProjectResponse(id, "My Project", "MP", "user-1", OffsetDateTime.now()));

        mockMvc.perform(post("/api/v1/projects")
                        .contentType("application/json")
                        .content("{\"name\":\"My Project\",\"key\":\"MP\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.key").value("MP"));
    }

    @Test
    void create_duplicateKey_returns409() throws Exception {
        authenticateAs("user-1");
        when(projectService.create(any(), any(), any())).thenThrow(new ConflictException("project key already exists"));

        mockMvc.perform(post("/api/v1/projects")
                        .contentType("application/json")
                        .content("{\"name\":\"My Project\",\"key\":\"DUP\"}"))
                .andExpect(status().isConflict());
    }
}
```

Note: this test disables Spring Security's autoconfiguration and sets the `SecurityContextHolder` directly, so it exercises `ProjectController` + `CallerContext` + `GlobalExceptionHandler` without needing a real JWT — the JWT path itself is already covered by `JwtServiceTest`.

- [ ] **Step 16: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.ProjectControllerTest"`
Expected: FAIL — `ProjectController` doesn't exist.

- [ ] **Step 17: Implement ProjectController.java**

```java
// backend-java/src/main/java/com/jira/web/ProjectController.java
package com.jira.web;

import com.jira.auth.Claims;
import com.jira.service.ProjectService;
import com.jira.web.dto.CreateProjectRequest;
import com.jira.web.dto.ProjectResponse;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/projects")
public class ProjectController {

    private final ProjectService projectService;

    public ProjectController(ProjectService projectService) {
        this.projectService = projectService;
    }

    @PostMapping
    public ResponseEntity<ProjectResponse> create(@RequestBody CreateProjectRequest request) {
        if (request.name() == null || request.name().isBlank() || request.key() == null || request.key().isBlank()) {
            throw new IllegalArgumentException("name and key are required");
        }
        Claims caller = CallerContext.current();
        ProjectResponse response = projectService.create(request.name(), request.key(), caller.userId());
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping
    public List<ProjectResponse> list() {
        Claims caller = CallerContext.current();
        return projectService.list(caller.userId());
    }

    @GetMapping("/{id}")
    public ProjectResponse get(@PathVariable UUID id) {
        Claims caller = CallerContext.current();
        return projectService.get(id, caller.userId());
    }
}
```

- [ ] **Step 18: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.ProjectControllerTest"`
Expected: PASS (both tests)

- [ ] **Step 19: Write the failing test for MembershipController**

```java
// backend-java/src/test/java/com/jira/web/MembershipControllerTest.java
package com.jira.web;

import com.jira.auth.Claims;
import com.jira.service.ForbiddenException;
import com.jira.service.MembershipService;
import com.jira.web.dto.MemberResponse;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.test.web.servlet.MockMvc;

import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(controllers = MembershipController.class, excludeAutoConfiguration = {
    org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration.class
})
class MembershipControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private MembershipService membershipService;

    private void authenticateAs(String userId) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new Claims(userId, "user"), null, List.of())
        );
    }

    @Test
    void add_callerNotAdmin_returns403() throws Exception {
        authenticateAs("user-1");
        when(membershipService.add(any(), any(), any(), any()))
                .thenThrow(new ForbiddenException("caller is not a project admin"));

        mockMvc.perform(post("/api/v1/projects/" + UUID.randomUUID() + "/members")
                        .contentType("application/json")
                        .content("{\"userId\":\"user-2\",\"role\":\"member\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void add_callerIsAdmin_returns201() throws Exception {
        authenticateAs("user-1");
        UUID projectId = UUID.randomUUID();
        when(membershipService.add(any(), any(), any(), any()))
                .thenReturn(new MemberResponse(projectId, "user-2", "member", OffsetDateTime.now()));

        mockMvc.perform(post("/api/v1/projects/" + projectId + "/members")
                        .contentType("application/json")
                        .content("{\"userId\":\"user-2\",\"role\":\"member\"}"))
                .andExpect(status().isCreated());
    }
}
```

- [ ] **Step 20: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.MembershipControllerTest"`
Expected: FAIL — `MembershipController` doesn't exist.

- [ ] **Step 21: Implement MembershipController.java**

```java
// backend-java/src/main/java/com/jira/web/MembershipController.java
package com.jira.web;

import com.jira.auth.Claims;
import com.jira.service.MembershipService;
import com.jira.web.dto.AddMemberRequest;
import com.jira.web.dto.MemberResponse;
import com.jira.web.dto.UpdateRoleRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/projects/{projectId}/members")
public class MembershipController {

    private final MembershipService membershipService;

    public MembershipController(MembershipService membershipService) {
        this.membershipService = membershipService;
    }

    @PostMapping
    public ResponseEntity<MemberResponse> add(@PathVariable UUID projectId, @RequestBody AddMemberRequest request) {
        Claims caller = CallerContext.current();
        MemberResponse response = membershipService.add(projectId, caller.userId(), request.userId(), request.role());
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping
    public List<MemberResponse> list(@PathVariable UUID projectId) {
        Claims caller = CallerContext.current();
        return membershipService.list(projectId, caller.userId());
    }

    @PatchMapping("/{userId}")
    public MemberResponse updateRole(@PathVariable UUID projectId, @PathVariable String userId,
                                      @RequestBody UpdateRoleRequest request) {
        Claims caller = CallerContext.current();
        return membershipService.updateRole(projectId, caller.userId(), userId, request.role());
    }

    @DeleteMapping("/{userId}")
    public ResponseEntity<Void> remove(@PathVariable UUID projectId, @PathVariable String userId) {
        Claims caller = CallerContext.current();
        membershipService.remove(projectId, caller.userId(), userId);
        return ResponseEntity.noContent().build();
    }
}
```

- [ ] **Step 22: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.MembershipControllerTest"`
Expected: PASS (both tests)

- [ ] **Step 23: Run the full Java test suite**

Run: `cd backend-java && ./gradlew test`
Expected: BUILD SUCCESSFUL, all tests pass.

- [ ] **Step 24: Commit**

```bash
git add backend-java/
git commit -m "feat(java): add project CRUD and membership endpoints"
```

---

## Task 6: Cross-backend contract verification

**Files:**
- Create: `docs/phase1-contract-check.md` (a manual verification checklist, not code)

**Interfaces:**
- Consumes: both running backends (Go on `:8080`, Java on `:8081`) against the same Postgres database.

- [ ] **Step 1: Start Postgres locally and apply the migration**

Run: `psql "$DB_URL" -f db/migrations/001_init.sql` against a fresh local `jira` database (or reuse the one from Task 1's step 2 if `projects`/`project_members` are still empty).

- [ ] **Step 2: Start both backends against the same DB and the same JWT secret**

```bash
# terminal 1
cd backend-go && DB_URL=postgres://... JWT_SECRET=shared-secret PORT=8080 go run ./cmd/api

# terminal 2
cd backend-java && DB_URL=jdbc:postgresql://... JWT_SECRET=shared-secret PORT=8081 ./gradlew bootRun
```

- [ ] **Step 3: Mint a test JWT signed with the same shared secret**

```bash
# scratchpad script using node (or any HS256-capable tool)
node -e "
const jwt = require('jsonwebtoken');
console.log(jwt.sign({user_id: 'user-1', system_role: 'user'}, 'shared-secret', {expiresIn: '1h'}));
"
```

- [ ] **Step 4: Write docs/phase1-contract-check.md documenting the manual parity check and its result**

```markdown
# Phase 1 Contract Check

Verifies backend-go and backend-java return identical shapes for the same
requests against the same database.

## Checklist

- [ ] POST /api/v1/projects on Go, then GET /api/v1/projects on Java shows it
- [ ] POST /api/v1/projects on Java, then GET /api/v1/projects on Go shows it
- [ ] POST duplicate key on both — both return 409 with `{"error": "..."}`
- [ ] POST /api/v1/projects/{id}/members as non-admin on both — both return 403
- [ ] DELETE the last admin on both — both return 400
- [ ] GET /health on both — both return `{"status":"ok"}` with no auth
- [ ] Missing Authorization header on both — both return 401

## Result

(fill in after running the checklist by hand against both live backends)
```

- [ ] **Step 5: Run the checklist by hand with curl against both backends, fill in the result section**

Example curl:
```bash
TOKEN="<jwt from step 3>"
curl -s -X POST localhost:8080/api/v1/projects -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"name":"Test","key":"T1"}'
curl -s localhost:8081/api/v1/projects -H "Authorization: Bearer $TOKEN"
```

- [ ] **Step 6: Commit**

```bash
git add docs/phase1-contract-check.md
git commit -m "docs: verify Go/Java backend contract parity for Phase 1"
```

---

## Task 7: Repo scaffolding, README, push to GitHub

**Files:**
- Create: `README.md`
- Create: `.gitignore`

**Interfaces:**
- None — this wires up the repo itself.

- [ ] **Step 1: Initialize the repo (if not already a git repo) and write .gitignore**

```bash
cd /Users/frontend/workspace/me-github/jira
git init
```

```
# .gitignore
backend-go/.env
backend-java/.env
backend-java/build/
backend-java/.gradle/
backend-go/jira-backend-go
node_modules/
frontend/dist/
.DS_Store
```

- [ ] **Step 2: Write README.md**

```markdown
# jira

A learning project: a Jira-like issue tracker implemented twice — once in
Go, once in Java (Spring Boot) — against the identical REST contract and
the same Postgres database, to compare the two stacks directly.

## Structure

- `frontend/` — React app (wired up starting Phase 2)
- `backend-go/` — Go implementation (chi + database/sql)
- `backend-java/` — Java implementation (Spring Boot + Spring Data JPA)
- `db/migrations/` — shared SQL schema both backends read/write

## Authentication

Auth is delegated to `identity.myteslahubs.com` (platform-identity-service).
`jira` is registered there as a Product; both backends verify the issued
JWT locally using a shared secret (see each backend's `.env.example`).

## Running locally

1. Apply `db/migrations/001_init.sql` to a local Postgres database.
2. Copy `.env.example` to `.env` in whichever backend you're running and
   fill in `DB_URL`/`JWT_SECRET` (same secret as identity-service).
3. Run one backend at a time (or both, on different ports) against the
   same database.

## Roadmap

- Phase 1 — Foundation: JWT verification, Project CRUD, membership/roles ✅
- Phase 2 — Issue & Board: Issue CRUD, Kanban board with drag-and-drop
- Phase 3 — Hierarchy: Epic → Story → Subtask
- Phase 4 — Sprint & Tracking: Sprint/backlog, comments, activity log

See `docs/superpowers/specs/2026-09-19-jira-clone-design.md` in the
`react-practice` repo for the full design.
```

- [ ] **Step 3: Commit the scaffolding**

```bash
git add README.md .gitignore
git commit -m "chore: add README and gitignore"
```

- [ ] **Step 4: Create the GitHub repo and push**

```bash
gh repo create CavadJava/jira --private --source=. --remote=origin --push
```

Expected: repo created at `github.com/CavadJava/jira`, `develop` (or `main`, whichever is the default local branch) pushed.

---

## Self-Review Notes

- **Spec coverage:** Phase 1 spec items — JWT verification (Tasks 2, 4), Project CRUD (Tasks 3, 5), project membership/roles (Tasks 3, 5) — all covered, in both languages. Contract parity gets an explicit manual check (Task 6). Repo creation (mentioned in the original request) is Task 7.
- **Type consistency:** Go's `ProjectResponse`/`MemberResponse` field names (snake_case JSON) match Java's `ProjectResponse`/`MemberResponse` record field JSON serialization (Spring's default Jackson config uses camelCase — **note:** this is a real mismatch to resolve during Task 5/6, since the contract in this plan specifies snake_case like `created_by`/`project_id`. Add `@JsonNaming(PropertyNamingStrategies.SnakeCaseStrategy.class)` to each Java DTO record, or configure `spring.jackson.property-naming-strategy: SNAKE_CASE` globally in `application.yml`, before Task 6's contract check — flagging this now so it's not missed.)
- **No placeholders:** all steps have literal code; Task 6's "Result" section is intentionally filled in by hand during execution, not by the plan author, since it's a live verification.
