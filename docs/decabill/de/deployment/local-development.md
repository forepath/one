<!-- nav: Lokale Entwicklung -->

# Lokale Entwicklung

So richten Sie Decabill für die lokale Entwicklung und für Tests ein.

## Voraussetzungen

Bevor Sie beginnen, stellen Sie sicher, dass Folgendes vorhanden ist:

- **Node.js** 26.13.1 oder höher
- **PostgreSQL** (lokal oder in Docker)
- **Valkey** oder **Redis** (lokal oder in Docker; der Billing-Compose-Stack verwendet standardmäßig den Host-Port **6380**)
- **Git** (optional, zum Auschecken des Repositorys)
- **OIDC-/SAML-IdP** (optional; [Plattform-Authentifizierung](../../../../apps/shared/platform-authentication/README.md) startet Keycloak lokal; für die lokale Entwicklung genügt die Authentifizierung per API-Schlüssel oder Benutzerkonten)

CPU-, Arbeitsspeicher- und Festplatten-Richtwerte je Komponente finden Sie unter **[Systemanforderungen](./system-requirements.md)**. Checklisten zu Installationskapazität und Prüfung finden Sie im **[Betriebshandbuch](./operator-runbook.md)**.

## Installation

### Repository klonen

```bash
git clone https://github.com/forepath/one.git
cd one
```

### Abhängigkeiten installieren

```bash
npm install
```

## Datenbank und Valkey einrichten

### Mit Docker (empfohlen)

```bash
# PostgreSQL for billing manager
docker run -d \
  --name decabill-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=postgres \
  -p 5432:5432 \
  postgres:16-alpine

# Valkey (Redis-compatible) for BullMQ (host port 6380 to avoid clashing with other stacks)
docker run -d \
  --name decabill-valkey \
  -p 6380:6379 \
  docker.io/valkey/valkey:9.0.6-alpine
```

### Mit dem Compose-Stack des Billing Managers

Die `docker-compose.yaml` des Billing Managers startet Postgres, Valkey (veröffentlicht auf **6380**), Mailhog, API, Worker und Scheduler gemeinsam. Kopieren Sie die Beispiel-Env-Datei und passen Sie sie an:

```bash
cd apps/decabill/backend-billing-manager
cp .start-containers.env.example .start-containers.env
docker compose --env-file .start-containers.env up -d
```

## Konfiguration

### Backend Billing Manager

Legen Sie eine `.env`-Datei in `apps/decabill/backend-billing-manager` an (oder verwenden Sie `.start-containers.env.example` als Vorlage):

```bash
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_DATABASE=postgres

# Valkey (when not using compose network)
VALKEY_HOST=localhost
VALKEY_PORT=6380
VALKEY_KEY_PREFIX=decabill-billing

# Queue (local all-in-one)
QUEUE_ROLE=all
QUEUE_BULL_BOARD_ENABLED=true
QUEUE_BULL_BOARD_PASSWORD=eigenes-passwort

# Authentication (choose one)
AUTHENTICATION_METHOD=api-key
STATIC_API_KEY=dev-api-key-123

# Optional: bind API key to one tenant (see accepted risk DR-002)

# STATIC_API_KEY_TENANT_ID=default

# Ports
PORT=3200
WEBSOCKET_NAMESPACE=socket/billing
PROJECTS_WEBSOCKET_NAMESPACE=socket/projects

# Multi-tenancy
TENANTS=default
BILLING_FRONTEND_URL=http://localhost:4202

# CORS (for development)
CORS_ORIGIN=*

# Rate limiting (disabled for development)
RATE_LIMIT_ENABLED=false

# Encryption (required for production; set for local if testing encrypted fields)
ENCRYPTION_KEY=

# Stripe (optional for local payment flows)
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_CHECKOUT_SUCCESS_URL=http://localhost:4202/invoices?payment=success
STRIPE_CHECKOUT_CANCEL_URL=http://localhost:4202/invoices?payment=cancel

# Provisioning (optional)
HETZNER_API_TOKEN=
DIGITALOCEAN_API_TOKEN=
VULTR_API_KEY=
LINODE_API_TOKEN=
AWS_PROVISIONING_ACCESS_KEY_ID=
AWS_PROVISIONING_SECRET_ACCESS_KEY=
AZURE_PROVISIONING_TENANT_ID=
AZURE_PROVISIONING_CLIENT_ID=
AZURE_PROVISIONING_CLIENT_SECRET=
AZURE_PROVISIONING_SUBSCRIPTION_ID=
DATAFOREST_API_TOKEN=
DATAFOREST_PROJECT_ID=
```

Die vollständige Liste der Variablen finden Sie unter **[Umgebungskonfiguration](./environment-configuration.md)**.

### Frontend Billing Console

Die Billing Console liest die API-URLs aus der Build-Zeit-Umgebung und optional aus der Laufzeitkonfiguration `CONFIG`. Für ein lokales `nx serve` konfigurieren Sie die Werte in `apps/decabill/frontend-billing-console` oder lesen Sie **[Erste Schritte](../getting-started.md)**.

Typische lokale Werte:

```bash
API_URL=http://localhost:3200
WEBSOCKET_URL=http://localhost:3200/socket/billing
```

Variablen des Express-Servers (wenn Sie den SSR-Server lokal ausführen):

```bash
PORT=4202
CSP_ENFORCE=false
CSP_CONNECT_SRC_EXTRA=http://localhost:3200
```

### Frontend Docs

```bash
PORT=4201
CSP_ENFORCE=false
```

## Anwendungen starten

### Backend starten

```bash
# Terminal 1: Billing manager (QUEUE_ROLE=all for local jobs)
cd apps/decabill/backend-billing-manager
nx serve decabill-backend-billing-manager
```

### Frontends starten

```bash
# Terminal 2: Billing console
cd apps/decabill/frontend-billing-console
nx serve decabill-frontend-billing-console

# Terminal 3: Docs (optional)
cd apps/decabill/frontend-docs
nx serve decabill-frontend-docs
```

## Entwicklungsablauf

### Änderungen vornehmen

1. Ändern Sie den Code.
2. Die Anwendungen laden automatisch neu (Hot Reload, sofern konfiguriert).
3. Testen Sie im Browser.
4. Führen Sie die Tests aus: `nx test <project-name>`

### Tests ausführen

```bash
# Billing manager
nx test decabill-backend-billing-manager

# Billing console
nx test decabill-frontend-billing-console

# Run with coverage
nx test decabill-backend-billing-manager --coverage
```

### Build erstellen

```bash
nx build decabill-backend-billing-manager
nx build decabill-frontend-billing-console
nx build decabill-frontend-docs
```

## Bull Board (lokal)

Bei `QUEUE_ROLE=all` oder `api` mit `QUEUE_BULL_BOARD_ENABLED=true`:

- URL: `http://localhost:3200/admin/queues`
- Zugangsdaten: `QUEUE_BULL_BOARD_USERNAME` (Standard `admin`) und Ihr `QUEUE_BULL_BOARD_PASSWORD`

Siehe **[Hintergrund-Jobs](./background-jobs.md)**.

## Fehlerbehebung

### Probleme mit der Datenbankverbindung

- Prüfen Sie, ob PostgreSQL läuft: `docker ps` oder `pg_isready`
- Prüfen Sie die Zugangsdaten in der `.env`
- Stellen Sie sicher, dass die Migrationen gelaufen sind (API-Container mit `QUEUE_ROLE=api` oder `all`)

### Probleme mit der Valkey-Verbindung

- Prüfen Sie, ob Valkey über den konfigurierten Host und Port erreichbar ist (**6380** auf dem Host bei den Compose-Standardwerten)
- Prüfen Sie `VALKEY_HOST` und `VALKEY_PORT`

### Portkonflikte

- Billing-API: **3200** (REST + Socket.IO), Console: **4202**, Docs: **4201**, Valkey-Host-Port: **6380**. Ändern Sie die Ports bei Bedarf in der `.env`: `lsof -i :3200`

## Weiterführende Dokumentation

- **[Docker-Bereitstellung](./docker-deployment.md)** Bereitstellung in Containern
- **[Produktions-Checkliste](./production-checklist.md)** Bereitstellung in der Produktion
- **[Umgebungskonfiguration](./environment-configuration.md)** Umgebungsvariablen
- **[Häufige Probleme](../troubleshooting/common-issues.md)** Problemlösung

---

_Hinweise zur Bereitstellung in der Produktion finden Sie in der [Produktions-Checkliste](./production-checklist.md)._
