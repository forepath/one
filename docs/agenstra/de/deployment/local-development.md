<!-- nav: Lokale Entwicklung -->

# Lokale Entwicklung

So richten Sie Agenstra für die lokale Entwicklung und zum Testen ein.

## Voraussetzungen

Bevor Sie beginnen, benötigen Sie:

- **Node.js** 26.13.1 oder höher
- **PostgreSQL**-Datenbank (lokal oder in Docker)
- **Docker** und **Docker Compose** (für die Agent-Container)
- **OIDC- oder SAML-Identity-Provider** (optional; alternativ können Sie die Authentifizierung per API-Schlüssel oder Benutzerkonten nutzen; die [Plattform-Authentifizierung](../../../../apps/shared/platform-authentication/README.md) betreibt Keycloak lokal)
- **Git**-Repository (optional, für den Agent-Workspace)

Richtwerte für CPU, Arbeitsspeicher und Festplatte je Rolle finden Sie unter **[Systemanforderungen](./system-requirements.md)**. Checklisten zur Installationskapazität und zur Überprüfung finden Sie im **[Betriebshandbuch](./operator-runbook.md)**.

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

## Datenbank einrichten

### Mit Docker (empfohlen)

```bash
# Start PostgreSQL
docker run -d \
  --name postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=agenstra \
  -p 5432:5432 \
  postgres:15
```

### Mit lokalem PostgreSQL

1. Installieren Sie PostgreSQL.
2. Legen Sie die Datenbanken an:
   ```sql
   CREATE DATABASE agent_controller;
   CREATE DATABASE agent_manager;
   ```

## Konfiguration

### Backend Agent Controller

Legen Sie in `apps/agenstra/backend-agent-controller` eine `.env`-Datei an:

```bash
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_DATABASE=agent_controller

# Authentication (choose one)
STATIC_API_KEY=dev-api-key-123

# OR OIDC

# AUTHENTICATION_METHOD=oidc

# OIDC_ISSUER=http://localhost:8380/realms/platform

# OIDC_CLIENT_ID=agent-controller

# OIDC_CLIENT_SECRET=your-client-secret

# JWT_SECRET=your-jwt-secret-key

# Optional: OIDC_TOKEN_VALIDATION=ONLINE (default) or OFFLINE

# OR SAML: AUTHENTICATION_METHOD=saml plus SAML_* (see Authentication docs)

# Ports
PORT=3100
WEBSOCKET_NAMESPACE=socket/clients
TICKETS_WEBSOCKET_NAMESPACE=socket/tickets
KNOWLEDGE_WEBSOCKET_NAMESPACE=socket/pages
STATUS_WEBSOCKET_NAMESPACE=socket/status

# CORS (for development)
CORS_ORIGIN=*

# Rate Limiting (disabled for development)
RATE_LIMIT_ENABLED=false
```

### Backend Agent Manager

Legen Sie in `apps/agenstra/backend-agent-manager` eine `.env`-Datei an:

```bash
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_DATABASE=agent_manager

# Authentication
STATIC_API_KEY=dev-api-key-123

# Ports
PORT=3000
WEBSOCKET_NAMESPACE=socket/agents

# CORS
CORS_ORIGIN=*

# Rate Limiting (disabled for development)
RATE_LIMIT_ENABLED=false

# Git Repository (optional)
GIT_REPOSITORY_URL=https://github.com/user/repo.git
GIT_USERNAME=your-username
GIT_TOKEN=your-git-token

# OpenCode Agent (optional image overrides)
# OPENCODE_AGENT_DOCKER_IMAGE=ghcr.io/forepath/agenstra-manager-worker:latest
```

### Frontend Agent Console

Legen Sie in `apps/agenstra/frontend-agent-console` eine `.env`-Datei an:

```bash
API_URL=http://localhost:3100
WEBSOCKET_URL=http://localhost:3100/socket/clients
```

Die Authentifizierung konfigurieren Sie über die Runtime-Konfiguration (`authentication.config`), z. B. `{ "type": "oidc", "issuer": "http://localhost:8380/realms/platform", "clientId": "agent-console" }` oder `{ "type": "saml" }`.

## Anwendungen starten

### Backend-Dienste starten

```bash
# Terminal 1: Agent Controller
cd apps/agenstra/backend-agent-controller
nx serve agenstra-backend-agent-controller

# Terminal 2: Agent Manager
cd apps/agenstra/backend-agent-manager
nx serve agenstra-backend-agent-manager
```

### Frontend starten

```bash
# Terminal 3: Frontend
cd apps/agenstra/frontend-agent-console
nx serve agenstra-frontend-agent-console
```

## Entwicklungsablauf

### Änderungen vornehmen

1. Ändern Sie den Code.
2. Die Anwendungen laden automatisch neu (Hot Reload).
3. Testen Sie die Änderungen im Browser.
4. Führen Sie die Tests aus: `nx test <project-name>`

### Tests ausführen

```bash
# Run all tests
nx run-many -t test

# Run tests for specific project
nx test backend-agent-controller
nx test backend-agent-manager
nx test frontend-agent-console

# Run tests with coverage
nx test backend-agent-controller --coverage
```

### Build erstellen

```bash
# Build all projects
nx run-many -t build

# Build specific project
nx build agenstra-backend-agent-controller
nx build agenstra-backend-agent-manager
nx build agenstra-frontend-agent-console
```

## Docker für Agent-Container

Der Agent Manager benötigt Docker, um die Agent-Container zu verwalten. Stellen Sie sicher, dass Docker läuft:

```bash
# Check Docker status
docker ps

# Start Docker (if not running)

# macOS: Open Docker Desktop

# Linux: sudo systemctl start docker
```

## Fehlerbehebung

### Probleme mit der Datenbankverbindung

- Prüfen Sie, ob PostgreSQL läuft: `docker ps` oder `pg_isready`
- Prüfen Sie die Datenbank-Zugangsdaten in den `.env`-Dateien.
- Stellen Sie sicher, dass die Datenbanken existieren.

### Portkonflikte

- Ändern Sie bei Konflikten die Ports in den `.env`-Dateien.
- Prüfen Sie, welcher Prozess einen Port belegt: `lsof -i :3100` (macOS/Linux)

### Probleme mit Docker

- Stellen Sie sicher, dass der Docker-Daemon läuft.
- Prüfen Sie die Berechtigungen des Docker-Sockets: `ls -l /var/run/docker.sock`
- Prüfen Sie das Docker-in-Docker-Setup für den Agent Manager.

## Weiterführende Dokumentation

- **[Docker-Bereitstellung](./docker-deployment.md)** Bereitstellung in Containern
- **[Produktions-Checkliste](./production-checklist.md)** Bereitstellung in Produktion
- **[Umgebungskonfiguration](./environment-configuration.md)** Umgebungsvariablen

---

_Informationen zur Bereitstellung in Produktion finden Sie in der [Produktions-Checkliste](./production-checklist.md)._
