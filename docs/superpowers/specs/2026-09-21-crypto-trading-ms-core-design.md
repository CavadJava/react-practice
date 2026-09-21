# Kripto Trading Platforması — Nüvə (Auth + Gateway + Wallet) Dizayn Sənədi

**Tarix:** 2026-09-21
**Status:** Təsdiqlənib

## Kontekst və Məqsəd

Bu layihə [ShamKhalF/invest-app-ms](https://github.com/ShamKhalF/invest-app-ms) məqaləsində təsvir olunan kripto trading mikroservis platformasının arxitekturasını təkrar qurmaq məqsədilə başlayır. Tam sistem (Auth, Gateway, Wallet, Order, Market Data, Stream, Mail, Telegram AI Bot + Kafka/Redis/gRPC/WebSocket/RAG) çox böyük əhatə dairəsinə malikdir, ona görə ilk mərhələ kimi **nüvə** hissə seçildi: Auth Service, API Gateway, Wallet Service. Bu nüvə məqalədəki əsas patternləri (JWT RS256, permission cache + invalidation, Kafka ilə asinxron event, reserve/commit balans modeli) real şəkildə qurmağa imkan verir. Sonrakı mərhələlərdə Order Service, Market Data Service, Stream Service, Mail Service və Telegram AI Bot əlavə olunacaq.

## Əhatə Dairəsi

**Daxildir:**
- Auth Service: qeydiyyat, login, JWT (RS256) yaratma, role/permission idarəsi, logout/blacklist
- API Gateway: JWT doğrulama, permission-based authorization, request routing
- Wallet Service: balans idarəsi, reserve/commit/release əməliyyatları
- Kafka ilə Auth→Wallet asinxron `user.created` event axını
- Redis: JWT blacklist, permission cache, Pub/Sub ilə cache invalidation
- Docker Compose ilə infra (PostgreSQL, Redis, Kafka)

**Daxil deyil (sonrakı mərhələlər):**
- Order Service, Binance inteqrasiyası
- Market Data Service, Stream Service (WebSocket)
- Mail Service, Telegram AI Bot, RAG/pgvector
- gRPC (servislərarası əlaqə bu mərhələdə REST ilə həll olunur)

## Arxitektura

Tək repo, multi-module Gradle layihəsi:

```
crypto-trading-ms/
  common/            # paylaşılan DTO-lar, JWT claim modeli, xəta strukturları
  auth-service/
  api-gateway/
  wallet-service/
  docker-compose.yml # PostgreSQL, Redis, Kafka (KRaft, tək broker)
```

Hər servisin öz Postgres schema-sı olacaq (eyni Postgres instansı, fərqli schema/db — auto memory-dəki teslahubs-nav/esound pattern-inə uyğun).

## Komponentlər

### Auth Service
- Qeydiyyat: istifadəçi yaradılır, RS256 JWT üçün private key burada saxlanılır (yalnız bu servisdə)
- Login: JWT yaradılır, `jti` claim daxil edilir
- Logout: `jti` Redis blacklist-ə əlavə olunur (TTL = tokenin qalan ömrü)
- Role/Permission CRUD: dəyişiklik olduqda Redis-ə yazılır + Redis Pub/Sub ilə Gateway-ə bildiriş göndərilir
- Qeydiyyatdan sonra Kafka-ya `user.created` event-i göndərilir (userId, email)

### API Gateway
- Spring Cloud Gateway əsasında
- Gələn JWT-ni public key ilə doğrulayır (imza + expiry)
- `jti`-ni Redis blacklist-də yoxlayır
- Permission-ları əvvəlcə Caffeine local cache-dən, yoxdursa Redis-dən oxuyur
- Redis Pub/Sub-a subscribe olub permission dəyişikliyi mesajı gələndə local cache-i invalidasiya edir
- Doğrulanmış request-ə istifadəçi adı + permission-ları header kimi əlavə edib uyğun servisə proxy edir (REST)

### Wallet Service
- Hər istifadəçi üçün balans saxlayır
- Kafka-dan `user.created` event-ini dinləyib ilkin wallet yaradır (məs. 0 balanslı bir neçə əsas coin/fiat)
- REST endpoint-lər: `POST /reserve`, `POST /commit`, `POST /release`
  - `reserve`: balansın bir hissəsini müvəqqəti blokla (kifayət qədər balans yoxdursa xəta)
  - `commit`: reserve olunmuş məbləği real transaction-a çevir
  - `release`: reserve-i ləğv edib balansı geri qaytar
- Bu endpoint-lər hələlik Order Service olmadığı üçün birbaşa (test/Postman və ya sadə daxili çağırışla) yoxlanılacaq

## Data Axını

1. **Qeydiyyat:** Client → Gateway → Auth Service (istifadəçi yaradılır) → Kafka `user.created` → Wallet Service (wallet yaradır)
2. **Login:** Client → Gateway → Auth Service (JWT RS256 ilə imzalanır) → Client-ə qaytarılır
3. **Autentifikasiyalı request:** Client → Gateway (JWT doğrulama + blacklist yoxlama + permission cache) → Wallet Service (REST, header-lərdə user+permission)
4. **Logout:** Client → Gateway → Auth Service (`jti` Redis blacklist-ə yazılır)
5. **Permission dəyişikliyi:** Admin → Auth Service (DB+Redis yenilənir) → Redis Pub/Sub → Gateway (local cache invalidasiya)

## Xətaların İdarəsi

- Gateway JWT-ni doğrulaya bilmirsə (imza səhv, vaxtı bitib, blacklist-də) → 401
- Permission çatışmırsa → 403
- Wallet reserve zamanı balans kifayət etmirsə → 400 + aydın xəta mesajı
- Kafka consumer (Wallet) `user.created` event-ini emal edə bilmirsə → ilkin mərhələdə sadə log + manual retry (tam idempotency/retry mexanizmi sonrakı mərhələyə saxlanılır, çünki hələ çoxlu consumer yoxdur)
- Redis əlçatmaz olarsa Gateway-in permission cache oxuması uğursuz olar → bu mərhələdə fail-fast (503), circuit breaker sonrakı mərhələyə saxlanılır

## Test Strategiyası

- **Unit testlər:** JWT generation/validation (Auth), permission cache oxuma/yazma (Gateway), reserve/commit/release balans hesablamaları (Wallet)
- **Inteqrasiya:** Auth→Kafka→Wallet event axını (Testcontainers və ya lokal Kafka ilə)
- **Əl ilə end-to-end:** docker-compose ilə bütün infra qaldırılıb qeydiyyat→login→wallet yaranması→reserve/commit ssenarisi yoxlanılacaq

## Açıq Qalan Suallar (sonrakı mərhələlər üçün)

- Order Service gələndə Gateway↔Wallet REST əlaqəsi gRPC-yə keçiriləcək (məqalədəki kimi)
- Distributed transaction/idempotency (order iki dəfə yaranması riski) Order Service ilə birlikdə həll olunacaq
- Observability (distributed tracing, centralized logging) hazırkı nüvədə yoxdur, servis sayı artdıqca əlavə olunacaq
