# Monitoring Agent Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Go agent that runs on `157.180.73.79`, exposes a localhost-only HTTP API for system metrics, systemd service control, `.env` file CRUD, file operations, and project auto-detection.

**Architecture:** Go binary listens on `127.0.0.1:9191`. Backend calls it directly over localhost. Agent never exposed externally. Runs as `monitoring-agent.service` systemd unit.

**Tech Stack:** Go 1.21+, `net/http` stdlib, `gopkg.in/yaml.v3` for config, `github.com/shirou/gopsutil/v3` for metrics

## Global Constraints

- Agent binds ONLY to `127.0.0.1:9191` — never `0.0.0.0`
- All responses are `application/json`
- Config file: `/etc/monitoring-agent/config.yaml`
- Binary: `/usr/local/bin/monitoring-agent`
- systemd unit: `monitoring-agent.service`
- Scan root dirs default: `["/home/deploy", "/var/www"]`
- A project candidate = subdirectory containing `.env` file

---

## File Structure

```
monitoring-agent/
├── main.go                  # entry point, HTTP server setup
├── config/
│   └── config.go            # load /etc/monitoring-agent/config.yaml
├── handler/
│   ├── metrics.go           # GET /metrics
│   ├── service.go           # GET|POST /service/:name/...
│   ├── env.go               # GET|POST|PUT|DELETE /env
│   ├── files.go             # GET|POST|DELETE /files
│   └── projects.go          # GET /projects/scan
├── agent/
│   ├── metrics.go           # CPU/RAM/disk collection via gopsutil
│   ├── service.go           # systemctl wrapper
│   ├── env.go               # .env parse/write
│   ├── files.go             # file list/upload/delete
│   └── scan.go              # auto-detect projects
├── config.yaml.example      # example config for /etc/monitoring-agent/
└── monitoring-agent.service # systemd unit file
```

---

## Task 1: Project scaffold & config loader

**Files:**
- Create: `monitoring-agent/main.go`
- Create: `monitoring-agent/config/config.go`
- Create: `monitoring-agent/config.yaml.example`

**Interfaces:**
- Produces: `config.Config` struct with fields `Port int`, `ScanDirs []string`
- Produces: `config.Load(path string) (*Config, error)`

- [ ] **Step 1: Init Go module**

```bash
mkdir -p monitoring-agent
cd monitoring-agent
go mod init monitoring-agent
```

- [ ] **Step 2: Write config.go**

```go
// config/config.go
package config

import (
    "os"
    "gopkg.in/yaml.v3"
)

type Config struct {
    Port     int      `yaml:"port"`
    ScanDirs []string `yaml:"scan_dirs"`
}

func Load(path string) (*Config, error) {
    data, err := os.ReadFile(path)
    if err != nil {
        return nil, err
    }
    var c Config
    if err := yaml.Unmarshal(data, &c); err != nil {
        return nil, err
    }
    if c.Port == 0 {
        c.Port = 9191
    }
    if len(c.ScanDirs) == 0 {
        c.ScanDirs = []string{"/home/deploy", "/var/www"}
    }
    return &c, nil
}
```

- [ ] **Step 3: Write config.yaml.example**

```yaml
port: 9191
scan_dirs:
  - /home/deploy
  - /var/www
```

- [ ] **Step 4: Write main.go skeleton**

```go
package main

import (
    "fmt"
    "log"
    "net/http"
    "monitoring-agent/config"
)

func main() {
    cfg, err := config.Load("/etc/monitoring-agent/config.yaml")
    if err != nil {
        log.Fatalf("config: %v", err)
    }
    mux := http.NewServeMux()
    addr := fmt.Sprintf("127.0.0.1:%d", cfg.Port)
    log.Printf("monitoring-agent listening on %s", addr)
    log.Fatal(http.ListenAndServe(addr, mux))
}
```

- [ ] **Step 5: Install deps and build**

```bash
go get gopkg.in/yaml.v3
go build ./...
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): scaffold Go module and config loader"
```

---

## Task 2: System metrics endpoint

**Files:**
- Create: `monitoring-agent/agent/metrics.go`
- Create: `monitoring-agent/handler/metrics.go`
- Modify: `monitoring-agent/main.go` — register route

**Interfaces:**
- Produces: `agent.GetMetrics() (*Metrics, error)`
- Produces: `Metrics` struct: `CPUPercent float64`, `RAMUsed uint64`, `RAMTotal uint64`, `DiskUsed uint64`, `DiskTotal uint64`
- Produces: `GET /metrics` → `{"cpu_percent":12.3,"ram_used":1024,"ram_total":4096,"disk_used":20480,"disk_total":102400}`

- [ ] **Step 1: Install gopsutil**

```bash
cd monitoring-agent
go get github.com/shirou/gopsutil/v3/cpu
go get github.com/shirou/gopsutil/v3/mem
go get github.com/shirou/gopsutil/v3/disk
```

- [ ] **Step 2: Write agent/metrics.go**

```go
package agent

import (
    "github.com/shirou/gopsutil/v3/cpu"
    "github.com/shirou/gopsutil/v3/disk"
    "github.com/shirou/gopsutil/v3/mem"
)

type Metrics struct {
    CPUPercent float64 `json:"cpu_percent"`
    RAMUsed    uint64  `json:"ram_used"`
    RAMTotal   uint64  `json:"ram_total"`
    DiskUsed   uint64  `json:"disk_used"`
    DiskTotal  uint64  `json:"disk_total"`
}

func GetMetrics() (*Metrics, error) {
    percents, err := cpu.Percent(0, false)
    if err != nil {
        return nil, err
    }
    vm, err := mem.VirtualMemory()
    if err != nil {
        return nil, err
    }
    du, err := disk.Usage("/")
    if err != nil {
        return nil, err
    }
    return &Metrics{
        CPUPercent: percents[0],
        RAMUsed:    vm.Used,
        RAMTotal:   vm.Total,
        DiskUsed:   du.Used,
        DiskTotal:  du.Total,
    }, nil
}
```

- [ ] **Step 3: Write handler/metrics.go**

```go
package handler

import (
    "encoding/json"
    "net/http"
    "monitoring-agent/agent"
)

func Metrics(w http.ResponseWriter, r *http.Request) {
    m, err := agent.GetMetrics()
    if err != nil {
        http.Error(w, err.Error(), http.StatusInternalServerError)
        return
    }
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(m)
}
```

- [ ] **Step 4: Register route in main.go**

```go
mux.HandleFunc("/metrics", handler.Metrics)
```

- [ ] **Step 5: Manual test**

```bash
go run . &
curl http://127.0.0.1:9191/metrics
# expect: {"cpu_percent":...,"ram_used":...,...}
kill %1
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): add /metrics endpoint (CPU/RAM/disk)"
```

---

## Task 3: systemd service control endpoint

**Files:**
- Create: `monitoring-agent/agent/service.go`
- Create: `monitoring-agent/handler/service.go`
- Modify: `monitoring-agent/main.go` — register routes

**Interfaces:**
- Produces: `agent.ServiceStatus(name string) (string, error)` → returns `"active"`, `"inactive"`, `"failed"`, or `"unknown"`
- Produces: `agent.ServiceAction(name, action string) error` — action is `"start"`, `"stop"`, or `"restart"`
- Produces: `GET /service/{name}/status` → `{"name":"autopulse.service","status":"active"}`
- Produces: `POST /service/{name}/start|stop|restart` → `{"ok":true}` or `{"error":"..."}`

- [ ] **Step 1: Write agent/service.go**

```go
package agent

import (
    "fmt"
    "os/exec"
    "strings"
)

func ServiceStatus(name string) (string, error) {
    out, err := exec.Command("systemctl", "is-active", name).Output()
    if err != nil {
        // is-active exits non-zero for inactive/failed — that's expected
        status := strings.TrimSpace(string(out))
        if status == "" {
            return "unknown", nil
        }
        return status, nil
    }
    return strings.TrimSpace(string(out)), nil
}

func ServiceAction(name, action string) error {
    switch action {
    case "start", "stop", "restart":
    default:
        return fmt.Errorf("invalid action: %s", action)
    }
    return exec.Command("systemctl", action, name).Run()
}
```

- [ ] **Step 2: Write handler/service.go**

```go
package handler

import (
    "encoding/json"
    "net/http"
    "strings"
    "monitoring-agent/agent"
)

func ServiceStatus(w http.ResponseWriter, r *http.Request) {
    // path: /service/{name}/status
    parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
    if len(parts) < 3 {
        http.Error(w, "invalid path", http.StatusBadRequest)
        return
    }
    name := parts[1]
    status, err := agent.ServiceStatus(name)
    if err != nil {
        http.Error(w, err.Error(), http.StatusInternalServerError)
        return
    }
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]string{"name": name, "status": status})
}

func ServiceAction(w http.ResponseWriter, r *http.Request) {
    if r.Method != http.MethodPost {
        http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
        return
    }
    // path: /service/{name}/{action}
    parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
    if len(parts) < 3 {
        http.Error(w, "invalid path", http.StatusBadRequest)
        return
    }
    name, action := parts[1], parts[2]
    if err := agent.ServiceAction(name, action); err != nil {
        w.Header().Set("Content-Type", "application/json")
        w.WriteHeader(http.StatusInternalServerError)
        json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
        return
    }
    w.Header().Set("Content-Type", "application/json")
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}
```

- [ ] **Step 3: Register routes in main.go**

```go
mux.HandleFunc("/service/", func(w http.ResponseWriter, r *http.Request) {
    parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
    if len(parts) == 3 && parts[2] == "status" {
        handler.ServiceStatus(w, r)
    } else if len(parts) == 3 {
        handler.ServiceAction(w, r)
    } else {
        http.NotFound(w, r)
    }
})
```

- [ ] **Step 4: Manual test** (requires a real service on the server)

```bash
curl http://127.0.0.1:9191/service/ssh.service/status
# expect: {"name":"ssh.service","status":"active"}
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): add /service/{name}/{action} endpoints"
```

---

## Task 4: .env file CRUD endpoints

**Files:**
- Create: `monitoring-agent/agent/env.go`
- Create: `monitoring-agent/handler/env.go`
- Modify: `monitoring-agent/main.go` — register routes

**Interfaces:**
- Produces: `agent.EnvRead(path string) (map[string]string, error)`
- Produces: `agent.EnvWrite(path string, pairs map[string]string) error` — rewrites whole file
- Produces: `GET /env?path=/home/deploy/app/.env` → `{"KEY":"value",...}`
- Produces: `PUT /env` body `{"path":"/.../.env","key":"K","value":"V"}` → `{"ok":true}`
- Produces: `POST /env` body `{"path":"/.../.env","key":"K","value":"V"}` → `{"ok":true}`
- Produces: `DELETE /env` body `{"path":"/.../.env","key":"K"}` → `{"ok":true}`

- [ ] **Step 1: Write agent/env.go**

```go
package agent

import (
    "bufio"
    "fmt"
    "os"
    "strings"
)

func EnvRead(path string) (map[string]string, error) {
    f, err := os.Open(path)
    if err != nil {
        return nil, err
    }
    defer f.Close()
    result := map[string]string{}
    scanner := bufio.NewScanner(f)
    for scanner.Scan() {
        line := strings.TrimSpace(scanner.Text())
        if line == "" || strings.HasPrefix(line, "#") {
            continue
        }
        idx := strings.Index(line, "=")
        if idx < 0 {
            continue
        }
        k := strings.TrimSpace(line[:idx])
        v := strings.TrimSpace(line[idx+1:])
        // strip surrounding quotes
        if len(v) >= 2 && ((v[0] == '"' && v[len(v)-1] == '"') || (v[0] == '\'' && v[len(v)-1] == '\'')) {
            v = v[1 : len(v)-1]
        }
        result[k] = v
    }
    return result, scanner.Err()
}

func EnvWrite(path string, pairs map[string]string) error {
    f, err := os.Create(path)
    if err != nil {
        return err
    }
    defer f.Close()
    for k, v := range pairs {
        if strings.ContainsAny(v, " \t\"'") {
            fmt.Fprintf(f, "%s=\"%s\"\n", k, strings.ReplaceAll(v, `"`, `\"`))
        } else {
            fmt.Fprintf(f, "%s=%s\n", k, v)
        }
    }
    return nil
}
```

- [ ] **Step 2: Write handler/env.go**

```go
package handler

import (
    "encoding/json"
    "net/http"
    "monitoring-agent/agent"
)

type envRequest struct {
    Path  string `json:"path"`
    Key   string `json:"key"`
    Value string `json:"value"`
}

func Env(w http.ResponseWriter, r *http.Request) {
    w.Header().Set("Content-Type", "application/json")
    switch r.Method {
    case http.MethodGet:
        path := r.URL.Query().Get("path")
        pairs, err := agent.EnvRead(path)
        if err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(pairs)

    case http.MethodPost, http.MethodPut:
        var req envRequest
        if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
            w.WriteHeader(http.StatusBadRequest)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        pairs, err := agent.EnvRead(req.Path)
        if err != nil {
            pairs = map[string]string{}
        }
        pairs[req.Key] = req.Value
        if err := agent.EnvWrite(req.Path, pairs); err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(map[string]bool{"ok": true})

    case http.MethodDelete:
        var req envRequest
        if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
            w.WriteHeader(http.StatusBadRequest)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        pairs, err := agent.EnvRead(req.Path)
        if err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        delete(pairs, req.Key)
        if err := agent.EnvWrite(req.Path, pairs); err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(map[string]bool{"ok": true})

    default:
        http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
    }
}
```

- [ ] **Step 3: Register route in main.go**

```go
mux.HandleFunc("/env", handler.Env)
```

- [ ] **Step 4: Manual test**

```bash
# create test file
echo 'DB_HOST=localhost\nDB_PASS=secret' > /tmp/test.env

curl "http://127.0.0.1:9191/env?path=/tmp/test.env"
# expect: {"DB_HOST":"localhost","DB_PASS":"secret"}

curl -X PUT http://127.0.0.1:9191/env \
  -H 'Content-Type: application/json' \
  -d '{"path":"/tmp/test.env","key":"DB_PASS","value":"newpass"}'
# expect: {"ok":true}

curl "http://127.0.0.1:9191/env?path=/tmp/test.env"
# expect: {"DB_HOST":"localhost","DB_PASS":"newpass"}
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): add /env CRUD endpoints"
```

---

## Task 5: File operations endpoint

**Files:**
- Create: `monitoring-agent/agent/files.go`
- Create: `monitoring-agent/handler/files.go`
- Modify: `monitoring-agent/main.go` — register routes

**Interfaces:**
- Produces: `GET /files?dir=/home/deploy/app` → `[{"name":"app","size":1024,"is_dir":false,"mod_time":"..."}]`
- Produces: `POST /files?dir=/home/deploy/app` multipart upload → `{"ok":true,"name":"filename"}`
- Produces: `DELETE /files?dir=/home/deploy/app&name=filename` → `{"ok":true}`

- [ ] **Step 1: Write agent/files.go**

```go
package agent

import (
    "io"
    "os"
    "path/filepath"
    "time"
)

type FileInfo struct {
    Name    string    `json:"name"`
    Size    int64     `json:"size"`
    IsDir   bool      `json:"is_dir"`
    ModTime time.Time `json:"mod_time"`
}

func FileList(dir string) ([]FileInfo, error) {
    entries, err := os.ReadDir(dir)
    if err != nil {
        return nil, err
    }
    var result []FileInfo
    for _, e := range entries {
        info, _ := e.Info()
        result = append(result, FileInfo{
            Name:    e.Name(),
            Size:    info.Size(),
            IsDir:   e.IsDir(),
            ModTime: info.ModTime(),
        })
    }
    return result, nil
}

func FileSave(dir, name string, r io.Reader) error {
    dst, err := os.Create(filepath.Join(dir, filepath.Base(name)))
    if err != nil {
        return err
    }
    defer dst.Close()
    _, err = io.Copy(dst, r)
    return err
}

func FileDelete(dir, name string) error {
    return os.Remove(filepath.Join(dir, filepath.Base(name)))
}
```

- [ ] **Step 2: Write handler/files.go**

```go
package handler

import (
    "encoding/json"
    "net/http"
    "monitoring-agent/agent"
)

func Files(w http.ResponseWriter, r *http.Request) {
    w.Header().Set("Content-Type", "application/json")
    dir := r.URL.Query().Get("dir")
    if dir == "" {
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(map[string]string{"error": "dir required"})
        return
    }

    switch r.Method {
    case http.MethodGet:
        files, err := agent.FileList(dir)
        if err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(files)

    case http.MethodPost:
        r.ParseMultipartForm(32 << 20) // 32MB
        file, header, err := r.FormFile("file")
        if err != nil {
            w.WriteHeader(http.StatusBadRequest)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        defer file.Close()
        if err := agent.FileSave(dir, header.Filename, file); err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(map[string]interface{}{"ok": true, "name": header.Filename})

    case http.MethodDelete:
        name := r.URL.Query().Get("name")
        if err := agent.FileDelete(dir, name); err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(map[string]bool{"ok": true})

    default:
        http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
    }
}
```

- [ ] **Step 3: Register route in main.go**

```go
mux.HandleFunc("/files", handler.Files)
```

- [ ] **Step 4: Manual test**

```bash
curl "http://127.0.0.1:9191/files?dir=/tmp"
# expect: JSON array of files in /tmp
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): add /files list/upload/delete endpoints"
```

---

## Task 6: Project auto-detection endpoint

**Files:**
- Create: `monitoring-agent/agent/scan.go`
- Create: `monitoring-agent/handler/projects.go`
- Modify: `monitoring-agent/main.go` — pass config to handler, register route

**Interfaces:**
- Consumes: `config.Config.ScanDirs []string`
- Produces: `agent.ScanProjects(dirs []string) ([]Project, error)`
- Produces: `Project` struct: `Name string`, `Dir string`, `EnvPath string`, `HasEnv bool`
- Produces: `GET /projects/scan` → `[{"name":"autopulse","dir":"/home/deploy/autopulse","env_path":"/home/deploy/autopulse/.env","has_env":true}]`

- [ ] **Step 1: Write agent/scan.go**

```go
package agent

import (
    "os"
    "path/filepath"
)

type Project struct {
    Name    string `json:"name"`
    Dir     string `json:"dir"`
    EnvPath string `json:"env_path"`
    HasEnv  bool   `json:"has_env"`
}

func ScanProjects(dirs []string) ([]Project, error) {
    var projects []Project
    for _, root := range dirs {
        entries, err := os.ReadDir(root)
        if err != nil {
            continue // skip unreadable dirs
        }
        for _, e := range entries {
            if !e.IsDir() {
                continue
            }
            dir := filepath.Join(root, e.Name())
            envPath := filepath.Join(dir, ".env")
            _, err := os.Stat(envPath)
            hasEnv := err == nil
            if hasEnv {
                projects = append(projects, Project{
                    Name:    e.Name(),
                    Dir:     dir,
                    EnvPath: envPath,
                    HasEnv:  true,
                })
            }
        }
    }
    return projects, nil
}
```

- [ ] **Step 2: Write handler/projects.go**

```go
package handler

import (
    "encoding/json"
    "net/http"
    "monitoring-agent/agent"
)

func ProjectsScan(scanDirs []string) http.HandlerFunc {
    return func(w http.ResponseWriter, r *http.Request) {
        w.Header().Set("Content-Type", "application/json")
        projects, err := agent.ScanProjects(scanDirs)
        if err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(projects)
    }
}
```

- [ ] **Step 3: Register route in main.go**

```go
mux.HandleFunc("/projects/scan", handler.ProjectsScan(cfg.ScanDirs))
```

- [ ] **Step 4: Manual test**

```bash
curl http://127.0.0.1:9191/projects/scan
# expect: JSON array of detected projects
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): add /projects/scan auto-detection endpoint"
```

---

## Task 7: systemd unit file & deployment

**Files:**
- Create: `monitoring-agent/monitoring-agent.service`
- Create: `monitoring-agent/deploy.sh`

- [ ] **Step 1: Write systemd unit**

```ini
[Unit]
Description=Monitoring Agent
After=network.target

[Service]
Type=simple
ExecStart=/usr/local/bin/monitoring-agent
Restart=on-failure
RestartSec=5

[Install]
WantedBy=multi-user.target
```

- [ ] **Step 2: Write deploy.sh**

```bash
#!/bin/bash
set -e
go build -o monitoring-agent .
sudo cp monitoring-agent /usr/local/bin/monitoring-agent
sudo mkdir -p /etc/monitoring-agent
sudo cp config.yaml.example /etc/monitoring-agent/config.yaml
sudo cp monitoring-agent.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable monitoring-agent
sudo systemctl restart monitoring-agent
echo "Done. Status:"
sudo systemctl status monitoring-agent --no-pager
```

- [ ] **Step 3: Deploy to server**

```bash
# on local machine — copy source to server
scp -r monitoring-agent/ user@157.180.73.79:/tmp/monitoring-agent-src

# on server
cd /tmp/monitoring-agent-src
chmod +x deploy.sh
./deploy.sh
```

- [ ] **Step 4: Verify all endpoints from backend server**

```bash
curl http://127.0.0.1:9191/metrics
curl http://127.0.0.1:9191/projects/scan
curl http://127.0.0.1:9191/service/ssh.service/status
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): add systemd unit and deploy script"
```
