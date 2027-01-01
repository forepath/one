<!-- nav: Applications -->

# Applications Documentation

This section provides detailed documentation for each application in the Decabill product.

## Overview

Decabill consists of three primary applications and a desktop client:

1. **Frontend Billing Console** Angular SSR customer and admin UI
2. **Backend Billing Manager** NestJS API, WebSocket gateway, background jobs, and integrations
3. **Frontend Landing Page** Angular SSR marketing and pricing site at [decabill.com](https://decabill.com)
4. **Decabill Desktop** Electron shell around the billing console (`native-billing-console`)

All applications live under `apps/decabill/` and delegate feature logic to domain libraries in `libs/domains/decabill/`.

## Licensing

| Application                                                  | License              | Notes                                                                                    |
| ------------------------------------------------------------ | -------------------- | ---------------------------------------------------------------------------------------- |
| [Backend Billing Manager](./backend-billing-manager.md)      | **AGPL-3.0**         | Open Source tier; network use triggers source-sharing obligations                        |
| [Frontend Billing Console](./frontend-billing-console.md)    | **BUSL-1.1**         | Startup tier and above with Additional Use Grant; converts to AGPL after the Change Date |
| [Decabill Desktop](./native-billing-console.md)              | **BUSL-1.1**         | Electron client with Additional Use Grant; see the LICENSE file in the app directory     |
| [Node agent](../features/node-agent.md)                      | **BUSL-1.1**         | Runs on customer servers; Additional Use Grant                                           |
| Frontend Landing Page (`apps/decabill/frontend-landingpage`) | **Source-available** | Viewing only; see the LICENSE file in the landing page app directory                     |

---

## Applications

### [Frontend Billing Console](./frontend-billing-console.md)

Web application for subscription self-service, invoicing, payments, and billing administration.

**Key features**:

- Localized Angular UI with Express SSR in production
- Dashboard with live server status (WebSocket) and power actions
- Customer routes for plans, invoices, and profile
- Admin routes for service catalog, manual billing, and customer profiles
- Identity integration (login, register, user management)

**Default port**: **4202**

**Docker image**: `ghcr.io/forepath/decabill-billing-console-server:latest`

### [Decabill Desktop](./native-billing-console.md)

Electron shell around the billing console (`native-billing-console`), released for Windows and Linux (macOS once the Apple signing secrets are configured).

**Key features**:

- Same console and runtime configuration (`CONFIG` URL) as the web billing console, served by a bundled local SSR server
- Signed builds (Authenticode, GPG-signed deb / rpm repositories) once the release signing secrets are configured
- In-app updates on stable / beta channels, verified against the signed release manifest, never downgrading

### [Backend Billing Manager](./backend-billing-manager.md)

Backend service for all billing business logic, persistence, and async processing.

**Key features**:

- HTTP REST API (OpenAPI)
- Socket.IO dashboard status gateway (AsyncAPI)
- PostgreSQL with automatic migrations on API startup
- BullMQ schedulers and workers (split roles in compose)
- Stripe checkout and webhooks
- Cloud provisioning and backorder retry

**Default ports**: HTTP / Socket.IO **3200**

**Docker image**: `ghcr.io/forepath/decabill-billing-api:latest`

## Application Relationships

```mermaid
graph TB
    FE[Frontend Billing Console]
    BM[Backend Billing Manager]
    PG[(PostgreSQL)]
    RD[(Valkey)]

    FE -->|HTTP /api| BM
    FE -->|WS /billing| BM
    BM --> PG
    BM --> RD
```

The console never talks to Stripe or cloud providers directly. All privileged operations flow through the billing manager.

## Communication Patterns

| Channel         | Direction           | Purpose                                     |
| --------------- | ------------------- | ------------------------------------------- |
| HTTP REST       | Console to Manager  | CRUD, checkout initiation, admin operations |
| WebSocket       | Console to Manager  | Dashboard server status stream              |
| BullMQ          | Internal to Manager | Schedulers, workers, repeatable jobs        |
| Stripe webhooks | Stripe to Manager   | Payment completion events                   |
| Provider APIs   | Manager to cloud    | Availability, provisioning, DNS             |

## Build and Run Commands

From the repository root:

```bash
# Backend
nx serve decabill-backend-billing-manager
nx build decabill-backend-billing-manager
nx run decabill-backend-billing-manager:api-container-image

# Frontend
nx serve decabill-frontend-billing-console
nx build decabill-frontend-billing-console
nx run decabill-frontend-billing-console:container-image
```

Docker Compose entry points:

- `apps/decabill/backend-billing-manager/docker-compose.yaml`
- `apps/decabill/frontend-billing-console/docker-compose.yaml`

## Related documentation

- **[Getting Started](../getting-started.md)** First-time setup
- **[Architecture Overview](../architecture/system-overview.md)** System design
- **[Deployment Guide](../deployment/README.md)** Local and container deployment
- **[Features Documentation](../features/README.md)** Product capabilities
- **[API Reference](../api-reference/README.md)** Specifications

---

_For library-level implementation details, see the README files under `libs/domains/decabill/`._
