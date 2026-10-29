# Monitoring Backend API Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Go REST API backend that authenticates admins via Platform Identity Service, persists project registry in Postgres (`monitoring` schema in `teslahubs` DB), proxies requests to the local agent, and logs all destructive operations.

**Architecture:** Go HTTP server on port `8098`, runs as `monitoring-backend.service`. Validates JWT from Platform Identity Service (port 8097). Calls agent on `127.0.0.1:9191`. Caddy proxies `/api/` to this backend.

**Tech Stack:** Go 1.21+, `net/http` stdlib, `github.com/lib/pq` (Postgres driver), `github.com/golang-jwt/jwt/v5`

## Global Constraints

- Backend port: `8098`
- Agent URL: `http://127.0.0.1:9191`
- Platform Identity Service JWT validation endpoint: `http://127.0.0.1:8097/api/v1/auth/validate`
- Postgres: `teslahubs` database, `monitoring` schema
- All endpoints require valid admin JWT in `Authorization: Bearer <token>` header
- Binary: `/usr/local/bin/monitoring-backend`
- systemd unit: `monitoring-backend.service`

---

## File Structure

```
monitoring-backend/
├── main.go
├── config/
│   └── config.go             # env-based config (DB_URL, PORT, AGENT_URL, etc.)
├── db/
│   ├── db.go                 # connect + migrate
│   └── migrate.sql           # CREATE TABLE monitoring.projects + audit_log
├── middleware/
│   └── auth.go               # JWT validation via Platform Identity Service
├── handler/
│   ├── projects.go           # CRUD for project registry
│   ├── service.go            # proxy service start/stop/restart/status to agent
│   ├── env.go                # proxy .env CRUD to agent
│   ├── files.go              # proxy file list/upload/delete to agent
│   └── metrics.go            # proxy /metrics from agent
├── agent/
│   └── client.go             # HTTP client to call the agent
└── monitoring-backend.service
```

---

## Task 1: Scaffold, config, DB connection & migration

**Files:**
- Create: `monitoring-backend/main.go`
- Create: `monitoring-backend/config/config.go`
- Create: `monitoring-backend/db/db.go`
- Create: `monitoring-backend/db/migrate.sql`

**Interfaces:**
- Produces: `config.Config` struct: `Port int`, `DBURL string`, `AgentURL string`, `IdentityURL string`
- Produces: `db.Connect(url string) (*sql.DB, error)`
- Produces: `db.Migrate(db *sql.DB) error` — creates `monitoring.projects` and `monitoring.audit_log`

- [ ] **Step 1: Init module**

```bash
mkdir -p monitoring-backend
cd monitoring-backend
go mod init monitoring-backend
go get github.com/lib/pq
go get github.com/golang-jwt/jwt/v5
```

- [ ] **Step 2: Write config/config.go**

```go
package config

import "os"

type Config struct {
    Port        int
    DBURL       string
    AgentURL    string
    IdentityURL string
}

func Load() Config {
    port := 8098
    return Config{
        Port:        port,
        DBURL:       getEnv("DATABASE_URL", "postgres://teslahubs:password@localhost/teslahubs?sslmode=disable"),
        AgentURL:    getEnv("AGENT_URL", "http://127.0.0.1:9191"),
        IdentityURL: getEnv("IDENTITY_URL", "http://127.0.0.1:8097"),
    }
}

func getEnv(key, fallback string) string {
    if v := os.Getenv(key); v != "" {
        return v
    }
    return fallback
}
```

- [ ] **Step 3: Write db/migrate.sql**

```sql
CREATE SCHEMA IF NOT EXISTS monitoring;

CREATE TABLE IF NOT EXISTS monitoring.projects (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name       TEXT NOT NULL,
    service    TEXT,
    env_path   TEXT,
    deploy_dir TEXT,
    hidden     BOOLEAN NOT NULL DEFAULT FALSE,
    source     TEXT NOT NULL DEFAULT 'manual',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS monitoring.audit_log (
    id           BIGSERIAL PRIMARY KEY,
    project_id   UUID REFERENCES monitoring.projects(id) ON DELETE SET NULL,
    action       TEXT NOT NULL,
    detail       JSONB,
    performed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
```

- [ ] **Step 4: Write db/db.go**

```go
package db

import (
    "database/sql"
    _ "embed"
    _ "github.com/lib/pq"
)

//go:embed migrate.sql
var migrationSQL string

func Connect(url string) (*sql.DB, error) {
    return sql.Open("postgres", url)
}

func Migrate(db *sql.DB) error {
    _, err := db.Exec(migrationSQL)
    return err
}
```

- [ ] **Step 5: Write main.go skeleton**

```go
package main

import (
    "fmt"
    "log"
    "net/http"
    "monitoring-backend/config"
    "monitoring-backend/db"
)

func main() {
    cfg := config.Load()
    database, err := db.Connect(cfg.DBURL)
    if err != nil {
        log.Fatalf("db connect: %v", err)
    }
    if err := db.Migrate(database); err != nil {
        log.Fatalf("db migrate: %v", err)
    }
    mux := http.NewServeMux()
    addr := fmt.Sprintf(":%d", cfg.Port)
    log.Printf("monitoring-backend listening on %s", addr)
    log.Fatal(http.ListenAndServe(addr, mux))
}
```

- [ ] **Step 6: Build and verify migration runs**

```bash
export DATABASE_URL="postgres://teslahubs_user:pass@localhost/teslahubs?sslmode=disable"
go run .
# expect: "monitoring-backend listening on :8098"
# check DB: psql $DATABASE_URL -c "\dt monitoring.*"
```

- [ ] **Step 7: Commit**

```bash
git add monitoring-backend/
git commit -m "feat(backend): scaffold, config, DB connection and migration"
```

---

## Task 2: JWT auth middleware

**Files:**
- Create: `monitoring-backend/middleware/auth.go`

**Interfaces:**
- Consumes: `Authorization: Bearer <token>` header
- Consumes: Platform Identity Service `POST /api/v1/auth/validate` → `{"valid":true,"role":"admin"}`
- Produces: `middleware.RequireAdmin(identityURL string) func(http.Handler) http.Handler`

- [ ] **Step 1: Write middleware/auth.go**

```go
package middleware

import (
    "bytes"
    "encoding/json"
    "net/http"
)

type validateResponse struct {
    Valid bool   `json:"valid"`
    Role  string `json:"role"`
}

func RequireAdmin(identityURL string) func(http.Handler) http.Handler {
    return func(next http.Handler) http.Handler {
        return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
            token := r.Header.Get("Authorization")
            if len(token) < 8 || token[:7] != "Bearer " {
                http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
                return
            }
            body, _ := json.Marshal(map[string]string{"token": token[7:]})
            resp, err := http.Post(identityURL+"/api/v1/auth/validate", "application/json", bytes.NewReader(body))
            if err != nil || resp.StatusCode != 200 {
                http.Error(w, `{"error":"unauthorized"}`, http.StatusUnauthorized)
                return
            }
            defer resp.Body.Close()
            var vr validateResponse
            json.NewDecoder(resp.Body).Decode(&vr)
            if !vr.Valid || vr.Role != "admin" {
                http.Error(w, `{"error":"forbidden"}`, http.StatusForbidden)
                return
            }
            next.ServeHTTP(w, r)
        })
    }
}
```

- [ ] **Step 2: Apply middleware in main.go**

```go
import "monitoring-backend/middleware"

auth := middleware.RequireAdmin(cfg.IdentityURL)
mux.Handle("/api/", auth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
    // routes registered below
})))
```

- [ ] **Step 3: Manual test**

```bash
# without token — expect 401
curl -i http://localhost:8098/api/projects

# with valid admin token from Platform Identity Service
curl -i -H "Authorization: Bearer <token>" http://localhost:8098/api/projects
# expect 200 (empty for now)
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-backend/
git commit -m "feat(backend): JWT auth middleware via Platform Identity Service"
```

---

## Task 3: Agent HTTP client

**Files:**
- Create: `monitoring-backend/agent/client.go`

**Interfaces:**
- Produces: `agent.Client` struct with field `BaseURL string`
- Produces: `NewClient(baseURL string) *Client`
- Produces: `(c *Client) Get(path string) ([]byte, error)`
- Produces: `(c *Client) Post(path string, body []byte) ([]byte, error)`
- Produces: `(c *Client) Put(path string, body []byte) ([]byte, error)`
- Produces: `(c *Client) Delete(path string, body []byte) ([]byte, error)`
- Produces: `(c *Client) Upload(path, dir, filename string, data []byte) ([]byte, error)`

- [ ] **Step 1: Write agent/client.go**

```go
package agent

import (
    "bytes"
    "fmt"
    "io"
    "mime/multipart"
    "net/http"
)

type Client struct {
    BaseURL    string
    httpClient *http.Client
}

func NewClient(baseURL string) *Client {
    return &Client{BaseURL: baseURL, httpClient: &http.Client{}}
}

func (c *Client) do(method, path string, body []byte) ([]byte, error) {
    req, err := http.NewRequest(method, c.BaseURL+path, bytes.NewReader(body))
    if err != nil {
        return nil, err
    }
    if len(body) > 0 {
        req.Header.Set("Content-Type", "application/json")
    }
    resp, err := c.httpClient.Do(req)
    if err != nil {
        return nil, err
    }
    defer resp.Body.Close()
    return io.ReadAll(resp.Body)
}

func (c *Client) Get(path string) ([]byte, error)               { return c.do(http.MethodGet, path, nil) }
func (c *Client) Post(path string, body []byte) ([]byte, error) { return c.do(http.MethodPost, path, body) }
func (c *Client) Put(path string, body []byte) ([]byte, error)  { return c.do(http.MethodPut, path, body) }
func (c *Client) Delete(path string, body []byte) ([]byte, error) {
    return c.do(http.MethodDelete, path, body)
}

func (c *Client) Upload(agentPath, dir, filename string, data []byte) ([]byte, error) {
    var buf bytes.Buffer
    mw := multipart.NewWriter(&buf)
    fw, err := mw.CreateFormFile("file", filename)
    if err != nil {
        return nil, err
    }
    fw.Write(data)
    mw.Close()
    req, err := http.NewRequest(http.MethodPost, c.BaseURL+agentPath+"?dir="+dir, &buf)
    if err != nil {
        return nil, err
    }
    req.Header.Set("Content-Type", mw.FormDataContentType())
    resp, err := c.httpClient.Do(req)
    if err != nil {
        return nil, err
    }
    defer resp.Body.Close()
    return io.ReadAll(resp.Body)
}

func (c *Client) GetQuery(path, query string) ([]byte, error) {
    return c.Get(fmt.Sprintf("%s?%s", path, query))
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-backend/agent/
git commit -m "feat(backend): agent HTTP client"
```

---

## Task 4: Projects registry CRUD

**Files:**
- Create: `monitoring-backend/handler/projects.go`
- Modify: `monitoring-backend/main.go` — register routes

**Interfaces:**
- Consumes: `agent.Client.Get("/projects/scan")`
- Consumes: `db *sql.DB` for `monitoring.projects`
- Produces: `GET /api/projects` — merged list (DB + auto-detected, hidden excluded)
- Produces: `POST /api/projects` — insert manual project
- Produces: `PUT /api/projects/{id}` — update name/service/env_path/deploy_dir/hidden
- Produces: `DELETE /api/projects/{id}` — remove from DB

- [ ] **Step 1: Write handler/projects.go**

```go
package handler

import (
    "database/sql"
    "encoding/json"
    "net/http"
    "strings"
    "time"
    "monitoring-backend/agent"
)

type Project struct {
    ID        string    `json:"id"`
    Name      string    `json:"name"`
    Service   string    `json:"service"`
    EnvPath   string    `json:"env_path"`
    DeployDir string    `json:"deploy_dir"`
    Hidden    bool      `json:"hidden"`
    Source    string    `json:"source"`
    CreatedAt time.Time `json:"created_at"`
    UpdatedAt time.Time `json:"updated_at"`
}

type agentProject struct {
    Name    string `json:"name"`
    Dir     string `json:"dir"`
    EnvPath string `json:"env_path"`
    HasEnv  bool   `json:"has_env"`
}

func Projects(db *sql.DB, ac *agent.Client) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")

        // route: /api/projects/{id}
        path := strings.TrimPrefix(r.URL.Path, "/api/projects")
        id := strings.Trim(path, "/")

        switch {
        case r.Method == http.MethodGet && id == "":
            listProjects(w, db, ac)
        case r.Method == http.MethodPost && id == "":
            createProject(w, r, db)
        case r.Method == http.MethodPut && id != "":
            updateProject(w, r, db, id)
        case r.Method == http.MethodDelete && id != "":
            deleteProject(w, db, id)
        default:
            http.NotFound(w, r)
        }
    }
}

func listProjects(w http.ResponseWriter, db *sql.DB, ac *agent.Client) {
    rows, err := db.Query(`SELECT id,name,service,env_path,deploy_dir,hidden,source,created_at,updated_at FROM monitoring.projects WHERE hidden=false ORDER BY name`)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    defer rows.Close()
    var projects []Project
    knownNames := map[string]bool{}
    for rows.Next() {
        var p Project
        rows.Scan(&p.ID, &p.Name, &p.Service, &p.EnvPath, &p.DeployDir, &p.Hidden, &p.Source, &p.CreatedAt, &p.UpdatedAt)
        projects = append(projects, p)
        knownNames[p.Name] = true
    }

    // merge auto-detected
    raw, err := ac.Get("/projects/scan")
    if err == nil {
        var detected []agentProject
        json.Unmarshal(raw, &detected)
        for _, d := range detected {
            if !knownNames[d.Name] {
                projects = append(projects, Project{
                    Name:      d.Name,
                    EnvPath:   d.EnvPath,
                    DeployDir: d.Dir,
                    Source:    "auto",
                })
            }
        }
    }
    json.NewEncoder(w).Encode(projects)
}

func createProject(w http.ResponseWriter, r *http.Request, db *sql.DB) {
    var p Project
    if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
        w.WriteHeader(400); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    var id string
    err := db.QueryRow(`INSERT INTO monitoring.projects(name,service,env_path,deploy_dir,source) VALUES($1,$2,$3,$4,'manual') RETURNING id`,
        p.Name, p.Service, p.EnvPath, p.DeployDir).Scan(&id)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]string{"id": id})
}

func updateProject(w http.ResponseWriter, r *http.Request, db *sql.DB, id string) {
    var p Project
    if err := json.NewDecoder(r.Body).Decode(&p); err != nil {
        w.WriteHeader(400); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    _, err := db.Exec(`UPDATE monitoring.projects SET name=$1,service=$2,env_path=$3,deploy_dir=$4,hidden=$5,updated_at=now() WHERE id=$6`,
        p.Name, p.Service, p.EnvPath, p.DeployDir, p.Hidden, id)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

func deleteProject(w http.ResponseWriter, db *sql.DB, id string) {
    _, err := db.Exec(`DELETE FROM monitoring.projects WHERE id=$1`, id)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}
```

- [ ] **Step 2: Register in main.go**

```go
import (
    "monitoring-backend/agent"
    "monitoring-backend/handler"
)

ac := agent.NewClient(cfg.AgentURL)
mux.Handle("/api/projects", auth(handler.Projects(database, ac)))
mux.Handle("/api/projects/", auth(handler.Projects(database, ac)))
```

- [ ] **Step 3: Manual test**

```bash
TOKEN="<admin JWT>"
curl -H "Authorization: Bearer $TOKEN" http://localhost:8098/api/projects
# expect: merged list from DB + agent scan

curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"name":"autopulse","service":"autopulse.service","env_path":"/home/deploy/autopulse/.env","deploy_dir":"/home/deploy/autopulse"}' \
  http://localhost:8098/api/projects
# expect: {"id":"<uuid>"}
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-backend/
git commit -m "feat(backend): projects registry CRUD with auto-detection merge"
```

---

## Task 5: Proxy endpoints — service, env, files, metrics

**Files:**
- Create: `monitoring-backend/handler/service.go`
- Create: `monitoring-backend/handler/env.go`
- Create: `monitoring-backend/handler/files.go`
- Create: `monitoring-backend/handler/metrics.go`
- Modify: `monitoring-backend/main.go` — register routes + audit log helper

**Interfaces:**
- Consumes: `agent.Client` methods
- Consumes: `db *sql.DB` for audit log
- Produces: all `/api/projects/:id/service/*`, `/api/projects/:id/env`, `/api/projects/:id/files`, `/api/metrics`

- [ ] **Step 1: Write audit helper in main.go**

```go
func auditLog(db *sql.DB, projectID, action string, detail interface{}) {
    detailJSON, _ := json.Marshal(detail)
    db.Exec(`INSERT INTO monitoring.audit_log(project_id,action,detail) VALUES($1,$2,$3)`,
        projectID, action, detailJSON)
}
```

- [ ] **Step 2: Write handler/metrics.go**

```go
package handler

import (
    "net/http"
    "monitoring-backend/agent"
)

func Metrics(ac *agent.Client) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        data, err := ac.Get("/metrics")
        if err != nil {
            w.WriteHeader(502)
            w.Write([]byte(`{"error":"agent unreachable"}`))
            return
        }
        w.Write(data)
    }
}
```

- [ ] **Step 3: Write handler/service.go**

```go
package handler

import (
    "database/sql"
    "encoding/json"
    "net/http"
    "strings"
    "monitoring-backend/agent"
)

func Service(db *sql.DB, ac *agent.Client, auditFn func(string,string,interface{})) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        // path: /api/projects/{id}/service/{action}
        parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
        // parts: [api, projects, {id}, service, {action}]
        if len(parts) < 5 {
            w.WriteHeader(400); w.Write([]byte(`{"error":"invalid path"}`)); return
        }
        projectID, action := parts[2], parts[4]

        var serviceName string
        db.QueryRow(`SELECT service FROM monitoring.projects WHERE id=$1`, projectID).Scan(&serviceName)
        if serviceName == "" {
            w.WriteHeader(404); w.Write([]byte(`{"error":"service not configured"}`)); return
        }

        var data []byte
        var err error
        if action == "status" {
            data, err = ac.Get("/service/" + serviceName + "/status")
        } else {
            data, err = ac.Post("/service/"+serviceName+"/"+action, nil)
            if err == nil {
                auditFn(projectID, "service_"+action, map[string]string{"service": serviceName})
            }
        }
        if err != nil {
            w.WriteHeader(502); json.NewEncoder(w).Encode(map[string]string{"error": "agent unreachable"}); return
        }
        w.Write(data)
    }
}
```

- [ ] **Step 4: Write handler/env.go**

```go
package handler

import (
    "database/sql"
    "encoding/json"
    "io"
    "net/http"
    "strings"
    "monitoring-backend/agent"
)

func Env(db *sql.DB, ac *agent.Client, auditFn func(string,string,interface{})) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        // path: /api/projects/{id}/env  or /api/projects/{id}/env/{key}
        parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
        projectID := parts[2]

        var envPath string
        db.QueryRow(`SELECT env_path FROM monitoring.projects WHERE id=$1`, projectID).Scan(&envPath)
        if envPath == "" {
            w.WriteHeader(404); w.Write([]byte(`{"error":"env_path not configured"}`)); return
        }

        switch r.Method {
        case http.MethodGet:
            data, err := ac.GetQuery("/env", "path="+envPath)
            if err != nil { w.WriteHeader(502); return }
            w.Write(data)
        case http.MethodPost, http.MethodPut:
            body, _ := io.ReadAll(r.Body)
            // inject path into body
            var req map[string]string
            json.Unmarshal(body, &req)
            req["path"] = envPath
            newBody, _ := json.Marshal(req)
            data, err := ac.Put("/env", newBody)
            if err != nil { w.WriteHeader(502); return }
            auditFn(projectID, "env_update", map[string]string{"key": req["key"]})
            w.Write(data)
        case http.MethodDelete:
            body, _ := io.ReadAll(r.Body)
            var req map[string]string
            json.Unmarshal(body, &req)
            req["path"] = envPath
            newBody, _ := json.Marshal(req)
            data, err := ac.Delete("/env", newBody)
            if err != nil { w.WriteHeader(502); return }
            auditFn(projectID, "env_delete", map[string]string{"key": req["key"]})
            w.Write(data)
        }
    }
}
```

- [ ] **Step 5: Write handler/files.go**

```go
package handler

import (
    "database/sql"
    "encoding/json"
    "io"
    "net/http"
    "strings"
    "monitoring-backend/agent"
)

func Files(db *sql.DB, ac *agent.Client, auditFn func(string,string,interface{})) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
        projectID := parts[2]

        var deployDir string
        db.QueryRow(`SELECT deploy_dir FROM monitoring.projects WHERE id=$1`, projectID).Scan(&deployDir)
        if deployDir == "" {
            w.WriteHeader(404); w.Write([]byte(`{"error":"deploy_dir not configured"}`)); return
        }

        switch r.Method {
        case http.MethodGet:
            data, err := ac.GetQuery("/files", "dir="+deployDir)
            if err != nil { w.WriteHeader(502); return }
            w.Write(data)
        case http.MethodPost:
            r.ParseMultipartForm(32 << 20)
            file, header, err := r.FormFile("file")
            if err != nil { w.WriteHeader(400); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return }
            defer file.Close()
            data, _ := io.ReadAll(file)
            result, err := ac.Upload("/files", deployDir, header.Filename, data)
            if err != nil { w.WriteHeader(502); return }
            auditFn(projectID, "file_upload", map[string]string{"file": header.Filename})
            w.Write(result)
        case http.MethodDelete:
            name := r.URL.Query().Get("name")
            data, err := ac.GetQuery("/files", "dir="+deployDir+"&name="+name) // reuse client with delete
            _ = data
            if err != nil { w.WriteHeader(502); return }
            // use Delete method
            result, err := ac.Delete("/files?dir="+deployDir+"&name="+name, nil)
            if err != nil { w.WriteHeader(502); return }
            auditFn(projectID, "file_delete", map[string]string{"file": name})
            w.Write(result)
        }
    }
}
```

- [ ] **Step 6: Register all routes in main.go**

```go
mux.Handle("/api/metrics", auth(handler.Metrics(ac)))
mux.Handle("/api/projects/", auth(routeProjects(database, ac)))

func routeProjects(db *sql.DB, ac *agent.Client) http.Handler {
    audit := func(pid, action string, detail interface{}) { auditLog(db, pid, action, detail) }
    projectsH := handler.Projects(db, ac)
    serviceH  := handler.Service(db, ac, audit)
    envH      := handler.Env(db, ac, audit)
    filesH    := handler.Files(db, ac, audit)
    return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        p := r.URL.Path
        switch {
        case strings.Contains(p, "/service/"):
            serviceH(w, r)
        case strings.Contains(p, "/env"):
            envH(w, r)
        case strings.Contains(p, "/files"):
            filesH(w, r)
        default:
            projectsH(w, r)
        }
    })
}
```

- [ ] **Step 7: Manual test**

```bash
TOKEN="<admin JWT>"
PROJECT_ID="<uuid from task 4>"

# service status
curl -H "Authorization: Bearer $TOKEN" http://localhost:8098/api/projects/$PROJECT_ID/service/status

# env list
curl -H "Authorization: Bearer $TOKEN" http://localhost:8098/api/projects/$PROJECT_ID/env

# metrics
curl -H "Authorization: Bearer $TOKEN" http://localhost:8098/api/metrics
```

- [ ] **Step 8: Commit**

```bash
git add monitoring-backend/
git commit -m "feat(backend): proxy endpoints for service/env/files/metrics + audit log"
```

---

## Task 6: systemd unit & Caddy config

**Files:**
- Create: `monitoring-backend/monitoring-backend.service`
- Create: `monitoring-backend/deploy.sh`
- Create: `monitoring-backend/caddy-snippet.txt` — Caddy block to add

- [ ] **Step 1: Write systemd unit**

```ini
[Unit]
Description=Monitoring Backend API
After=network.target postgresql.service

[Service]
Type=simple
EnvironmentFile=/etc/monitoring-backend/.env
ExecStart=/usr/local/bin/monitoring-backend
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

- [ ] **Step 2: Write caddy-snippet.txt**

```
monitoring.myteslahubs.com {
    # API — proxy to Go backend
    handle /api/* {
        reverse_proxy localhost:8098
    }
    # Frontend static files (added in Plan 3)
    handle {
        root * /var/www/monitoring
        try_files {path} /index.html
        file_server
    }
}
```

- [ ] **Step 3: Write deploy.sh**

```bash
#!/bin/bash
set -e
go build -o monitoring-backend .
sudo cp monitoring-backend /usr/local/bin/monitoring-backend
sudo mkdir -p /etc/monitoring-backend
# create .env if not exists
if [ ! -f /etc/monitoring-backend/.env ]; then
  echo "DATABASE_URL=postgres://teslahubs_user:CHANGEME@localhost/teslahubs?sslmode=disable" | sudo tee /etc/monitoring-backend/.env
  echo "AGENT_URL=http://127.0.0.1:9191" | sudo tee -a /etc/monitoring-backend/.env
  echo "IDENTITY_URL=http://127.0.0.1:8097" | sudo tee -a /etc/monitoring-backend/.env
fi
sudo cp monitoring-backend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable monitoring-backend
sudo systemctl restart monitoring-backend
echo "Done. Status:"
sudo systemctl status monitoring-backend --no-pager
```

- [ ] **Step 4: Deploy**

```bash
scp -r monitoring-backend/ user@157.180.73.79:/tmp/monitoring-backend-src
# on server:
cd /tmp/monitoring-backend-src
chmod +x deploy.sh
./deploy.sh
# edit /etc/monitoring-backend/.env with real DB credentials
sudo systemctl restart monitoring-backend
```

- [ ] **Step 5: Add Caddy block**

```bash
# on server — append monitoring block to /etc/caddy/Caddyfile
# then:
sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

- [ ] **Step 6: Verify**

```bash
curl https://monitoring.myteslahubs.com/api/metrics \
  -H "Authorization: Bearer <admin_token>"
# expect: CPU/RAM/disk JSON
```

- [ ] **Step 7: Commit**

```bash
git add monitoring-backend/
git commit -m "feat(backend): systemd unit, Caddy config, deploy script"
```
