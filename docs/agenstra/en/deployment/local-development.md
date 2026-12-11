<!-- nav: Local Development -->

# Local Development

Setting up Agenstra for local development and testing.

## Prerequisites

Before you begin, ensure you have:

- **Node.js** 26.13.1 or higher
- **PostgreSQL** database (running locally or in Docker)
- **Docker** and **Docker Compose** (for agent containers)
- **OIDC or SAML identity provider** (optional, can use API key or users authentication; [platform authentication](../../../../apps/shared/platform-authentication/README.md) runs Keycloak locally)
- **Git** repository (optional, for agent workspace)

For CPU, memory, and disk baselines by role, see **[System Requirements](./system-requirements.md)**. For install capacity and verification checklists, see **[Operator Runbook](./operator-runbook.md)**.

## Installation

### Clone Repository

```bash
git clone https://github.com/forepath/one.git
cd one
```

### Install Dependencies

```bash
npm install
```

## Database Setup

### Using Docker (Recommended)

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

### Using Local PostgreSQL

1. Install PostgreSQL
2. Create databases:
   ```sql
   CREATE DATABASE agent_controller;
   CREATE DATABASE agent_manager;
   ```

## Configuration

### Backend Agent Controller

Create `.env` file in `apps/agenstra/backend-agent-controller`:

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

Create `.env` file in `apps/agenstra/backend-agent-manager`:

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

Create `.env` file in `apps/agenstra/frontend-agent-console`:

```bash
API_URL=http://localhost:3100
WEBSOCKET_URL=http://localhost:3100/socket/clients
```

Authentication is configured through the runtime config (`authentication.config`), for example `{ "type": "oidc", "issuer": "http://localhost:8380/realms/platform", "clientId": "agent-console" }` or `{ "type": "saml" }`.

## Running Applications

### Start Backend Services

```bash
# Terminal 1: Agent Controller
cd apps/agenstra/backend-agent-controller
nx serve agenstra-backend-agent-controller

# Terminal 2: Agent Manager
cd apps/agenstra/backend-agent-manager
nx serve agenstra-backend-agent-manager
```

### Start Frontend

```bash
# Terminal 3: Frontend
cd apps/agenstra/frontend-agent-console
nx serve agenstra-frontend-agent-console
```

## Development Workflow

### Making Changes

1. Make code changes
2. Applications auto-reload (hot reload)
3. Test changes in browser
4. Run tests: `nx test <project-name>`

### Running Tests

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

### Building

```bash
# Build all projects
nx run-many -t build

# Build specific project
nx build agenstra-backend-agent-controller
nx build agenstra-backend-agent-manager
nx build agenstra-frontend-agent-console
```

## Docker for Agent Containers

The agent-manager requires Docker for managing agent containers. Ensure Docker is running:

```bash
# Check Docker status
docker ps

# Start Docker (if not running)

# macOS: Open Docker Desktop

# Linux: sudo systemctl start docker
```

## Troubleshooting

### Database Connection Issues

- Verify PostgreSQL is running: `docker ps` or `pg_isready`
- Check database credentials in `.env` files
- Ensure databases exist

### Port Conflicts

- Change ports in `.env` files if conflicts occur
- Check what's using ports: `lsof -i :3100` (macOS/Linux)

### Docker Issues

- Ensure Docker daemon is running
- Check Docker socket permissions: `ls -l /var/run/docker.sock`
- Verify Docker-in-Docker setup for agent-manager

## Related documentation

- **[Docker Deployment](./docker-deployment.md)** Containerized deployment
- **[Production Checklist](./production-checklist.md)** Production deployment
- **[Environment Configuration](./environment-configuration.md)** Environment variables

---

_For production deployment, see the [Production Checklist](./production-checklist.md)._
