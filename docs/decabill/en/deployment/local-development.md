<!-- nav: Local Development -->

# Local Development

Setting up Decabill for local development and testing.

## Prerequisites

Before you begin, ensure you have:

- **Node.js** 26.13.1 or higher
- **PostgreSQL** (running locally or in Docker)
- **Valkey** or **Redis** (running locally or in Docker; billing compose uses host port **6380** by default)
- **Git** (optional, for repository checkout)
- **OIDC / SAML IdP** (optional; [platform authentication](../../../../apps/shared/platform-authentication/README.md) runs Keycloak locally; API key or users authentication work for local dev)

For CPU, memory, and disk baselines by component, see **[System Requirements](./system-requirements.md)**. For install capacity and verification checklists, see **[Operator Runbook](./operator-runbook.md)**.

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

## Database and Valkey Setup

### Using Docker (Recommended)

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

### Using the Billing Manager Compose Stack

The billing manager `docker-compose.yaml` starts Postgres, Valkey (published on **6380**), Mailhog, API, worker, and scheduler together. Copy the example env file and adjust:

```bash
cd apps/decabill/backend-billing-manager
cp .start-containers.env.example .start-containers.env
docker compose --env-file .start-containers.env up -d
```

## Configuration

### Backend Billing Manager

Create a `.env` file in `apps/decabill/backend-billing-manager` (or use `.start-containers.env.example` as a template):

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
QUEUE_BULL_BOARD_PASSWORD=choose-a-password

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

See **[Environment Configuration](./environment-configuration.md)** for the full variable list.

### Frontend Billing Console

The billing console reads API URLs from build-time environment and optional runtime `CONFIG`. For local `nx serve`, configure in `apps/decabill/frontend-billing-console` or see **[Getting Started](../getting-started.md)**.

Typical local values:

```bash
API_URL=http://localhost:3200
WEBSOCKET_URL=http://localhost:3200/socket/billing
```

Express server variables (when running the SSR server locally):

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

## Running Applications

### Start Backend

```bash
# Terminal 1: Billing manager (QUEUE_ROLE=all for local jobs)
cd apps/decabill/backend-billing-manager
nx serve decabill-backend-billing-manager
```

### Start Frontends

```bash
# Terminal 2: Billing console
cd apps/decabill/frontend-billing-console
nx serve decabill-frontend-billing-console

# Terminal 3: Docs (optional)
cd apps/decabill/frontend-docs
nx serve decabill-frontend-docs
```

## Development Workflow

### Making Changes

1. Make code changes
2. Applications auto-reload (hot reload where configured)
3. Test in the browser
4. Run tests: `nx test <project-name>`

### Running Tests

```bash
# Billing manager
nx test decabill-backend-billing-manager

# Billing console
nx test decabill-frontend-billing-console

# Run with coverage
nx test decabill-backend-billing-manager --coverage
```

### Building

```bash
nx build decabill-backend-billing-manager
nx build decabill-frontend-billing-console
nx build decabill-frontend-docs
```

## Bull Board (Local)

When `QUEUE_ROLE=all` or `api` with `QUEUE_BULL_BOARD_ENABLED=true`:

- URL: `http://localhost:3200/admin/queues`
- Credentials: `QUEUE_BULL_BOARD_USERNAME` (default `admin`) and your `QUEUE_BULL_BOARD_PASSWORD`

See **[Background Jobs](./background-jobs.md)**.

## Troubleshooting

### Database Connection Issues

- Verify PostgreSQL is running: `docker ps` or `pg_isready`
- Check credentials in `.env`
- Ensure migrations ran (API container with `QUEUE_ROLE=api` or `all`)

### Valkey Connection Issues

- Confirm Valkey is reachable on the configured host and port (**6380** on host when using compose defaults)
- Check `VALKEY_HOST` and `VALKEY_PORT`

### Port Conflicts

- Billing API: **3200** (REST + Socket.IO), console: **4202**, docs: **4201**, Valkey host port: **6380**. Change ports in `.env` if needed: `lsof -i :3200`

## Related documentation

- **[Docker Deployment](./docker-deployment.md)** Containerized deployment
- **[Production Checklist](./production-checklist.md)** Production deployment
- **[Environment Configuration](./environment-configuration.md)** Environment variables
- **[Common Issues](../troubleshooting/common-issues.md)** Problem solving

---

_For production deployment, see the [Production Checklist](./production-checklist.md)._
