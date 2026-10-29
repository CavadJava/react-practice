# Monitoring Agent Implementation Plan (v2)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a Go agent that runs on `157.180.73.79`, exposes a localhost-only HTTP API for: system metrics, systemd service control, TCP port status check, `.env` file CRUD, file operations, and project+component auto-detection.

**Architecture:** Go binary listens on `127.0.0.1:9191`. Backend calls it over localhost only. Never exposed externally. Runs as `monitoring-agent.service` systemd unit.

**Tech Stack:** Go 1.21+, `net/http` stdlib, `gopkg.in/yaml.v3`, `github.com/shirou/gopsutil/v3`

## Global Constraints

- Agent binds ONLY to `127.0.0.1:9191`
- All responses are `application/json`
- Config: `/etc/monitoring-agent/config.yaml`
- Binary: `/usr/local/bin/monitoring-agent`
- systemd unit: `monitoring-agent.service`
- Default scan roots: `["/home/deploy", "/var/www"]`
- A project candidate = directory under a scan root containing subdirs with `.env` files
- A component candidate = subdirectory of a project dir that contains a `.env` file

---

## File Structure

```
monitoring-agent/
├── main.go
├── config/
│   └── config.go
├── agent/
│   ├── metrics.go       # CPU/RAM/disk via gopsutil
│   ├── service.go       # systemctl wrapper
│   ├── port.go          # TCP port open check
│   ├── env.go           # .env parse/write
│   ├── files.go         # file list/upload/delete
│   └── scan.go          # project+component auto-detection
├── handler/
│   ├── metrics.go
│   ├── service.go
│   ├── port.go
│   ├── env.go
│   ├── files.go
│   └── scan.go
├── config.yaml.example
└── monitoring-agent.service
```

---

## Task 1: Project scaffold & config loader

**Files:**
- Create: `monitoring-agent/main.go`
- Create: `monitoring-agent/config/config.go`
- Create: `monitoring-agent/config.yaml.example`

**Interfaces:**
- Produces: `config.Config{Port int, ScanDirs []string}`
- Produces: `config.Load(path string) (*Config, error)`

- [ ] **Step 1: Init module**

```bash
mkdir -p monitoring-agent
cd monitoring-agent
go mod init monitoring-agent
go get gopkg.in/yaml.v3
go get github.com/shirou/gopsutil/v3/cpu
go get github.com/shirou/gopsutil/v3/mem
go get github.com/shirou/gopsutil/v3/disk
```

- [ ] **Step 2: Write config/config.go**

```go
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
    "monitoring-agent/handler"
)

func main() {
    cfg, err := config.Load("/etc/monitoring-agent/config.yaml")
    if err != nil {
        log.Fatalf("config: %v", err)
    }
    mux := http.NewServeMux()
    mux.HandleFunc("/metrics", handler.Metrics)
    mux.HandleFunc("/service/", handler.Service)
    mux.HandleFunc("/port", handler.Port)
    mux.HandleFunc("/env", handler.Env)
    mux.HandleFunc("/files", handler.Files)
    mux.HandleFunc("/scan", handler.Scan(cfg.ScanDirs))

    addr := fmt.Sprintf("127.0.0.1:%d", cfg.Port)
    log.Printf("monitoring-agent listening on %s", addr)
    log.Fatal(http.ListenAndServe(addr, mux))
}
```

- [ ] **Step 5: Build to verify no errors**

```bash
go build ./...
```

- [ ] **Step 6: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): scaffold and config loader"
```

---

## Task 2: System metrics endpoint

**Files:**
- Create: `monitoring-agent/agent/metrics.go`
- Create: `monitoring-agent/handler/metrics.go`

**Interfaces:**
- Produces: `agent.GetMetrics() (*Metrics, error)`
- Produces: `Metrics{CPUPercent float64, RAMUsed uint64, RAMTotal uint64, DiskUsed uint64, DiskTotal uint64}`
- Produces: `GET /metrics` → `{"cpu_percent":12.3,"ram_used":1073741824,"ram_total":8589934592,"disk_used":10737418240,"disk_total":107374182400}`

- [ ] **Step 1: Write agent/metrics.go**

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

- [ ] **Step 2: Write handler/metrics.go**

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

- [ ] **Step 3: Manual test**

```bash
go run . &
curl http://127.0.0.1:9191/metrics
# expect: {"cpu_percent":...,"ram_used":...,...}
kill %1
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): /metrics endpoint"
```

---

## Task 3: systemd service control endpoint

**Files:**
- Create: `monitoring-agent/agent/service.go`
- Create: `monitoring-agent/handler/service.go`

**Interfaces:**
- Produces: `agent.ServiceStatus(name string) (string, error)` → `"active"` | `"inactive"` | `"failed"` | `"unknown"`
- Produces: `agent.ServiceAction(name, action string) error` — action: `"start"` | `"stop"` | `"restart"`
- Produces: `GET /service/{name}/status` → `{"name":"autopulse-backend.service","status":"active"}`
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
    out, _ := exec.Command("systemctl", "is-active", name).Output()
    status := strings.TrimSpace(string(out))
    if status == "" {
        return "unknown", nil
    }
    return status, nil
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

func Service(w http.ResponseWriter, r *http.Request) {
    w.Header().Set("Content-Type", "application/json")
    // path: /service/{name}/{action}
    parts := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
    if len(parts) != 3 {
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(map[string]string{"error": "expected /service/{name}/{action}"})
        return
    }
    name, action := parts[1], parts[2]

    if action == "status" {
        status, err := agent.ServiceStatus(name)
        if err != nil {
            w.WriteHeader(http.StatusInternalServerError)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        json.NewEncoder(w).Encode(map[string]string{"name": name, "status": status})
        return
    }

    if r.Method != http.MethodPost {
        w.WriteHeader(http.StatusMethodNotAllowed)
        return
    }
    if err := agent.ServiceAction(name, action); err != nil {
        w.WriteHeader(http.StatusInternalServerError)
        json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
        return
    }
    json.NewEncoder(w).Encode(map[string]bool{"ok": true})
}
```

- [ ] **Step 3: Manual test**

```bash
curl http://127.0.0.1:9191/service/ssh.service/status
# expect: {"name":"ssh.service","status":"active"}
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): /service/{name}/{action} endpoint"
```

---

## Task 4: TCP port status endpoint

**Files:**
- Create: `monitoring-agent/agent/port.go`
- Create: `monitoring-agent/handler/port.go`

**Interfaces:**
- Produces: `agent.PortOpen(port int) bool`
- Produces: `GET /port?port=8080` → `{"port":8080,"open":true}`

- [ ] **Step 1: Write agent/port.go**

```go
package agent

import (
    "fmt"
    "net"
    "time"
)

func PortOpen(port int) bool {
    addr := fmt.Sprintf("127.0.0.1:%d", port)
    conn, err := net.DialTimeout("tcp", addr, 500*time.Millisecond)
    if err != nil {
        return false
    }
    conn.Close()
    return true
}
```

- [ ] **Step 2: Write handler/port.go**

```go
package handler

import (
    "encoding/json"
    "net/http"
    "strconv"
    "monitoring-agent/agent"
)

func Port(w http.ResponseWriter, r *http.Request) {
    w.Header().Set("Content-Type", "application/json")
    portStr := r.URL.Query().Get("port")
    port, err := strconv.Atoi(portStr)
    if err != nil || port < 1 || port > 65535 {
        w.WriteHeader(http.StatusBadRequest)
        json.NewEncoder(w).Encode(map[string]string{"error": "invalid port"})
        return
    }
    open := agent.PortOpen(port)
    json.NewEncoder(w).Encode(map[string]interface{}{"port": port, "open": open})
}
```

- [ ] **Step 3: Manual test**

```bash
curl "http://127.0.0.1:9191/port?port=22"
# expect: {"port":22,"open":true}
curl "http://127.0.0.1:9191/port?port=9999"
# expect: {"port":9999,"open":false}
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): /port TCP status check endpoint"
```

---

## Task 5: .env file CRUD endpoint

**Files:**
- Create: `monitoring-agent/agent/env.go`
- Create: `monitoring-agent/handler/env.go`

**Interfaces:**
- Produces: `agent.EnvRead(path string) (map[string]string, error)`
- Produces: `agent.EnvWrite(path string, pairs map[string]string) error`
- Produces: `GET /env?path=/home/deploy/app/.env` → `{"KEY":"value",...}`
- Produces: `POST /env` body `{"path":"...","key":"K","value":"V"}` → `{"ok":true}` (add)
- Produces: `PUT /env` body `{"path":"...","key":"K","value":"V"}` → `{"ok":true}` (update)
- Produces: `DELETE /env` body `{"path":"...","key":"K"}` → `{"ok":true}`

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

type envReq struct {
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
        var req envReq
        if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
            w.WriteHeader(http.StatusBadRequest)
            json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
            return
        }
        pairs, _ := agent.EnvRead(req.Path)
        if pairs == nil {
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
        var req envReq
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

- [ ] **Step 3: Manual test**

```bash
printf 'DB_HOST=localhost\nDB_PASS=secret\n' > /tmp/test.env
curl "http://127.0.0.1:9191/env?path=/tmp/test.env"
# expect: {"DB_HOST":"localhost","DB_PASS":"secret"}

curl -X PUT http://127.0.0.1:9191/env \
  -H 'Content-Type: application/json' \
  -d '{"path":"/tmp/test.env","key":"DB_PASS","value":"newpass"}'
# expect: {"ok":true}

curl "http://127.0.0.1:9191/env?path=/tmp/test.env"
# expect: {"DB_HOST":"localhost","DB_PASS":"newpass"}
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): /env CRUD endpoint"
```

---

## Task 6: File operations endpoint

**Files:**
- Create: `monitoring-agent/agent/files.go`
- Create: `monitoring-agent/handler/files.go`

**Interfaces:**
- Produces: `agent.FileList(dir string) ([]FileInfo, error)` where `FileInfo{Name string, Size int64, IsDir bool, ModTime time.Time}`
- Produces: `agent.FileSave(dir, name string, r io.Reader) error`
- Produces: `agent.FileDelete(dir, name string) error`
- Produces: `GET /files?dir=/home/deploy/app` → `[{"name":"main","size":1024,"is_dir":false,"mod_time":"..."}]`
- Produces: `POST /files?dir=/home/deploy/app` multipart `file` field → `{"ok":true,"name":"filename"}`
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
        r.ParseMultipartForm(32 << 20)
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

- [ ] **Step 3: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): /files list/upload/delete endpoint"
```

---

## Task 7: Project+component auto-detection scan

**Files:**
- Create: `monitoring-agent/agent/scan.go`
- Create: `monitoring-agent/handler/scan.go`

**Interfaces:**
- Produces: `agent.ScanProjects(dirs []string) ([]ScannedProject, error)`
- Produces: `ScannedProject{Name string, Dir string, Components []ScannedComponent}`
- Produces: `ScannedComponent{Label string, Dir string, EnvPath string}`
- Produces: `GET /scan` → `[{"name":"autopulse","dir":"/home/deploy/autopulse","components":[{"label":"backend","dir":"/home/deploy/autopulse/backend","env_path":"/home/deploy/autopulse/backend/.env"},{"label":"frontend","dir":"/home/deploy/autopulse/frontend","env_path":"/home/deploy/autopulse/frontend/.env"}]}]`

Algorithm: for each scan root, iterate top-level dirs → that's a project. For each project dir, iterate subdirs → if subdir contains `.env`, it's a component. Also if the project dir itself contains `.env`, add a component with label `"root"`.

- [ ] **Step 1: Write agent/scan.go**

```go
package agent

import (
    "os"
    "path/filepath"
)

type ScannedComponent struct {
    Label   string `json:"label"`
    Dir     string `json:"dir"`
    EnvPath string `json:"env_path"`
}

type ScannedProject struct {
    Name       string             `json:"name"`
    Dir        string             `json:"dir"`
    Components []ScannedComponent `json:"components"`
}

func ScanProjects(roots []string) ([]ScannedProject, error) {
    var projects []ScannedProject
    for _, root := range roots {
        entries, err := os.ReadDir(root)
        if err != nil {
            continue
        }
        for _, e := range entries {
            if !e.IsDir() {
                continue
            }
            projectDir := filepath.Join(root, e.Name())
            var components []ScannedComponent

            // project root itself has .env → label "root"
            rootEnv := filepath.Join(projectDir, ".env")
            if _, err := os.Stat(rootEnv); err == nil {
                components = append(components, ScannedComponent{
                    Label:   "root",
                    Dir:     projectDir,
                    EnvPath: rootEnv,
                })
            }

            // subdirs with .env → each is a component
            subs, _ := os.ReadDir(projectDir)
            for _, sub := range subs {
                if !sub.IsDir() {
                    continue
                }
                subDir := filepath.Join(projectDir, sub.Name())
                envPath := filepath.Join(subDir, ".env")
                if _, err := os.Stat(envPath); err == nil {
                    components = append(components, ScannedComponent{
                        Label:   sub.Name(),
                        Dir:     subDir,
                        EnvPath: envPath,
                    })
                }
            }

            if len(components) > 0 {
                projects = append(projects, ScannedProject{
                    Name:       e.Name(),
                    Dir:        projectDir,
                    Components: components,
                })
            }
        }
    }
    return projects, nil
}
```

- [ ] **Step 2: Write handler/scan.go**

```go
package handler

import (
    "encoding/json"
    "net/http"
    "monitoring-agent/agent"
)

func Scan(scanDirs []string) http.HandlerFunc {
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

- [ ] **Step 3: Manual test**

```bash
curl http://127.0.0.1:9191/scan
# expect: array of projects with nested components
```

- [ ] **Step 4: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): /scan project+component auto-detection"
```

---

## Task 8: systemd unit & deployment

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
if [ ! -f /etc/monitoring-agent/config.yaml ]; then
  sudo cp config.yaml.example /etc/monitoring-agent/config.yaml
fi
sudo cp monitoring-agent.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable monitoring-agent
sudo systemctl restart monitoring-agent
echo "Done:"
sudo systemctl status monitoring-agent --no-pager
```

- [ ] **Step 3: Deploy to server**

```bash
scp -r monitoring-agent/ user@157.180.73.79:/tmp/monitoring-agent-src
# on server:
cd /tmp/monitoring-agent-src
chmod +x deploy.sh
./deploy.sh
```

- [ ] **Step 4: Verify all endpoints**

```bash
curl http://127.0.0.1:9191/metrics
curl http://127.0.0.1:9191/scan
curl "http://127.0.0.1:9191/port?port=22"
curl http://127.0.0.1:9191/service/ssh.service/status
```

- [ ] **Step 5: Commit**

```bash
git add monitoring-agent/
git commit -m "feat(agent): systemd unit and deploy script"
```
