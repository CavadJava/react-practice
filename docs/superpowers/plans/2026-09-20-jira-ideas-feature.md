# jira Ideas Feature Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let any logged-in user submit an idea (title + description) and let admins (identity-service `system_role` of `admin`/`superadmin`) see all ideas and change their status, implemented identically in both `backend-go` and `backend-java`, with a single frontend page serving both regular users and admins.

**Architecture:** New `ideas` table (shared DB migration). Both backends get a repository/service/handler (Go) or entity/repository/service/controller (Java) layer following each backend's existing `projects` feature pattern exactly. The frontend adds one new page (`IdeasPage.jsx`) and a new sidebar link, reusing the existing `.card`/`.error` CSS classes and the same JWT-decode approach already used for `getCurrentUserId()`.

**Tech Stack:** No new dependencies in either backend or the frontend — this reuses every pattern already established in the `projects` feature (Go: chi + database/sql + pgx; Java: Spring Boot + Spring Data JPA; frontend: plain fetch + React state).

## Global Constraints

- New table: `ideas(id UUID PK, title TEXT NOT NULL, description TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','accepted','rejected')), created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`, plus `CREATE INDEX idx_ideas_created_by ON ideas(created_by)`.
- Admin check uses the JWT's existing `system_role` claim (`Claims.SystemRole` in Go, `Claims.systemRole()` in Java) — `"admin"` or `"superadmin"` counts as admin. This is a platform-wide role from identity-service, never to be confused with jira's own `project_members.role` (admin/member).
- API contract (both backends identical):
  - `POST /api/v1/ideas` — any authenticated user. `{"title","description"}` → 201 with the full idea. 400 if either field is blank.
  - `GET /api/v1/ideas` — admin sees all ideas (newest first); non-admin sees only their own (newest first).
  - `PATCH /api/v1/ideas/{id}/status` — admin only, 403 otherwise. `{"status"}` → 200 with the updated idea. 400 if status isn't one of the four valid values. 404 if the idea doesn't exist.
- Response JSON shape (both backends): `{"id","title","description","status","created_by","created_at","updated_at"}`, snake_case, matching the existing `projects`/`project_members` response convention.
- No pagination, no comments, no voting, no categories — out of scope per the spec.
- Every existing test in both backends and the frontend must keep passing unmodified.

---

## File Structure

```
jira/
  db/migrations/
    002_ideas.sql                                          — new

  backend-go/internal/
    models/idea.go                                          — new
    repository/idea_repository.go                            — new
    repository/idea_repository_test.go                        — new
    service/idea_service.go                                    — new
    service/idea_service_test.go                                — new
    handler/idea_handler.go                                      — new
    handler/idea_handler_test.go                                  — new
  backend-go/cmd/api/main.go                                       — modified: wire idea routes

  backend-java/src/main/java/com/jira/
    model/Idea.java                                                — new
    repository/IdeaRepository.java                                  — new
    service/IdeaService.java                                         — new
    web/dto/IdeaResponse.java                                         — new
    web/dto/CreateIdeaRequest.java                                     — new
    web/dto/UpdateIdeaStatusRequest.java                                — new
    web/IdeaController.java                                              — new
  backend-java/src/test/java/com/jira/
    service/IdeaServiceTest.java                                          — new
    web/IdeaControllerTest.java                                            — new

  frontend/src/
    api/ideas.js                                                             — new
    api/ideas.test.js                                                         — new
    pages/IdeasPage.jsx                                                        — new
    pages/IdeasPage.test.jsx                                                    — new
    components/Layout.jsx                                                       — modified: add Ideas sidebar link
    components/Layout.test.jsx                                                   — modified: assert the new link
    App.jsx                                                                        — modified: add /ideas route
```

---

## Task 1: Shared DB migration

**Files:**
- Create: `db/migrations/002_ideas.sql`

**Interfaces:**
- Produces: `ideas` table both backends read/write.

- [ ] **Step 1: Write the migration**

```sql
-- db/migrations/002_ideas.sql
CREATE TABLE ideas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'reviewing', 'accepted', 'rejected')),
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_ideas_created_by ON ideas(created_by);
```

- [ ] **Step 2: Apply it to a local Postgres to verify it runs clean**

Run: `psql -U <local-user> -d jira -f db/migrations/002_ideas.sql`
(use the same local `jira` database already set up for this project's
prior work — see `docs/phase1-contract-check.md` in the repo root for
the exact local Postgres connection details used previously)
Expected: `CREATE TABLE`, `CREATE INDEX`, no errors.

- [ ] **Step 3: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add db/migrations/002_ideas.sql
git commit -m "feat(db): add ideas table"
```

---

## Task 2: Go backend — ideas repository, service, handler, and routes

**Files:**
- Create: `backend-go/internal/models/idea.go`
- Create: `backend-go/internal/repository/idea_repository.go`
- Create: `backend-go/internal/repository/idea_repository_test.go`
- Create: `backend-go/internal/service/idea_service.go`
- Create: `backend-go/internal/service/idea_service_test.go`
- Create: `backend-go/internal/handler/idea_handler.go`
- Create: `backend-go/internal/handler/idea_handler_test.go`
- Modify: `backend-go/cmd/api/main.go`

**Interfaces:**
- Consumes: `middleware.RequireAuth`/`middleware.CallerFromContext` (existing), `auth.Claims{UserID, SystemRole}` (existing).
- Produces: `handler.IdeaResponse{ID, Title, Description, Status, CreatedBy, CreatedAt, UpdatedAt string}`, `handler.NewIdeaHandler(svc)`, wired at `/api/v1/ideas` and `/api/v1/ideas/{id}/status`.

- [ ] **Step 1: Write the models/idea.go file**

```go
// backend-go/internal/models/idea.go
package models

import "time"

type Idea struct {
	ID          string    `json:"id"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	Status      string    `json:"status"`
	CreatedBy   string    `json:"created_by"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
}

const (
	IdeaStatusNew       = "new"
	IdeaStatusReviewing = "reviewing"
	IdeaStatusAccepted  = "accepted"
	IdeaStatusRejected  = "rejected"
)

func IsValidIdeaStatus(status string) bool {
	switch status {
	case IdeaStatusNew, IdeaStatusReviewing, IdeaStatusAccepted, IdeaStatusRejected:
		return true
	default:
		return false
	}
}
```

- [ ] **Step 2: Write the failing test for IdeaRepository**

```go
// backend-go/internal/repository/idea_repository_test.go
package repository

import (
	"context"
	"testing"

	"jira/backend-go/internal/models"
)

func TestIdeaRepository_CreateAndGetByID(t *testing.T) {
	db := openTestDB(t)
	repo := NewIdeaRepository(db)
	ctx := context.Background()

	created, err := repo.Create(ctx, "My Idea", "A great idea", "user-1")
	if err != nil {
		t.Fatalf("Create failed: %v", err)
	}
	if created.ID == "" {
		t.Fatal("expected generated ID, got empty string")
	}
	if created.Status != models.IdeaStatusNew {
		t.Errorf("expected default status 'new', got %s", created.Status)
	}

	got, err := repo.GetByID(ctx, created.ID)
	if err != nil {
		t.Fatalf("GetByID failed: %v", err)
	}
	if got.Title != "My Idea" || got.Description != "A great idea" {
		t.Errorf("got %+v, want title=My Idea description='A great idea'", got)
	}
}

func TestIdeaRepository_ListAll_ReturnsEveryIdeaNewestFirst(t *testing.T) {
	db := openTestDB(t)
	repo := NewIdeaRepository(db)
	ctx := context.Background()

	first, _ := repo.Create(ctx, "First", "d1", "user-1")
	second, _ := repo.Create(ctx, "Second", "d2", "user-2")

	all, err := repo.ListAll(ctx)
	if err != nil {
		t.Fatalf("ListAll failed: %v", err)
	}

	var foundFirst, foundSecond bool
	firstIdx, secondIdx := -1, -1
	for i, idea := range all {
		if idea.ID == first.ID {
			foundFirst = true
			firstIdx = i
		}
		if idea.ID == second.ID {
			foundSecond = true
			secondIdx = i
		}
	}
	if !foundFirst || !foundSecond {
		t.Fatal("expected both ideas to be present in ListAll")
	}
	if secondIdx > firstIdx {
		t.Errorf("expected second (created later) to sort before first, got secondIdx=%d firstIdx=%d", secondIdx, firstIdx)
	}
}

func TestIdeaRepository_ListByUser_ReturnsOnlyThatUsersIdeas(t *testing.T) {
	db := openTestDB(t)
	repo := NewIdeaRepository(db)
	ctx := context.Background()

	mine, _ := repo.Create(ctx, "Mine", "d1", "user-a")
	repo.Create(ctx, "Not mine", "d2", "user-b")

	mineList, err := repo.ListByUser(ctx, "user-a")
	if err != nil {
		t.Fatalf("ListByUser failed: %v", err)
	}

	if len(mineList) != 1 || mineList[0].ID != mine.ID {
		t.Errorf("expected exactly the one idea belonging to user-a, got %+v", mineList)
	}
}

func TestIdeaRepository_UpdateStatus(t *testing.T) {
	db := openTestDB(t)
	repo := NewIdeaRepository(db)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Status test", "d", "user-1")

	updated, err := repo.UpdateStatus(ctx, created.ID, models.IdeaStatusAccepted)
	if err != nil {
		t.Fatalf("UpdateStatus failed: %v", err)
	}
	if updated.Status != models.IdeaStatusAccepted {
		t.Errorf("expected status 'accepted', got %s", updated.Status)
	}
}
```

This file uses `openTestDB(t)` — already defined in
`backend-go/internal/repository/project_repository_test.go` (same
package, `TEST_DB_URL`-gated helper) — no need to redefine it here.

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/repository/... -run IdeaRepository -v`
(apply `db/migrations/002_ideas.sql` to whatever database `TEST_DB_URL`
points at first, if not already done in Task 1)
Expected: FAIL — `NewIdeaRepository` undefined.

- [ ] **Step 4: Implement idea_repository.go**

```go
// backend-go/internal/repository/idea_repository.go
package repository

import (
	"context"
	"database/sql"

	"jira/backend-go/internal/models"
)

type IdeaRepository struct {
	db *sql.DB
}

func NewIdeaRepository(db *sql.DB) *IdeaRepository {
	return &IdeaRepository{db: db}
}

func (r *IdeaRepository) Create(ctx context.Context, title, description, createdBy string) (*models.Idea, error) {
	row := r.db.QueryRowContext(ctx,
		`INSERT INTO ideas (title, description, created_by) VALUES ($1, $2, $3)
		 RETURNING id, title, description, status, created_by, created_at, updated_at`,
		title, description, createdBy,
	)
	return scanIdea(row)
}

func (r *IdeaRepository) GetByID(ctx context.Context, id string) (*models.Idea, error) {
	row := r.db.QueryRowContext(ctx,
		`SELECT id, title, description, status, created_by, created_at, updated_at FROM ideas WHERE id = $1`, id,
	)
	return scanIdea(row)
}

func (r *IdeaRepository) ListAll(ctx context.Context) ([]models.Idea, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, title, description, status, created_by, created_at, updated_at
		 FROM ideas ORDER BY created_at DESC`,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanIdeas(rows)
}

func (r *IdeaRepository) ListByUser(ctx context.Context, userID string) ([]models.Idea, error) {
	rows, err := r.db.QueryContext(ctx,
		`SELECT id, title, description, status, created_by, created_at, updated_at
		 FROM ideas WHERE created_by = $1 ORDER BY created_at DESC`, userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanIdeas(rows)
}

func (r *IdeaRepository) UpdateStatus(ctx context.Context, id, status string) (*models.Idea, error) {
	row := r.db.QueryRowContext(ctx,
		`UPDATE ideas SET status = $1, updated_at = now() WHERE id = $2
		 RETURNING id, title, description, status, created_by, created_at, updated_at`,
		status, id,
	)
	return scanIdea(row)
}

func scanIdea(row *sql.Row) (*models.Idea, error) {
	var idea models.Idea
	if err := row.Scan(&idea.ID, &idea.Title, &idea.Description, &idea.Status, &idea.CreatedBy, &idea.CreatedAt, &idea.UpdatedAt); err != nil {
		return nil, err
	}
	return &idea, nil
}

func scanIdeas(rows *sql.Rows) ([]models.Idea, error) {
	ideas := []models.Idea{}
	for rows.Next() {
		var idea models.Idea
		if err := rows.Scan(&idea.ID, &idea.Title, &idea.Description, &idea.Status, &idea.CreatedBy, &idea.CreatedAt, &idea.UpdatedAt); err != nil {
			return nil, err
		}
		ideas = append(ideas, idea)
	}
	return ideas, rows.Err()
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/repository/... -run IdeaRepository -v`
Expected: PASS (all 4 tests)

- [ ] **Step 6: Write the failing test for the idea handler (admin/non-admin distinction, no DB needed — fake service)**

```go
// backend-go/internal/handler/idea_handler_test.go
package handler

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"jira/backend-go/internal/auth"
	"jira/backend-go/internal/middleware"
)

type fakeIdeaService struct {
	createFn func(ctx context.Context, title, description, createdBy string) (*IdeaResponse, error)
	listFn   func(ctx context.Context, caller *auth.Claims) ([]IdeaResponse, error)
	updateFn func(ctx context.Context, caller *auth.Claims, id, status string) (*IdeaResponse, error)
}

func (f *fakeIdeaService) Create(ctx context.Context, title, description, createdBy string) (*IdeaResponse, error) {
	return f.createFn(ctx, title, description, createdBy)
}
func (f *fakeIdeaService) List(ctx context.Context, caller *auth.Claims) ([]IdeaResponse, error) {
	return f.listFn(ctx, caller)
}
func (f *fakeIdeaService) UpdateStatus(ctx context.Context, caller *auth.Claims, id, status string) (*IdeaResponse, error) {
	return f.updateFn(ctx, caller, id, status)
}

func withCallerClaims(req *http.Request, claims *auth.Claims) *http.Request {
	ctx := context.WithValue(req.Context(), middleware.CallerKey, claims)
	return req.WithContext(ctx)
}

func TestIdeaHandler_Create_ValidRequest_Returns201(t *testing.T) {
	svc := &fakeIdeaService{
		createFn: func(ctx context.Context, title, description, createdBy string) (*IdeaResponse, error) {
			return &IdeaResponse{ID: "idea-1", Title: title, Description: description, Status: "new", CreatedBy: createdBy}, nil
		},
	}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"title": "My Idea", "description": "Details"})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ideas", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	rec := httptest.NewRecorder()

	h.Create(rec, req)

	if rec.Code != http.StatusCreated {
		t.Fatalf("expected 201, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdeaHandler_Create_BlankTitle_Returns400(t *testing.T) {
	svc := &fakeIdeaService{}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"title": "", "description": "Details"})
	req := httptest.NewRequest(http.MethodPost, "/api/v1/ideas", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	rec := httptest.NewRecorder()

	h.Create(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestIdeaHandler_List_PassesCallerClaimsToService(t *testing.T) {
	var receivedCaller *auth.Claims
	svc := &fakeIdeaService{
		listFn: func(ctx context.Context, caller *auth.Claims) ([]IdeaResponse, error) {
			receivedCaller = caller
			return []IdeaResponse{}, nil
		},
	}
	h := NewIdeaHandler(svc)

	req := httptest.NewRequest(http.MethodGet, "/api/v1/ideas", nil)
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "admin"})
	rec := httptest.NewRecorder()

	h.List(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d", rec.Code)
	}
	if receivedCaller == nil || receivedCaller.SystemRole != "admin" {
		t.Fatalf("expected the handler to pass the caller's claims (including SystemRole) to the service, got %+v", receivedCaller)
	}
}

func TestIdeaHandler_UpdateStatus_ForbiddenFromService_Returns403(t *testing.T) {
	svc := &fakeIdeaService{
		updateFn: func(ctx context.Context, caller *auth.Claims, id, status string) (*IdeaResponse, error) {
			return nil, ErrForbidden
		},
	}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"status": "accepted"})
	req := httptest.NewRequest(http.MethodPatch, "/api/v1/ideas/idea-1/status", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	rec := httptest.NewRecorder()
	rec2 := httptest.NewRecorder()
	_ = rec2

	// Attach chi URL param manually via context, matching the pattern in
	// project_handler_test.go's withURLParam helper (same package).
	req = withURLParam(req, "id", "idea-1")

	h.UpdateStatus(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdeaHandler_UpdateStatus_InvalidStatus_Returns400(t *testing.T) {
	svc := &fakeIdeaService{}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"status": "not-a-real-status"})
	req := httptest.NewRequest(http.MethodPatch, "/api/v1/ideas/idea-1/status", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "admin"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.UpdateStatus(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdeaHandler_UpdateStatus_NotFoundFromService_Returns404(t *testing.T) {
	svc := &fakeIdeaService{
		updateFn: func(ctx context.Context, caller *auth.Claims, id, status string) (*IdeaResponse, error) {
			return nil, ErrNotFound
		},
	}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"status": "accepted"})
	req := httptest.NewRequest(http.MethodPatch, "/api/v1/ideas/idea-1/status", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "admin"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.UpdateStatus(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d: %s", rec.Code, rec.Body.String())
	}
}

var _ = errors.New // keep errors import used if this file grows
```

This reuses `withURLParam` (already defined in
`backend-go/internal/handler/project_handler_test.go`, same package) —
no need to redefine it.

- [ ] **Step 7: Run test to verify it fails**

Run: `cd backend-go && go test ./internal/handler/... -run IdeaHandler -v`
Expected: FAIL — `IdeaResponse`, `NewIdeaHandler` undefined.

- [ ] **Step 8: Implement idea_handler.go**

```go
// backend-go/internal/handler/idea_handler.go
package handler

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"

	"github.com/go-chi/chi/v5"
	"jira/backend-go/internal/auth"
	"jira/backend-go/internal/middleware"
	"jira/backend-go/internal/models"
)

type IdeaResponse struct {
	ID          string `json:"id"`
	Title       string `json:"title"`
	Description string `json:"description"`
	Status      string `json:"status"`
	CreatedBy   string `json:"created_by"`
	CreatedAt   string `json:"created_at"`
	UpdatedAt   string `json:"updated_at"`
}

// IdeaService is the interface the handler depends on. List/UpdateStatus
// take the full *auth.Claims (not just a user ID) because whether a
// caller sees every idea or only their own, and whether they may change
// status at all, both depend on their SystemRole — the handler makes no
// authorization decisions itself, same convention as ProjectHandler.
type IdeaService interface {
	Create(ctx context.Context, title, description, createdBy string) (*IdeaResponse, error)
	List(ctx context.Context, caller *auth.Claims) ([]IdeaResponse, error)
	UpdateStatus(ctx context.Context, caller *auth.Claims, id, status string) (*IdeaResponse, error)
}

type IdeaHandler struct {
	svc IdeaService
}

func NewIdeaHandler(svc IdeaService) *IdeaHandler {
	return &IdeaHandler{svc: svc}
}

type createIdeaRequest struct {
	Title       string `json:"title"`
	Description string `json:"description"`
}

func (h *IdeaHandler) Create(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	var req createIdeaRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Title == "" || req.Description == "" {
		writeError(w, http.StatusBadRequest, "title and description are required")
		return
	}

	idea, err := h.svc.Create(r.Context(), req.Title, req.Description, caller.UserID)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to create idea")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(idea)
}

func (h *IdeaHandler) List(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}

	ideas, err := h.svc.List(r.Context(), caller)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to list ideas")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(ideas)
}

type updateIdeaStatusRequest struct {
	Status string `json:"status"`
}

func (h *IdeaHandler) UpdateStatus(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	id := chi.URLParam(r, "id")

	var req updateIdeaStatusRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if !models.IsValidIdeaStatus(req.Status) {
		writeError(w, http.StatusBadRequest, "status must be one of: new, reviewing, accepted, rejected")
		return
	}

	idea, err := h.svc.UpdateStatus(r.Context(), caller, id, req.Status)
	if errors.Is(err, ErrForbidden) {
		writeError(w, http.StatusForbidden, "only admins may change idea status")
		return
	}
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "idea not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update idea status")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(idea)
}
```

Note: `ErrForbidden` and `ErrNotFound` are already defined in
`backend-go/internal/handler/project_handler.go` (same `handler`
package) — reused here, not redefined.

- [ ] **Step 9: Run test to verify it passes**

Run: `cd backend-go && go test ./internal/handler/... -run IdeaHandler -v`
Expected: PASS (all 6 tests)

- [ ] **Step 10: Write the failing test for IdeaService's admin-vs-non-admin authorization logic**

```go
// backend-go/internal/service/idea_service_test.go
package service

import (
	"context"
	"testing"

	"jira/backend-go/internal/auth"
	"jira/backend-go/internal/handler"
)

func TestIdeaService_List_AdminSeesAllIdeas(t *testing.T) {
	db := openTestDB(t)
	repo := newTestIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	repo.Create(ctx, "Idea A", "d", "user-a")
	repo.Create(ctx, "Idea B", "d", "user-b")

	result, err := svc.List(ctx, &auth.Claims{UserID: "admin-user", SystemRole: "admin"})
	if err != nil {
		t.Fatalf("List failed: %v", err)
	}
	if len(result) < 2 {
		t.Fatalf("expected admin to see at least the 2 ideas just created, got %d", len(result))
	}
}

func TestIdeaService_List_NonAdminSeesOnlyOwnIdeas(t *testing.T) {
	db := openTestDB(t)
	repo := newTestIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	mine, _ := repo.Create(ctx, "Mine", "d", "user-only-mine-test")
	repo.Create(ctx, "Not mine", "d", "someone-else-only-mine-test")

	result, err := svc.List(ctx, &auth.Claims{UserID: "user-only-mine-test", SystemRole: "user"})
	if err != nil {
		t.Fatalf("List failed: %v", err)
	}

	for _, idea := range result {
		if idea.CreatedBy != "user-only-mine-test" {
			t.Fatalf("expected non-admin to only see their own ideas, but saw idea from %s", idea.CreatedBy)
		}
	}
	found := false
	for _, idea := range result {
		if idea.ID == mine.ID {
			found = true
		}
	}
	if !found {
		t.Fatal("expected the caller's own idea to be present in the results")
	}
}

func TestIdeaService_UpdateStatus_NonAdminIsForbidden(t *testing.T) {
	db := openTestDB(t)
	repo := newTestIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Status test", "d", "user-1")

	_, err := svc.UpdateStatus(ctx, &auth.Claims{UserID: "user-1", SystemRole: "user"}, created.ID, "accepted")
	if err != handler.ErrForbidden {
		t.Fatalf("expected ErrForbidden for a non-admin caller, got %v", err)
	}
}

func TestIdeaService_UpdateStatus_AdminSucceeds(t *testing.T) {
	db := openTestDB(t)
	repo := newTestIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Status test 2", "d", "user-1")

	updated, err := svc.UpdateStatus(ctx, &auth.Claims{UserID: "admin-1", SystemRole: "superadmin"}, created.ID, "rejected")
	if err != nil {
		t.Fatalf("expected superadmin to succeed, got %v", err)
	}
	if updated.Status != "rejected" {
		t.Errorf("expected status 'rejected', got %s", updated.Status)
	}
}

func TestIdeaService_UpdateStatus_NonexistentIdea_ReturnsNotFound(t *testing.T) {
	db := openTestDB(t)
	repo := newTestIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	_, err := svc.UpdateStatus(ctx, &auth.Claims{UserID: "admin-1", SystemRole: "admin"}, "00000000-0000-0000-0000-000000000000", "accepted")
	if err != handler.ErrNotFound {
		t.Fatalf("expected ErrNotFound, got %v", err)
	}
}
```

This test file needs `openTestDB(t)` and a repository constructor. Check
how `backend-go/internal/service/project_service_test.go` (existing file
in the same package) obtains a real repository for its own tests — it
likely has its own `openTestDB`-style helper or imports the repository
package directly with a real `*sql.DB`. Match whatever pattern that file
already uses; if it constructs `repository.NewProjectRepository(db)`
directly rather than a `newTestIdeaRepository` wrapper, do the same here
with `repository.NewIdeaRepository(db)` instead of inventing a new helper
name — read that file first before writing this test to match its exact
existing pattern rather than guessing.

- [ ] **Step 11: Run test to verify it fails**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/service/... -run IdeaService -v`
Expected: FAIL — `NewIdeaService` undefined.

- [ ] **Step 12: Implement idea_service.go**

```go
// backend-go/internal/service/idea_service.go
package service

import (
	"context"
	"database/sql"
	"errors"

	"jira/backend-go/internal/auth"
	"jira/backend-go/internal/handler"
	"jira/backend-go/internal/models"
	"jira/backend-go/internal/repository"
)

type IdeaService struct {
	ideas *repository.IdeaRepository
}

func NewIdeaService(ideas *repository.IdeaRepository) *IdeaService {
	return &IdeaService{ideas: ideas}
}

func isAdmin(claims *auth.Claims) bool {
	return claims.SystemRole == "admin" || claims.SystemRole == "superadmin"
}

func (s *IdeaService) Create(ctx context.Context, title, description, createdBy string) (*handler.IdeaResponse, error) {
	idea, err := s.ideas.Create(ctx, title, description, createdBy)
	if err != nil {
		return nil, err
	}
	return toIdeaResponse(idea), nil
}

func (s *IdeaService) List(ctx context.Context, caller *auth.Claims) ([]handler.IdeaResponse, error) {
	var ideas []models.Idea
	var err error
	if isAdmin(caller) {
		ideas, err = s.ideas.ListAll(ctx)
	} else {
		ideas, err = s.ideas.ListByUser(ctx, caller.UserID)
	}
	if err != nil {
		return nil, err
	}
	responses := make([]handler.IdeaResponse, len(ideas))
	for i, idea := range ideas {
		responses[i] = *toIdeaResponse(&idea)
	}
	return responses, nil
}

func (s *IdeaService) UpdateStatus(ctx context.Context, caller *auth.Claims, id, status string) (*handler.IdeaResponse, error) {
	if !isAdmin(caller) {
		return nil, handler.ErrForbidden
	}
	updated, err := s.ideas.UpdateStatus(ctx, id, status)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, handler.ErrNotFound
		}
		return nil, err
	}
	return toIdeaResponse(updated), nil
}

func toIdeaResponse(idea *models.Idea) *handler.IdeaResponse {
	return &handler.IdeaResponse{
		ID:          idea.ID,
		Title:       idea.Title,
		Description: idea.Description,
		Status:      idea.Status,
		CreatedBy:   idea.CreatedBy,
		CreatedAt:   idea.CreatedAt.Format("2006-01-02T15:04:05Z07:00"),
		UpdatedAt:   idea.UpdatedAt.Format("2006-01-02T15:04:05Z07:00"),
	}
}
```

- [ ] **Step 13: Run test to verify it passes**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/service/... -run IdeaService -v`
Expected: PASS (all 5 tests)

- [ ] **Step 14: Wire the idea routes into main.go**

Find the existing `r.Route("/api/v1", func(r chi.Router) { ... })` block
in `backend-go/cmd/api/main.go` and add the idea repository/service/
handler construction (alongside the existing project/membership ones)
plus the three new routes:

```go
// backend-go/cmd/api/main.go
// Add these lines near the existing projectRepo/membershipRepo construction:
ideaRepo := repository.NewIdeaRepository(db)
ideaSvc := service.NewIdeaService(ideaRepo)
ideaHandler := appmiddleware.NewIdeaHandler(ideaSvc)

// Add these routes inside the existing r.Route("/api/v1", func(r chi.Router) { ... }) block,
// alongside the existing project/membership routes:
r.Post("/ideas", ideaHandler.Create)
r.Get("/ideas", ideaHandler.List)
r.Patch("/ideas/{id}/status", ideaHandler.UpdateStatus)
```

(`appmiddleware` is the existing import alias for the `handler` package
in this file — check the current import block's alias before adding
`ideaHandler.Create` etc., to match whatever alias is already used for
`projectHandler`/`membershipHandler`.)

- [ ] **Step 15: Build and run the full Go test suite**

Run: `cd backend-go && go build ./... && go test ./...`
(with `TEST_DB_URL` set for the repository/service tests to actually run
against a real database, per this project's established convention)
Expected: builds clean, all tests pass.

- [ ] **Step 16: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add backend-go/internal/models/idea.go backend-go/internal/repository/idea_repository.go backend-go/internal/repository/idea_repository_test.go backend-go/internal/service/idea_service.go backend-go/internal/service/idea_service_test.go backend-go/internal/handler/idea_handler.go backend-go/internal/handler/idea_handler_test.go backend-go/cmd/api/main.go
git commit -m "feat(go): add ideas feature (create/list/update-status)"
```

---

## Task 3: Java backend — ideas entity, repository, service, controller, and routes

**Files:**
- Create: `backend-java/src/main/java/com/jira/model/Idea.java`
- Create: `backend-java/src/main/java/com/jira/repository/IdeaRepository.java`
- Create: `backend-java/src/main/java/com/jira/service/IdeaService.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/IdeaResponse.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/CreateIdeaRequest.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/UpdateIdeaStatusRequest.java`
- Create: `backend-java/src/main/java/com/jira/web/IdeaController.java`
- Create: `backend-java/src/test/java/com/jira/service/IdeaServiceTest.java`
- Create: `backend-java/src/test/java/com/jira/web/IdeaControllerTest.java`

**Interfaces:**
- Consumes: `Claims{userId, systemRole}` (existing), `CallerContext.current()` (existing), `ForbiddenException`/`NotFoundException` (existing, already mapped by `GlobalExceptionHandler`).
- Produces: `IdeaResponse` DTO, `IdeaController` mapped at `/api/v1/ideas` and `/api/v1/ideas/{id}/status`.

- [ ] **Step 1: Write the Idea entity**

```java
// backend-java/src/main/java/com/jira/model/Idea.java
package com.jira.model;

import jakarta.persistence.*;
import java.time.OffsetDateTime;
import java.util.UUID;

@Entity
@Table(name = "ideas")
public class Idea {

    public static final String STATUS_NEW = "new";
    public static final String STATUS_REVIEWING = "reviewing";
    public static final String STATUS_ACCEPTED = "accepted";
    public static final String STATUS_REJECTED = "rejected";

    @Id
    @GeneratedValue
    private UUID id;

    @Column(nullable = false)
    private String title;

    @Column(nullable = false)
    private String description;

    @Column(nullable = false)
    private String status;

    @Column(name = "created_by", nullable = false)
    private String createdBy;

    @Column(name = "created_at", nullable = false)
    private OffsetDateTime createdAt;

    @Column(name = "updated_at", nullable = false)
    private OffsetDateTime updatedAt;

    protected Idea() {
    }

    public Idea(String title, String description, String createdBy) {
        this.title = title;
        this.description = description;
        this.status = STATUS_NEW;
        this.createdBy = createdBy;
        OffsetDateTime now = OffsetDateTime.now();
        this.createdAt = now;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getTitle() { return title; }
    public String getDescription() { return description; }
    public String getStatus() { return status; }
    public String getCreatedBy() { return createdBy; }
    public OffsetDateTime getCreatedAt() { return createdAt; }
    public OffsetDateTime getUpdatedAt() { return updatedAt; }

    public void setStatus(String status) {
        this.status = status;
        this.updatedAt = OffsetDateTime.now();
    }

    public static boolean isValidStatus(String status) {
        return STATUS_NEW.equals(status) || STATUS_REVIEWING.equals(status)
                || STATUS_ACCEPTED.equals(status) || STATUS_REJECTED.equals(status);
    }
}
```

- [ ] **Step 2: Write the repository interface**

```java
// backend-java/src/main/java/com/jira/repository/IdeaRepository.java
package com.jira.repository;

import com.jira.model.Idea;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface IdeaRepository extends JpaRepository<Idea, UUID> {

    List<Idea> findAllByOrderByCreatedAtDesc();

    List<Idea> findByCreatedByOrderByCreatedAtDesc(String createdBy);
}
```

- [ ] **Step 3: Write the DTOs**

```java
// backend-java/src/main/java/com/jira/web/dto/IdeaResponse.java
package com.jira.web.dto;

import com.jira.model.Idea;
import java.time.OffsetDateTime;
import java.util.UUID;

public record IdeaResponse(UUID id, String title, String description, String status,
                            String createdBy, OffsetDateTime createdAt, OffsetDateTime updatedAt) {
    public static IdeaResponse from(Idea idea) {
        return new IdeaResponse(idea.getId(), idea.getTitle(), idea.getDescription(), idea.getStatus(),
                idea.getCreatedBy(), idea.getCreatedAt(), idea.getUpdatedAt());
    }
}
```

```java
// backend-java/src/main/java/com/jira/web/dto/CreateIdeaRequest.java
package com.jira.web.dto;

public record CreateIdeaRequest(String title, String description) {
}
```

```java
// backend-java/src/main/java/com/jira/web/dto/UpdateIdeaStatusRequest.java
package com.jira.web.dto;

public record UpdateIdeaStatusRequest(String status) {
}
```

(Field names here are camelCase per Java convention; the project's
`application.yml` already sets `spring.jackson.property-naming-strategy:
SNAKE_CASE` globally, so these serialize/deserialize as snake_case JSON
automatically — matching the Go backend's contract — no manual renaming
needed, same as every other DTO in this codebase.)

- [ ] **Step 4: Write the failing test for IdeaService**

```java
// backend-java/src/test/java/com/jira/service/IdeaServiceTest.java
package com.jira.service;

import com.jira.auth.Claims;
import com.jira.model.Idea;
import com.jira.repository.IdeaRepository;
import com.jira.web.dto.IdeaResponse;
import org.junit.jupiter.api.Test;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class IdeaServiceTest {

    private final IdeaRepository ideaRepository = mock(IdeaRepository.class);
    private final IdeaService service = new IdeaService(ideaRepository);

    @Test
    void create_savesAndReturnsIdea() {
        when(ideaRepository.save(any(Idea.class))).thenAnswer(inv -> inv.getArgument(0));

        IdeaResponse response = service.create("My Idea", "Details", "user-1");

        assertEquals("My Idea", response.title());
        assertEquals("new", response.status());
    }

    @Test
    void list_adminSeesAllIdeas() {
        Idea ideaA = new Idea("A", "d", "user-a");
        Idea ideaB = new Idea("B", "d", "user-b");
        when(ideaRepository.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(ideaA, ideaB));

        List<IdeaResponse> result = service.list(new Claims("admin-1", "admin"));

        assertEquals(2, result.size());
        verify(ideaRepository, never()).findByCreatedByOrderByCreatedAtDesc(any());
    }

    @Test
    void list_nonAdminSeesOnlyOwnIdeas() {
        Idea mine = new Idea("Mine", "d", "user-1");
        when(ideaRepository.findByCreatedByOrderByCreatedAtDesc("user-1")).thenReturn(List.of(mine));

        List<IdeaResponse> result = service.list(new Claims("user-1", "user"));

        assertEquals(1, result.size());
        verify(ideaRepository, never()).findAllByOrderByCreatedAtDesc();
    }

    @Test
    void updateStatus_nonAdminIsForbidden() {
        UUID id = UUID.randomUUID();

        assertThrows(ForbiddenException.class,
                () -> service.updateStatus(new Claims("user-1", "user"), id, "accepted"));

        verify(ideaRepository, never()).findById(any());
    }

    @Test
    void updateStatus_adminSucceeds() {
        UUID id = UUID.randomUUID();
        Idea idea = new Idea("Test", "d", "user-1");
        when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));
        when(ideaRepository.save(any(Idea.class))).thenAnswer(inv -> inv.getArgument(0));

        IdeaResponse response = service.updateStatus(new Claims("admin-1", "superadmin"), id, "accepted");

        assertEquals("accepted", response.status());
    }

    @Test
    void updateStatus_invalidStatus_throwsIllegalArgument() {
        UUID id = UUID.randomUUID();
        Idea idea = new Idea("Test", "d", "user-1");
        when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));

        assertThrows(IllegalArgumentException.class,
                () -> service.updateStatus(new Claims("admin-1", "admin"), id, "not-a-real-status"));
    }

    @Test
    void updateStatus_nonexistentIdea_throwsNotFound() {
        UUID id = UUID.randomUUID();
        when(ideaRepository.findById(id)).thenReturn(Optional.empty());

        assertThrows(NotFoundException.class,
                () -> service.updateStatus(new Claims("admin-1", "admin"), id, "accepted"));
    }
}
```

- [ ] **Step 5: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.IdeaServiceTest"`
Expected: FAIL — `IdeaService` doesn't exist.

- [ ] **Step 6: Implement IdeaService.java**

```java
// backend-java/src/main/java/com/jira/service/IdeaService.java
package com.jira.service;

import com.jira.auth.Claims;
import com.jira.model.Idea;
import com.jira.repository.IdeaRepository;
import com.jira.web.dto.IdeaResponse;
import org.springframework.stereotype.Service;

import java.util.List;
import java.util.UUID;

@Service
public class IdeaService {

    private final IdeaRepository ideaRepository;

    public IdeaService(IdeaRepository ideaRepository) {
        this.ideaRepository = ideaRepository;
    }

    private boolean isAdmin(Claims claims) {
        return "admin".equals(claims.systemRole()) || "superadmin".equals(claims.systemRole());
    }

    public IdeaResponse create(String title, String description, String createdBy) {
        if (title == null || title.isBlank() || description == null || description.isBlank()) {
            throw new IllegalArgumentException("title and description are required");
        }
        Idea idea = ideaRepository.save(new Idea(title, description, createdBy));
        return IdeaResponse.from(idea);
    }

    public List<IdeaResponse> list(Claims caller) {
        List<Idea> ideas = isAdmin(caller)
                ? ideaRepository.findAllByOrderByCreatedAtDesc()
                : ideaRepository.findByCreatedByOrderByCreatedAtDesc(caller.userId());
        return ideas.stream().map(IdeaResponse::from).toList();
    }

    public IdeaResponse updateStatus(Claims caller, UUID id, String status) {
        if (!isAdmin(caller)) {
            throw new ForbiddenException("only admins may change idea status");
        }
        Idea idea = ideaRepository.findById(id)
                .orElseThrow(() -> new NotFoundException("idea not found"));
        if (!Idea.isValidStatus(status)) {
            throw new IllegalArgumentException("status must be one of: new, reviewing, accepted, rejected");
        }
        idea.setStatus(status);
        Idea saved = ideaRepository.save(idea);
        return IdeaResponse.from(saved);
    }
}
```

- [ ] **Step 7: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.IdeaServiceTest"`
Expected: PASS (all 7 tests)

- [ ] **Step 8: Write the failing test for IdeaController**

```java
// backend-java/src/test/java/com/jira/web/IdeaControllerTest.java
package com.jira.web;

import com.jira.auth.Claims;
import com.jira.service.ForbiddenException;
import com.jira.service.IdeaService;
import com.jira.web.dto.IdeaResponse;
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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@WebMvcTest(controllers = IdeaController.class, excludeAutoConfiguration = {
    org.springframework.boot.autoconfigure.security.servlet.SecurityAutoConfiguration.class
})
class IdeaControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockBean
    private IdeaService ideaService;

    private void authenticateAs(String userId, String systemRole) {
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken(new Claims(userId, systemRole), null, List.of())
        );
    }

    @Test
    void create_validRequest_returns201() throws Exception {
        authenticateAs("user-1", "user");
        UUID id = UUID.randomUUID();
        when(ideaService.create(eq("My Idea"), eq("Details"), eq("user-1")))
                .thenReturn(new IdeaResponse(id, "My Idea", "Details", "new", "user-1", OffsetDateTime.now(), OffsetDateTime.now()));

        mockMvc.perform(post("/api/v1/ideas")
                        .contentType("application/json")
                        .content("{\"title\":\"My Idea\",\"description\":\"Details\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.title").value("My Idea"));
    }

    @Test
    void list_returnsWhateverServiceReturns() throws Exception {
        authenticateAs("admin-1", "admin");
        when(ideaService.list(any())).thenReturn(List.of());

        mockMvc.perform(get("/api/v1/ideas"))
                .andExpect(status().isOk());
    }

    @Test
    void updateStatus_forbiddenFromService_returns403() throws Exception {
        authenticateAs("user-1", "user");
        when(ideaService.updateStatus(any(), any(), any()))
                .thenThrow(new ForbiddenException("only admins may change idea status"));

        mockMvc.perform(patch("/api/v1/ideas/" + UUID.randomUUID() + "/status")
                        .contentType("application/json")
                        .content("{\"status\":\"accepted\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void updateStatus_adminSucceeds_returns200() throws Exception {
        authenticateAs("admin-1", "admin");
        UUID id = UUID.randomUUID();
        when(ideaService.updateStatus(any(), eq(id), eq("accepted")))
                .thenReturn(new IdeaResponse(id, "T", "D", "accepted", "user-1", OffsetDateTime.now(), OffsetDateTime.now()));

        mockMvc.perform(patch("/api/v1/ideas/" + id + "/status")
                        .contentType("application/json")
                        .content("{\"status\":\"accepted\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("accepted"));
    }
}
```

Note: this file uses `eq(...)` from Mockito's `ArgumentMatchers` for the
`create`/`updateStatus` verifications — add
`import static org.mockito.ArgumentMatchers.eq;` alongside the existing
`any` import if not already present in this exact form (check
`ProjectControllerTest.java`'s imports for the established pattern in
this codebase before finalizing).

- [ ] **Step 9: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.IdeaControllerTest"`
Expected: FAIL — `IdeaController` doesn't exist.

- [ ] **Step 10: Implement IdeaController.java**

```java
// backend-java/src/main/java/com/jira/web/IdeaController.java
package com.jira.web;

import com.jira.auth.Claims;
import com.jira.service.IdeaService;
import com.jira.web.dto.CreateIdeaRequest;
import com.jira.web.dto.IdeaResponse;
import com.jira.web.dto.UpdateIdeaStatusRequest;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/ideas")
public class IdeaController {

    private final IdeaService ideaService;

    public IdeaController(IdeaService ideaService) {
        this.ideaService = ideaService;
    }

    @PostMapping
    public ResponseEntity<IdeaResponse> create(@RequestBody CreateIdeaRequest request) {
        Claims caller = CallerContext.current();
        IdeaResponse response = ideaService.create(request.title(), request.description(), caller.userId());
        return ResponseEntity.status(HttpStatus.CREATED).body(response);
    }

    @GetMapping
    public List<IdeaResponse> list() {
        Claims caller = CallerContext.current();
        return ideaService.list(caller);
    }

    @PatchMapping("/{id}/status")
    public IdeaResponse updateStatus(@PathVariable UUID id, @RequestBody UpdateIdeaStatusRequest request) {
        Claims caller = CallerContext.current();
        return ideaService.updateStatus(caller, id, request.status());
    }
}
```

Note: `create`'s blank-title/description validation lives in
`IdeaService.create` (throws `IllegalArgumentException`, already mapped
to 400 by the existing `GlobalExceptionHandler`) rather than in the
controller — matching this codebase's existing split of responsibility
(compare to `ProjectController.create`, which validates inline in the
controller before calling the service; `IdeaController` instead validates
in the service, which is an equally valid, already-supported path in this
codebase via the existing `IllegalArgumentException` handler — this
avoids duplicating the blank-check logic in two places).

- [ ] **Step 11: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.IdeaControllerTest"`
Expected: PASS (all 4 tests)

- [ ] **Step 12: Run the full Java test suite**

Run: `cd backend-java && ./gradlew clean test`
Expected: BUILD SUCCESSFUL, all tests pass.

- [ ] **Step 13: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add backend-java/src/main/java/com/jira/model/Idea.java backend-java/src/main/java/com/jira/repository/IdeaRepository.java backend-java/src/main/java/com/jira/service/IdeaService.java backend-java/src/main/java/com/jira/web/dto/IdeaResponse.java backend-java/src/main/java/com/jira/web/dto/CreateIdeaRequest.java backend-java/src/main/java/com/jira/web/dto/UpdateIdeaStatusRequest.java backend-java/src/main/java/com/jira/web/IdeaController.java backend-java/src/test/java/com/jira/service/IdeaServiceTest.java backend-java/src/test/java/com/jira/web/IdeaControllerTest.java
git commit -m "feat(java): add ideas feature (create/list/update-status)"
```

---

## Task 4: Cross-backend contract verification

**Files:**
- None (manual/scripted verification only)

**Interfaces:**
- Consumes: both running backends against the same local Postgres.

- [ ] **Step 1: Start both backends locally against the same database and JWT secret**

Follow the same pattern used for the `projects` feature's own contract
check (see `docs/phase1-contract-check.md` in the repo root for the exact
env vars/commands) — start `backend-go` on one port, `backend-java` on
another, both pointed at the same local Postgres with
`db/migrations/002_ideas.sql` applied.

- [ ] **Step 2: Mint two test JWTs — one plain user, one admin**

Use the same Python HS256-signing snippet documented in
`docs/phase1-contract-check.md`, with `system_role` set to `"user"` for
one token and `"admin"` for the other.

- [ ] **Step 3: Run the parity checklist by hand with curl against both backends**

```bash
# As the plain user, create an idea on Go, confirm it's listed on Go (only own)
curl -s -X POST localhost:<go-port>/api/v1/ideas -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" -d '{"title":"Go idea","description":"d"}'
curl -s localhost:<go-port>/api/v1/ideas -H "Authorization: Bearer $USER_TOKEN"

# As the plain user, create an idea on Java, confirm cross-visible via admin on Go
curl -s -X POST localhost:<java-port>/api/v1/ideas -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" -d '{"title":"Java idea","description":"d"}'

# As admin, list on both — should see both ideas on both backends (same DB)
curl -s localhost:<go-port>/api/v1/ideas -H "Authorization: Bearer $ADMIN_TOKEN"
curl -s localhost:<java-port>/api/v1/ideas -H "Authorization: Bearer $ADMIN_TOKEN"

# As plain user, attempt a status change on both — expect 403 on both
curl -s -X PATCH localhost:<go-port>/api/v1/ideas/<id>/status -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" -d '{"status":"accepted"}' -w '\n%{http_code}\n'
curl -s -X PATCH localhost:<java-port>/api/v1/ideas/<id>/status -H "Authorization: Bearer $USER_TOKEN" -H "Content-Type: application/json" -d '{"status":"accepted"}' -w '\n%{http_code}\n'

# As admin, change status on both — expect 200 on both, same response shape
curl -s -X PATCH localhost:<go-port>/api/v1/ideas/<id>/status -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" -d '{"status":"reviewing"}'
curl -s -X PATCH localhost:<java-port>/api/v1/ideas/<id>/status -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" -d '{"status":"reviewing"}'
```

Expected: identical status codes and response shapes (snake_case fields)
from both backends at every step; the non-admin's 403 attempt and the
admin's successful status change both behave identically.

- [ ] **Step 4: Stop both backends, clean up test data**

Truncate the `ideas` table in the local test database once verification
is complete.

---

## Task 5: Frontend — ideas API client and page

**Files:**
- Create: `frontend/src/api/ideas.js`
- Create: `frontend/src/api/ideas.test.js`
- Create: `frontend/src/pages/IdeasPage.jsx`
- Create: `frontend/src/pages/IdeasPage.test.jsx`
- Modify: `frontend/src/components/Layout.jsx`
- Modify: `frontend/src/components/Layout.test.jsx`
- Modify: `frontend/src/App.jsx`
- Modify: `frontend/src/index.css`

**Interfaces:**
- Consumes: `apiFetch` from `api/client.js` (existing), `getCurrentUserId()` from `api/client.js` (existing, added in the prior sidebar-user-info work).
- Produces: `listIdeas()`, `createIdea({title, description})`, `updateIdeaStatus(id, status)`; `IdeasPage` default export.

- [ ] **Step 1: Write the failing test for the ideas API module**

```js
// frontend/src/api/ideas.test.js
import { describe, it, expect, vi } from 'vitest'
import { listIdeas, createIdea, updateIdeaStatus } from './ideas'
import * as client from './client'

describe('ideas api', () => {
  it('listIdeas calls GET /api/v1/ideas', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue([])

    await listIdeas()

    expect(spy).toHaveBeenCalledWith('/api/v1/ideas')
  })

  it('createIdea POSTs title and description', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue({ id: 'i1', title: 'T', description: 'D', status: 'new' })

    await createIdea({ title: 'T', description: 'D' })

    expect(spy).toHaveBeenCalledWith('/api/v1/ideas', {
      method: 'POST',
      body: JSON.stringify({ title: 'T', description: 'D' }),
    })
  })

  it('updateIdeaStatus PATCHes the status', async () => {
    const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue({ id: 'i1', status: 'accepted' })

    await updateIdeaStatus('i1', 'accepted')

    expect(spy).toHaveBeenCalledWith('/api/v1/ideas/i1/status', {
      method: 'PATCH',
      body: JSON.stringify({ status: 'accepted' }),
    })
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- src/api/ideas.test.js`
Expected: FAIL — `api/ideas.js` doesn't exist.

- [ ] **Step 3: Implement api/ideas.js**

```js
// frontend/src/api/ideas.js
import { apiFetch } from './client'

export function listIdeas() {
  return apiFetch('/api/v1/ideas')
}

export function createIdea({ title, description }) {
  return apiFetch('/api/v1/ideas', {
    method: 'POST',
    body: JSON.stringify({ title, description }),
  })
}

export function updateIdeaStatus(id, status) {
  return apiFetch(`/api/v1/ideas/${id}/status`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test -- src/api/ideas.test.js`
Expected: PASS (all 3 tests)

- [ ] **Step 5: Write the failing test for IdeasPage**

```jsx
// frontend/src/pages/IdeasPage.test.jsx
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import IdeasPage from './IdeasPage'
import * as ideasApi from '../api/ideas'
import { setToken, clearToken } from '../api/client'

// user_id "user-1", system_role "user" — a non-admin caller.
const NON_ADMIN_JWT = 'eyJhbGciOiJIUzI1NiJ9.' + btoa('{"user_id":"user-1","system_role":"user"}') + '.sig'
// user_id "admin-1", system_role "admin" — an admin caller.
const ADMIN_JWT = 'eyJhbGciOiJIUzI1NiJ9.' + btoa('{"user_id":"admin-1","system_role":"admin"}') + '.sig'

function renderPage() {
  return render(
    <MemoryRouter>
      <IdeasPage />
    </MemoryRouter>,
  )
}

describe('IdeasPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    clearToken()
  })

  it('renders the list of ideas on load', async () => {
    setToken(NON_ADMIN_JWT)
    vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
      { id: 'i1', title: 'My Idea', description: 'Details', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
    ])

    renderPage()

    await waitFor(() => expect(screen.getByText('My Idea')).toBeInTheDocument())
  })

  it('submits a new idea and adds it to the list', async () => {
    setToken(NON_ADMIN_JWT)
    vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([])
    vi.spyOn(ideasApi, 'createIdea').mockResolvedValue({
      id: 'i2', title: 'New Idea', description: 'New Details', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    })

    renderPage()

    await waitFor(() => expect(ideasApi.listIdeas).toHaveBeenCalled())

    fireEvent.change(screen.getByLabelText(/title/i), { target: { value: 'New Idea' } })
    fireEvent.change(screen.getByLabelText(/description/i), { target: { value: 'New Details' } })
    fireEvent.click(screen.getByRole('button', { name: /submit idea/i }))

    await waitFor(() => expect(screen.getByText('New Idea')).toBeInTheDocument())
  })

  it('does not show a status dropdown for a non-admin caller', async () => {
    setToken(NON_ADMIN_JWT)
    vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
      { id: 'i1', title: 'My Idea', description: 'Details', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
    ])

    renderPage()

    await waitFor(() => expect(screen.getByText('My Idea')).toBeInTheDocument())
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
  })

  it('shows a status dropdown for an admin caller and updates status on change', async () => {
    setToken(ADMIN_JWT)
    vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
      { id: 'i1', title: 'Someone\'s Idea', description: 'Details', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
    ])
    vi.spyOn(ideasApi, 'updateIdeaStatus').mockResolvedValue({
      id: 'i1', title: 'Someone\'s Idea', description: 'Details', status: 'accepted', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
    })

    renderPage()

    await waitFor(() => expect(screen.getByRole('combobox')).toBeInTheDocument())

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'accepted' } })

    await waitFor(() => expect(ideasApi.updateIdeaStatus).toHaveBeenCalledWith('i1', 'accepted'))
  })
})
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd frontend && npm test -- src/pages/IdeasPage.test.jsx`
Expected: FAIL — `pages/IdeasPage.jsx` doesn't exist.

- [ ] **Step 7: Implement IdeasPage.jsx**

```jsx
// frontend/src/pages/IdeasPage.jsx
import { useEffect, useState } from 'react'
import { listIdeas, createIdea, updateIdeaStatus } from '../api/ideas'
import { getCurrentUserId, getToken } from '../api/client'

const STATUSES = ['new', 'reviewing', 'accepted', 'rejected']

function isAdminCaller() {
  const token = getToken()
  if (!token) return false
  try {
    const payload = JSON.parse(atob(token.split('.')[1]))
    return payload.system_role === 'admin' || payload.system_role === 'superadmin'
  } catch {
    return false
  }
}

export default function IdeasPage() {
  const [ideas, setIdeas] = useState([])
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState(null)
  const isAdmin = isAdminCaller()

  useEffect(() => {
    listIdeas()
      .then(setIdeas)
      .catch((err) => setError(err.message))
  }, [])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!title.trim() || !description.trim()) {
      return
    }
    setError(null)
    try {
      const idea = await createIdea({ title: title.trim(), description: description.trim() })
      setIdeas((prev) => [idea, ...prev])
      setTitle('')
      setDescription('')
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleStatusChange(id, status) {
    setError(null)
    try {
      const updated = await updateIdeaStatus(id, status)
      setIdeas((prev) => prev.map((idea) => (idea.id === id ? updated : idea)))
    } catch (err) {
      setError(err.message)
    }
  }

  return (
    <div>
      <h1>Ideas</h1>
      {error && <p className="error">{error}</p>}

      <form onSubmit={handleSubmit}>
        <label htmlFor="idea-title">Title</label>
        <input id="idea-title" value={title} onChange={(e) => setTitle(e.target.value)} />

        <label htmlFor="idea-description">Description</label>
        <textarea
          id="idea-description"
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <button type="submit">Submit idea</button>
      </form>

      <ul className="idea-list">
        {ideas.map((idea) => (
          <li key={idea.id} className="idea-list-item card">
            <h3>{idea.title}</h3>
            <p>{idea.description}</p>
            <p className="idea-meta">
              by {idea.created_by === getCurrentUserId() ? 'you' : idea.created_by}
            </p>
            {isAdmin ? (
              <select
                value={idea.status}
                onChange={(e) => handleStatusChange(idea.id, e.target.value)}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            ) : (
              <span className={`idea-status idea-status-${idea.status}`}>{idea.status}</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd frontend && npm test -- src/pages/IdeasPage.test.jsx`
Expected: PASS (all 4 tests)

- [ ] **Step 9: Add the Ideas sidebar link to Layout.jsx**

```jsx
// frontend/src/components/Layout.jsx — add this <Link> right after the
// existing <Link to="/projects">Projects</Link> line, inside the same
// <nav className="sidebar"> element:
<Link to="/ideas">💡 Ideas</Link>
```

Update `frontend/src/components/Layout.test.jsx`'s "renders the jira
wordmark and a Projects sidebar link" test to also assert the new link:

```jsx
// Add this assertion to the existing test in Layout.test.jsx:
expect(screen.getByRole('link', { name: /ideas/i })).toHaveAttribute('href', '/ideas')
```

- [ ] **Step 10: Add the /ideas route to App.jsx**

```jsx
// frontend/src/App.jsx — add this import:
import IdeasPage from './pages/IdeasPage'

// Add this route inside <Routes>, alongside the existing /projects and
// /projects/:id routes:
<Route
  path="/ideas"
  element={
    <RequireAuth>
      <IdeasPage />
    </RequireAuth>
  }
/>
```

- [ ] **Step 11: Run the Layout test suite to confirm the updated assertion passes**

Run: `cd frontend && npm test -- src/components/Layout.test.jsx`
Expected: PASS (all 5 tests, including the updated one).

- [ ] **Step 12: Add idea-list styling to index.css**

```css
/* frontend/src/index.css — add after the existing .project-key rule */

.idea-list {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  list-style: none;
  padding: 0;
}

.idea-list-item h3 {
  margin: 0 0 var(--space-2);
}

.idea-list-item p {
  margin: 0 0 var(--space-2);
  color: var(--text-secondary);
}

.idea-meta {
  font-size: 0.8rem;
  color: var(--text-tertiary) !important;
}

.idea-status {
  display: inline-block;
  padding: 0.15rem 0.6rem;
  border-radius: var(--radius-sm);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.03em;
  background: var(--bg-secondary);
  color: var(--text-secondary);
}

.idea-status-accepted {
  background: rgba(63, 185, 80, 0.14);
  color: var(--success);
}

.idea-status-rejected {
  background: rgba(248, 81, 73, 0.1);
  color: var(--error);
}
```

- [ ] **Step 13: Run the full frontend test suite**

Run: `cd frontend && npm test`
Expected: all tests pass.

- [ ] **Step 14: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/api/ideas.js frontend/src/api/ideas.test.js frontend/src/pages/IdeasPage.jsx frontend/src/pages/IdeasPage.test.jsx frontend/src/components/Layout.jsx frontend/src/components/Layout.test.jsx frontend/src/App.jsx frontend/src/index.css
git commit -m "feat(frontend): add Ideas page with admin status controls"
```

---

## Task 6: Deploy to production

**Files:**
- None (migration + build + deploy only)

**Interfaces:**
- None — ships Tasks 1-5's already-committed code.

- [ ] **Step 1: Apply the migration to the production database**

```bash
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 db/migrations/002_ideas.sql root@157.180.73.79:/tmp/002_ideas.sql
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "PGPASSWORD='<jira-db-password>' psql -U jira -d jira -h localhost -f /tmp/002_ideas.sql && rm /tmp/002_ideas.sql"
```
(the `jira` database password is documented in
`me-github/my-servers/jira-myteslahubs-deploy.md`)
Expected: `CREATE TABLE`, `CREATE INDEX`, no errors.

- [ ] **Step 2: Redeploy the Go backend**

```bash
rsync -avz --exclude='.git' -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  backend-go/ root@157.180.73.79:/opt/jira-backend-go/
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "export PATH=\$PATH:/usr/local/go/bin && cd /opt/jira-backend-go && go build -o jira-backend-go ./cmd/api && chown -R youtube-remote:youtube-remote /opt/jira-backend-go && systemctl restart jira-backend-go"
```

- [ ] **Step 3: Redeploy the Java backend**

```bash
cd backend-java && ./gradlew bootJar
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 build/libs/jira-backend-0.0.1.jar \
  root@157.180.73.79:/opt/jira-backend-java/jira-backend.jar
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "chown youtube-remote:youtube-remote /opt/jira-backend-java/jira-backend.jar && systemctl restart jira-backend-java"
```

- [ ] **Step 4: Verify both backends are healthy after restart**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "curl -s localhost:8100/health; echo; curl -s localhost:8101/health"
```
Expected: both return `{"status":"ok"}`.

- [ ] **Step 5: Build and deploy the frontend**

```bash
cd frontend && npm run build
rsync -avz -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  dist/ root@157.180.73.79:/opt/jira-frontend/dist/
```

- [ ] **Step 6: Verify the live site**

Run: `curl -s -o /dev/null -w "%{http_code}\n" https://jira.myteslahubs.com/`
Expected: `200`.

If a headless browser is available (as used throughout this project's
prior verification rounds), run one real pass against production: log in
as a non-admin, submit an idea, confirm it appears with no status
dropdown; separately, promote a test account to admin via
identity-service (or use an already-admin test account, e.g. the
superadmin account used earlier in this project's identity-service
integration work) and confirm that account's `/ideas` page shows every
idea with a working status dropdown, and that changing status via the
dropdown actually persists (reload the page, confirm the new status is
still there).

- [ ] **Step 7: Update the deploy notes**

Append a short dated note to `me-github/my-servers/jira-myteslahubs-deploy.md`
recording this feature (new `ideas` table, both backends, new `/ideas`
frontend page and sidebar link, admin gate via identity-service's
`system_role` claim — not jira's own project-membership role). This file
is a plain cache, not a git repo — edit and save directly, no commit
needed for it.

---

## Self-Review Notes

- **Spec coverage:** DB migration (Task 1), Go backend (Task 2), Java
  backend (Task 3), cross-backend parity check (Task 4), frontend (Task
  5), deploy (Task 6) — every spec section has a task.
- **No placeholders:** every step has literal, complete code. The two
  places this plan explicitly defers to "match the existing file's
  pattern" (Task 2 Step 10's repository-construction style in
  `idea_service_test.go`, and Task 2 Step 14's `appmiddleware` import
  alias) are deliberate — they ask the implementer to read one specific,
  named existing file first rather than guessing, which is different
  from an unresolved placeholder.
- **Type/interface consistency:** `IdeaResponse`'s field names
  (`id/title/description/status/created_by/created_at/updated_at`) are
  identical across Go's `handler.IdeaResponse` struct tags and Java's
  `IdeaResponse` record (via the existing global `SNAKE_CASE` Jackson
  strategy) — verified against both backends' existing `ProjectResponse`
  precedent for the same pattern. `isAdmin()`'s definition
  (`system_role` in `{admin, superadmin}`) is defined identically in Go's
  service and Java's service, and mirrored client-side in
  `IdeasPage.jsx`'s `isAdminCaller()` for UI-only purposes (the backend
  remains the actual authority per the spec).
- **Cross-task dependency check:** Task 5 (frontend) assumes
  `getCurrentUserId()` already exists in `api/client.js` — confirmed
  present from this project's prior sidebar-user-info work (already
  merged to `main` before this plan was written).
