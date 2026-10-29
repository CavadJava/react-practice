# Monitoring Backend API Implementation Plan (v2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Go REST API backend that: authenticates admin via Platform Identity Service, manages a two-level registry (projects → components) in Postgres, proxies all operational requests (service control, port check, env CRUD, files) to the local agent per-component, and logs all destructive operations.

**Architecture:** Go HTTP server on port `8098`. Validates JWT from Platform Identity Service (port 8097). Calls agent on `127.0.0.1:9191`. Caddy proxies `/api/` to this backend.

**Tech Stack:** Go 1.21+, `net/http` stdlib, `github.com/lib/pq`, `gopkg.in/yaml.v3`

## Global Constraints

- Backend port: `8098`
- Agent URL: `http://127.0.0.1:9191`
- Platform Identity Service: `http://127.0.0.1:8097`
- Postgres: `teslahubs` DB, `monitoring` schema
- All endpoints require `Authorization: Bearer <token>` with admin role
- Binary: `/usr/local/bin/monitoring-backend`
- systemd unit: `monitoring-backend.service`
- Config via env vars in `/etc/monitoring-backend/.env`

---

## File Structure

```
monitoring-backend/
├── main.go
├── config/
│   └── config.go
├── db/
│   ├── db.go
│   └── migrate.sql
├── middleware/
│   └── auth.go
├── agent/
│   └── client.go
├── handler/
│   ├── projects.go      # project CRUD + auto-detect merge
│   ├── components.go    # component CRUD per project
│   ├── service.go       # proxy service status/start/stop/restart
│   ├── port.go          # proxy port check
│   ├── env.go           # proxy env CRUD
│   ├── files.go         # proxy file ops
│   └── metrics.go       # proxy system metrics
└── monitoring-backend.service
```

---

## Task 1: Scaffold, config, DB migration

**Files:**
- Create: `monitoring-backend/main.go`
- Create: `monitoring-backend/config/config.go`
- Create: `monitoring-backend/db/db.go`
- Create: `monitoring-backend/db/migrate.sql`

**Interfaces:**
- Produces: `config.Config{Port int, DBURL string, AgentURL string, IdentityURL string}`
- Produces: `config.Load() Config`
- Produces: `db.Connect(url string) (*sql.DB, error)`
- Produces: `db.Migrate(db *sql.DB) error` — creates `monitoring.projects`, `monitoring.components`, `monitoring.audit_log`

- [ ] **Step 1: Init module**

```bash
mkdir -p monitoring-backend
cd monitoring-backend
go mod init monitoring-backend
go get github.com/lib/pq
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
    return Config{
        Port:        8098,
        DBURL:       getEnv("DATABASE_URL", "postgres://postgres:postgres@localhost/teslahubs?sslmode=disable"),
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
    hidden     BOOLEAN NOT NULL DEFAULT FALSE,
    source     TEXT NOT NULL DEFAULT 'manual',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS monitoring.components (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES monitoring.projects(id) ON DELETE CASCADE,
    label      TEXT NOT NULL,
    service    TEXT,
    port       INT,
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
    component_id UUID REFERENCES monitoring.components(id) ON DELETE SET NULL,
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

func Migrate(database *sql.DB) error {
    _, err := database.Exec(migrationSQL)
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
    log.Printf("monitoring-backend on %s", addr)
    log.Fatal(http.ListenAndServe(addr, mux))
}
```

- [ ] **Step 6: Verify migration**

```bash
export DATABASE_URL="postgres://postgres:postgres@localhost/teslahubs?sslmode=disable"
go run .
# on another terminal:
psql $DATABASE_URL -c "\dt monitoring.*"
# expect: projects, components, audit_log
```

- [ ] **Step 7: Commit**

```bash
git add monitoring-backend/
git commit -m "feat(backend): scaffold, config, DB migration with components table"
```

---

## Task 2: Auth middleware

**Files:**
- Create: `monitoring-backend/middleware/auth.go`

**Interfaces:**
- Consumes: `POST http://127.0.0.1:8097/api/v1/auth/validate` body `{"token":"..."}` → `{"valid":true,"role":"admin"}`
- Produces: `middleware.RequireAdmin(identityURL string) func(http.Handler) http.Handler`

- [ ] **Step 1: Write middleware/auth.go**

```go
package middleware

import (
    "bytes"
    "encoding/json"
    "net/http"
)

type validateResp struct {
    Valid bool   `json:"valid"`
    Role  string `json:"role"`
}

func RequireAdmin(identityURL string) func(http.Handler) http.Handler {
    return func(next http.Handler) http.Handler {
        return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
            token := r.Header.Get("Authorization")
            if len(token) < 8 || token[:7] != "Bearer " {
                w.Header().Set("Content-Type", "application/json")
                w.WriteHeader(http.StatusUnauthorized)
                w.Write([]byte(`{"error":"unauthorized"}`))
                return
            }
            body, _ := json.Marshal(map[string]string{"token": token[7:]})
            resp, err := http.Post(identityURL+"/api/v1/auth/validate", "application/json", bytes.NewReader(body))
            if err != nil || resp.StatusCode != 200 {
                w.Header().Set("Content-Type", "application/json")
                w.WriteHeader(http.StatusUnauthorized)
                w.Write([]byte(`{"error":"unauthorized"}`))
                return
            }
            defer resp.Body.Close()
            var vr validateResp
            json.NewDecoder(resp.Body).Decode(&vr)
            if !vr.Valid || vr.Role != "admin" {
                w.Header().Set("Content-Type", "application/json")
                w.WriteHeader(http.StatusForbidden)
                w.Write([]byte(`{"error":"forbidden"}`))
                return
            }
            next.ServeHTTP(w, r)
        })
    }
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-backend/middleware/
git commit -m "feat(backend): admin JWT auth middleware"
```

---

## Task 3: Agent HTTP client

**Files:**
- Create: `monitoring-backend/agent/client.go`

**Interfaces:**
- Produces: `agent.NewClient(baseURL string) *Client`
- Produces: `(c *Client) Get(path string) ([]byte, error)`
- Produces: `(c *Client) GetQuery(path, query string) ([]byte, error)`
- Produces: `(c *Client) Post(path string, body []byte) ([]byte, error)`
- Produces: `(c *Client) Put(path string, body []byte) ([]byte, error)`
- Produces: `(c *Client) Delete(path string, body []byte) ([]byte, error)`
- Produces: `(c *Client) Upload(agentPath, dir, filename string, data []byte) ([]byte, error)`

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
    BaseURL string
    http    *http.Client
}

func NewClient(baseURL string) *Client {
    return &Client{BaseURL: baseURL, http: &http.Client{}}
}

func (c *Client) do(method, path string, body []byte) ([]byte, error) {
    req, err := http.NewRequest(method, c.BaseURL+path, bytes.NewReader(body))
    if err != nil {
        return nil, err
    }
    if len(body) > 0 {
        req.Header.Set("Content-Type", "application/json")
    }
    resp, err := c.http.Do(req)
    if err != nil {
        return nil, err
    }
    defer resp.Body.Close()
    return io.ReadAll(resp.Body)
}

func (c *Client) Get(path string) ([]byte, error)                { return c.do(http.MethodGet, path, nil) }
func (c *Client) GetQuery(path, query string) ([]byte, error)    { return c.Get(fmt.Sprintf("%s?%s", path, query)) }
func (c *Client) Post(path string, body []byte) ([]byte, error)  { return c.do(http.MethodPost, path, body) }
func (c *Client) Put(path string, body []byte) ([]byte, error)   { return c.do(http.MethodPut, path, body) }
func (c *Client) Delete(path string, body []byte) ([]byte, error){ return c.do(http.MethodDelete, path, body) }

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
    resp, err := c.http.Do(req)
    if err != nil {
        return nil, err
    }
    defer resp.Body.Close()
    return io.ReadAll(resp.Body)
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-backend/agent/
git commit -m "feat(backend): agent HTTP client"
```

---

## Task 4: Projects CRUD handler

**Files:**
- Create: `monitoring-backend/handler/projects.go`

**Interfaces:**
- Produces: `handler.Projects(db *sql.DB, ac *agent.Client) http.HandlerFunc`
- Produces: `GET /api/projects` — list (DB + auto-detect merge, hidden excluded)
- Produces: `POST /api/projects` body `{"name":"autopulse"}` → `{"id":"<uuid>"}`
- Produces: `PUT /api/projects/{id}` body `{"name":"...","hidden":false}` → `{"ok":true}`
- Produces: `DELETE /api/projects/{id}` → `{"ok":true}`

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
    Hidden    bool      `json:"hidden"`
    Source    string    `json:"source"`
    CreatedAt time.Time `json:"created_at"`
    UpdatedAt time.Time `json:"updated_at"`
}

type scannedProject struct {
    Name string `json:"name"`
    Dir  string `json:"dir"`
}

func Projects(db *sql.DB, ac *agent.Client) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        id := strings.Trim(strings.TrimPrefix(r.URL.Path, "/api/projects"), "/")

        switch {
        case r.Method == http.MethodGet && id == "":
            projectsList(w, db, ac)
        case r.Method == http.MethodPost && id == "":
            projectsCreate(w, r, db)
        case r.Method == http.MethodPut && id != "":
            projectsUpdate(w, r, db, id)
        case r.Method == http.MethodDelete && id != "":
            projectsDelete(w, db, id)
        default:
            http.NotFound(w, r)
        }
    }
}

func projectsList(w http.ResponseWriter, db *sql.DB, ac *agent.Client) {
    rows, err := db.Query(`SELECT id,name,hidden,source,created_at,updated_at FROM monitoring.projects WHERE hidden=false ORDER BY name`)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    defer rows.Close()
    var projects []Project
    known := map[string]bool{}
    for rows.Next() {
        var p Project
        rows.Scan(&p.ID, &p.Name, &p.Hidden, &p.Source, &p.CreatedAt, &p.UpdatedAt)
        projects = append(projects, p)
        known[p.Name] = true
    }
    // merge auto-detected
    raw, err := ac.Get("/scan")
    if err == nil {
        var scanned []scannedProject
        json.Unmarshal(raw, &scanned)
        for _, s := range scanned {
            if !known[s.Name] {
                projects = append(projects, Project{Name: s.Name, Source: "auto"})
            }
        }
    }
    json.NewEncoder(w).Encode(projects)
}

func projectsCreate(w http.ResponseWriter, r *http.Request, db *sql.DB) {
    var body struct{ Name string `json:"name"` }
    if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
        w.WriteHeader(400); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    var id string
    err := db.QueryRow(`INSERT INTO monitoring.projects(name) VALUES($1) RETURNING id`, body.Name).Scan(&id)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]string{"id": id})
}

func projectsUpdate(w http.ResponseWriter, r *http.Request, db *sql.DB, id string) {
    var body struct {
        Name   string `json:"name"`
        Hidden bool   `json:"hidden"`
    }
    if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
        w.WriteHeader(400); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    _, err := db.Exec(`UPDATE monitoring.projects SET name=$1,hidden=$2,updated_at=now() WHERE id=$3`, body.Name, body.Hidden, id)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

func projectsDelete(w http.ResponseWriter, db *sql.DB, id string) {
    _, err := db.Exec(`DELETE FROM monitoring.projects WHERE id=$1`, id)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-backend/handler/projects.go
git commit -m "feat(backend): projects CRUD with auto-detect merge"
```

---

## Task 5: Components CRUD handler

**Files:**
- Create: `monitoring-backend/handler/components.go`

**Interfaces:**
- Produces: `handler.Components(db *sql.DB, ac *agent.Client) http.HandlerFunc`
- Produces: `GET /api/projects/{pid}/components` — list components (DB + auto-detected merged)
- Produces: `POST /api/projects/{pid}/components` body `{"label":"backend","service":"...","port":8080,"env_path":"...","deploy_dir":"..."}` → `{"id":"<uuid>"}`
- Produces: `PUT /api/projects/{pid}/components/{cid}` → `{"ok":true}`
- Produces: `DELETE /api/projects/{pid}/components/{cid}` → `{"ok":true}`

- [ ] **Step 1: Write handler/components.go**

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

type Component struct {
    ID        string    `json:"id"`
    ProjectID string    `json:"project_id"`
    Label     string    `json:"label"`
    Service   string    `json:"service"`
    Port      *int      `json:"port"`
    EnvPath   string    `json:"env_path"`
    DeployDir string    `json:"deploy_dir"`
    Hidden    bool      `json:"hidden"`
    Source    string    `json:"source"`
    CreatedAt time.Time `json:"created_at"`
    UpdatedAt time.Time `json:"updated_at"`
}

type scannedComponent struct {
    Label   string `json:"label"`
    Dir     string `json:"dir"`
    EnvPath string `json:"env_path"`
}

type scannedProjectFull struct {
    Name       string             `json:"name"`
    Dir        string             `json:"dir"`
    Components []scannedComponent `json:"components"`
}

func Components(db *sql.DB, ac *agent.Client) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        // path: /api/projects/{pid}/components[/{cid}]
        parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
        // parts: [api, projects, {pid}, components, {cid}?]
        pid := parts[2]
        cid := ""
        if len(parts) >= 5 {
            cid = parts[4]
        }

        switch {
        case r.Method == http.MethodGet && cid == "":
            componentsList(w, db, ac, pid)
        case r.Method == http.MethodPost && cid == "":
            componentCreate(w, r, db, pid)
        case r.Method == http.MethodPut && cid != "":
            componentUpdate(w, r, db, cid)
        case r.Method == http.MethodDelete && cid != "":
            componentDelete(w, db, cid)
        default:
            http.NotFound(w, r)
        }
    }
}

func componentsList(w http.ResponseWriter, db *sql.DB, ac *agent.Client, pid string) {
    rows, err := db.Query(`SELECT id,project_id,label,COALESCE(service,''),port,COALESCE(env_path,''),COALESCE(deploy_dir,''),hidden,source,created_at,updated_at FROM monitoring.components WHERE project_id=$1 AND hidden=false ORDER BY label`, pid)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    defer rows.Close()
    var components []Component
    knownLabels := map[string]bool{}
    for rows.Next() {
        var c Component
        rows.Scan(&c.ID, &c.ProjectID, &c.Label, &c.Service, &c.Port, &c.EnvPath, &c.DeployDir, &c.Hidden, &c.Source, &c.CreatedAt, &c.UpdatedAt)
        components = append(components, c)
        knownLabels[c.Label] = true
    }

    // merge auto-detected: get project name, scan, find matching project
    var projectName string
    db.QueryRow(`SELECT name FROM monitoring.projects WHERE id=$1`, pid).Scan(&projectName)
    if projectName != "" {
        raw, err := ac.Get("/scan")
        if err == nil {
            var scanned []scannedProjectFull
            json.Unmarshal(raw, &scanned)
            for _, sp := range scanned {
                if sp.Name == projectName {
                    for _, sc := range sp.Components {
                        if !knownLabels[sc.Label] {
                            components = append(components, Component{
                                ProjectID: pid,
                                Label:     sc.Label,
                                EnvPath:   sc.EnvPath,
                                DeployDir: sc.Dir,
                                Source:    "auto",
                            })
                        }
                    }
                    break
                }
            }
        }
    }
    json.NewEncoder(w).Encode(components)
}

func componentCreate(w http.ResponseWriter, r *http.Request, db *sql.DB, pid string) {
    var c Component
    if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
        w.WriteHeader(400); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    var id string
    err := db.QueryRow(
        `INSERT INTO monitoring.components(project_id,label,service,port,env_path,deploy_dir) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
        pid, c.Label, nullStr(c.Service), c.Port, nullStr(c.EnvPath), nullStr(c.DeployDir),
    ).Scan(&id)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]string{"id": id})
}

func componentUpdate(w http.ResponseWriter, r *http.Request, db *sql.DB, cid string) {
    var c Component
    if err := json.NewDecoder(r.Body).Decode(&c); err != nil {
        w.WriteHeader(400); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    _, err := db.Exec(
        `UPDATE monitoring.components SET label=$1,service=$2,port=$3,env_path=$4,deploy_dir=$5,hidden=$6,updated_at=now() WHERE id=$7`,
        c.Label, nullStr(c.Service), c.Port, nullStr(c.EnvPath), nullStr(c.DeployDir), c.Hidden, cid,
    )
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

func componentDelete(w http.ResponseWriter, db *sql.DB, cid string) {
    _, err := db.Exec(`DELETE FROM monitoring.components WHERE id=$1`, cid)
    if err != nil {
        w.WriteHeader(500); json.NewEncoder(w).Encode(map[string]string{"error": err.Error()}); return
    }
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}

func nullStr(s string) interface{} {
    if s == "" {
        return nil
    }
    return s
}
```

- [ ] **Step 2: Commit**

```bash
git add monitoring-backend/handler/components.go
git commit -m "feat(backend): components CRUD with auto-detect merge"
```

---

## Task 6: Component proxy handlers (service, port, env, files, metrics)

**Files:**
- Create: `monitoring-backend/handler/service.go`
- Create: `monitoring-backend/handler/port.go`
- Create: `monitoring-backend/handler/env.go`
- Create: `monitoring-backend/handler/files.go`
- Create: `monitoring-backend/handler/metrics.go`

**Interfaces:**
- All handlers receive `db *sql.DB`, `ac *agent.Client`, `auditFn func(pid, cid, action string, detail interface{})`
- Each looks up component config from DB by `cid`, then calls agent

- [ ] **Step 1: Write handler/metrics.go**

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
            w.WriteHeader(502); w.Write([]byte(`{"error":"agent unreachable"}`)); return
        }
        w.Write(data)
    }
}
```

- [ ] **Step 2: Write handler/service.go**

```go
package handler

import (
    "database/sql"
    "encoding/json"
    "net/http"
    "strings"
    "monitoring-backend/agent"
)

func ComponentService(db *sql.DB, ac *agent.Client, auditFn func(string,string,string,interface{})) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        // path: /api/projects/{pid}/components/{cid}/service/{action}
        parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
        pid, cid, action := parts[2], parts[4], parts[6]

        var serviceName string
        db.QueryRow(`SELECT COALESCE(service,'') FROM monitoring.components WHERE id=$1`, cid).Scan(&serviceName)
        if serviceName == "" {
            w.WriteHeader(404); w.Write([]byte(`{"error":"no service configured"}`)); return
        }

        var data []byte
        var err error
        if action == "status" {
            data, err = ac.Get("/service/" + serviceName + "/status")
        } else {
            if r.Method != http.MethodPost {
                w.WriteHeader(405); return
            }
            data, err = ac.Post("/service/"+serviceName+"/"+action, nil)
            if err == nil {
                auditFn(pid, cid, "service_"+action, map[string]string{"service": serviceName})
            }
        }
        if err != nil {
            w.WriteHeader(502); json.NewEncoder(w).Encode(map[string]string{"error": "agent unreachable"}); return
        }
        w.Write(data)
    }
}
```

- [ ] **Step 3: Write handler/port.go**

```go
package handler

import (
    "database/sql"
    "encoding/json"
    "fmt"
    "net/http"
    "monitoring-backend/agent"
)

func ComponentPort(db *sql.DB, ac *agent.Client) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        // path: /api/projects/{pid}/components/{cid}/port
        parts := splitPath(r.URL.Path)
        cid := parts[4]

        var port sql.NullInt64
        db.QueryRow(`SELECT port FROM monitoring.components WHERE id=$1`, cid).Scan(&port)
        if !port.Valid {
            w.WriteHeader(404); w.Write([]byte(`{"error":"no port configured"}`)); return
        }
        data, err := ac.GetQuery("/port", fmt.Sprintf("port=%d", port.Int64))
        if err != nil {
            w.WriteHeader(502); json.NewEncoder(w).Encode(map[string]string{"error": "agent unreachable"}); return
        }
        w.Write(data)
    }
}

func splitPath(p string) []string {
    return strings.Split(strings.Trim(p, "/"), "/")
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
    "monitoring-backend/agent"
)

func ComponentEnv(db *sql.DB, ac *agent.Client, auditFn func(string,string,string,interface{})) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        parts := splitPath(r.URL.Path)
        pid, cid := parts[2], parts[4]

        var envPath string
        db.QueryRow(`SELECT COALESCE(env_path,'') FROM monitoring.components WHERE id=$1`, cid).Scan(&envPath)
        if envPath == "" {
            w.WriteHeader(404); w.Write([]byte(`{"error":"no env_path configured"}`)); return
        }

        switch r.Method {
        case http.MethodGet:
            data, err := ac.GetQuery("/env", "path="+envPath)
            if err != nil { w.WriteHeader(502); return }
            w.Write(data)
        case http.MethodPost, http.MethodPut:
            body, _ := io.ReadAll(r.Body)
            var req map[string]string
            json.Unmarshal(body, &req)
            req["path"] = envPath
            newBody, _ := json.Marshal(req)
            data, err := ac.Put("/env", newBody)
            if err != nil { w.WriteHeader(502); return }
            auditFn(pid, cid, "env_update", map[string]string{"key": req["key"]})
            w.Write(data)
        case http.MethodDelete:
            body, _ := io.ReadAll(r.Body)
            var req map[string]string
            json.Unmarshal(body, &req)
            req["path"] = envPath
            newBody, _ := json.Marshal(req)
            data, err := ac.Delete("/env", newBody)
            if err != nil { w.WriteHeader(502); return }
            auditFn(pid, cid, "env_delete", map[string]string{"key": req["key"]})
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
    "monitoring-backend/agent"
)

func ComponentFiles(db *sql.DB, ac *agent.Client, auditFn func(string,string,string,interface{})) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        parts := splitPath(r.URL.Path)
        pid, cid := parts[2], parts[4]

        var deployDir string
        db.QueryRow(`SELECT COALESCE(deploy_dir,'') FROM monitoring.components WHERE id=$1`, cid).Scan(&deployDir)
        if deployDir == "" {
            w.WriteHeader(404); w.Write([]byte(`{"error":"no deploy_dir configured"}`)); return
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
            auditFn(pid, cid, "file_upload", map[string]string{"file": header.Filename})
            w.Write(result)
        case http.MethodDelete:
            name := r.URL.Query().Get("name")
            result, err := ac.Delete("/files?dir="+deployDir+"&name="+name, nil)
            if err != nil { w.WriteHeader(502); return }
            auditFn(pid, cid, "file_delete", map[string]string{"file": name})
            w.Write(result)
        }
    }
}
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-backend/handler/
git commit -m "feat(backend): component proxy handlers (service/port/env/files/metrics)"
```

---

## Task 7: Route wiring & audit log in main.go

**Files:**
- Modify: `monitoring-backend/main.go`

- [ ] **Step 1: Write final main.go**

```go
package main

import (
    "database/sql"
    "encoding/json"
    "fmt"
    "log"
    "net/http"
    "strings"
    "monitoring-backend/agent"
    "monitoring-backend/config"
    "monitoring-backend/db"
    "monitoring-backend/handler"
    "monitoring-backend/middleware"
)

func auditLog(database *sql.DB, pid, cid, action string, detail interface{}) {
    detailJSON, _ := json.Marshal(detail)
    cidVal := interface{}(nil)
    if cid != "" { cidVal = cid }
    pidVal := interface{}(nil)
    if pid != "" { pidVal = pid }
    database.Exec(`INSERT INTO monitoring.audit_log(project_id,component_id,action,detail) VALUES($1,$2,$3,$4)`,
        pidVal, cidVal, action, detailJSON)
}

func main() {
    cfg := config.Load()
    database, err := db.Connect(cfg.DBURL)
    if err != nil { log.Fatalf("db: %v", err) }
    if err := db.Migrate(database); err != nil { log.Fatalf("migrate: %v", err) }

    ac := agent.NewClient(cfg.AgentURL)
    auth := middleware.RequireAdmin(cfg.IdentityURL)
    audit := func(pid, cid, action string, detail interface{}) { auditLog(database, pid, cid, action, detail) }

    mux := http.NewServeMux()

    // system metrics
    mux.Handle("/api/metrics", auth(handler.Metrics(ac)))

    // projects
    mux.Handle("/api/projects", auth(handler.Projects(database, ac)))
    mux.Handle("/api/projects/", auth(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
        p := r.URL.Path
        switch {
        case strings.Contains(p, "/components/") && strings.Contains(p, "/service/"):
            handler.ComponentService(database, ac, audit)(w, r)
        case strings.Contains(p, "/components/") && strings.HasSuffix(p, "/port"):
            handler.ComponentPort(database, ac)(w, r)
        case strings.Contains(p, "/components/") && strings.Contains(p, "/env"):
            handler.ComponentEnv(database, ac, audit)(w, r)
        case strings.Contains(p, "/components/") && strings.Contains(p, "/files"):
            handler.ComponentFiles(database, ac, audit)(w, r)
        case strings.Contains(p, "/components"):
            handler.Components(database, ac)(w, r)
        default:
            handler.Projects(database, ac)(w, r)
        }
    })))

    addr := fmt.Sprintf(":%d", cfg.Port)
    log.Printf("monitoring-backend on %s", addr)
    log.Fatal(http.ListenAndServe(addr, mux))
}
```

- [ ] **Step 2: Build**

```bash
go build ./...
# expect: no errors
```

- [ ] **Step 3: Manual smoke test**

```bash
TOKEN="<admin JWT from Platform Identity Service>"
# list projects
curl -H "Authorization: Bearer $TOKEN" http://localhost:8098/api/projects
# system metrics
curl -H "Authorization: Bearer $TOKEN" http://localhost:8098/api/metrics
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-backend/main.go
git commit -m "feat(backend): route wiring and audit log"
```

---

## Task 8: systemd unit, Caddy config & deploy

**Files:**
- Create: `monitoring-backend/monitoring-backend.service`
- Create: `monitoring-backend/caddy-snippet.txt`
- Create: `monitoring-backend/deploy.sh`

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
    handle /api/* {
        reverse_proxy localhost:8098
    }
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
if [ ! -f /etc/monitoring-backend/.env ]; then
  cat <<EOF | sudo tee /etc/monitoring-backend/.env
DATABASE_URL=postgres://postgres:CHANGEME@localhost/teslahubs?sslmode=disable
AGENT_URL=http://127.0.0.1:9191
IDENTITY_URL=http://127.0.0.1:8097
EOF
fi
sudo cp monitoring-backend.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable monitoring-backend
sudo systemctl restart monitoring-backend
sudo systemctl status monitoring-backend --no-pager
```

- [ ] **Step 4: Deploy**

```bash
scp -r monitoring-backend/ user@157.180.73.79:/tmp/monitoring-backend-src
# on server:
cd /tmp/monitoring-backend-src
chmod +x deploy.sh
./deploy.sh
# edit /etc/monitoring-backend/.env with real DB password
sudo systemctl restart monitoring-backend
```

- [ ] **Step 5: Add Caddy block and reload**

```bash
# append caddy-snippet.txt to /etc/caddy/Caddyfile
sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

- [ ] **Step 6: Verify**

```bash
curl https://monitoring.myteslahubs.com/api/metrics \
  -H "Authorization: Bearer <admin_token>"
# expect: {"cpu_percent":...}
```

- [ ] **Step 7: Commit**

```bash
git add monitoring-backend/
git commit -m "feat(backend): systemd unit, Caddy config, deploy script"
```
