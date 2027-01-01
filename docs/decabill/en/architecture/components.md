<!-- nav: Components -->

# Components

This document describes the major runtime components in Decabill, their responsibilities, dependencies, and default ports.

## Backend Billing Manager

**Location**: `apps/decabill/backend-billing-manager`

**Purpose**: NestJS application hosting the billing HTTP API, dashboard WebSocket gateway, TypeORM persistence, BullMQ integration, Stripe payments, and cloud provisioning.

**Docker image**: `ghcr.io/forepath/decabill-billing-api:latest`

**Library implementation**: `libs/domains/decabill/backend/feature-billing-manager` (imported as `BillingManagerModule` and related providers)

**License**: **AGPL-3.0** (Open Source tier)

### Key responsibilities

- REST controllers for subscriptions, invoices, service catalog, customer profile, admin billing, and public offerings
- Socket.IO **billing** namespace for dashboard server status
- TypeORM entities and migrations (billing tables plus identity migrations bundled at startup)
- BullMQ queues, one per kind of work, with coordinator and unit jobs (see [Background Jobs](../deployment/background-jobs.md#queues))
- Stripe checkout session creation and webhook endpoint processing
- Provider integrations (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) for availability checks and provisioning
- Invoice PDF generation (ZUGFeRD-style HTML template) and filesystem storage
- Optional dynamic payment processor and billing UI metadata plugins

### Dependencies

- PostgreSQL 16 (primary data store)
- Valkey 9 or Redis 7.2+ (BullMQ backing store)
- SMTP or Mailhog (transactional email)
- Stripe API (when payment processing is enabled)
- Cloud provider API tokens (when plans include infrastructure)

### Ports and endpoints

| Surface    | Default           | Notes                                            |
| ---------- | ----------------- | ------------------------------------------------ |
| HTTP API   | **3200**          | Global prefix `/api`                             |
| Socket.IO  | **3200** (shared) | Namespaces `/socket/billing`, `/socket/projects` |
| Bull Board | `/admin/queues`   | Optional on API or `all` role                    |

### Queue roles (same image, different `QUEUE_ROLE`)

- **`api`** Serves HTTP and WebSocket; runs migrations; may expose Bull Board
- **`worker`** Consumes BullMQ unit jobs (billing, expiration, reminders, backorder retry, SSH updates, bill-now units)
- **`scheduler`** Registers repeatable coordinator jobs on startup
- **`all`** Combines all roles for local development

**Documentation**: [Backend Billing Manager Application](../applications/backend-billing-manager.md)

## Frontend Billing Console

**Location**: `apps/decabill/frontend-billing-console`

**Purpose**: Angular application with localized builds and an Express SSR server for production hosting.

**Docker image**: `ghcr.io/forepath/decabill-billing-console-server:latest`

**Feature library**: `libs/domains/decabill/frontend/feature-billing-console`

**Data access**: `libs/domains/decabill/frontend/data-access-billing-console` (NgRx)

**License**: **BUSL-1.1** with Additional Use Grant (Startup tier and above)

### Key responsibilities

- Routed UI for dashboard, subscriptions, invoices, and admin catalog or billing pages
- Identity auth UI from `@forepath/identity/frontend` (login, register, users)
- HTTP client to billing manager REST API with tenant and auth interceptors
- Socket.IO client connecting to `WEBSOCKET_URL` (default `http://localhost:3200/socket/billing`)
- Cookie consent, Bootstrap layout, and ApexCharts where used in admin views

### Dependencies

- Billing manager HTTP and WebSocket endpoints (configured at build or runtime)
- Identity configuration aligned with backend `AUTHENTICATION_METHOD`

### Ports

| Mode                 | Default  | Notes                               |
| -------------------- | -------- | ----------------------------------- |
| `nx serve`           | **4202** | Angular dev server                  |
| Express SSR / Docker | **4202** | Serves `browser/{locale}` bundles   |
| `serve-static`       | **4202** | File server for built SPA (non-SSR) |

**Documentation**: [Frontend Billing Console Application](../applications/frontend-billing-console.md)

## Frontend Landing Page

**Location**: `apps/decabill/frontend-landingpage`

**Purpose**: Angular SSR marketing site for [decabill.com](https://decabill.com) with localized routes for home, pricing, competitor comparisons, and legal pages.

**Feature library**: `libs/domains/decabill/frontend/feature-landingpage`

**License**: **Source-available** (viewing only; see the LICENSE file in the landing page app directory)

### Key responsibilities

- Public marketing pages, pricing tiers, and competitor comparison content
- Localized Angular builds with Express SSR in production
- Cookie consent and Bootstrap layout shared with other ForePath frontends

### Ports

| Mode                 | Default  | Notes                             |
| -------------------- | -------- | --------------------------------- |
| `nx serve`           | **4200** | Angular dev server                |
| Express SSR / Docker | **4200** | Serves `browser/{locale}` bundles |

## PostgreSQL

**Role**: System of record for tenants, users (identity), subscriptions, subscription items, invoices, open positions, backorders, service catalog, customer billing profiles, and audit-oriented admin data.

**Compose service**: `postgres` in `apps/decabill/backend-billing-manager/docker-compose.yaml`

**Notable concerns**:

- Migrations run when `QUEUE_ROLE` is `api` or `all`
- Tenant scoping via `tenant_id` columns on billing entities
- Encrypted columns for provider config snapshots and SSH private keys when `ENCRYPTION_KEY` is set

## Valkey (or Redis)

The bundled Compose stacks run **[Valkey](https://valkey.io)**, the open-source, Redis-compatible in-memory store. Valkey and Redis (7.2+) are interchangeable here. Configure the connection with the `VALKEY_*` variables or the legacy `REDIS_*` names. When both are set, the family matching `CACHE_CLIENT` wins (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`) and the other one is the fallback.

**Role**: BullMQ connection, job metadata, and repeatable coordinator schedules.

**Compose service**: `valkey` with AOF persistence

**Configuration**:

- `VALKEY_HOST`, `VALKEY_PORT`, `VALKEY_PASSWORD`, `VALKEY_DB`
- `VALKEY_KEY_PREFIX` (default `decabill-billing`) isolates keys when sharing a Valkey instance
- Host port **6380** maps to container **6379** in the default compose file to avoid clashing with other stacks

## Stripe

**Role**: Default payment processor for invoice checkout.

**Integration points**:

- `STRIPE_SECRET_KEY` for server-side Checkout Session creation
- `STRIPE_WEBHOOK_SECRET` for signed webhook verification
- `STRIPE_CHECKOUT_SUCCESS_URL` and `STRIPE_CHECKOUT_CANCEL_URL` (overridable per tenant via `TENANT_FRONTEND_URLS`)
- Customer ids stored on billing profiles after first payment

**Alternatives**: Additional processors may load via `DYNAMIC_PAYMENT_PROCESSORS`. See **[Dynamic Provider Plugins](../features/dynamic-provider-plugins.md)**.

## Mailhog (Local Only)

**Role**: Captures outbound SMTP from the billing manager during local compose runs.

**Ports** (default compose): SMTP **1026**, UI **8026**

Replace with production SMTP settings (`SMTP_*`, `EMAIL_FROM`) and optional brand block (`EMAIL_COMPANY_*`, fallback `BILLING_ISSUER_*`) in real deployments. See [Email notifications](../features/email-notifications.md).

## Cloud Providers

Built-in provisioning providers:

- **Hetzner** (`HETZNER_API_TOKEN`)
- **DigitalOcean** (`DIGITALOCEAN_API_TOKEN`)
- **Vultr** (`VULTR_API_KEY`)
- **Akamai (Linode)** (`LINODE_API_TOKEN`)
- **AWS** (`AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY`)
- **Azure** (`AZURE_PROVISIONING_*`)
- **dataforest** (`DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID`)
- **Domain registrars** OpenSRS, Dynadot, ResellerInterface and Cloudflare Registrar (see [Domains](../features/domains.md#registrars))

Used for availability checks, server creation and subscription item server info snapshots. Service host names are created through the DNS provider layer (`DnsProvider` / `DnsProviderFactory`, built-in Cloudflare, more via `DYNAMIC_DNS_PROVIDERS`) in the tenant's hostname zone; see **[DNS](../features/dns-manager.md)**. Provisioned stacks may include Docker Compose bundles deployed via cloud-init. See **[Server Provisioning](../features/server-provisioning.md)**.

## Component Dependencies

```mermaid
graph TB
    subgraph "Frontend"
        APP[frontend-billing-console]
        FEAT[feature-billing-console]
        DATA[data-access-billing-console]
    end

    subgraph "Backend"
        API[backend-billing-manager]
        LIB[feature-billing-manager]
    end

    subgraph "Infrastructure"
        PG[(PostgreSQL)]
        RD[(Valkey)]
        ST[Stripe]
    end

    APP --> FEAT
    APP --> DATA
    FEAT --> DATA
    API --> LIB
    DATA -.->|HTTP + WS| API
    API --> PG
    API --> RD
    API --> ST
```

## External Dependencies

| Dependency                         | Purpose                    |
| ---------------------------------- | -------------------------- |
| [NestJS](https://docs.nestjs.com/) | Backend framework          |
| [Angular](https://angular.dev/)    | Console UI                 |
| [Socket.IO](https://socket.io/)    | Dashboard status transport |
| [BullMQ](https://docs.bullmq.io/)  | Background jobs            |
| [Stripe](https://stripe.com/docs)  | Payments                   |
| [TypeORM](https://typeorm.io/)     | Database access            |

## Related documentation

- **[System Overview](./system-overview.md)** Architecture summary
- **[Data Flow](./data-flow.md)** Request and event flows
- **[Background Jobs](../deployment/background-jobs.md)** Queue job catalog
- **[API Reference](../api-reference/README.md)** HTTP and WebSocket contracts

---

_For deployment topology, see **[Docker Deployment](../deployment/docker-deployment.md)**._
