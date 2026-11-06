# AgentID — AI Agent Identity & Non-Human Identity Management

**Version:** 0.1  
**Date:** 2026-11-06  
**Status:** Draft

---

## 1. Product Vision

AgentID — AI agent-lər və non-human workload-lar üçün mərkəzləşdirilmiş identity management platforması. Hər agent-in unikal, idarə edilə bilən identikliyi, sahibi və müəyyən edilmiş icazələri olur.

**Scope:** Portfolio/learning layihəsi — gələcəkdə real product-a çevrilə bilər. Arxitektura bu keçidi nəzərə alır.

---

## 2. Arxitektura

### 2.1 Ümumi Görünüş

```
┌─────────────────────┐     ┌──────────────────────────┐
│   React Admin UI    │────▶│    FastAPI Backend        │
│   + Dashboard       │     │    (Modular Monolith)     │
└─────────────────────┘     └────────────┬─────────────┘
                                         │
                               ┌─────────▼──────────┐
                               │     PostgreSQL      │
                               └────────────────────┘
```

### 2.2 Backend Modülləri

Backend 4 müstəqil router/moduldan ibarətdir. Hər modul ayrı Python package-dir — gələcəkdə microservice-ə çevrilə bilər.

| Modul | Məsuliyyət |
|-------|-----------|
| `registry/` | Agent CRUD əməliyyatları |
| `lifecycle/` | Status keçidləri (Created→Archived) |
| `roles/` | Rol və permission idarəsi |
| `auth/` | Mock token yaratma və yoxlama |

### 2.3 Texnologiya Stack

| Layer | Texnologiya |
|-------|------------|
| Backend | Python 3.11+ / FastAPI |
| Database | PostgreSQL 15+ |
| ORM | SQLAlchemy + Alembic (migrations) |
| Auth | Mock JWT (python-jose) |
| Frontend | React 18 + TypeScript |
| UI | TailwindCSS + shadcn/ui |
| API Spec | OpenAPI (FastAPI avtomatik) |
| Deployment | Docker + Docker Compose |

---

## 3. Data Model

### 3.1 agents

```sql
CREATE TABLE agents (
    id          VARCHAR(20) PRIMARY KEY,  -- agt_xxx format
    name        VARCHAR(100) NOT NULL,
    description TEXT,
    type        VARCHAR(50) NOT NULL,     -- ai_agent | service_account | api_client | bot
    organization VARCHAR(100),
    department  VARCHAR(100),
    owner       VARCHAR(100),
    environment VARCHAR(50),              -- production | staging | development
    framework   VARCHAR(100),
    status      VARCHAR(20) NOT NULL DEFAULT 'created',
    issuer      VARCHAR(255),
    subject     VARCHAR(255),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at  TIMESTAMPTZ,
    last_auth_at TIMESTAMPTZ,
    last_review_at TIMESTAMPTZ
);
```

**Status lifecycle:** `created → verified → active → suspended → revoked → archived`

### 3.2 roles

```sql
CREATE TABLE roles (
    id          SERIAL PRIMARY KEY,
    name        VARCHAR(100) UNIQUE NOT NULL,
    description TEXT
);
```

### 3.3 agent_roles

```sql
CREATE TABLE agent_roles (
    agent_id    VARCHAR(20) REFERENCES agents(id),
    role_id     INTEGER REFERENCES roles(id),
    assigned_at TIMESTAMPTZ DEFAULT NOW(),
    PRIMARY KEY (agent_id, role_id)
);
```

### 3.4 permissions

```sql
CREATE TABLE permissions (
    id          SERIAL PRIMARY KEY,
    role_id     INTEGER REFERENCES roles(id),
    resource    VARCHAR(100) NOT NULL,
    action      VARCHAR(20) NOT NULL   -- read | write | admin
);
```

### 3.5 agent_tokens

```sql
CREATE TABLE agent_tokens (
    id          SERIAL PRIMARY KEY,
    agent_id    VARCHAR(20) REFERENCES agents(id),
    token_hash  VARCHAR(255) NOT NULL,
    expires_at  TIMESTAMPTZ NOT NULL,
    is_active   BOOLEAN DEFAULT TRUE,
    created_at  TIMESTAMPTZ DEFAULT NOW()
);
```

---

## 4. API Endpoints

### 4.1 Registry (Agent CRUD)

```
POST   /api/v1/agents              — yeni agent qeydiyyatı
GET    /api/v1/agents              — siyahı (filter: status, type, org)
GET    /api/v1/agents/{id}         — ətraflı görünüş
PATCH  /api/v1/agents/{id}         — metadata yenilə
DELETE /api/v1/agents/{id}         — sil (yalnız archived status)
```

### 4.2 Lifecycle

```
POST   /api/v1/agents/{id}/lifecycle
  body: { "action": "verify|activate|suspend|revoke|archive", "reason": "..." }
```

Keçid qaydaları:
- `created` → `verified` (verify)
- `verified` → `active` (activate)
- `active` → `suspended` (suspend)
- `suspended` → `active` (activate)
- `active|suspended` → `revoked` (revoke)
- `revoked` → `archived` (archive)

### 4.3 Auth (Mock)

```
POST   /api/v1/agents/{id}/token   — mock token yarat
  response: { "token": "...", "expires_at": "..." }

POST   /api/v1/auth/validate       — token yoxla
  body: { "token": "..." }
  response: { "valid": true, "agent_id": "...", "agent_name": "..." }
```

### 4.4 Roles & Permissions

```
GET    /api/v1/roles               — siyahı
POST   /api/v1/roles               — yeni rol
GET    /api/v1/roles/{id}          — ətraflı (permissions daxil)
POST   /api/v1/roles/{id}/permissions  — permission əlavə et

POST   /api/v1/agents/{id}/roles   — agent-ə rol təyin et
DELETE /api/v1/agents/{id}/roles/{role_id}  — rol çıxar
```

### 4.5 Dashboard

```
GET    /api/v1/dashboard/stats
  response: {
    total: int,
    by_status: { active, suspended, revoked, ... },
    by_type: { ai_agent, service_account, ... },
    unowned: int,
    expiring_soon: int,  -- 30 gün ərzində
    recent_auth: [ { agent_id, name, last_auth_at } ]  -- son 5
  }
```

---

## 5. Frontend

### 5.1 Səhifələr

| Route | Səhifə | Məzmun |
|-------|--------|--------|
| `/` | Dashboard | Stats kartları, son autentifikasiyalar, xəbərdarlıqlar |
| `/agents` | Agent siyahısı | Cədvəl, filter (status/type), axtarış |
| `/agents/new` | Yeni agent | Qeydiyyat formu |
| `/agents/:id` | Agent ətraflı | Məlumatlar, status dəyiş, rollar, token yarat |
| `/roles` | Rol siyahısı | Rol cədvəli, permission-lar |
| `/roles/new` | Yeni rol | Rol formu |

### 5.2 Dashboard Kartları

- **Total Agents** — ümumi say
- **Active** — aktiv agent sayı
- **Suspended** — dayandırılmış
- **Revoked** — ləğv edilmiş
- **Unowned** — sahibsiz agent-lər (xəbərdarlıq)
- **Expiring Soon** — 30 gün içində başa çatan

### 5.3 Agent Ətraflı Səhifəsi

- Bütün metadata görünüşü
- Lifecycle status badge (rəngli)
- Status dəyişdirmə düyməsi (mövcud keçidlərə uyğun)
- Rol siyahısı + rol əlavə et/çıxar
- "Token Yarat" düyməsi → modal ilə token göstər (bir dəfə)

---

## 6. Mock Auth Mexanizmi

Agent yaradılanda `agt_` prefix + nanoid ilə unikal ID generasiya olunur.

Token yaradılanda:
1. `{agent_id, issued_at, expires_at}` payload-u JWT ilə sign edilir (sabit secret key)
2. Token hash-i DB-də saxlanır
3. Frontend token-i bir dəfə göstərir — sonra əldə edilmir

Token yoxlananda:
1. JWT imzası yoxlanır
2. `agent_tokens` cədvəlində aktiv olub-olmadığı yoxlanır
3. Agent statusu `active` olmalıdır

---

## 7. Project Strukturu

```
agentid/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── database.py
│   │   ├── models.py
│   │   ├── registry/
│   │   │   ├── router.py
│   │   │   ├── schemas.py
│   │   │   └── service.py
│   │   ├── lifecycle/
│   │   │   ├── router.py
│   │   │   ├── schemas.py
│   │   │   └── service.py
│   │   ├── roles/
│   │   │   ├── router.py
│   │   │   ├── schemas.py
│   │   │   └── service.py
│   │   ├── auth/
│   │   │   ├── router.py
│   │   │   └── service.py
│   │   └── dashboard/
│   │       └── router.py
│   ├── alembic/
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   └── api/
│   ├── package.json
│   └── Dockerfile
└── docker-compose.yml
```

---

## 8. MVP Phasing

| Faza | Məzmun | Prioritet |
|------|--------|-----------|
| Phase 1 | DB schema + FastAPI skeleton + Agent CRUD | Yüksək |
| Phase 2 | Lifecycle management + status keçidləri | Yüksək |
| Phase 3 | Mock auth (token yarat/yoxla) | Yüksək |
| Phase 4 | Roles & Permissions | Orta |
| Phase 5 | React frontend — siyahı + ətraflı səhifələr | Yüksək |
| Phase 6 | Dashboard + stats | Orta |

---

## 9. Kod Keyfiyyəti Standartları

### 9.1 Ümumi Prinsiplər

- **Oxunaqlılıq birinci:** Kod özünü izah etməlidir — dəyişən, funksiya və class adları nə etdiklərini açıq göstərməlidir
- **Şərh yalnız "niyə" üçün:** Şərh yalnız gizli məhdudiyyət, qeyri-aşkar invariant və ya spesifik bug workaround üçün yazılır — "nə edir" izahı yaxşı adlandırma ilə artıqdır
- **Kiçik, məqsədli funksiyalar:** Hər funksiya bir iş görür, bir səviyyədə abstraksiya edir

### 9.2 Backend (Python/FastAPI)

**Naming:**
```python
# Pis
def get(id):
    pass

def proc_agt(d):
    pass

# Yaxşı
def get_agent_by_id(agent_id: str) -> Agent:
    pass

def suspend_agent(agent_id: str, reason: str) -> Agent:
    pass
```

**Schema (Pydantic):**
```python
# Hər endpoint üçün ayrı request/response schema
class AgentCreateRequest(BaseModel):
    name: str
    description: str | None
    type: AgentType          # Enum istifadə et, raw string yox
    organization: str | None
    owner: str | None
    environment: Environment  # Enum

class AgentResponse(BaseModel):
    id: str
    name: str
    status: AgentStatus
    # ... tam sahələr

class LifecycleTransitionRequest(BaseModel):
    action: LifecycleAction   # Enum: verify | activate | suspend | revoke | archive
    reason: str | None
```

**Service layer:**
```python
# Router yalnız HTTP — iş məntiqi service-də
# router.py
@router.post("/agents", response_model=AgentResponse)
def create_agent(request: AgentCreateRequest, db: Session = Depends(get_db)):
    return agent_service.create(db, request)

# service.py
def create(db: Session, request: AgentCreateRequest) -> Agent:
    agent_id = generate_agent_id()   # agt_ + nanoid
    agent = Agent(id=agent_id, **request.model_dump())
    db.add(agent)
    db.commit()
    return agent
```

**Enum-lar:**
```python
class AgentStatus(str, Enum):
    CREATED   = "created"
    VERIFIED  = "verified"
    ACTIVE    = "active"
    SUSPENDED = "suspended"
    REVOKED   = "revoked"
    ARCHIVED  = "archived"

class AgentType(str, Enum):
    AI_AGENT        = "ai_agent"
    SERVICE_ACCOUNT = "service_account"
    API_CLIENT      = "api_client"
    BOT             = "bot"
```

**Lifecycle keçid qaydaları — ayrı map:**
```python
ALLOWED_TRANSITIONS: dict[AgentStatus, list[AgentStatus]] = {
    AgentStatus.CREATED:   [AgentStatus.VERIFIED],
    AgentStatus.VERIFIED:  [AgentStatus.ACTIVE],
    AgentStatus.ACTIVE:    [AgentStatus.SUSPENDED, AgentStatus.REVOKED],
    AgentStatus.SUSPENDED: [AgentStatus.ACTIVE, AgentStatus.REVOKED],
    AgentStatus.REVOKED:   [AgentStatus.ARCHIVED],
}
```

### 9.3 Frontend (React/TypeScript)

**Type-lar:**
```typescript
// types/agent.ts — bütün domain type-ları bir yerdə
export type AgentStatus = "created" | "verified" | "active" | "suspended" | "revoked" | "archived"
export type AgentType = "ai_agent" | "service_account" | "api_client" | "bot"

export interface Agent {
  id: string
  name: string
  status: AgentStatus
  type: AgentType
  organization?: string
  owner?: string
  environment?: string
  createdAt: string
  expiresAt?: string
  lastAuthAt?: string
}
```

**API layer — ayrı modul:**
```typescript
// api/agents.ts — fetch məntiqi component-dən kənarda
export async function fetchAgents(filters?: AgentFilters): Promise<Agent[]> { ... }
export async function createAgent(data: CreateAgentInput): Promise<Agent> { ... }
export async function transitionLifecycle(agentId: string, action: LifecycleAction): Promise<Agent> { ... }
```

**Component adlandırması:**
```
AgentList         — siyahı cədvəli
AgentCard         — tək agent kartı (dashboard üçün)
AgentForm         — yarat/redaktə formu
AgentStatusBadge  — rəngli status göstəricisi
LifecycleButton   — status keçid düyməsi
TokenModal        — token göstərmə modalı
StatCard          — dashboard stat kartı
```

**Hər component bir məsuliyyət:**
```typescript
// Pis — komponent həm data çəkir, həm render edir, həm də business logic saxlayır
function AgentPage() { /* 300 sətir */ }

// Yaxşı — ayrılmış
function AgentDetailPage() {
  const agent = useAgent(agentId)        // data hook
  return <AgentDetail agent={agent} />   // render component
}
```

---

## 10. Gələcək Genişlənmə (Out of Scope — MVP)

- OAuth 2.0 Client Credentials flow (real auth)
- SPIFFE/SPIRE workload identity
- Audit log cədvəli (hər status dəyişikliyi üçün)
- Enterprise IAM inteqrasiyası (Okta, Azure AD)
- Python SDK
- Cross-organization identity federation

---

## 11. Local Run Skriptləri

### 11.1 Layihə Strukturu

```
agentid/
├── backend/
├── frontend/
├── docker-compose.yml
├── dev.sh          ← bütün servisləri başlat
└── stop.sh         ← bütün servisləri dayandır
```

### 11.2 docker-compose.yml

```yaml
services:
  postgres:
    image: postgres:15
    environment:
      POSTGRES_DB: agentid
      POSTGRES_USER: agentid
      POSTGRES_PASSWORD: agentid_dev
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U agentid"]
      interval: 5s
      retries: 5

  backend:
    build: ./backend
    ports:
      - "8000:8000"
    environment:
      DATABASE_URL: postgresql://agentid:agentid_dev@postgres:5432/agentid
      JWT_SECRET: dev_secret_key_change_in_prod
    depends_on:
      postgres:
        condition: service_healthy
    volumes:
      - ./backend:/app   # hot reload üçün
    command: uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload

  frontend:
    build: ./frontend
    ports:
      - "3000:3000"
    environment:
      VITE_API_URL: http://localhost:8000
    depends_on:
      - backend
    volumes:
      - ./frontend/src:/app/src   # hot reload üçün

volumes:
  postgres_data:
```

### 11.3 dev.sh — Hamısını Başlat

```bash
#!/bin/bash
set -e

echo "AgentID — development mühiti başladılır..."

# Docker yoxla
if ! command -v docker &> /dev/null; then
  echo "Xəta: Docker quraşdırılmayıb"
  exit 1
fi

# Servisləri başlat
docker compose up --build -d

# PostgreSQL hazır olana qədər gözlə
echo "PostgreSQL gözlənilir..."
docker compose exec postgres pg_isready -U agentid --timeout=30

# Migrasiyanı işlət
echo "Alembic migrasiyanı işlədir..."
docker compose exec backend alembic upgrade head

echo ""
echo "Hazırdır!"
echo "  Backend API:  http://localhost:8000"
echo "  API Docs:     http://localhost:8000/docs"
echo "  Frontend:     http://localhost:3000"
echo ""
echo "Logları görmək üçün:  docker compose logs -f"
echo "Dayandırmaq üçün:     ./stop.sh"
```

### 11.4 stop.sh — Dayandır

```bash
#!/bin/bash
echo "AgentID servisləri dayandırılır..."
docker compose down
echo "Dayandırıldı."
```

### 11.5 Docker olmadan (Development)

Backend üçün:
```bash
cd backend
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt

# .env faylı
DATABASE_URL=postgresql://agentid:agentid_dev@localhost:5432/agentid
JWT_SECRET=dev_secret_key

alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Frontend üçün:
```bash
cd frontend
npm install
# .env faylı: VITE_API_URL=http://localhost:8000
npm run dev
```

### 11.6 URL-lər

| Servis | URL |
|--------|-----|
| Frontend | http://localhost:3000 |
| Backend API | http://localhost:8000 |
| Swagger UI | http://localhost:8000/docs |
| ReDoc | http://localhost:8000/redoc |
