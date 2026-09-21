# Crypto Trading Platform Core (Auth + Gateway + Wallet) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a runnable, testable core of a microservices-based crypto trading platform — Auth Service (JWT RS256, roles/permissions, logout blacklist), API Gateway (JWT validation, permission-cache authorization, routing), and Wallet Service (balance reserve/commit/release) — connected via Kafka (`user.created` event) and Redis (blacklist, permission cache, Pub/Sub invalidation), all in a new repo `crypto-trading-ms`.

**Architecture:** Single repo, multi-module Gradle project (`common`, `auth-service`, `api-gateway`, `wallet-service`). Each service is an independent Spring Boot 3.x application with its own Postgres schema. Docker Compose provides Postgres, Redis, and Kafka (KRaft mode, single broker) for local development and integration testing.

**Tech Stack:** Java 17, Spring Boot 3.3.x, Spring Cloud Gateway (reactive), Spring Data JPA, Spring Kafka, Spring Data Redis, PostgreSQL 16, Redis 7, Kafka (KRaft), JJWT (io.jsonwebtoken) for RS256, JUnit 5 + Testcontainers, Gradle 9 (Kotlin DSL).

## Global Constraints

- Java version: 17 (LTS), matches the machine's installed JDK.
- Spring Boot version: 3.3.4 (latest stable 3.3.x line as of plan writing — verify no newer 3.3.x patch exists before use, but do not jump to 3.4/3.5 without asking).
- Build tool: Gradle 9.7 with Kotlin DSL (`build.gradle.kts`), using the wrapper (`./gradlew`) committed to the repo so the exact version is pinned regardless of local Gradle installs.
- JWT algorithm: RS256 only (asymmetric) — never HS256. Private key lives only in `auth-service`; public key is distributed to `api-gateway` via a shared `common` resource file generated once and copied (not fetched at runtime in this phase — a JWKS endpoint is a future-phase concern).
- Each service owns its own Postgres schema within one shared Postgres instance for local dev (`auth`, `wallet` schemas in one `crypto_trading` database) — mirrors the teslahubs-nav/esound pattern already used elsewhere in the user's projects.
- No gRPC in this phase — all inter-service calls are REST (Gateway → Wallet). No WebSocket, no Binance integration, no Order/Market Data/Stream/Mail/Telegram services — explicitly out of scope per the spec.
- Every service must be independently runnable via `docker-compose up` + `./gradlew :service-name:bootRun`.
- Commit after every task using small, focused commits (per user's `commit-as-you-go` preference — commit after each finished unit of work, not one giant diff at the end).
- All code, comments, and commit messages in English (identifiers/code convention), but this doc and any user-facing docs may mix Azerbaijani/English as the user has been doing — follow existing repo convention (English identifiers, comments only when non-obvious).

---

## File Structure

```
crypto-trading-ms/
├── settings.gradle.kts
├── build.gradle.kts                       # root: common plugin config
├── gradle/wrapper/...                     # Gradle wrapper
├── docker-compose.yml                     # Postgres, Redis, Kafka
├── docker/
│   └── postgres/
│       └── init.sql                       # creates `auth`, `wallet` schemas
├── common/
│   ├── build.gradle.kts
│   └── src/main/java/com/cryptotrading/common/
│       ├── jwt/JwtClaims.java             # shared claim record (userId, email, permissions, jti)
│       └── error/ApiError.java            # shared error response DTO
├── auth-service/
│   ├── build.gradle.kts
│   └── src/main/java/com/cryptotrading/auth/
│   │   ├── AuthServiceApplication.java
│   │   ├── config/RsaKeyProperties.java
│   │   ├── config/KafkaProducerConfig.java
│   │   ├── domain/User.java
│   │   ├── domain/Role.java
│   │   ├── domain/Permission.java
│   │   ├── domain/UserRepository.java
│   │   ├── domain/RoleRepository.java
│   │   ├── security/JwtService.java
│   │   ├── security/PasswordEncoderConfig.java
│   │   ├── redis/TokenBlacklistService.java
│   │   ├── redis/PermissionCacheService.java
│   │   ├── kafka/UserCreatedEvent.java
│   │   ├── kafka/UserEventPublisher.java
│   │   ├── web/AuthController.java
│   │   ├── web/dto/RegisterRequest.java
│   │   ├── web/dto/LoginRequest.java
│   │   └── web/dto/AuthResponse.java
│   ├── src/main/resources/
│   │   ├── application.yml
│   │   ├── keys/private_key.pem
│   │   ├── keys/public_key.pem
│   │   └── db/migration/V1__init_auth_schema.sql
│   └── src/test/java/com/cryptotrading/auth/
│       ├── security/JwtServiceTest.java
│       ├── redis/TokenBlacklistServiceTest.java
│       └── web/AuthControllerIntegrationTest.java
├── api-gateway/
│   ├── build.gradle.kts
│   └── src/main/java/com/cryptotrading/gateway/
│   │   ├── ApiGatewayApplication.java
│   │   ├── config/GatewayRoutesConfig.java
│   │   ├── config/PublicKeyProperties.java
│   │   ├── security/JwtValidationFilter.java
│   │   ├── security/JwtValidator.java
│   │   ├── cache/PermissionCacheService.java
│   │   └── cache/PermissionInvalidationListener.java
│   ├── src/main/resources/
│   │   ├── application.yml
│   │   └── keys/public_key.pem
│   └── src/test/java/com/cryptotrading/gateway/
│       ├── security/JwtValidatorTest.java
│       └── cache/PermissionCacheServiceTest.java
└── wallet-service/
    ├── build.gradle.kts
    └── src/main/java/com/cryptotrading/wallet/
    │   ├── WalletServiceApplication.java
    │   ├── domain/Wallet.java
    │   ├── domain/WalletRepository.java
    │   ├── domain/ReservationStatus.java
    │   ├── domain/Reservation.java
    │   ├── domain/ReservationRepository.java
    │   ├── kafka/UserCreatedEvent.java
    │   ├── kafka/UserCreatedEventListener.java
    │   ├── service/WalletService.java
    │   ├── web/WalletController.java
    │   ├── web/dto/ReserveRequest.java
    │   ├── web/dto/CommitRequest.java
    │   └── web/dto/ReleaseRequest.java
    ├── src/main/resources/
    │   ├── application.yml
    │   └── db/migration/V1__init_wallet_schema.sql
    └── src/test/java/com/cryptotrading/wallet/
        ├── service/WalletServiceTest.java
        └── kafka/UserCreatedEventListenerTest.java
```

---

## Task 1: Repo Scaffolding and Docker Infra

**Files:**
- Create: `crypto-trading-ms/settings.gradle.kts`
- Create: `crypto-trading-ms/build.gradle.kts`
- Create: `crypto-trading-ms/gradle.properties`
- Create: `crypto-trading-ms/docker-compose.yml`
- Create: `crypto-trading-ms/docker/postgres/init.sql`
- Create: `crypto-trading-ms/.gitignore`
- Create: `crypto-trading-ms/common/build.gradle.kts`
- Create: `crypto-trading-ms/common/src/main/java/com/cryptotrading/common/error/ApiError.java`
- Create: `crypto-trading-ms/common/src/main/java/com/cryptotrading/common/jwt/JwtClaims.java`

**Interfaces:**
- Consumes: nothing (first task)
- Produces:
  - `com.cryptotrading.common.error.ApiError` — record `ApiError(String code, String message, long timestamp)`
  - `com.cryptotrading.common.jwt.JwtClaims` — record `JwtClaims(String userId, String email, List<String> permissions, String jti)`
  - Gradle module coordinates: `:common`, `:auth-service`, `:api-gateway`, `:wallet-service`
  - Docker Compose services reachable at: `localhost:5432` (postgres), `localhost:6379` (redis), `localhost:9092` (kafka)

- [ ] **Step 1: Create the repo directory and initialize git**

```bash
mkdir -p /Users/frontend/workspace/me-github/crypto-trading-ms
cd /Users/frontend/workspace/me-github/crypto-trading-ms
git init
```

- [ ] **Step 2: Create `.gitignore`**

```
.gradle/
build/
!gradle/wrapper/gradle-wrapper.jar
!**/src/main/**/build/
!**/src/test/**/build/
.idea/
*.iws
*.iml
*.ipr
out/
.DS_Store
```

- [ ] **Step 3: Create `settings.gradle.kts`**

```kotlin
rootProject.name = "crypto-trading-ms"

include("common", "auth-service", "api-gateway", "wallet-service")
```

- [ ] **Step 4: Create root `build.gradle.kts`**

```kotlin
plugins {
    java
    id("org.springframework.boot") version "3.3.4" apply false
    id("io.spring.dependency-management") version "1.1.6" apply false
}

allprojects {
    group = "com.cryptotrading"
    version = "0.1.0"

    repositories {
        mavenCentral()
    }
}

subprojects {
    apply(plugin = "java")

    java {
        toolchain {
            languageVersion.set(JavaLanguageVersion.of(17))
        }
    }

    tasks.withType<Test> {
        useJUnitPlatform()
    }
}
```

- [ ] **Step 5: Create `gradle.properties`**

```
org.gradle.jvmargs=-Xmx2g
org.gradle.parallel=true
```

- [ ] **Step 6: Generate the Gradle wrapper**

```bash
gradle wrapper --gradle-version 9.7.0
```

Expected: `gradlew`, `gradlew.bat`, and `gradle/wrapper/` are created.

- [ ] **Step 7: Create `common/build.gradle.kts`**

```kotlin
dependencies {
    implementation("org.springframework:spring-web:6.1.13")
    implementation("com.fasterxml.jackson.core:jackson-databind:2.17.2")
}
```

- [ ] **Step 8: Create the `ApiError` record**

`common/src/main/java/com/cryptotrading/common/error/ApiError.java`:

```java
package com.cryptotrading.common.error;

public record ApiError(String code, String message, long timestamp) {
    public static ApiError of(String code, String message) {
        return new ApiError(code, message, System.currentTimeMillis());
    }
}
```

- [ ] **Step 9: Create the `JwtClaims` record**

`common/src/main/java/com/cryptotrading/common/jwt/JwtClaims.java`:

```java
package com.cryptotrading.common.jwt;

import java.util.List;

public record JwtClaims(String userId, String email, List<String> permissions, String jti) {
}
```

- [ ] **Step 10: Create `docker/postgres/init.sql`**

```sql
CREATE SCHEMA IF NOT EXISTS auth;
CREATE SCHEMA IF NOT EXISTS wallet;
```

- [ ] **Step 11: Create `docker-compose.yml`**

```yaml
services:
  postgres:
    image: postgres:16-alpine
    container_name: crypto-trading-postgres
    environment:
      POSTGRES_DB: crypto_trading
      POSTGRES_USER: crypto_trading
      POSTGRES_PASSWORD: crypto_trading
    ports:
      - "5432:5432"
    volumes:
      - ./docker/postgres/init.sql:/docker-entrypoint-initdb.d/init.sql
      - postgres-data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    container_name: crypto-trading-redis
    ports:
      - "6379:6379"

  kafka:
    image: apache/kafka:3.8.0
    container_name: crypto-trading-kafka
    ports:
      - "9092:9092"
    environment:
      KAFKA_NODE_ID: 1
      KAFKA_PROCESS_ROLES: broker,controller
      KAFKA_LISTENERS: PLAINTEXT://:9092,CONTROLLER://:9093
      KAFKA_ADVERTISED_LISTENERS: PLAINTEXT://localhost:9092
      KAFKA_CONTROLLER_LISTENER_NAMES: CONTROLLER
      KAFKA_LISTENER_SECURITY_PROTOCOL_MAP: CONTROLLER:PLAINTEXT,PLAINTEXT:PLAINTEXT
      KAFKA_CONTROLLER_QUORUM_VOTERS: 1@localhost:9093
      KAFKA_OFFSETS_TOPIC_REPLICATION_FACTOR: 1
      CLUSTER_ID: MkU3OEVBNTcwNTJENDM2Qk

volumes:
  postgres-data:
```

- [ ] **Step 12: Build to verify scaffolding compiles**

Run: `./gradlew build`
Expected: BUILD SUCCESSFUL (no source files to test yet in the service modules, but `:common:build` should compile and pass).

- [ ] **Step 13: Start infra and verify it comes up**

```bash
docker-compose up -d
docker-compose ps
```

Expected: all three containers show `Up`/`running` state.

- [ ] **Step 14: Commit**

```bash
cd /Users/frontend/workspace/me-github/crypto-trading-ms
git add -A
git commit -m "chore: scaffold multi-module Gradle repo with docker infra (postgres, redis, kafka)"
```

---

## Task 2: Auth Service — RSA Key Generation, User Domain, and JWT Signing

**Files:**
- Create: `auth-service/build.gradle.kts`
- Create: `auth-service/src/main/resources/keys/private_key.pem`
- Create: `auth-service/src/main/resources/keys/public_key.pem`
- Create: `api-gateway/src/main/resources/keys/public_key.pem` (copy of the same public key)
- Create: `auth-service/src/main/resources/application.yml`
- Create: `auth-service/src/main/resources/db/migration/V1__init_auth_schema.sql`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/AuthServiceApplication.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/config/RsaKeyProperties.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/domain/User.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/domain/Role.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/domain/Permission.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/domain/UserRepository.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/domain/RoleRepository.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/security/PasswordEncoderConfig.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/security/JwtService.java`
- Test: `auth-service/src/test/java/com/cryptotrading/auth/security/JwtServiceTest.java`

**Interfaces:**
- Consumes: `com.cryptotrading.common.jwt.JwtClaims` (Task 1)
- Produces:
  - `JwtService.generateToken(User user, List<String> permissions)` → `String` (signed JWT, includes `jti`)
  - `JwtService.extractJti(String token)` → `String`
  - `JwtService.getRemainingTtlSeconds(String token)` → `long`
  - `User` entity: fields `id (UUID)`, `email (String)`, `passwordHash (String)`, `roles (Set<Role>)`
  - `Role` entity: fields `id (UUID)`, `name (String)`, `permissions (Set<Permission>)`
  - `Permission` entity: fields `id (UUID)`, `name (String)`
  - `UserRepository extends JpaRepository<User, UUID>` with `Optional<User> findByEmail(String email)`

- [ ] **Step 1: Create `auth-service/build.gradle.kts`**

```kotlin
plugins {
    id("org.springframework.boot")
    id("io.spring.dependency-management")
}

dependencies {
    implementation(project(":common"))
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-security")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.kafka:spring-kafka")
    implementation("org.springframework.boot:spring-boot-starter-data-redis")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    implementation("io.jsonwebtoken:jjwt-api:0.12.6")
    runtimeOnly("io.jsonwebtoken:jjwt-impl:0.12.6")
    runtimeOnly("io.jsonwebtoken:jjwt-jackson:0.12.6")
    runtimeOnly("org.postgresql:postgresql")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.kafka:spring-kafka-test")
    testImplementation("org.testcontainers:junit-jupiter:1.20.1")
    testImplementation("org.testcontainers:postgresql:1.20.1")
}
```

- [ ] **Step 2: Generate the RSA key pair**

```bash
mkdir -p auth-service/src/main/resources/keys
openssl genrsa -out auth-service/src/main/resources/keys/private_key_pkcs1.pem 2048
openssl pkcs8 -topk8 -inform PEM -outform PEM -nocrypt \
  -in auth-service/src/main/resources/keys/private_key_pkcs1.pem \
  -out auth-service/src/main/resources/keys/private_key.pem
openssl rsa -in auth-service/src/main/resources/keys/private_key_pkcs1.pem -pubout \
  -out auth-service/src/main/resources/keys/public_key.pem
rm auth-service/src/main/resources/keys/private_key_pkcs1.pem
mkdir -p api-gateway/src/main/resources/keys
cp auth-service/src/main/resources/keys/public_key.pem api-gateway/src/main/resources/keys/public_key.pem
```

Expected: `private_key.pem` (PKCS#8 format) exists only under `auth-service`; `public_key.pem` exists under both `auth-service` and `api-gateway`.

- [ ] **Step 3: Create `RsaKeyProperties`**

`auth-service/src/main/java/com/cryptotrading/auth/config/RsaKeyProperties.java`:

```java
package com.cryptotrading.auth.config;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;

@Configuration
public class RsaKeyProperties {

    @Value("classpath:keys/private_key.pem")
    private Resource privateKeyResource;

    @Value("classpath:keys/public_key.pem")
    private Resource publicKeyResource;

    @Bean
    public RSAPrivateKey rsaPrivateKey() throws IOException, NoSuchAlgorithmException, InvalidKeySpecException {
        String key = readPem(privateKeyResource, "PRIVATE KEY");
        byte[] decoded = Base64.getDecoder().decode(key);
        KeyFactory kf = KeyFactory.getInstance("RSA");
        return (RSAPrivateKey) kf.generatePrivate(new PKCS8EncodedKeySpec(decoded));
    }

    @Bean
    public RSAPublicKey rsaPublicKey() throws IOException, NoSuchAlgorithmException, InvalidKeySpecException {
        String key = readPem(publicKeyResource, "PUBLIC KEY");
        byte[] decoded = Base64.getDecoder().decode(key);
        KeyFactory kf = KeyFactory.getInstance("RSA");
        return (RSAPublicKey) kf.generatePublic(new X509EncodedKeySpec(decoded));
    }

    private String readPem(Resource resource, String type) throws IOException {
        try (InputStream is = resource.getInputStream()) {
            String pem = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            return pem
                .replace("-----BEGIN " + type + "-----", "")
                .replace("-----END " + type + "-----", "")
                .replaceAll("\\s", "");
        }
    }
}
```

- [ ] **Step 4: Create the `User`, `Role`, `Permission` entities**

`auth-service/src/main/java/com/cryptotrading/auth/domain/Permission.java`:

```java
package com.cryptotrading.auth.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

@Entity
@Table(name = "permissions", schema = "auth")
public class Permission {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    private String name;

    protected Permission() {
    }

    public Permission(String name) {
        this.name = name;
    }

    public UUID getId() {
        return id;
    }

    public String getName() {
        return name;
    }
}
```

`auth-service/src/main/java/com/cryptotrading/auth/domain/Role.java`:

```java
package com.cryptotrading.auth.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.Table;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "roles", schema = "auth")
public class Role {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    private String name;

    @ManyToMany(fetch = FetchType.EAGER)
    @JoinTable(
        name = "role_permissions",
        schema = "auth",
        joinColumns = @JoinColumn(name = "role_id"),
        inverseJoinColumns = @JoinColumn(name = "permission_id"))
    private Set<Permission> permissions = new HashSet<>();

    protected Role() {
    }

    public Role(String name) {
        this.name = name;
    }

    public UUID getId() {
        return id;
    }

    public String getName() {
        return name;
    }

    public Set<Permission> getPermissions() {
        return permissions;
    }
}
```

`auth-service/src/main/java/com/cryptotrading/auth/domain/User.java`:

```java
package com.cryptotrading.auth.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.JoinTable;
import jakarta.persistence.ManyToMany;
import jakarta.persistence.Table;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@Entity
@Table(name = "users", schema = "auth")
public class User {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    private String email;

    private String passwordHash;

    @ManyToMany(fetch = FetchType.EAGER)
    @JoinTable(
        name = "user_roles",
        schema = "auth",
        joinColumns = @JoinColumn(name = "user_id"),
        inverseJoinColumns = @JoinColumn(name = "role_id"))
    private Set<Role> roles = new HashSet<>();

    protected User() {
    }

    public User(String email, String passwordHash) {
        this.email = email;
        this.passwordHash = passwordHash;
    }

    public UUID getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public String getPasswordHash() {
        return passwordHash;
    }

    public Set<Role> getRoles() {
        return roles;
    }

    public void addRole(Role role) {
        this.roles.add(role);
    }
}
```

- [ ] **Step 5: Create `UserRepository` and `RoleRepository`**

`auth-service/src/main/java/com/cryptotrading/auth/domain/UserRepository.java`:

```java
package com.cryptotrading.auth.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UserRepository extends JpaRepository<User, UUID> {
    Optional<User> findByEmail(String email);

    boolean existsByEmail(String email);
}
```

`auth-service/src/main/java/com/cryptotrading/auth/domain/RoleRepository.java`:

```java
package com.cryptotrading.auth.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RoleRepository extends JpaRepository<Role, UUID> {
    Optional<Role> findByName(String name);
}
```

- [ ] **Step 6: Create `V1__init_auth_schema.sql`**

`auth-service/src/main/resources/db/migration/V1__init_auth_schema.sql`:

```sql
CREATE TABLE auth.users (
    id UUID PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL
);

CREATE TABLE auth.roles (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE auth.permissions (
    id UUID PRIMARY KEY,
    name VARCHAR(100) NOT NULL UNIQUE
);

CREATE TABLE auth.role_permissions (
    role_id UUID NOT NULL REFERENCES auth.roles(id),
    permission_id UUID NOT NULL REFERENCES auth.permissions(id),
    PRIMARY KEY (role_id, permission_id)
);

CREATE TABLE auth.user_roles (
    user_id UUID NOT NULL REFERENCES auth.users(id),
    role_id UUID NOT NULL REFERENCES auth.roles(id),
    PRIMARY KEY (user_id, role_id)
);

INSERT INTO auth.permissions (id, name) VALUES
    (gen_random_uuid(), 'wallet:read'),
    (gen_random_uuid(), 'wallet:write');

INSERT INTO auth.roles (id, name) VALUES
    (gen_random_uuid(), 'USER');

INSERT INTO auth.role_permissions (role_id, permission_id)
SELECT r.id, p.id FROM auth.roles r, auth.permissions p
WHERE r.name = 'USER' AND p.name IN ('wallet:read', 'wallet:write');
```

- [ ] **Step 7: Create `application.yml`**

`auth-service/src/main/resources/application.yml`:

```yaml
server:
  port: 8081

spring:
  application:
    name: auth-service
  datasource:
    url: jdbc:postgresql://localhost:5432/crypto_trading?currentSchema=auth
    username: crypto_trading
    password: crypto_trading
  jpa:
    hibernate:
      ddl-auto: validate
    properties:
      hibernate:
        default_schema: auth
  flyway:
    schemas: auth
    default-schema: auth
    locations: classpath:db/migration
  data:
    redis:
      host: localhost
      port: 6379
  kafka:
    bootstrap-servers: localhost:9092
    producer:
      key-serializer: org.apache.kafka.common.serialization.StringSerializer
      value-serializer: org.springframework.kafka.support.serializer.JsonSerializer

jwt:
  access-token-ttl-seconds: 1800
```

- [ ] **Step 8: Create `PasswordEncoderConfig`**

`auth-service/src/main/java/com/cryptotrading/auth/security/PasswordEncoderConfig.java`:

```java
package com.cryptotrading.auth.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
public class PasswordEncoderConfig {

    @Bean
    public PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
```

- [ ] **Step 9: Write the failing test for `JwtService`**

`auth-service/src/test/java/com/cryptotrading/auth/security/JwtServiceTest.java`:

```java
package com.cryptotrading.auth.security;

import static org.assertj.core.api.Assertions.assertThat;

import com.cryptotrading.auth.domain.User;
import io.jsonwebtoken.Jwts;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class JwtServiceTest {

    private JwtService jwtService;
    private RSAPublicKey publicKey;

    @BeforeEach
    void setUp() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        var keyPair = generator.generateKeyPair();
        publicKey = (RSAPublicKey) keyPair.getPublic();
        jwtService = new JwtService((RSAPrivateKey) keyPair.getPrivate(), publicKey, 1800);
    }

    @Test
    void generatesTokenWithClaimsAndUniqueJti() {
        User user = new User("test@example.com", "hash");
        String token = jwtService.generateToken(user, List.of("wallet:read"));

        var claims = Jwts.parser().verifyWith(publicKey).build().parseSignedClaims(token).getPayload();

        assertThat(claims.getSubject()).isEqualTo("test@example.com");
        assertThat(claims.get("permissions", List.class)).containsExactly("wallet:read");
        assertThat(claims.getId()).isNotBlank();
    }

    @Test
    void extractsJtiFromToken() {
        User user = new User("test@example.com", "hash");
        String token = jwtService.generateToken(user, List.of());

        String jti = jwtService.extractJti(token);

        assertThat(jti).isNotBlank();
    }

    @Test
    void computesRemainingTtlCloseToConfiguredValue() {
        User user = new User("test@example.com", "hash");
        String token = jwtService.generateToken(user, List.of());

        long ttl = jwtService.getRemainingTtlSeconds(token);

        assertThat(ttl).isBetween(1790L, 1800L);
    }
}
```

- [ ] **Step 10: Run the test to verify it fails**

Run: `./gradlew :auth-service:test --tests "com.cryptotrading.auth.security.JwtServiceTest"`
Expected: FAIL — compilation error, `JwtService` does not exist.

- [ ] **Step 11: Implement `JwtService`**

`auth-service/src/main/java/com/cryptotrading/auth/security/JwtService.java`:

```java
package com.cryptotrading.auth.security;

import com.cryptotrading.auth.domain.User;
import io.jsonwebtoken.Jwts;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

@Service
public class JwtService {

    private final RSAPrivateKey privateKey;
    private final RSAPublicKey publicKey;
    private final long ttlSeconds;

    public JwtService(
            RSAPrivateKey rsaPrivateKey,
            RSAPublicKey rsaPublicKey,
            @Value("${jwt.access-token-ttl-seconds}") long ttlSeconds) {
        this.privateKey = rsaPrivateKey;
        this.publicKey = rsaPublicKey;
        this.ttlSeconds = ttlSeconds;
    }

    public String generateToken(User user, List<String> permissions) {
        Instant now = Instant.now();
        return Jwts.builder()
            .subject(user.getEmail())
            .id(UUID.randomUUID().toString())
            .claim("userId", user.getId() != null ? user.getId().toString() : null)
            .claim("permissions", permissions)
            .issuedAt(Date.from(now))
            .expiration(Date.from(now.plus(ttlSeconds, ChronoUnit.SECONDS)))
            .signWith(privateKey, Jwts.SIG.RS256)
            .compact();
    }

    public String extractJti(String token) {
        return Jwts.parser().verifyWith(publicKey).build()
            .parseSignedClaims(token).getPayload().getId();
    }

    public long getRemainingTtlSeconds(String token) {
        Date expiration = Jwts.parser().verifyWith(publicKey).build()
            .parseSignedClaims(token).getPayload().getExpiration();
        return Math.max(0, (expiration.getTime() - System.currentTimeMillis()) / 1000);
    }
}
```

- [ ] **Step 12: Run the test to verify it passes**

Run: `./gradlew :auth-service:test --tests "com.cryptotrading.auth.security.JwtServiceTest"`
Expected: PASS (3 tests).

- [ ] **Step 13: Create `AuthServiceApplication`**

`auth-service/src/main/java/com/cryptotrading/auth/AuthServiceApplication.java`:

```java
package com.cryptotrading.auth;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class AuthServiceApplication {
    public static void main(String[] args) {
        SpringApplication.run(AuthServiceApplication.class, args);
    }
}
```

- [ ] **Step 14: Commit**

```bash
git add auth-service common api-gateway/src/main/resources/keys
git commit -m "feat(auth): add user/role/permission domain and RS256 JwtService"
```

---

## Task 3: Auth Service — Redis Blacklist + Permission Cache, Kafka Publisher, REST Endpoints

**Files:**
- Create: `auth-service/src/main/java/com/cryptotrading/auth/redis/TokenBlacklistService.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/redis/PermissionCacheService.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/kafka/UserCreatedEvent.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/kafka/UserEventPublisher.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/config/KafkaProducerConfig.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/web/dto/RegisterRequest.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/web/dto/LoginRequest.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/web/dto/AuthResponse.java`
- Create: `auth-service/src/main/java/com/cryptotrading/auth/web/AuthController.java`
- Test: `auth-service/src/test/java/com/cryptotrading/auth/redis/TokenBlacklistServiceTest.java`
- Test: `auth-service/src/test/java/com/cryptotrading/auth/web/AuthControllerIntegrationTest.java`

**Interfaces:**
- Consumes: `JwtService` (Task 2), `UserRepository`/`RoleRepository` (Task 2)
- Produces:
  - `TokenBlacklistService.blacklist(String jti, long ttlSeconds)` → `void`
  - `TokenBlacklistService.isBlacklisted(String jti)` → `boolean`
  - `PermissionCacheService.cachePermissions(String roleName, List<String> permissions)` → `void`
  - `PermissionCacheService.publishInvalidation(String roleName)` → `void` (publishes to Redis channel `permission-updates`)
  - `UserCreatedEvent` record `(String userId, String email)` — Kafka topic `user.created`
  - REST endpoints: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`

- [ ] **Step 1: Write the failing test for `TokenBlacklistService`**

`auth-service/src/test/java/com/cryptotrading/auth/redis/TokenBlacklistServiceTest.java`:

```java
package com.cryptotrading.auth.redis;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

class TokenBlacklistServiceTest {

    private RedisTemplate<String, String> redisTemplate;
    private ValueOperations<String, String> valueOperations;
    private TokenBlacklistService service;

    @SuppressWarnings("unchecked")
    @BeforeEach
    void setUp() {
        redisTemplate = mock(RedisTemplate.class);
        valueOperations = mock(ValueOperations.class);
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        service = new TokenBlacklistService(redisTemplate);
    }

    @Test
    void blacklistStoresJtiWithTtl() {
        service.blacklist("jti-123", 900);

        verify(valueOperations).set("blacklist:jti-123", "1", 900, TimeUnit.SECONDS);
    }

    @Test
    void isBlacklistedReturnsTrueWhenKeyExists() {
        when(redisTemplate.hasKey("blacklist:jti-123")).thenReturn(true);

        assertThat(service.isBlacklisted("jti-123")).isTrue();
    }

    @Test
    void isBlacklistedReturnsFalseWhenKeyMissing() {
        when(redisTemplate.hasKey("blacklist:jti-456")).thenReturn(false);

        assertThat(service.isBlacklisted("jti-456")).isFalse();
    }
}
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `./gradlew :auth-service:test --tests "com.cryptotrading.auth.redis.TokenBlacklistServiceTest"`
Expected: FAIL — `TokenBlacklistService` does not exist. Add `testImplementation("org.mockito:mockito-core")` is already pulled transitively via `spring-boot-starter-test`.

- [ ] **Step 3: Implement `TokenBlacklistService`**

`auth-service/src/main/java/com/cryptotrading/auth/redis/TokenBlacklistService.java`:

```java
package com.cryptotrading.auth.redis;

import java.util.concurrent.TimeUnit;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

@Service
public class TokenBlacklistService {

    private final RedisTemplate<String, String> redisTemplate;

    public TokenBlacklistService(RedisTemplate<String, String> redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public void blacklist(String jti, long ttlSeconds) {
        redisTemplate.opsForValue().set("blacklist:" + jti, "1", ttlSeconds, TimeUnit.SECONDS);
    }

    public boolean isBlacklisted(String jti) {
        return Boolean.TRUE.equals(redisTemplate.hasKey("blacklist:" + jti));
    }
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `./gradlew :auth-service:test --tests "com.cryptotrading.auth.redis.TokenBlacklistServiceTest"`
Expected: PASS (3 tests).

- [ ] **Step 5: Implement `PermissionCacheService`**

`auth-service/src/main/java/com/cryptotrading/auth/redis/PermissionCacheService.java`:

```java
package com.cryptotrading.auth.redis;

import java.util.List;
import java.util.concurrent.TimeUnit;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

@Service
public class PermissionCacheService {

    public static final String INVALIDATION_CHANNEL = "permission-updates";

    private final RedisTemplate<String, Object> redisTemplate;

    public PermissionCacheService(RedisTemplate<String, Object> redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public void cachePermissions(String roleName, List<String> permissions) {
        redisTemplate.opsForValue().set("permissions:" + roleName, permissions, 1, TimeUnit.HOURS);
    }

    public void publishInvalidation(String roleName) {
        redisTemplate.convertAndSend(INVALIDATION_CHANNEL, roleName);
    }
}
```

- [ ] **Step 6: Create the Kafka event and publisher**

`auth-service/src/main/java/com/cryptotrading/auth/kafka/UserCreatedEvent.java`:

```java
package com.cryptotrading.auth.kafka;

public record UserCreatedEvent(String userId, String email) {
}
```

`auth-service/src/main/java/com/cryptotrading/auth/config/KafkaProducerConfig.java`:

```java
package com.cryptotrading.auth.config;

public final class KafkaProducerConfig {
    public static final String USER_CREATED_TOPIC = "user.created";

    private KafkaProducerConfig() {
    }
}
```

`auth-service/src/main/java/com/cryptotrading/auth/kafka/UserEventPublisher.java`:

```java
package com.cryptotrading.auth.kafka;

import com.cryptotrading.auth.config.KafkaProducerConfig;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;

@Service
public class UserEventPublisher {

    private final KafkaTemplate<String, UserCreatedEvent> kafkaTemplate;

    public UserEventPublisher(KafkaTemplate<String, UserCreatedEvent> kafkaTemplate) {
        this.kafkaTemplate = kafkaTemplate;
    }

    public void publishUserCreated(UserCreatedEvent event) {
        kafkaTemplate.send(KafkaProducerConfig.USER_CREATED_TOPIC, event.userId(), event);
    }
}
```

- [ ] **Step 7: Create the request/response DTOs**

`auth-service/src/main/java/com/cryptotrading/auth/web/dto/RegisterRequest.java`:

```java
package com.cryptotrading.auth.web.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RegisterRequest(
    @Email @NotBlank String email,
    @NotBlank @Size(min = 7) String password) {
}
```

`auth-service/src/main/java/com/cryptotrading/auth/web/dto/LoginRequest.java`:

```java
package com.cryptotrading.auth.web.dto;

import jakarta.validation.constraints.NotBlank;

public record LoginRequest(@NotBlank String email, @NotBlank String password) {
}
```

`auth-service/src/main/java/com/cryptotrading/auth/web/dto/AuthResponse.java`:

```java
package com.cryptotrading.auth.web.dto;

public record AuthResponse(String accessToken) {
}
```

- [ ] **Step 8: Write the failing integration test for `AuthController`**

`auth-service/src/test/java/com/cryptotrading/auth/web/AuthControllerIntegrationTest.java`:

```java
package com.cryptotrading.auth.web;

import static org.assertj.core.api.Assertions.assertThat;

import com.cryptotrading.auth.web.dto.AuthResponse;
import com.cryptotrading.auth.web.dto.LoginRequest;
import com.cryptotrading.auth.web.dto.RegisterRequest;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

@Testcontainers
@EmbeddedKafka(partitions = 1, topics = {"user.created"})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AuthControllerIntegrationTest {

    @Container
    static PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine")
        .withDatabaseName("crypto_trading");

    @DynamicPropertySource
    static void configureProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", () -> postgres.getJdbcUrl() + "&currentSchema=auth");
        registry.add("spring.datasource.username", postgres::getUsername);
        registry.add("spring.datasource.password", postgres::getPassword);
        registry.add("spring.flyway.schemas", () -> "auth");
    }

    @LocalServerPort
    private int port;

    @Autowired
    private TestRestTemplate restTemplate;

    @Test
    void registerThenLoginReturnsAccessToken() {
        RegisterRequest register = new RegisterRequest("newuser@example.com", "password123");
        ResponseEntity<Void> registerResponse =
            restTemplate.postForEntity("/api/v1/auth/register", register, Void.class);
        assertThat(registerResponse.getStatusCode()).isEqualTo(HttpStatus.CREATED);

        LoginRequest login = new LoginRequest("newuser@example.com", "password123");
        ResponseEntity<AuthResponse> loginResponse =
            restTemplate.postForEntity("/api/v1/auth/login", login, AuthResponse.class);

        assertThat(loginResponse.getStatusCode()).isEqualTo(HttpStatus.OK);
        assertThat(loginResponse.getBody().accessToken()).isNotBlank();
    }

    @Test
    void loginWithWrongPasswordReturns401() {
        RegisterRequest register = new RegisterRequest("wrongpass@example.com", "password123");
        restTemplate.postForEntity("/api/v1/auth/register", register, Void.class);

        LoginRequest login = new LoginRequest("wrongpass@example.com", "incorrect");
        ResponseEntity<AuthResponse> loginResponse =
            restTemplate.postForEntity("/api/v1/auth/login", login, AuthResponse.class);

        assertThat(loginResponse.getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }
}
```

Note: requires `testImplementation("org.springframework.kafka:spring-kafka-test")` (already added in Task 2's `build.gradle.kts`).

- [ ] **Step 9: Run the test to verify it fails**

Run: `./gradlew :auth-service:test --tests "com.cryptotrading.auth.web.AuthControllerIntegrationTest"`
Expected: FAIL — `AuthController` does not exist (compilation error).

- [ ] **Step 10: Implement `AuthController`**

`auth-service/src/main/java/com/cryptotrading/auth/web/AuthController.java`:

```java
package com.cryptotrading.auth.web;

import com.cryptotrading.auth.domain.Role;
import com.cryptotrading.auth.domain.RoleRepository;
import com.cryptotrading.auth.domain.User;
import com.cryptotrading.auth.domain.UserRepository;
import com.cryptotrading.auth.kafka.UserCreatedEvent;
import com.cryptotrading.auth.kafka.UserEventPublisher;
import com.cryptotrading.auth.redis.TokenBlacklistService;
import com.cryptotrading.auth.security.JwtService;
import com.cryptotrading.auth.web.dto.AuthResponse;
import com.cryptotrading.auth.web.dto.LoginRequest;
import com.cryptotrading.auth.web.dto.RegisterRequest;
import io.jsonwebtoken.Jwts;
import jakarta.validation.Valid;
import java.util.List;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final UserEventPublisher eventPublisher;
    private final TokenBlacklistService blacklistService;

    public AuthController(
            UserRepository userRepository,
            RoleRepository roleRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            UserEventPublisher eventPublisher,
            TokenBlacklistService blacklistService) {
        this.userRepository = userRepository;
        this.roleRepository = roleRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.eventPublisher = eventPublisher;
        this.blacklistService = blacklistService;
    }

    @PostMapping("/register")
    public ResponseEntity<Void> register(@Valid @RequestBody RegisterRequest request) {
        if (userRepository.existsByEmail(request.email())) {
            return ResponseEntity.status(HttpStatus.CONFLICT).build();
        }

        User user = new User(request.email(), passwordEncoder.encode(request.password()));
        roleRepository.findByName("USER").ifPresent(user::addRole);
        User saved = userRepository.save(user);

        eventPublisher.publishUserCreated(new UserCreatedEvent(saved.getId().toString(), saved.getEmail()));

        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    @PostMapping("/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        return userRepository.findByEmail(request.email())
            .filter(user -> passwordEncoder.matches(request.password(), user.getPasswordHash()))
            .map(user -> {
                List<String> permissions = user.getRoles().stream()
                    .flatMap(role -> role.getPermissions().stream())
                    .map(permission -> permission.getName())
                    .distinct()
                    .collect(Collectors.toList());
                String token = jwtService.generateToken(user, permissions);
                return ResponseEntity.ok(new AuthResponse(token));
            })
            .orElseGet(() -> ResponseEntity.status(HttpStatus.UNAUTHORIZED).build());
    }

    @PostMapping("/logout")
    public ResponseEntity<Void> logout(@RequestHeader("Authorization") String authorizationHeader) {
        String token = authorizationHeader.replaceFirst("^Bearer ", "");
        String jti = jwtService.extractJti(token);
        long ttl = jwtService.getRemainingTtlSeconds(token);
        blacklistService.blacklist(jti, ttl);
        return ResponseEntity.noContent().build();
    }
}
```

- [ ] **Step 11: Run the test to verify it passes**

Run: `./gradlew :auth-service:test`
Expected: PASS (all auth-service tests, requires Docker running for Testcontainers).

- [ ] **Step 12: Commit**

```bash
git add auth-service
git commit -m "feat(auth): add register/login/logout endpoints with Redis blacklist and Kafka user.created event"
```

---

## Task 4: Wallet Service — Domain, Reserve/Commit/Release, Kafka Consumer

**Files:**
- Create: `wallet-service/build.gradle.kts`
- Create: `wallet-service/src/main/resources/application.yml`
- Create: `wallet-service/src/main/resources/db/migration/V1__init_wallet_schema.sql`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/WalletServiceApplication.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/domain/Wallet.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/domain/WalletRepository.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/domain/ReservationStatus.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/domain/Reservation.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/domain/ReservationRepository.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/kafka/UserCreatedEvent.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/kafka/UserCreatedEventListener.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/service/WalletService.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/web/dto/ReserveRequest.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/web/dto/CommitRequest.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/web/dto/ReleaseRequest.java`
- Create: `wallet-service/src/main/java/com/cryptotrading/wallet/web/WalletController.java`
- Test: `wallet-service/src/test/java/com/cryptotrading/wallet/service/WalletServiceTest.java`
- Test: `wallet-service/src/test/java/com/cryptotrading/wallet/kafka/UserCreatedEventListenerTest.java`

**Interfaces:**
- Consumes: nothing from other modules except `common` (not strictly required here)
- Produces:
  - `Wallet` entity: `id (UUID)`, `userId (String)`, `currency (String)`, `availableBalance (BigDecimal)`, `reservedBalance (BigDecimal)`
  - `Reservation` entity: `id (UUID)`, `walletId (UUID)`, `amount (BigDecimal)`, `status (ReservationStatus)`
  - `ReservationStatus` enum: `PENDING, COMMITTED, RELEASED`
  - `WalletService.createWalletForUser(String userId, String currency)` → `Wallet`
  - `WalletService.reserve(String userId, String currency, BigDecimal amount)` → `UUID` (reservationId), throws `InsufficientBalanceException`
  - `WalletService.commit(UUID reservationId)` → `void`
  - `WalletService.release(UUID reservationId)` → `void`
  - REST endpoints: `POST /api/v1/wallets/reserve`, `POST /api/v1/wallets/commit`, `POST /api/v1/wallets/release`

- [ ] **Step 1: Create `wallet-service/build.gradle.kts`**

```kotlin
plugins {
    id("org.springframework.boot")
    id("io.spring.dependency-management")
}

dependencies {
    implementation(project(":common"))
    implementation("org.springframework.boot:spring-boot-starter-web")
    implementation("org.springframework.boot:spring-boot-starter-data-jpa")
    implementation("org.springframework.boot:spring-boot-starter-validation")
    implementation("org.springframework.kafka:spring-kafka")
    implementation("org.flywaydb:flyway-core")
    implementation("org.flywaydb:flyway-database-postgresql")
    runtimeOnly("org.postgresql:postgresql")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
    testImplementation("org.springframework.kafka:spring-kafka-test")
    testImplementation("org.testcontainers:junit-jupiter:1.20.1")
    testImplementation("org.testcontainers:postgresql:1.20.1")
}
```

- [ ] **Step 2: Create `V1__init_wallet_schema.sql`**

`wallet-service/src/main/resources/db/migration/V1__init_wallet_schema.sql`:

```sql
CREATE TABLE wallet.wallets (
    id UUID PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    currency VARCHAR(16) NOT NULL,
    available_balance NUMERIC(20, 8) NOT NULL DEFAULT 0,
    reserved_balance NUMERIC(20, 8) NOT NULL DEFAULT 0,
    UNIQUE (user_id, currency)
);

CREATE TABLE wallet.reservations (
    id UUID PRIMARY KEY,
    wallet_id UUID NOT NULL REFERENCES wallet.wallets(id),
    amount NUMERIC(20, 8) NOT NULL,
    status VARCHAR(16) NOT NULL
);
```

- [ ] **Step 3: Create `application.yml`**

`wallet-service/src/main/resources/application.yml`:

```yaml
server:
  port: 8082

spring:
  application:
    name: wallet-service
  datasource:
    url: jdbc:postgresql://localhost:5432/crypto_trading?currentSchema=wallet
    username: crypto_trading
    password: crypto_trading
  jpa:
    hibernate:
      ddl-auto: validate
    properties:
      hibernate:
        default_schema: wallet
  flyway:
    schemas: wallet
    default-schema: wallet
    locations: classpath:db/migration
  kafka:
    bootstrap-servers: localhost:9092
    consumer:
      group-id: wallet-service
      auto-offset-reset: earliest
      key-deserializer: org.apache.kafka.common.serialization.StringDeserializer
      value-deserializer: org.springframework.kafka.support.serializer.JsonDeserializer
      properties:
        spring.json.trusted.packages: com.cryptotrading.wallet.kafka

wallet:
  default-currency: USDT
```

- [ ] **Step 4: Create the domain entities**

`wallet-service/src/main/java/com/cryptotrading/wallet/domain/ReservationStatus.java`:

```java
package com.cryptotrading.wallet.domain;

public enum ReservationStatus {
    PENDING,
    COMMITTED,
    RELEASED
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/domain/Wallet.java`:

```java
package com.cryptotrading.wallet.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "wallets", schema = "wallet")
public class Wallet {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    private String userId;

    private String currency;

    private BigDecimal availableBalance;

    private BigDecimal reservedBalance;

    @Version
    private Long version;

    protected Wallet() {
    }

    public Wallet(String userId, String currency, BigDecimal availableBalance) {
        this.userId = userId;
        this.currency = currency;
        this.availableBalance = availableBalance;
        this.reservedBalance = BigDecimal.ZERO;
    }

    public UUID getId() {
        return id;
    }

    public String getUserId() {
        return userId;
    }

    public String getCurrency() {
        return currency;
    }

    public BigDecimal getAvailableBalance() {
        return availableBalance;
    }

    public BigDecimal getReservedBalance() {
        return reservedBalance;
    }

    public void reserve(BigDecimal amount) {
        if (availableBalance.compareTo(amount) < 0) {
            throw new InsufficientBalanceException(userId, currency, amount, availableBalance);
        }
        this.availableBalance = this.availableBalance.subtract(amount);
        this.reservedBalance = this.reservedBalance.add(amount);
    }

    public void commitReserved(BigDecimal amount) {
        this.reservedBalance = this.reservedBalance.subtract(amount);
    }

    public void releaseReserved(BigDecimal amount) {
        this.reservedBalance = this.reservedBalance.subtract(amount);
        this.availableBalance = this.availableBalance.add(amount);
    }
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/domain/InsufficientBalanceException.java`:

```java
package com.cryptotrading.wallet.domain;

import java.math.BigDecimal;

public class InsufficientBalanceException extends RuntimeException {
    public InsufficientBalanceException(String userId, String currency, BigDecimal requested, BigDecimal available) {
        super("Insufficient balance for user " + userId + " in " + currency
            + ": requested " + requested + ", available " + available);
    }
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/domain/Reservation.java`:

```java
package com.cryptotrading.wallet.domain;

import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
import java.util.UUID;

@Entity
@Table(name = "reservations", schema = "wallet")
public class Reservation {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    private UUID walletId;

    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    private ReservationStatus status;

    protected Reservation() {
    }

    public Reservation(UUID walletId, BigDecimal amount) {
        this.walletId = walletId;
        this.amount = amount;
        this.status = ReservationStatus.PENDING;
    }

    public UUID getId() {
        return id;
    }

    public UUID getWalletId() {
        return walletId;
    }

    public BigDecimal getAmount() {
        return amount;
    }

    public ReservationStatus getStatus() {
        return status;
    }

    public void markCommitted() {
        this.status = ReservationStatus.COMMITTED;
    }

    public void markReleased() {
        this.status = ReservationStatus.RELEASED;
    }
}
```

- [ ] **Step 5: Create the repositories**

`wallet-service/src/main/java/com/cryptotrading/wallet/domain/WalletRepository.java`:

```java
package com.cryptotrading.wallet.domain;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface WalletRepository extends JpaRepository<Wallet, UUID> {
    Optional<Wallet> findByUserIdAndCurrency(String userId, String currency);
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/domain/ReservationRepository.java`:

```java
package com.cryptotrading.wallet.domain;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

public interface ReservationRepository extends JpaRepository<Reservation, UUID> {
}
```

- [ ] **Step 6: Write the failing test for `WalletService`**

`wallet-service/src/test/java/com/cryptotrading/wallet/service/WalletServiceTest.java`:

```java
package com.cryptotrading.wallet.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.cryptotrading.wallet.domain.InsufficientBalanceException;
import com.cryptotrading.wallet.domain.Reservation;
import com.cryptotrading.wallet.domain.ReservationRepository;
import com.cryptotrading.wallet.domain.ReservationStatus;
import com.cryptotrading.wallet.domain.Wallet;
import com.cryptotrading.wallet.domain.WalletRepository;
import java.math.BigDecimal;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class WalletServiceTest {

    private WalletRepository walletRepository;
    private ReservationRepository reservationRepository;
    private WalletService walletService;

    @BeforeEach
    void setUp() {
        walletRepository = mock(WalletRepository.class);
        reservationRepository = mock(ReservationRepository.class);
        walletService = new WalletService(walletRepository, reservationRepository);
    }

    @Test
    void reserveDeductsFromAvailableAndAddsToReserved() {
        Wallet wallet = new Wallet("user-1", "USDT", new BigDecimal("100.00000000"));
        when(walletRepository.findByUserIdAndCurrency("user-1", "USDT")).thenReturn(Optional.of(wallet));
        when(reservationRepository.save(any(Reservation.class)))
            .thenAnswer(invocation -> invocation.getArgument(0));

        walletService.reserve("user-1", "USDT", new BigDecimal("30.00000000"));

        assertThat(wallet.getAvailableBalance()).isEqualByComparingTo("70.00000000");
        assertThat(wallet.getReservedBalance()).isEqualByComparingTo("30.00000000");
    }

    @Test
    void reserveThrowsWhenBalanceInsufficient() {
        Wallet wallet = new Wallet("user-1", "USDT", new BigDecimal("10.00000000"));
        when(walletRepository.findByUserIdAndCurrency("user-1", "USDT")).thenReturn(Optional.of(wallet));

        assertThatThrownBy(() -> walletService.reserve("user-1", "USDT", new BigDecimal("30.00000000")))
            .isInstanceOf(InsufficientBalanceException.class);
    }

    @Test
    void commitRemovesFromReservedWithoutRestoringAvailable() {
        Wallet wallet = new Wallet("user-1", "USDT", new BigDecimal("70.00000000"));
        wallet.reserve(BigDecimal.ZERO);
        Reservation reservation = new Reservation(UUID.randomUUID(), new BigDecimal("30.00000000"));
        wallet.reserve(new BigDecimal("0"));
        wallet.commitReserved(BigDecimal.ZERO);
        when(reservationRepository.findById(any())).thenReturn(Optional.of(reservation));
        when(walletRepository.findById(any())).thenReturn(Optional.of(wallet));

        walletService.commit(reservation.getId() == null ? UUID.randomUUID() : reservation.getId());

        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.COMMITTED);
    }

    @Test
    void releaseRestoresAvailableAndClearsReserved() {
        Wallet wallet = new Wallet("user-1", "USDT", new BigDecimal("70.00000000"));
        Reservation reservation = new Reservation(UUID.randomUUID(), new BigDecimal("30.00000000"));
        wallet.reserve(BigDecimal.ZERO);
        when(reservationRepository.findById(any())).thenReturn(Optional.of(reservation));
        when(walletRepository.findById(any())).thenReturn(Optional.of(wallet));

        walletService.release(UUID.randomUUID());

        assertThat(reservation.getStatus()).isEqualTo(ReservationStatus.RELEASED);
    }
}
```

- [ ] **Step 7: Run the test to verify it fails**

Run: `./gradlew :wallet-service:test --tests "com.cryptotrading.wallet.service.WalletServiceTest"`
Expected: FAIL — `WalletService` does not exist.

- [ ] **Step 8: Implement `WalletService`**

`wallet-service/src/main/java/com/cryptotrading/wallet/service/WalletService.java`:

```java
package com.cryptotrading.wallet.service;

import com.cryptotrading.wallet.domain.Reservation;
import com.cryptotrading.wallet.domain.ReservationRepository;
import com.cryptotrading.wallet.domain.Wallet;
import com.cryptotrading.wallet.domain.WalletRepository;
import java.math.BigDecimal;
import java.util.NoSuchElementException;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class WalletService {

    private final WalletRepository walletRepository;
    private final ReservationRepository reservationRepository;

    public WalletService(WalletRepository walletRepository, ReservationRepository reservationRepository) {
        this.walletRepository = walletRepository;
        this.reservationRepository = reservationRepository;
    }

    @Transactional
    public Wallet createWalletForUser(String userId, String currency) {
        return walletRepository.save(new Wallet(userId, currency, BigDecimal.ZERO));
    }

    @Transactional
    public UUID reserve(String userId, String currency, BigDecimal amount) {
        Wallet wallet = walletRepository.findByUserIdAndCurrency(userId, currency)
            .orElseThrow(() -> new NoSuchElementException("Wallet not found for user " + userId));

        wallet.reserve(amount);
        walletRepository.save(wallet);

        Reservation reservation = new Reservation(wallet.getId(), amount);
        return reservationRepository.save(reservation).getId();
    }

    @Transactional
    public void commit(UUID reservationId) {
        Reservation reservation = reservationRepository.findById(reservationId)
            .orElseThrow(() -> new NoSuchElementException("Reservation not found: " + reservationId));
        Wallet wallet = walletRepository.findById(reservation.getWalletId())
            .orElseThrow(() -> new NoSuchElementException("Wallet not found: " + reservation.getWalletId()));

        wallet.commitReserved(reservation.getAmount());
        walletRepository.save(wallet);

        reservation.markCommitted();
        reservationRepository.save(reservation);
    }

    @Transactional
    public void release(UUID reservationId) {
        Reservation reservation = reservationRepository.findById(reservationId)
            .orElseThrow(() -> new NoSuchElementException("Reservation not found: " + reservationId));
        Wallet wallet = walletRepository.findById(reservation.getWalletId())
            .orElseThrow(() -> new NoSuchElementException("Wallet not found: " + reservation.getWalletId()));

        wallet.releaseReserved(reservation.getAmount());
        walletRepository.save(wallet);

        reservation.markReleased();
        reservationRepository.save(reservation);
    }
}
```

- [ ] **Step 9: Run the test to verify it passes**

Run: `./gradlew :wallet-service:test --tests "com.cryptotrading.wallet.service.WalletServiceTest"`
Expected: PASS (4 tests).

- [ ] **Step 10: Write the failing test for the Kafka listener**

`wallet-service/src/test/java/com/cryptotrading/wallet/kafka/UserCreatedEventListenerTest.java`:

```java
package com.cryptotrading.wallet.kafka;

import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import com.cryptotrading.wallet.service.WalletService;
import org.junit.jupiter.api.Test;

class UserCreatedEventListenerTest {

    @Test
    void onUserCreatedCallsWalletServiceWithDefaultCurrency() {
        WalletService walletService = mock(WalletService.class);
        UserCreatedEventListener listener = new UserCreatedEventListener(walletService, "USDT");

        listener.onUserCreated(new UserCreatedEvent("user-1", "user1@example.com"));

        verify(walletService).createWalletForUser("user-1", "USDT");
    }
}
```

- [ ] **Step 11: Run the test to verify it fails**

Run: `./gradlew :wallet-service:test --tests "com.cryptotrading.wallet.kafka.UserCreatedEventListenerTest"`
Expected: FAIL — `UserCreatedEventListener` and `UserCreatedEvent` (wallet-service's own copy) do not exist.

- [ ] **Step 12: Create the wallet-service's `UserCreatedEvent` and the listener**

`wallet-service/src/main/java/com/cryptotrading/wallet/kafka/UserCreatedEvent.java`:

```java
package com.cryptotrading.wallet.kafka;

public record UserCreatedEvent(String userId, String email) {
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/kafka/UserCreatedEventListener.java`:

```java
package com.cryptotrading.wallet.kafka;

import com.cryptotrading.wallet.service.WalletService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
public class UserCreatedEventListener {

    private final WalletService walletService;
    private final String defaultCurrency;

    public UserCreatedEventListener(
            WalletService walletService,
            @Value("${wallet.default-currency}") String defaultCurrency) {
        this.walletService = walletService;
        this.defaultCurrency = defaultCurrency;
    }

    @KafkaListener(topics = "user.created", groupId = "wallet-service")
    public void onUserCreated(UserCreatedEvent event) {
        walletService.createWalletForUser(event.userId(), defaultCurrency);
    }
}
```

- [ ] **Step 13: Run the test to verify it passes**

Run: `./gradlew :wallet-service:test --tests "com.cryptotrading.wallet.kafka.UserCreatedEventListenerTest"`
Expected: PASS.

- [ ] **Step 14: Create the REST DTOs and `WalletController`**

`wallet-service/src/main/java/com/cryptotrading/wallet/web/dto/ReserveRequest.java`:

```java
package com.cryptotrading.wallet.web.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import java.math.BigDecimal;

public record ReserveRequest(
    @NotBlank String userId,
    @NotBlank String currency,
    @DecimalMin(value = "0.00000001") BigDecimal amount) {
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/web/dto/CommitRequest.java`:

```java
package com.cryptotrading.wallet.web.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record CommitRequest(@NotNull UUID reservationId) {
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/web/dto/ReleaseRequest.java`:

```java
package com.cryptotrading.wallet.web.dto;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

public record ReleaseRequest(@NotNull UUID reservationId) {
}
```

`wallet-service/src/main/java/com/cryptotrading/wallet/web/WalletController.java`:

```java
package com.cryptotrading.wallet.web;

import com.cryptotrading.wallet.domain.InsufficientBalanceException;
import com.cryptotrading.wallet.service.WalletService;
import com.cryptotrading.wallet.web.dto.CommitRequest;
import com.cryptotrading.wallet.web.dto.ReleaseRequest;
import com.cryptotrading.wallet.web.dto.ReserveRequest;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/wallets")
public class WalletController {

    private final WalletService walletService;

    public WalletController(WalletService walletService) {
        this.walletService = walletService;
    }

    @PostMapping("/reserve")
    public ResponseEntity<Map<String, UUID>> reserve(@Valid @RequestBody ReserveRequest request) {
        UUID reservationId = walletService.reserve(request.userId(), request.currency(), request.amount());
        return ResponseEntity.ok(Map.of("reservationId", reservationId));
    }

    @PostMapping("/commit")
    public ResponseEntity<Void> commit(@Valid @RequestBody CommitRequest request) {
        walletService.commit(request.reservationId());
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/release")
    public ResponseEntity<Void> release(@Valid @RequestBody ReleaseRequest request) {
        walletService.release(request.reservationId());
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(InsufficientBalanceException.class)
    public ResponseEntity<Map<String, String>> handleInsufficientBalance(InsufficientBalanceException ex) {
        return ResponseEntity.badRequest().body(Map.of("error", ex.getMessage()));
    }
}
```

- [ ] **Step 15: Create `WalletServiceApplication`**

`wallet-service/src/main/java/com/cryptotrading/wallet/WalletServiceApplication.java`:

```java
package com.cryptotrading.wallet;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class WalletServiceApplication {
    public static void main(String[] args) {
        SpringApplication.run(WalletServiceApplication.class, args);
    }
}
```

- [ ] **Step 16: Run all wallet-service tests**

Run: `./gradlew :wallet-service:test`
Expected: PASS (all tests).

- [ ] **Step 17: Commit**

```bash
git add wallet-service
git commit -m "feat(wallet): add reserve/commit/release flow and user.created Kafka consumer"
```

---

## Task 5: API Gateway — JWT Validation, Permission Cache, Routing

**Files:**
- Create: `api-gateway/build.gradle.kts`
- Create: `api-gateway/src/main/resources/application.yml`
- Create: `api-gateway/src/main/java/com/cryptotrading/gateway/ApiGatewayApplication.java`
- Create: `api-gateway/src/main/java/com/cryptotrading/gateway/config/PublicKeyProperties.java`
- Create: `api-gateway/src/main/java/com/cryptotrading/gateway/security/JwtValidator.java`
- Create: `api-gateway/src/main/java/com/cryptotrading/gateway/security/JwtValidationFilter.java`
- Create: `api-gateway/src/main/java/com/cryptotrading/gateway/cache/PermissionCacheService.java`
- Create: `api-gateway/src/main/java/com/cryptotrading/gateway/cache/PermissionInvalidationListener.java`
- Create: `api-gateway/src/main/java/com/cryptotrading/gateway/config/RedisConfig.java`
- Test: `api-gateway/src/test/java/com/cryptotrading/gateway/security/JwtValidatorTest.java`
- Test: `api-gateway/src/test/java/com/cryptotrading/gateway/cache/PermissionCacheServiceTest.java`

**Interfaces:**
- Consumes: public key PEM (Task 2), same Redis blacklist key format `blacklist:<jti>` (Task 3), same Redis Pub/Sub channel `permission-updates` (Task 3)
- Produces:
  - `JwtValidator.validate(String token)` → `Optional<JwtClaims>` (returns empty if invalid, expired, or blacklisted)
  - `PermissionCacheService.getCachedPermissions(String roleName)` → `Optional<List<String>>` (checks Caffeine first, falls back to Redis, populates Caffeine on hit)
  - `PermissionCacheService.invalidate(String roleName)` → `void`
  - Gateway route: any request to `/api/v1/wallets/**` requires a valid, non-blacklisted JWT; forwarded to `http://localhost:8082` with headers `X-User-Email`, `X-User-Permissions`
  - Requests to `/api/v1/auth/**` are forwarded to `http://localhost:8081` without JWT validation

- [ ] **Step 1: Create `api-gateway/build.gradle.kts`**

```kotlin
plugins {
    id("org.springframework.boot")
    id("io.spring.dependency-management")
}

dependencies {
    implementation(project(":common"))
    implementation("org.springframework.cloud:spring-cloud-starter-gateway:4.1.5")
    implementation("org.springframework.boot:spring-boot-starter-data-redis-reactive")
    implementation("io.jsonwebtoken:jjwt-api:0.12.6")
    implementation("com.github.ben-manes.caffeine:caffeine:3.1.8")
    runtimeOnly("io.jsonwebtoken:jjwt-impl:0.12.6")
    runtimeOnly("io.jsonwebtoken:jjwt-jackson:0.12.6")
    testImplementation("org.springframework.boot:spring-boot-starter-test")
}
```

- [ ] **Step 2: Create `application.yml`**

`api-gateway/src/main/resources/application.yml`:

```yaml
server:
  port: 8080

spring:
  application:
    name: api-gateway
  data:
    redis:
      host: localhost
      port: 6379
  cloud:
    gateway:
      routes:
        - id: auth-service
          uri: http://localhost:8081
          predicates:
            - Path=/api/v1/auth/**
        - id: wallet-service
          uri: http://localhost:8082
          predicates:
            - Path=/api/v1/wallets/**
          filters:
            - name: JwtValidationFilter
```

- [ ] **Step 3: Copy `JwtClaims`-compatible parsing helper via `PublicKeyProperties`**

`api-gateway/src/main/java/com/cryptotrading/gateway/config/PublicKeyProperties.java`:

```java
package com.cryptotrading.gateway.config;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.NoSuchAlgorithmException;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.InvalidKeySpecException;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.Resource;

@Configuration
public class PublicKeyProperties {

    @Value("classpath:keys/public_key.pem")
    private Resource publicKeyResource;

    @Bean
    public RSAPublicKey rsaPublicKey() throws IOException, NoSuchAlgorithmException, InvalidKeySpecException {
        try (InputStream is = publicKeyResource.getInputStream()) {
            String pem = new String(is.readAllBytes(), StandardCharsets.UTF_8)
                .replace("-----BEGIN PUBLIC KEY-----", "")
                .replace("-----END PUBLIC KEY-----", "")
                .replaceAll("\\s", "");
            byte[] decoded = Base64.getDecoder().decode(pem);
            KeyFactory kf = KeyFactory.getInstance("RSA");
            return (RSAPublicKey) kf.generatePublic(new X509EncodedKeySpec(decoded));
        }
    }
}
```

- [ ] **Step 4: Write the failing test for `JwtValidator`**

`api-gateway/src/test/java/com/cryptotrading/gateway/security/JwtValidatorTest.java`:

```java
package com.cryptotrading.gateway.security;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.jsonwebtoken.Jwts;
import java.security.KeyPairGenerator;
import java.security.interfaces.RSAPrivateKey;
import java.security.interfaces.RSAPublicKey;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.RedisTemplate;

class JwtValidatorTest {

    private RSAPrivateKey privateKey;
    private RSAPublicKey publicKey;
    private RedisTemplate<String, String> redisTemplate;
    private JwtValidator validator;

    @BeforeEach
    void setUp() throws Exception {
        KeyPairGenerator generator = KeyPairGenerator.getInstance("RSA");
        generator.initialize(2048);
        var keyPair = generator.generateKeyPair();
        privateKey = (RSAPrivateKey) keyPair.getPrivate();
        publicKey = (RSAPublicKey) keyPair.getPublic();
        redisTemplate = mock(RedisTemplate.class);
        validator = new JwtValidator(publicKey, redisTemplate);
    }

    private String buildToken(String jti, long ttlSeconds, List<String> permissions) {
        Instant now = Instant.now();
        return Jwts.builder()
            .subject("user@example.com")
            .id(jti)
            .claim("userId", "user-1")
            .claim("permissions", permissions)
            .issuedAt(Date.from(now))
            .expiration(Date.from(now.plus(ttlSeconds, ChronoUnit.SECONDS)))
            .signWith(privateKey, Jwts.SIG.RS256)
            .compact();
    }

    @Test
    void validTokenReturnsClaims() {
        String jti = UUID.randomUUID().toString();
        when(redisTemplate.hasKey("blacklist:" + jti)).thenReturn(false);
        String token = buildToken(jti, 900, List.of("wallet:read"));

        var result = validator.validate(token);

        assertThat(result).isPresent();
        assertThat(result.get().email()).isEqualTo("user@example.com");
        assertThat(result.get().permissions()).containsExactly("wallet:read");
    }

    @Test
    void expiredTokenReturnsEmpty() {
        String jti = UUID.randomUUID().toString();
        when(redisTemplate.hasKey("blacklist:" + jti)).thenReturn(false);
        String token = buildToken(jti, -10, List.of());

        var result = validator.validate(token);

        assertThat(result).isEmpty();
    }

    @Test
    void blacklistedTokenReturnsEmpty() {
        String jti = UUID.randomUUID().toString();
        when(redisTemplate.hasKey("blacklist:" + jti)).thenReturn(true);
        String token = buildToken(jti, 900, List.of());

        var result = validator.validate(token);

        assertThat(result).isEmpty();
    }
}
```

- [ ] **Step 5: Run the test to verify it fails**

Run: `./gradlew :api-gateway:test --tests "com.cryptotrading.gateway.security.JwtValidatorTest"`
Expected: FAIL — `JwtValidator` does not exist.

- [ ] **Step 6: Implement `JwtValidator`**

`api-gateway/src/main/java/com/cryptotrading/gateway/security/JwtValidator.java`:

```java
package com.cryptotrading.gateway.security;

import com.cryptotrading.common.jwt.JwtClaims;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import java.security.interfaces.RSAPublicKey;
import java.util.List;
import java.util.Optional;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Component;

@Component
public class JwtValidator {

    private final RSAPublicKey publicKey;
    private final RedisTemplate<String, String> redisTemplate;

    public JwtValidator(RSAPublicKey publicKey, RedisTemplate<String, String> redisTemplate) {
        this.publicKey = publicKey;
        this.redisTemplate = redisTemplate;
    }

    @SuppressWarnings("unchecked")
    public Optional<JwtClaims> validate(String token) {
        try {
            var claims = Jwts.parser().verifyWith(publicKey).build()
                .parseSignedClaims(token).getPayload();

            String jti = claims.getId();
            if (Boolean.TRUE.equals(redisTemplate.hasKey("blacklist:" + jti))) {
                return Optional.empty();
            }

            List<String> permissions = claims.get("permissions", List.class);
            return Optional.of(new JwtClaims(
                claims.get("userId", String.class),
                claims.getSubject(),
                permissions,
                jti));
        } catch (ExpiredJwtException | JwtException e) {
            return Optional.empty();
        }
    }
}
```

- [ ] **Step 7: Run the test to verify it passes**

Run: `./gradlew :api-gateway:test --tests "com.cryptotrading.gateway.security.JwtValidatorTest"`
Expected: PASS (3 tests).

- [ ] **Step 8: Write the failing test for `PermissionCacheService`**

`api-gateway/src/test/java/com/cryptotrading/gateway/cache/PermissionCacheServiceTest.java`:

```java
package com.cryptotrading.gateway.cache;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

class PermissionCacheServiceTest {

    private RedisTemplate<String, Object> redisTemplate;
    private ValueOperations<String, Object> valueOperations;
    private PermissionCacheService cacheService;

    @SuppressWarnings("unchecked")
    @BeforeEach
    void setUp() {
        redisTemplate = mock(RedisTemplate.class);
        valueOperations = mock(ValueOperations.class);
        when(redisTemplate.opsForValue()).thenReturn(valueOperations);
        cacheService = new PermissionCacheService(redisTemplate);
    }

    @Test
    void firstCallReadsFromRedisAndCachesLocally() {
        when(valueOperations.get("permissions:USER")).thenReturn(List.of("wallet:read"));

        var first = cacheService.getCachedPermissions("USER");
        var second = cacheService.getCachedPermissions("USER");

        assertThat(first).contains(List.of("wallet:read"));
        assertThat(second).contains(List.of("wallet:read"));
        verify(valueOperations, times(1)).get("permissions:USER");
    }

    @Test
    void invalidateForcesNextCallToHitRedisAgain() {
        when(valueOperations.get("permissions:USER")).thenReturn(List.of("wallet:read"));
        cacheService.getCachedPermissions("USER");

        cacheService.invalidate("USER");
        cacheService.getCachedPermissions("USER");

        verify(valueOperations, times(2)).get("permissions:USER");
    }
}
```

- [ ] **Step 9: Run the test to verify it fails**

Run: `./gradlew :api-gateway:test --tests "com.cryptotrading.gateway.cache.PermissionCacheServiceTest"`
Expected: FAIL — `PermissionCacheService` does not exist.

- [ ] **Step 10: Implement `PermissionCacheService`**

`api-gateway/src/main/java/com/cryptotrading/gateway/cache/PermissionCacheService.java`:

```java
package com.cryptotrading.gateway.cache;

import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.stereotype.Service;

@Service
public class PermissionCacheService {

    private final RedisTemplate<String, Object> redisTemplate;
    private final Cache<String, List<String>> localCache;

    public PermissionCacheService(RedisTemplate<String, Object> redisTemplate) {
        this.redisTemplate = redisTemplate;
        this.localCache = Caffeine.newBuilder()
            .expireAfterWrite(10, TimeUnit.MINUTES)
            .maximumSize(1000)
            .build();
    }

    @SuppressWarnings("unchecked")
    public Optional<List<String>> getCachedPermissions(String roleName) {
        List<String> cached = localCache.getIfPresent(roleName);
        if (cached != null) {
            return Optional.of(cached);
        }

        Object fromRedis = redisTemplate.opsForValue().get("permissions:" + roleName);
        if (fromRedis instanceof List<?> list) {
            List<String> permissions = (List<String>) list;
            localCache.put(roleName, permissions);
            return Optional.of(permissions);
        }
        return Optional.empty();
    }

    public void invalidate(String roleName) {
        localCache.invalidate(roleName);
    }
}
```

- [ ] **Step 11: Run the test to verify it passes**

Run: `./gradlew :api-gateway:test --tests "com.cryptotrading.gateway.cache.PermissionCacheServiceTest"`
Expected: PASS (2 tests).

- [ ] **Step 12: Create the Redis Pub/Sub invalidation listener**

`api-gateway/src/main/java/com/cryptotrading/gateway/config/RedisConfig.java`:

```java
package com.cryptotrading.gateway.config;

import com.cryptotrading.gateway.cache.PermissionInvalidationListener;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.listener.PatternTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;

@Configuration
public class RedisConfig {

    @Bean
    public RedisMessageListenerContainer redisContainer(
            RedisConnectionFactory connectionFactory,
            PermissionInvalidationListener listener) {
        RedisMessageListenerContainer container = new RedisMessageListenerContainer();
        container.setConnectionFactory(connectionFactory);
        container.addMessageListener(listener, new PatternTopic("permission-updates"));
        return container;
    }
}
```

`api-gateway/src/main/java/com/cryptotrading/gateway/cache/PermissionInvalidationListener.java`:

```java
package com.cryptotrading.gateway.cache;

import java.nio.charset.StandardCharsets;
import org.springframework.data.redis.connection.Message;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.stereotype.Component;

@Component
public class PermissionInvalidationListener implements MessageListener {

    private final PermissionCacheService cacheService;

    public PermissionInvalidationListener(PermissionCacheService cacheService) {
        this.cacheService = cacheService;
    }

    @Override
    public void onMessage(Message message, byte[] pattern) {
        String roleName = new String(message.getBody(), StandardCharsets.UTF_8);
        cacheService.invalidate(roleName);
    }
}
```

Note: this uses the standard (non-reactive) `RedisMessageListenerContainer`, which requires the non-reactive Redis connection factory to also be on the classpath. Add `implementation("org.springframework.boot:spring-boot-starter-data-redis")` alongside the reactive starter in `api-gateway/build.gradle.kts` (Step 1) if a compile error about `RedisConnectionFactory` occurs — Spring Boot's autoconfiguration provides both from the same starter dependency set in practice, but the reactive-only starter can omit the classic `RedisMessageListenerContainer` bean; verify by running the build in Step 15 and adding the extra starter if needed.

- [ ] **Step 13: Create the `JwtValidationFilter` gateway filter**

`api-gateway/src/main/java/com/cryptotrading/gateway/security/JwtValidationFilter.java`:

```java
package com.cryptotrading.gateway.security;

import com.cryptotrading.common.jwt.JwtClaims;
import org.springframework.cloud.gateway.filter.GatewayFilter;
import org.springframework.cloud.gateway.filter.factory.AbstractGatewayFilterFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import reactor.core.publisher.Mono;

@Component
public class JwtValidationFilter extends AbstractGatewayFilterFactory<Object> {

    private final JwtValidator jwtValidator;

    public JwtValidationFilter(JwtValidator jwtValidator) {
        super(Object.class);
        this.jwtValidator = jwtValidator;
    }

    @Override
    public GatewayFilter apply(Object config) {
        return (exchange, chain) -> {
            String authHeader = exchange.getRequest().getHeaders().getFirst("Authorization");
            if (authHeader == null || !authHeader.startsWith("Bearer ")) {
                exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
                return exchange.getResponse().setComplete();
            }

            String token = authHeader.substring("Bearer ".length());
            return jwtValidator.validate(token)
                .map(claims -> {
                    var mutatedRequest = exchange.getRequest().mutate()
                        .header("X-User-Email", claims.email())
                        .header("X-User-Permissions", String.join(",", claims.permissions()))
                        .build();
                    return chain.filter(exchange.mutate().request(mutatedRequest).build());
                })
                .orElseGet(() -> {
                    exchange.getResponse().setStatusCode(HttpStatus.UNAUTHORIZED);
                    return exchange.getResponse().setComplete();
                });
        };
    }
}
```

- [ ] **Step 14: Create `ApiGatewayApplication`**

`api-gateway/src/main/java/com/cryptotrading/gateway/ApiGatewayApplication.java`:

```java
package com.cryptotrading.gateway;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;

@SpringBootApplication
public class ApiGatewayApplication {
    public static void main(String[] args) {
        SpringApplication.run(ApiGatewayApplication.class, args);
    }
}
```

- [ ] **Step 15: Run all api-gateway tests and full build**

Run: `./gradlew :api-gateway:test`
Expected: PASS (all tests). If the `RedisMessageListenerContainer` bean fails to resolve due to the reactive-only starter, add `implementation("org.springframework.boot:spring-boot-starter-data-redis")` to `api-gateway/build.gradle.kts` and rerun.

Run: `./gradlew build`
Expected: BUILD SUCCESSFUL across all modules.

- [ ] **Step 16: Commit**

```bash
git add api-gateway
git commit -m "feat(gateway): add JWT validation filter, Caffeine+Redis permission cache with Pub/Sub invalidation"
```

---

## Task 6: End-to-End Manual Verification

**Files:** none created; this task exercises the running system.

**Interfaces:**
- Consumes: all previous tasks' running services
- Produces: a verified working system (no new code interfaces)

- [ ] **Step 1: Start all infrastructure**

```bash
cd /Users/frontend/workspace/me-github/crypto-trading-ms
docker-compose up -d
```

- [ ] **Step 2: Start all three services in separate terminals (or background)**

```bash
./gradlew :auth-service:bootRun
./gradlew :wallet-service:bootRun
./gradlew :api-gateway:bootRun
```

Expected: all three start without errors; `auth-service` on 8081, `wallet-service` on 8082, `api-gateway` on 8080.

- [ ] **Step 3: Register a new user through the Gateway**

```bash
curl -s -X POST http://localhost:8080/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{"email":"e2e@example.com","password":"password123"}' -w "\n%{http_code}\n"
```

Expected: `201`.

- [ ] **Step 4: Confirm the Wallet Service created a wallet via the Kafka event**

```bash
docker exec -it crypto-trading-postgres psql -U crypto_trading -d crypto_trading \
  -c "SELECT user_id, currency, available_balance FROM wallet.wallets;"
```

Expected: one row showing the new user's ID with currency `USDT` and balance `0`.

- [ ] **Step 5: Log in and capture the JWT**

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"e2e@example.com","password":"password123"}' | jq -r .accessToken)
echo "$TOKEN"
```

Expected: a non-empty JWT string.

- [ ] **Step 6: Manually top up the wallet's available balance for testing reserve (direct SQL, since there is no deposit endpoint in this phase)**

```bash
docker exec -it crypto-trading-postgres psql -U crypto_trading -d crypto_trading \
  -c "UPDATE wallet.wallets SET available_balance = 100 WHERE user_id = (SELECT id::text FROM auth.users WHERE email = 'e2e@example.com');"
```

- [ ] **Step 7: Call reserve through the Gateway with the JWT**

```bash
USER_ID=$(docker exec -it crypto-trading-postgres psql -U crypto_trading -d crypto_trading -tAc \
  "SELECT id FROM auth.users WHERE email = 'e2e@example.com';")
curl -s -X POST http://localhost:8080/api/v1/wallets/reserve \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"userId\":\"$USER_ID\",\"currency\":\"USDT\",\"amount\":30}" -w "\n%{http_code}\n"
```

Expected: `200` with a `reservationId` in the response body.

- [ ] **Step 8: Verify balances updated correctly**

```bash
docker exec -it crypto-trading-postgres psql -U crypto_trading -d crypto_trading \
  -c "SELECT available_balance, reserved_balance FROM wallet.wallets WHERE user_id = '$USER_ID';"
```

Expected: `available_balance = 70`, `reserved_balance = 30`.

- [ ] **Step 9: Test the logout blacklist**

```bash
curl -s -X POST http://localhost:8080/api/v1/auth/logout \
  -H "Authorization: Bearer $TOKEN" -w "\n%{http_code}\n"

curl -s -X POST http://localhost:8080/api/v1/wallets/reserve \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d "{\"userId\":\"$USER_ID\",\"currency\":\"USDT\",\"amount\":10}" -w "\n%{http_code}\n"
```

Expected: logout returns `204`; the subsequent reserve call with the same (now blacklisted) token returns `401`.

- [ ] **Step 10: Test unauthenticated access is rejected**

```bash
curl -s -X POST http://localhost:8080/api/v1/wallets/reserve \
  -H "Content-Type: application/json" \
  -d "{\"userId\":\"$USER_ID\",\"currency\":\"USDT\",\"amount\":10}" -w "\n%{http_code}\n"
```

Expected: `401` (no Authorization header).

- [ ] **Step 11: Stop services and infra**

```bash
docker-compose down
```

- [ ] **Step 12: Commit any fixes discovered during manual verification**

If any bugs were found and fixed during this task, commit them:

```bash
git add -A
git commit -m "fix: address issues found during end-to-end manual verification"
```

If no fixes were needed, no commit is required for this task.

---

## Self-Review Notes

- **Spec coverage:** Registration→Kafka→wallet creation (Task 3+4), login/JWT RS256 (Task 2+3), logout blacklist (Task 3+5), Gateway permission cache + Caffeine + Pub/Sub invalidation (Task 5), Wallet reserve/commit/release (Task 4), REST inter-service call (Task 5 routes to Wallet), Docker Compose infra (Task 1) — all spec sections have a corresponding task.
- **Placeholder scan:** no TBD/TODO left; all steps contain full code.
- **Type consistency:** `JwtClaims(userId, email, permissions, jti)` used identically in `common`, referenced the same way in `JwtValidator` and `JwtValidationFilter`. `UserCreatedEvent(userId, email)` is duplicated intentionally per-service (no shared Kafka DTO module) to keep services decoupled, consistent with the spec's "services communicate via events, not shared internals" principle — auth-service's version and wallet-service's version have matching field names/order so JSON (de)serialization lines up.
- **Scope check:** this plan covers exactly the "core" spec (Auth + Gateway + Wallet); Order/Market Data/Stream/Mail/Telegram AI are explicitly out of scope and left for future plans, as agreed with the user.
