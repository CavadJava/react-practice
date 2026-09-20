# jira Ideas Full CRUD Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `PUT /api/v1/ideas/{id}` (owner-only title/description edit) and `DELETE /api/v1/ideas/{id}` (owner-or-admin delete) to both backends, and Edit/Delete controls to the frontend's Ideas page.

**Architecture:** Both backends already have `GetByID`/`findById` on their idea repositories — no new repository read method needed. Add `Update`/`Delete` repository methods, service-layer authorization (owner-only for update, owner-or-admin for delete), handler/controller routes, and frontend API functions + inline edit UI.

**Tech Stack:** No new dependencies — same patterns as the existing Ideas feature (Go: chi + database/sql; Java: Spring Data JPA; frontend: plain fetch + React state).

## Global Constraints

- `PUT /api/v1/ideas/{id}`: owner only (`created_by == caller.user_id`), regardless of status. `{"title","description"}` → 200 with the full updated idea. 400 if either field is blank. 403 if caller isn't the owner. 404 if the idea doesn't exist.
- `DELETE /api/v1/ideas/{id}`: owner OR admin (`system_role` in `{admin, superadmin}`). 204 on success. 403 if the caller is neither. 404 if the idea doesn't exist.
- Response shape for the updated idea (PUT) is identical to every other idea response: `{"id","title","description","status","created_by","created_at","updated_at"}`.
- The existing admin-only `PATCH .../status` behavior is unchanged by this plan.
- Frontend: Edit button only for the owner; Delete button for owner or admin; delete requires a `window.confirm` before calling the API (no custom modal — out of scope per the spec).
- Every existing test in both backends and the frontend must keep passing unmodified.

---

## File Structure

```
jira/
  backend-go/internal/
    repository/idea_repository.go            — modified: add Update, Delete
    repository/idea_repository_test.go        — modified: add tests for Update, Delete
    service/idea_service.go                    — modified: add Update, Delete (owner/admin checks)
    service/idea_service_test.go                — modified: add tests for Update, Delete authorization
    handler/idea_handler.go                       — modified: add Update, Delete HTTP handlers
    handler/idea_handler_test.go                   — modified: add tests for the new handlers
  backend-go/cmd/api/main.go                          — modified: wire PUT/DELETE routes

  backend-java/src/main/java/com/jira/
    service/IdeaService.java                              — modified: add update, delete
    web/dto/UpdateIdeaRequest.java                          — new
    web/IdeaController.java                                  — modified: add PUT/DELETE endpoints
  backend-java/src/test/java/com/jira/
    service/IdeaServiceTest.java                              — modified: add tests for update, delete
    web/IdeaControllerTest.java                                — modified: add tests for the new endpoints

  frontend/src/
    api/ideas.js                                                — modified: add updateIdea, deleteIdea
    api/ideas.test.js                                            — modified: add tests
    pages/IdeasPage.jsx                                            — modified: Edit/Delete controls
    pages/IdeasPage.test.jsx                                        — modified: add tests
```

---

## Task 1: Go backend — Update and Delete

**Files:**
- Modify: `backend-go/internal/repository/idea_repository.go`
- Modify: `backend-go/internal/repository/idea_repository_test.go`
- Modify: `backend-go/internal/service/idea_service.go`
- Modify: `backend-go/internal/service/idea_service_test.go`
- Modify: `backend-go/internal/handler/idea_handler.go`
- Modify: `backend-go/internal/handler/idea_handler_test.go`
- Modify: `backend-go/cmd/api/main.go`

**Interfaces:**
- Consumes: `IdeaRepository.GetByID` (already exists).
- Produces: `IdeaRepository.Update(ctx, id, title, description) (*models.Idea, error)`, `IdeaRepository.Delete(ctx, id) error`; `IdeaService.Update(ctx, caller, id, title, description) (*handler.IdeaResponse, error)`, `IdeaService.Delete(ctx, caller, id) error`; `IdeaHandler.Update`, `IdeaHandler.Delete` wired at `PUT /api/v1/ideas/{id}` and `DELETE /api/v1/ideas/{id}`.

- [ ] **Step 1: Write the failing tests for the repository's Update and Delete**

```go
// Add to backend-go/internal/repository/idea_repository_test.go, after
// the existing TestIdeaRepository_UpdateStatus test:

func TestIdeaRepository_Update(t *testing.T) {
	db := openTestDB(t)
	repo := NewIdeaRepository(db)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Original Title", "Original description", "user-1")

	updated, err := repo.Update(ctx, created.ID, "New Title", "New description")
	if err != nil {
		t.Fatalf("Update failed: %v", err)
	}
	if updated.Title != "New Title" || updated.Description != "New description" {
		t.Errorf("got %+v, want title='New Title' description='New description'", updated)
	}
}

func TestIdeaRepository_Delete(t *testing.T) {
	db := openTestDB(t)
	repo := NewIdeaRepository(db)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "To Delete", "d", "user-1")

	if err := repo.Delete(ctx, created.ID); err != nil {
		t.Fatalf("Delete failed: %v", err)
	}

	_, err := repo.GetByID(ctx, created.ID)
	if err == nil {
		t.Fatal("expected GetByID to fail after Delete, but it succeeded")
	}
}
```

- [ ] **Step 2: Run test to verify it fails**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/repository/... -run "TestIdeaRepository_Update$|TestIdeaRepository_Delete$" -v`
Expected: FAIL — `Update`/`Delete` methods undefined on `IdeaRepository`.

- [ ] **Step 3: Implement Update and Delete in idea_repository.go**

```go
// Add to backend-go/internal/repository/idea_repository.go, after UpdateStatus:

func (r *IdeaRepository) Update(ctx context.Context, id, title, description string) (*models.Idea, error) {
	row := r.db.QueryRowContext(ctx,
		`UPDATE ideas SET title = $1, description = $2, updated_at = now() WHERE id = $3
		 RETURNING id, title, description, status, created_by, created_at, updated_at`,
		title, description, id,
	)
	return scanIdea(row)
}

func (r *IdeaRepository) Delete(ctx context.Context, id string) error {
	_, err := r.db.ExecContext(ctx, `DELETE FROM ideas WHERE id = $1`, id)
	return err
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/repository/... -run "TestIdeaRepository_Update$|TestIdeaRepository_Delete$" -v`
Expected: PASS (both tests)

- [ ] **Step 5: Write the failing tests for the service's authorization logic**

```go
// Add to backend-go/internal/service/idea_service_test.go, after the
// existing TestIdeaService_UpdateStatus_NonexistentIdea_ReturnsNotFound test:

func TestIdeaService_Update_OwnerSucceeds(t *testing.T) {
	db := openTestDB(t)
	repo := repository.NewIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Original", "d", "user-1")

	updated, err := svc.Update(ctx, &auth.Claims{UserID: "user-1", SystemRole: "user"}, created.ID, "Updated Title", "Updated description")
	if err != nil {
		t.Fatalf("expected owner to succeed, got %v", err)
	}
	if updated.Title != "Updated Title" {
		t.Errorf("expected title 'Updated Title', got %s", updated.Title)
	}
}

func TestIdeaService_Update_NonOwnerIsForbidden(t *testing.T) {
	db := openTestDB(t)
	repo := repository.NewIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Original", "d", "user-1")

	_, err := svc.Update(ctx, &auth.Claims{UserID: "someone-else", SystemRole: "user"}, created.ID, "Hacked Title", "d")
	if err != handler.ErrForbidden {
		t.Fatalf("expected ErrForbidden for a non-owner caller, got %v", err)
	}
}

func TestIdeaService_Update_AdminWhoIsNotOwnerIsAlsoForbidden(t *testing.T) {
	db := openTestDB(t)
	repo := repository.NewIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Original", "d", "user-1")

	// Update is owner-only, not admin-overridable — even an admin who
	// isn't the owner may not edit someone else's idea content.
	_, err := svc.Update(ctx, &auth.Claims{UserID: "admin-1", SystemRole: "admin"}, created.ID, "Admin Edit", "d")
	if err != handler.ErrForbidden {
		t.Fatalf("expected ErrForbidden for a non-owner admin, got %v", err)
	}
}

func TestIdeaService_Delete_OwnerSucceeds(t *testing.T) {
	db := openTestDB(t)
	repo := repository.NewIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "To Delete", "d", "user-1")

	if err := svc.Delete(ctx, &auth.Claims{UserID: "user-1", SystemRole: "user"}, created.ID); err != nil {
		t.Fatalf("expected owner to succeed, got %v", err)
	}
}

func TestIdeaService_Delete_AdminWhoIsNotOwnerSucceeds(t *testing.T) {
	db := openTestDB(t)
	repo := repository.NewIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "To Delete By Admin", "d", "user-1")

	if err := svc.Delete(ctx, &auth.Claims{UserID: "admin-1", SystemRole: "admin"}, created.ID); err != nil {
		t.Fatalf("expected admin (non-owner) to succeed on delete, got %v", err)
	}
}

func TestIdeaService_Delete_NonOwnerNonAdminIsForbidden(t *testing.T) {
	db := openTestDB(t)
	repo := repository.NewIdeaRepository(db)
	svc := NewIdeaService(repo)
	ctx := context.Background()

	created, _ := repo.Create(ctx, "Protected", "d", "user-1")

	err := svc.Delete(ctx, &auth.Claims{UserID: "someone-else", SystemRole: "user"}, created.ID)
	if err != handler.ErrForbidden {
		t.Fatalf("expected ErrForbidden, got %v", err)
	}
}
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/service/... -run "TestIdeaService_Update|TestIdeaService_Delete" -v`
Expected: FAIL — `Update`/`Delete` methods undefined on `IdeaService`.

- [ ] **Step 7: Implement Update and Delete in idea_service.go**

```go
// Add to backend-go/internal/service/idea_service.go, after UpdateStatus:

func (s *IdeaService) Update(ctx context.Context, caller *auth.Claims, id, title, description string) (*handler.IdeaResponse, error) {
	existing, err := s.ideas.GetByID(ctx, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, handler.ErrNotFound
		}
		return nil, err
	}
	if existing.CreatedBy != caller.UserID {
		return nil, handler.ErrForbidden
	}
	updated, err := s.ideas.Update(ctx, id, title, description)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, handler.ErrNotFound
		}
		return nil, err
	}
	return toIdeaResponse(updated), nil
}

func (s *IdeaService) Delete(ctx context.Context, caller *auth.Claims, id string) error {
	existing, err := s.ideas.GetByID(ctx, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return handler.ErrNotFound
		}
		return err
	}
	if existing.CreatedBy != caller.UserID && !isAdmin(caller) {
		return handler.ErrForbidden
	}
	return s.ideas.Delete(ctx, id)
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd backend-go && TEST_DB_URL=<local-dsn> go test ./internal/service/... -run "TestIdeaService_Update|TestIdeaService_Delete" -v`
Expected: PASS (all 6 tests)

- [ ] **Step 9: Write the failing tests for the handler's HTTP layer**

```go
// Add to backend-go/internal/handler/idea_handler_test.go. First, extend
// fakeIdeaService with the two new methods (add these fields and methods
// to the existing struct/type in this file):
//
// updateFn2 func(ctx context.Context, caller *auth.Claims, id, title, description string) (*IdeaResponse, error)
// deleteFn  func(ctx context.Context, caller *auth.Claims, id string) error
//
// func (f *fakeIdeaService) Update(ctx context.Context, caller *auth.Claims, id, title, description string) (*IdeaResponse, error) {
// 	return f.updateFn2(ctx, caller, id, title, description)
// }
// func (f *fakeIdeaService) Delete(ctx context.Context, caller *auth.Claims, id string) error {
// 	return f.deleteFn(ctx, caller, id)
// }
//
// Then add these test functions:

func TestIdeaHandler_Update_ValidRequest_Returns200(t *testing.T) {
	svc := &fakeIdeaService{
		updateFn2: func(ctx context.Context, caller *auth.Claims, id, title, description string) (*IdeaResponse, error) {
			return &IdeaResponse{ID: id, Title: title, Description: description, Status: "new"}, nil
		},
	}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"title": "Updated", "description": "New desc"})
	req := httptest.NewRequest(http.MethodPut, "/api/v1/ideas/idea-1", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.Update(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected 200, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdeaHandler_Update_BlankTitle_Returns400(t *testing.T) {
	svc := &fakeIdeaService{}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"title": "", "description": "d"})
	req := httptest.NewRequest(http.MethodPut, "/api/v1/ideas/idea-1", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.Update(rec, req)

	if rec.Code != http.StatusBadRequest {
		t.Fatalf("expected 400, got %d", rec.Code)
	}
}

func TestIdeaHandler_Update_ForbiddenFromService_Returns403(t *testing.T) {
	svc := &fakeIdeaService{
		updateFn2: func(ctx context.Context, caller *auth.Claims, id, title, description string) (*IdeaResponse, error) {
			return nil, ErrForbidden
		},
	}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"title": "T", "description": "d"})
	req := httptest.NewRequest(http.MethodPut, "/api/v1/ideas/idea-1", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "not-owner", SystemRole: "user"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.Update(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdeaHandler_Update_NotFoundFromService_Returns404(t *testing.T) {
	svc := &fakeIdeaService{
		updateFn2: func(ctx context.Context, caller *auth.Claims, id, title, description string) (*IdeaResponse, error) {
			return nil, ErrNotFound
		},
	}
	h := NewIdeaHandler(svc)

	body, _ := json.Marshal(map[string]string{"title": "T", "description": "d"})
	req := httptest.NewRequest(http.MethodPut, "/api/v1/ideas/idea-1", bytes.NewReader(body))
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.Update(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdeaHandler_Delete_Success_Returns204(t *testing.T) {
	svc := &fakeIdeaService{
		deleteFn: func(ctx context.Context, caller *auth.Claims, id string) error {
			return nil
		},
	}
	h := NewIdeaHandler(svc)

	req := httptest.NewRequest(http.MethodDelete, "/api/v1/ideas/idea-1", nil)
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.Delete(rec, req)

	if rec.Code != http.StatusNoContent {
		t.Fatalf("expected 204, got %d", rec.Code)
	}
}

func TestIdeaHandler_Delete_ForbiddenFromService_Returns403(t *testing.T) {
	svc := &fakeIdeaService{
		deleteFn: func(ctx context.Context, caller *auth.Claims, id string) error {
			return ErrForbidden
		},
	}
	h := NewIdeaHandler(svc)

	req := httptest.NewRequest(http.MethodDelete, "/api/v1/ideas/idea-1", nil)
	req = withCallerClaims(req, &auth.Claims{UserID: "not-owner", SystemRole: "user"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.Delete(rec, req)

	if rec.Code != http.StatusForbidden {
		t.Fatalf("expected 403, got %d: %s", rec.Code, rec.Body.String())
	}
}

func TestIdeaHandler_Delete_NotFoundFromService_Returns404(t *testing.T) {
	svc := &fakeIdeaService{
		deleteFn: func(ctx context.Context, caller *auth.Claims, id string) error {
			return ErrNotFound
		},
	}
	h := NewIdeaHandler(svc)

	req := httptest.NewRequest(http.MethodDelete, "/api/v1/ideas/idea-1", nil)
	req = withCallerClaims(req, &auth.Claims{UserID: "user-1", SystemRole: "user"})
	req = withURLParam(req, "id", "idea-1")
	rec := httptest.NewRecorder()

	h.Delete(rec, req)

	if rec.Code != http.StatusNotFound {
		t.Fatalf("expected 404, got %d: %s", rec.Code, rec.Body.String())
	}
}
```

- [ ] **Step 10: Run test to verify it fails**

Run: `cd backend-go && go test ./internal/handler/... -run "TestIdeaHandler_Update|TestIdeaHandler_Delete" -v`
Expected: FAIL — `IdeaHandler` has no `Update`/`Delete` methods, and `fakeIdeaService` doesn't implement the extended `IdeaService` interface yet (compile error until Step 11's interface change lands too — that's expected and fine, since Go requires the interface and its fake to change together).

- [ ] **Step 11: Extend the IdeaService interface and implement Update/Delete handlers**

```go
// Modify backend-go/internal/handler/idea_handler.go's IdeaService interface
// to add these two methods:
//
// Update(ctx context.Context, caller *auth.Claims, id, title, description string) (*IdeaResponse, error)
// Delete(ctx context.Context, caller *auth.Claims, id string) error

// Then add these handler methods, e.g. after UpdateStatus:

type updateIdeaRequest struct {
	Title       string `json:"title"`
	Description string `json:"description"`
}

func (h *IdeaHandler) Update(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	id := chi.URLParam(r, "id")

	var req updateIdeaRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if req.Title == "" || req.Description == "" {
		writeError(w, http.StatusBadRequest, "title and description are required")
		return
	}

	idea, err := h.svc.Update(r.Context(), caller, id, req.Title, req.Description)
	if errors.Is(err, ErrForbidden) {
		writeError(w, http.StatusForbidden, "only the idea's owner may edit it")
		return
	}
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "idea not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to update idea")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(idea)
}

func (h *IdeaHandler) Delete(w http.ResponseWriter, r *http.Request) {
	caller, ok := middleware.CallerFromContext(r.Context())
	if !ok {
		writeError(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	id := chi.URLParam(r, "id")

	err := h.svc.Delete(r.Context(), caller, id)
	if errors.Is(err, ErrForbidden) {
		writeError(w, http.StatusForbidden, "only the idea's owner or an admin may delete it")
		return
	}
	if errors.Is(err, ErrNotFound) {
		writeError(w, http.StatusNotFound, "idea not found")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "failed to delete idea")
		return
	}

	w.WriteHeader(http.StatusNoContent)
}
```

- [ ] **Step 12: Run test to verify it passes**

Run: `cd backend-go && go test ./internal/handler/... -run "TestIdeaHandler_Update|TestIdeaHandler_Delete" -v`
Expected: PASS (all 7 tests)

- [ ] **Step 13: Wire the new routes into main.go**

```go
// backend-go/cmd/api/main.go — add these two lines inside the existing
// r.Route("/api/v1", ...) block, alongside the existing idea routes:
r.Put("/ideas/{id}", ideaHandler.Update)
r.Delete("/ideas/{id}", ideaHandler.Delete)
```

- [ ] **Step 14: Build and run the full Go test suite**

Run: `cd backend-go && go build ./... && TEST_DB_URL=<local-dsn> go test ./...`
Expected: builds clean, all tests pass.

- [ ] **Step 15: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add backend-go/internal/repository/idea_repository.go backend-go/internal/repository/idea_repository_test.go backend-go/internal/service/idea_service.go backend-go/internal/service/idea_service_test.go backend-go/internal/handler/idea_handler.go backend-go/internal/handler/idea_handler_test.go backend-go/cmd/api/main.go
git commit -m "feat(go): add idea update (owner-only) and delete (owner-or-admin)"
```

---

## Task 2: Java backend — Update and Delete

**Files:**
- Modify: `backend-java/src/main/java/com/jira/service/IdeaService.java`
- Create: `backend-java/src/main/java/com/jira/web/dto/UpdateIdeaRequest.java`
- Modify: `backend-java/src/main/java/com/jira/web/IdeaController.java`
- Modify: `backend-java/src/test/java/com/jira/service/IdeaServiceTest.java`
- Modify: `backend-java/src/test/java/com/jira/web/IdeaControllerTest.java`

**Interfaces:**
- Consumes: `IdeaRepository.findById` (already exists via `JpaRepository`), `IdeaRepository.deleteById`/`delete` (already exists via `JpaRepository`).
- Produces: `IdeaService.update(Claims caller, UUID id, String title, String description) -> IdeaResponse`, `IdeaService.delete(Claims caller, UUID id)`; `IdeaController` gains `PUT`/`DELETE` mappings at `/api/v1/ideas/{id}`.

- [ ] **Step 1: Write the DTO for the update request**

```java
// backend-java/src/main/java/com/jira/web/dto/UpdateIdeaRequest.java
package com.jira.web.dto;

public record UpdateIdeaRequest(String title, String description) {
}
```

- [ ] **Step 2: Write the failing tests for IdeaService's update/delete authorization**

```java
// Add to backend-java/src/test/java/com/jira/service/IdeaServiceTest.java,
// after the existing updateStatus_nonexistentIdea_throwsNotFound test:

@Test
void update_ownerSucceeds() {
    UUID id = UUID.randomUUID();
    Idea idea = new Idea("Original", "d", "user-1");
    when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));
    when(ideaRepository.save(any(Idea.class))).thenAnswer(inv -> inv.getArgument(0));

    IdeaResponse response = service.update(new Claims("user-1", "user"), id, "Updated", "New desc");

    assertEquals("Updated", response.title());
    assertEquals("New desc", response.description());
}

@Test
void update_nonOwnerIsForbidden() {
    UUID id = UUID.randomUUID();
    Idea idea = new Idea("Original", "d", "user-1");
    when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));

    assertThrows(ForbiddenException.class,
            () -> service.update(new Claims("someone-else", "user"), id, "Hacked", "d"));

    verify(ideaRepository, never()).save(any());
}

@Test
void update_adminWhoIsNotOwnerIsAlsoForbidden() {
    UUID id = UUID.randomUUID();
    Idea idea = new Idea("Original", "d", "user-1");
    when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));

    // Update is owner-only, not admin-overridable.
    assertThrows(ForbiddenException.class,
            () -> service.update(new Claims("admin-1", "admin"), id, "Admin Edit", "d"));
}

@Test
void update_nonexistentIdea_throwsNotFound() {
    UUID id = UUID.randomUUID();
    when(ideaRepository.findById(id)).thenReturn(Optional.empty());

    assertThrows(NotFoundException.class,
            () -> service.update(new Claims("user-1", "user"), id, "T", "d"));
}

@Test
void delete_ownerSucceeds() {
    UUID id = UUID.randomUUID();
    Idea idea = new Idea("To Delete", "d", "user-1");
    when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));

    service.delete(new Claims("user-1", "user"), id);

    verify(ideaRepository).delete(idea);
}

@Test
void delete_adminWhoIsNotOwnerSucceeds() {
    UUID id = UUID.randomUUID();
    Idea idea = new Idea("To Delete By Admin", "d", "user-1");
    when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));

    service.delete(new Claims("admin-1", "admin"), id);

    verify(ideaRepository).delete(idea);
}

@Test
void delete_nonOwnerNonAdminIsForbidden() {
    UUID id = UUID.randomUUID();
    Idea idea = new Idea("Protected", "d", "user-1");
    when(ideaRepository.findById(id)).thenReturn(Optional.of(idea));

    assertThrows(ForbiddenException.class,
            () -> service.delete(new Claims("someone-else", "user"), id));

    verify(ideaRepository, never()).delete(any(Idea.class));
}

@Test
void delete_nonexistentIdea_throwsNotFound() {
    UUID id = UUID.randomUUID();
    when(ideaRepository.findById(id)).thenReturn(Optional.empty());

    assertThrows(NotFoundException.class,
            () -> service.delete(new Claims("user-1", "user"), id));
}
```

- [ ] **Step 3: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.IdeaServiceTest"`
Expected: FAIL — `update`/`delete` methods undefined on `IdeaService`.

- [ ] **Step 4: Implement update and delete in IdeaService.java**

```java
// Add to backend-java/src/main/java/com/jira/service/IdeaService.java,
// after the existing updateStatus method:

public IdeaResponse update(Claims caller, UUID id, String title, String description) {
    Idea idea = ideaRepository.findById(id)
            .orElseThrow(() -> new NotFoundException("idea not found"));
    if (!idea.getCreatedBy().equals(caller.userId())) {
        throw new ForbiddenException("only the idea's owner may edit it");
    }
    if (title == null || title.isBlank() || description == null || description.isBlank()) {
        throw new IllegalArgumentException("title and description are required");
    }
    idea.setTitle(title);
    idea.setDescription(description);
    Idea saved = ideaRepository.save(idea);
    return IdeaResponse.from(saved);
}

public void delete(Claims caller, UUID id) {
    Idea idea = ideaRepository.findById(id)
            .orElseThrow(() -> new NotFoundException("idea not found"));
    boolean isOwner = idea.getCreatedBy().equals(caller.userId());
    if (!isOwner && !isAdmin(caller)) {
        throw new ForbiddenException("only the idea's owner or an admin may delete it");
    }
    ideaRepository.delete(idea);
}
```

This requires `Idea.java` to have `setTitle`/`setDescription` setters,
which don't exist yet (the entity currently only has `setStatus`). Add
them to `backend-java/src/main/java/com/jira/model/Idea.java`:

```java
// Add to backend-java/src/main/java/com/jira/model/Idea.java, alongside
// the existing setStatus method:

public void setTitle(String title) {
    this.title = title;
    this.updatedAt = OffsetDateTime.now();
}

public void setDescription(String description) {
    this.description = description;
    this.updatedAt = OffsetDateTime.now();
}
```

- [ ] **Step 5: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.service.IdeaServiceTest"`
Expected: PASS (all 15 tests: 7 existing + 8 new)

- [ ] **Step 6: Write the failing tests for IdeaController's PUT/DELETE endpoints**

```java
// Add to backend-java/src/test/java/com/jira/web/IdeaControllerTest.java,
// after the existing updateStatus_adminSucceeds_returns200 test:

@Test
void update_ownerSucceeds_returns200() throws Exception {
    authenticateAs("user-1", "user");
    UUID id = UUID.randomUUID();
    when(ideaService.update(any(), eq(id), eq("Updated"), eq("New desc")))
            .thenReturn(new IdeaResponse(id, "Updated", "New desc", "new", "user-1", OffsetDateTime.now(), OffsetDateTime.now()));

    mockMvc.perform(put("/api/v1/ideas/" + id)
                    .contentType("application/json")
                    .content("{\"title\":\"Updated\",\"description\":\"New desc\"}"))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.title").value("Updated"));
}

@Test
void update_forbiddenFromService_returns403() throws Exception {
    authenticateAs("not-owner", "user");
    when(ideaService.update(any(), any(), any(), any()))
            .thenThrow(new ForbiddenException("only the idea's owner may edit it"));

    mockMvc.perform(put("/api/v1/ideas/" + UUID.randomUUID())
                    .contentType("application/json")
                    .content("{\"title\":\"T\",\"description\":\"d\"}"))
            .andExpect(status().isForbidden());
}

@Test
void delete_ownerSucceeds_returns204() throws Exception {
    authenticateAs("user-1", "user");

    mockMvc.perform(delete("/api/v1/ideas/" + UUID.randomUUID()))
            .andExpect(status().isNoContent());
}

@Test
void delete_forbiddenFromService_returns403() throws Exception {
    authenticateAs("not-owner", "user");
    org.mockito.Mockito.doThrow(new ForbiddenException("only the idea's owner or an admin may delete it"))
            .when(ideaService).delete(any(), any());

    mockMvc.perform(delete("/api/v1/ideas/" + UUID.randomUUID()))
            .andExpect(status().isForbidden());
}
```

- [ ] **Step 7: Run test to verify it fails**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.IdeaControllerTest"`
Expected: FAIL — `IdeaController` has no `update`/`delete` mappings.

- [ ] **Step 8: Implement the PUT/DELETE mappings in IdeaController.java**

```java
// Add to backend-java/src/main/java/com/jira/web/IdeaController.java,
// after the existing updateStatus mapping. Also add the import:
// import com.jira.web.dto.UpdateIdeaRequest;
// import org.springframework.http.HttpStatus; (if not already imported)

@PutMapping("/{id}")
public IdeaResponse update(@PathVariable UUID id, @RequestBody UpdateIdeaRequest request) {
    Claims caller = CallerContext.current();
    return ideaService.update(caller, id, request.title(), request.description());
}

@DeleteMapping("/{id}")
public ResponseEntity<Void> delete(@PathVariable UUID id) {
    Claims caller = CallerContext.current();
    ideaService.delete(caller, id);
    return ResponseEntity.noContent().build();
}
```

- [ ] **Step 9: Run test to verify it passes**

Run: `cd backend-java && ./gradlew test --tests "com.jira.web.IdeaControllerTest"`
Expected: PASS (all 8 tests: 4 existing + 4 new)

- [ ] **Step 10: Run the full Java test suite**

Run: `cd backend-java && ./gradlew clean test`
Expected: BUILD SUCCESSFUL, all tests pass.

- [ ] **Step 11: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add backend-java/src/main/java/com/jira/service/IdeaService.java backend-java/src/main/java/com/jira/web/dto/UpdateIdeaRequest.java backend-java/src/main/java/com/jira/web/IdeaController.java backend-java/src/main/java/com/jira/model/Idea.java backend-java/src/test/java/com/jira/service/IdeaServiceTest.java backend-java/src/test/java/com/jira/web/IdeaControllerTest.java
git commit -m "feat(java): add idea update (owner-only) and delete (owner-or-admin)"
```

---

## Task 3: Cross-backend contract verification

**Files:**
- None (manual verification only)

**Interfaces:**
- Consumes: both running backends against the same local Postgres.

- [ ] **Step 1: Start both backends locally against the same database and JWT secret**

Same setup as the original Ideas feature's own contract check.

- [ ] **Step 2: Run the parity checklist by hand with curl against both backends**

```bash
# As owner, update an idea on Go — expect 200
curl -s -X PUT localhost:<go-port>/api/v1/ideas/<id> -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" -d '{"title":"Updated","description":"New"}' -w '\nHTTP %{http_code}\n'
curl -s -X PUT localhost:<java-port>/api/v1/ideas/<id> -H "Authorization: Bearer $OWNER_TOKEN" -H "Content-Type: application/json" -d '{"title":"Updated","description":"New"}' -w '\nHTTP %{http_code}\n'

# As non-owner, attempt update — expect 403 on both
curl -s -X PUT localhost:<go-port>/api/v1/ideas/<id> -H "Authorization: Bearer $OTHER_TOKEN" -H "Content-Type: application/json" -d '{"title":"Hacked","description":"d"}' -w '\nHTTP %{http_code}\n'
curl -s -X PUT localhost:<java-port>/api/v1/ideas/<id> -H "Authorization: Bearer $OTHER_TOKEN" -H "Content-Type: application/json" -d '{"title":"Hacked","description":"d"}' -w '\nHTTP %{http_code}\n'

# As admin (non-owner), attempt update — expect 403 on both (owner-only, not admin-overridable)
curl -s -X PUT localhost:<go-port>/api/v1/ideas/<id> -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" -d '{"title":"Admin Edit","description":"d"}' -w '\nHTTP %{http_code}\n'
curl -s -X PUT localhost:<java-port>/api/v1/ideas/<id> -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" -d '{"title":"Admin Edit","description":"d"}' -w '\nHTTP %{http_code}\n'

# As non-owner non-admin, attempt delete — expect 403 on both
curl -s -X DELETE localhost:<go-port>/api/v1/ideas/<id> -H "Authorization: Bearer $OTHER_TOKEN" -w '\nHTTP %{http_code}\n'
curl -s -X DELETE localhost:<java-port>/api/v1/ideas/<id> -H "Authorization: Bearer $OTHER_TOKEN" -w '\nHTTP %{http_code}\n'

# As admin (non-owner), delete — expect 204 on both
curl -s -X DELETE localhost:<go-port>/api/v1/ideas/<id> -H "Authorization: Bearer $ADMIN_TOKEN" -w '\nHTTP %{http_code}\n'
curl -s -X DELETE localhost:<java-port>/api/v1/ideas/<other-id> -H "Authorization: Bearer $ADMIN_TOKEN" -w '\nHTTP %{http_code}\n'
```

Expected: identical status codes and response shapes from both backends at every step.

- [ ] **Step 3: Clean up test data**

Truncate the `ideas` table in the local test database.

---

## Task 4: Frontend — Edit and Delete controls

**Files:**
- Modify: `frontend/src/api/ideas.js`
- Modify: `frontend/src/api/ideas.test.js`
- Modify: `frontend/src/pages/IdeasPage.jsx`
- Modify: `frontend/src/pages/IdeasPage.test.jsx`

**Interfaces:**
- Consumes: `getCurrentUserId()` from `api/client.js` (existing).
- Produces: `updateIdea(id, {title, description})`, `deleteIdea(id)`.

- [ ] **Step 1: Write the failing tests for the new API functions**

```js
// Add to frontend/src/api/ideas.test.js, after the existing updateIdeaStatus test:

it('updateIdea PUTs title and description', async () => {
  const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue({ id: 'i1', title: 'T2', description: 'D2' })

  await updateIdea('i1', { title: 'T2', description: 'D2' })

  expect(spy).toHaveBeenCalledWith('/api/v1/ideas/i1', {
    method: 'PUT',
    body: JSON.stringify({ title: 'T2', description: 'D2' }),
  })
})

it('deleteIdea calls DELETE /api/v1/ideas/:id', async () => {
  const spy = vi.spyOn(client, 'apiFetch').mockResolvedValue(null)

  await deleteIdea('i1')

  expect(spy).toHaveBeenCalledWith('/api/v1/ideas/i1', { method: 'DELETE' })
})
```

Also update this file's import line to include the two new functions:
`import { listIdeas, createIdea, updateIdeaStatus, updateIdea, deleteIdea } from './ideas'`

- [ ] **Step 2: Run test to verify it fails**

Run: `cd frontend && npm test -- src/api/ideas.test.js`
Expected: FAIL — `updateIdea`/`deleteIdea` not exported from `./ideas`.

- [ ] **Step 3: Implement updateIdea and deleteIdea in api/ideas.js**

```js
// Add to frontend/src/api/ideas.js, after updateIdeaStatus:

export function updateIdea(id, { title, description }) {
  return apiFetch(`/api/v1/ideas/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ title, description }),
  })
}

export function deleteIdea(id) {
  return apiFetch(`/api/v1/ideas/${id}`, { method: 'DELETE' })
}
```

- [ ] **Step 4: Run test to verify it passes**

Run: `cd frontend && npm test -- src/api/ideas.test.js`
Expected: PASS (all 5 tests)

- [ ] **Step 5: Write the failing tests for IdeasPage's Edit/Delete controls**

```jsx
// Add to frontend/src/pages/IdeasPage.test.jsx. First update the import
// line: import * as ideasApi from '../api/ideas' already covers this
// (no import list to expand, since the file imports the module
// namespace) — just add these new test cases inside the existing
// describe('IdeasPage', ...) block, after the last existing test:

it('shows Edit and Delete buttons for the owner of an idea', async () => {
  setToken(NON_ADMIN_JWT)
  vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
    { id: 'i1', title: 'My Idea', description: 'Details', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  ])

  renderPage()

  await waitFor(() => expect(screen.getByText('My Idea')).toBeInTheDocument())
  expect(screen.getByRole('button', { name: /edit/i })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument()
})

it('does not show Edit for a non-owner, but shows Delete for an admin non-owner', async () => {
  setToken(ADMIN_JWT)
  vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
    { id: 'i1', title: "Someone's Idea", description: 'Details', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  ])

  renderPage()

  await waitFor(() => expect(screen.getByText("Someone's Idea")).toBeInTheDocument())
  expect(screen.queryByRole('button', { name: /edit/i })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: /delete/i })).toBeInTheDocument()
})

it('edits an idea inline and saves the new title/description', async () => {
  setToken(NON_ADMIN_JWT)
  vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
    { id: 'i1', title: 'Old Title', description: 'Old Description', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  ])
  vi.spyOn(ideasApi, 'updateIdea').mockResolvedValue({
    id: 'i1', title: 'New Title', description: 'New Description', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z',
  })

  renderPage()

  await waitFor(() => expect(screen.getByText('Old Title')).toBeInTheDocument())

  fireEvent.click(screen.getByRole('button', { name: /edit/i }))

  const titleInput = screen.getByDisplayValue('Old Title')
  const descriptionInput = screen.getByDisplayValue('Old Description')
  fireEvent.change(titleInput, { target: { value: 'New Title' } })
  fireEvent.change(descriptionInput, { target: { value: 'New Description' } })
  fireEvent.click(screen.getByRole('button', { name: /save/i }))

  await waitFor(() => expect(screen.getByText('New Title')).toBeInTheDocument())
  expect(ideasApi.updateIdea).toHaveBeenCalledWith('i1', { title: 'New Title', description: 'New Description' })
})

it('deletes an idea after confirmation and removes it from the list', async () => {
  setToken(NON_ADMIN_JWT)
  vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
    { id: 'i1', title: 'To Delete', description: 'd', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  ])
  vi.spyOn(ideasApi, 'deleteIdea').mockResolvedValue(null)
  vi.spyOn(window, 'confirm').mockReturnValue(true)

  renderPage()

  await waitFor(() => expect(screen.getByText('To Delete')).toBeInTheDocument())

  fireEvent.click(screen.getByRole('button', { name: /delete/i }))

  await waitFor(() => expect(screen.queryByText('To Delete')).not.toBeInTheDocument())
  expect(ideasApi.deleteIdea).toHaveBeenCalledWith('i1')
})

it('does not delete when the confirmation is cancelled', async () => {
  setToken(NON_ADMIN_JWT)
  vi.spyOn(ideasApi, 'listIdeas').mockResolvedValue([
    { id: 'i1', title: 'Keep Me', description: 'd', status: 'new', created_by: 'user-1', created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z' },
  ])
  const deleteSpy = vi.spyOn(ideasApi, 'deleteIdea')
  vi.spyOn(window, 'confirm').mockReturnValue(false)

  renderPage()

  await waitFor(() => expect(screen.getByText('Keep Me')).toBeInTheDocument())

  fireEvent.click(screen.getByRole('button', { name: /delete/i }))

  expect(deleteSpy).not.toHaveBeenCalled()
  expect(screen.getByText('Keep Me')).toBeInTheDocument()
})
```

- [ ] **Step 6: Run test to verify it fails**

Run: `cd frontend && npm test -- src/pages/IdeasPage.test.jsx`
Expected: FAIL — no Edit/Delete buttons exist yet in `IdeasPage.jsx`.

- [ ] **Step 7: Implement Edit/Delete controls in IdeasPage.jsx**

```jsx
// frontend/src/pages/IdeasPage.jsx — full replacement
import { useEffect, useState } from 'react'
import { listIdeas, createIdea, updateIdeaStatus, updateIdea, deleteIdea } from '../api/ideas'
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
  const [editingId, setEditingId] = useState(null)
  const isAdmin = isAdminCaller()
  const currentUserId = getCurrentUserId()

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

  async function handleSaveEdit(id, newTitle, newDescription) {
    setError(null)
    try {
      const updated = await updateIdea(id, { title: newTitle, description: newDescription })
      setIdeas((prev) => prev.map((idea) => (idea.id === id ? updated : idea)))
      setEditingId(null)
    } catch (err) {
      setError(err.message)
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this idea? This cannot be undone.')) {
      return
    }
    setError(null)
    try {
      await deleteIdea(id)
      setIdeas((prev) => prev.filter((idea) => idea.id !== id))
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
        {ideas.map((idea) => {
          const isOwner = idea.created_by === currentUserId
          const canDelete = isOwner || isAdmin

          if (editingId === idea.id) {
            return (
              <IdeaEditForm
                key={idea.id}
                idea={idea}
                onSave={(newTitle, newDescription) => handleSaveEdit(idea.id, newTitle, newDescription)}
                onCancel={() => setEditingId(null)}
              />
            )
          }

          return (
            <li key={idea.id} className="idea-list-item card">
              <h3>{idea.title}</h3>
              <p>{idea.description}</p>
              <p className="idea-meta">by {isOwner ? 'you' : idea.created_by}</p>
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
              {isOwner && (
                <button type="button" onClick={() => setEditingId(idea.id)}>
                  Edit
                </button>
              )}
              {canDelete && (
                <button type="button" onClick={() => handleDelete(idea.id)}>
                  Delete
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function IdeaEditForm({ idea, onSave, onCancel }) {
  const [title, setTitle] = useState(idea.title)
  const [description, setDescription] = useState(idea.description)

  function handleSubmit(e) {
    e.preventDefault()
    if (!title.trim() || !description.trim()) {
      return
    }
    onSave(title.trim(), description.trim())
  }

  return (
    <li className="idea-list-item card">
      <form onSubmit={handleSubmit}>
        <label htmlFor={`edit-title-${idea.id}`}>Title</label>
        <input
          id={`edit-title-${idea.id}`}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />

        <label htmlFor={`edit-description-${idea.id}`}>Description</label>
        <textarea
          id={`edit-description-${idea.id}`}
          rows={3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />

        <button type="submit">Save</button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </form>
    </li>
  )
}
```

- [ ] **Step 8: Run test to verify it passes**

Run: `cd frontend && npm test -- src/pages/IdeasPage.test.jsx`
Expected: PASS (all 10 tests: 4 existing + 6 new)

- [ ] **Step 9: Run the full frontend test suite**

Run: `cd frontend && npm test`
Expected: all tests pass.

- [ ] **Step 10: Manual/automated verification against a local backend**

If a headless browser is available (as used throughout this project's
history), run one real pass against a locally-running Go backend:
submit an idea as a non-admin, confirm Edit and Delete buttons appear,
edit the idea and confirm the new title/description render, then delete
it and confirm it's removed from the list (accepting the browser's
`window.confirm` dialog — Playwright auto-dismisses/accepts confirms via
a `page.on('dialog', ...)` handler or `page.once('dialog', d =>
d.accept())` before triggering the click).

- [ ] **Step 11: Commit**

```bash
cd /Users/frontend/workspace/me-github/jira
git add frontend/src/api/ideas.js frontend/src/api/ideas.test.js frontend/src/pages/IdeasPage.jsx frontend/src/pages/IdeasPage.test.jsx
git commit -m "feat(frontend): add Edit and Delete controls to Ideas page"
```

---

## Task 5: Deploy to production

**Files:**
- None (build + deploy only)

**Interfaces:**
- None — ships Tasks 1-4's already-committed code. No new migration needed (no schema change, `ideas` table already exists from the prior feature).

- [ ] **Step 1: Redeploy the Go backend**

```bash
rsync -avz --exclude='.git' -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  backend-go/ root@157.180.73.79:/opt/jira-backend-go/
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "export PATH=\$PATH:/usr/local/go/bin && cd /opt/jira-backend-go && go build -o jira-backend-go ./cmd/api && chown -R youtube-remote:youtube-remote /opt/jira-backend-go && systemctl restart jira-backend-go"
```

- [ ] **Step 2: Redeploy the Java backend**

```bash
cd backend-java && ./gradlew bootJar
scp -i ~/.ssh/youtube-remote-webrtc_ed25519 build/libs/jira-backend-0.0.1.jar \
  root@157.180.73.79:/opt/jira-backend-java/jira-backend.jar
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 \
  "chown youtube-remote:youtube-remote /opt/jira-backend-java/jira-backend.jar && systemctl restart jira-backend-java"
```

- [ ] **Step 3: Verify both backends are healthy after restart**

```bash
ssh -i ~/.ssh/youtube-remote-webrtc_ed25519 root@157.180.73.79 "curl -s localhost:8100/health; echo; curl -s localhost:8101/health"
```
Expected: both return `{"status":"ok"}`.

- [ ] **Step 4: Build and deploy the frontend**

```bash
cd frontend && npm run build
rsync -avz -e "ssh -i ~/.ssh/youtube-remote-webrtc_ed25519" \
  dist/ root@157.180.73.79:/opt/jira-frontend/dist/
```

- [ ] **Step 5: Verify the live site**

Run: `curl -s -o /dev/null -w "%{http_code}\n" https://jira.myteslahubs.com/`
Expected: `200`.

If a headless browser is available, run one real pass against
production: register/log in as a non-admin, submit an idea, edit it,
confirm the new content shows, delete it, confirm it's gone from the
list. Separately, using an admin account, confirm the admin can delete
someone else's idea (create one via a non-admin account first, or reuse
one from this same test run before the owner deletes it) but cannot see
an Edit button on it.

- [ ] **Step 6: Update the deploy notes**

Append a short dated note to `me-github/my-servers/jira-myteslahubs-deploy.md`
recording this change (Ideas feature completed to full CRUD — owner-only
edit, owner-or-admin delete). This file is a plain cache, not a git
repo — edit and save directly, no commit needed for it.

---

## Self-Review Notes

- **Spec coverage:** Go update/delete (Task 1), Java update/delete (Task
  2), cross-backend parity (Task 3), frontend Edit/Delete UI (Task 4),
  deploy (Task 5) — every spec section has a task.
- **No placeholders:** every step has literal, complete code.
- **Type/interface consistency:** `IdeaService.Update`/`Delete` (Go) and
  `IdeaService.update`/`delete` (Java) both implement the exact
  authorization rules from the spec — owner-only for update (verified:
  neither implementation admin-overrides it, both explicitly test that
  case), owner-or-admin for delete. Frontend's `IdeaEditForm` reuses the
  same controlled-input pattern as the existing submission form at the
  top of `IdeasPage.jsx`.
- **Cross-task dependency check:** Task 2 Step 4 adds `setTitle`/
  `setDescription` to `Idea.java`, which didn't exist before this plan
  (only `setStatus` existed) — flagged explicitly as a needed addition,
  not assumed to already be there.
