<!-- nav: Backend Billing Manager -->

# Backend Billing Manager

NestJS backend application for subscription billing, invoicing, payments, provisioning, and background processing.

## Purpose

The billing manager is the authoritative service for Decabill. It exposes HTTP and WebSocket interfaces, persists data in PostgreSQL, enqueues work on Valkey-backed BullMQ queues, integrates with Stripe, and optionally provisions cloud infrastructure when service plans require it.

The app module in `apps/decabill/backend-billing-manager` bootstraps shared queue role logic, runs migrations when acting as API, and imports the domain **`BillingManagerModule`** from `@forepath/decabill/backend`.

## Features

This application provides:

- **HTTP REST API** Subscriptions, invoices, catalog, customer profile, admin billing, public offerings
- **WebSocket gateway** Dashboard server status on namespace **`socket/billing`**; project board on namespace **`socket/projects`** (shared HTTP `PORT`)
- **Background jobs** Billing cycles, expiration, reminders, overdue handling, backorder retry, SSH stack updates
- **Stripe integration** Checkout sessions and signed webhooks
- **Invoice PDFs** ZUGFeRD-style generation and filesystem storage
- **Multi-tenancy** Tenant allowlist and row-level isolation
- **Authentication** API key, OIDC, SAML 2.0, or built-in users (JWT)
- **Dynamic plugins** Optional payment processors and billing UI metadata
- **Email** Invoice and reminder delivery via SMTP
- **Rate limiting and CORS** Production-safe HTTP defaults

## Architecture

Built with:

- **NestJS** Modules, controllers, guards, and gateways
- **TypeORM** Entities and migrations (app migrations plus identity migrations)
- **BullMQ** Queue name **`billing`** with coordinator and unit jobs
- **Socket.IO** Shared with HTTP `PORT` (namespaces under `/socket/`)
- **PostgreSQL** Primary datastore
- **Valkey** BullMQ connection

Domain logic, OpenAPI source, and AsyncAPI source live in `libs/domains/decabill/backend/feature-billing-manager`.

## Ports and Network Surfaces

| Variable                       | Default           | Description                                           |
| ------------------------------ | ----------------- | ----------------------------------------------------- |
| `PORT`                         | **3200**          | HTTP + Socket.IO (`/api/`, `/socket/`, `/socket.io/`) |
| `WEBSOCKET_NAMESPACE`          | `socket/billing`  | Dashboard status namespace                            |
| `PROJECTS_WEBSOCKET_NAMESPACE` | `socket/projects` | Project board namespace                               |
| `HOST`                         | `0.0.0.0`         | Bind address                                          |

Health and monitoring endpoints are provided through shared backend utilities where enabled.

## Queue Roles

The same container image runs different responsibilities based on `QUEUE_ROLE`:

### `api`

- Serves HTTP REST and WebSocket
- Runs TypeORM migrations on startup
- May expose Bull Board at `QUEUE_BULL_BOARD_PATH` (default `/admin/queues`)
- Does not process BullMQ unit jobs or register repeatable coordinators

### `worker`

- Consumes BullMQ jobs from all queues (see [Background Jobs](../deployment/background-jobs.md#queues))
- Processes unit jobs enqueued by coordinators (billing, expiration, invoices, reminders, backorder retry, subscription item update, admin bill-now)
- Runs a number of parallel jobs per queue (`QUEUE_WORKER_CONCURRENCY_<QUEUE>`)

### `scheduler`

- On startup, registers repeatable **coordinator** jobs (subscription billing, expiration, invoice overdue, open-position invoice, renewal reminder, subscription item update, backorder retry)
- Does not serve HTTP or execute unit work directly

### `all`

- Combines API, scheduler, and worker for local development
- May expose Bull Board when enabled

Docker Compose runs three containers (`backend-billing-manager`, `backend-billing-manager-worker`, `backend-billing-manager-scheduler`) sharing **`decabill-billing-api`**.

See **[Background Jobs](../deployment/background-jobs.md)** for job names and intervals.

## Docker Image

**Image**: `ghcr.io/forepath/decabill-billing-api:latest`

**Dockerfile**: `apps/decabill/backend-billing-manager/Dockerfile.api`

Build locally:

```bash
nx run decabill-backend-billing-manager:api-container-image
```

Start the full stack:

```bash
cd apps/decabill/backend-billing-manager
docker compose up -d
```

Compose services: `postgres`, `valkey`, `backend-billing-manager`, `backend-billing-manager-worker`, `backend-billing-manager-scheduler`, `mailhog`.

Volumes include `billing_file_data` mounted at `/data` (with `customer/`, `supplier/`, and `export/datev/` layout) and optional `./provider-plugins` for dynamic providers.

## Authentication

Configure one method via `AUTHENTICATION_METHOD`:

| Method    | Key variables                                                             | Console pairing                                                                       |
| --------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `api-key` | `STATIC_API_KEY`                                                          | Automation; no dashboard WebSocket user stream                                        |
| `oidc`    | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `JWT_SECRET`       | OIDC login in console (Authorization Code + PKCE)                                     |
| `saml`    | `SAML_IDP_SSO_URL`, `SAML_IDP_CERT`, `SAML_SP_ACS_URL`, `JWT_SECRET`      | SAML 2.0 login in console (session JWT after assertion exchange)                      |
| `users`   | `JWT_SECRET`, `DISABLE_SIGNUP`, `DISABLE_FORCE_LOGIN_2FA`, `PRODUCT_NAME` | Built-in register and login; `PRODUCT_NAME` sets the TOTP issuer (default `Forepath`) |

Optional `STATIC_API_KEY_TENANT_ID` binds API key auth to one tenant.

See **[Authentication](../features/authentication.md)**.

## Major API Areas

Full paths and schemas are in **[API Reference](../api-reference/README.md)** and `/spec/billing-manager/openapi.yaml`.

| Area              | Example paths                          | Notes                                           |
| ----------------- | -------------------------------------- | ----------------------------------------------- |
| Public offerings  | `GET /public/service-plan-offerings`   | Unauthenticated marketing data                  |
| Public withdrawal | `GET/POST /public/withdrawal/*`        | Statutory withdrawal without login              |
| Catalog           | `/service-types`, `/service-plans`     | Admin CRUD                                      |
| Subscriptions     | `/subscriptions`, `/backorders`        | Order, cancel, resume                           |
| Invoices          | `/invoices`, open positions            | PDF download, void, pay                         |
| Customer          | `/customer-profile`                    | Required before ordering                        |
| Admin billing     | `/admin/billing/*`                     | Manual invoices, profiles, statistics, bill-now |
| Projects          | `/projects`, `/admin/billing/projects` | Customer read; admin CRUD and bill-time         |
| Payments          | `/invoices/{id}/pay`, Stripe webhook   | Checkout redirect                               |
| Availability      | `/availability/check`                  | Provider capacity                               |

Send `X-Tenant` on every request when using multi-tenancy.

## WebSocket Gateways

Both gateways share HTTP **`PORT`** (default **3200**) as separate Socket.IO namespaces.

### Dashboard status (`billing`)

AsyncAPI documents the **`billing`** namespace:

- Client: `subscribeDashboardStatus`, `unsubscribeDashboardStatus`
- Server: `dashboardStatusUpdate`, `error`

Requires the same user JWT (users / SAML) or OIDC access token as interactive REST calls. Connect to `http://<host>:3200/socket/billing` with authorization in the handshake.

See **[Real-time Status](../features/real-time-status.md)**.

### Project board (`projects`)

AsyncAPI documents the **`socket/projects`** namespace (env: `PROJECTS_WEBSOCKET_NAMESPACE`):

- Client: `setProject` with `{ projectId }`
- Server: `setProjectSuccess`, board mutation events (`ticketUpsert`, `milestoneUpsert`, `timeEntryUpsert`, `projectSummaryChanged`, …), `error`

Clients join room `project:{projectId}` after access validation. API key auth is rejected.

See **[Project Board](../features/project-board.md)**.

Spec: `/spec/billing-manager/asyncapi.yaml`

## Stripe and Provisioning

- **Stripe** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, checkout return URLs, `BILLING_DEFAULT_PAYMENT_PROCESSOR`
- **Cloud providers** `HETZNER_API_TOKEN`, `DIGITALOCEAN_API_TOKEN`, `VULTR_API_KEY`, `LINODE_API_TOKEN`, `AWS_PROVISIONING_*`, `AZURE_PROVISIONING_*`, `DATAFOREST_*`
- **DNS** Pluggable DNS providers (built-in Cloudflare: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; more via `DYNAMIC_DNS_PROVIDERS`, default `BILLING_DEFAULT_DNS_PROVIDER`). DNS zones are managed in the console; legacy `CLOUDFLARE_ZONE_ID` / `DNS_BASE_DOMAIN` still work without a hostname zone. See **[DNS](../features/dns-manager.md)**

See **[Payment Processing](../features/payment-processing.md)** and **[Server Provisioning](../features/server-provisioning.md)**.

## Development Commands

```bash
# Run locally (set QUEUE_ROLE=all in .env)
nx serve decabill-backend-billing-manager

# Build
nx build decabill-backend-billing-manager

# Tests
nx test decabill-backend-billing-manager

# Generate TypeScript client from OpenAPI
nx run decabill-backend-billing-manager:openapi-client-js
```

Published client package: `@forepath/decabill-billing-manager-client` (generated from the same OpenAPI spec).

## Bull Board (Local)

When enabled on an API or `all` process:

- URL: `http://localhost:3200/admin/queues`
- Credentials: `QUEUE_BULL_BOARD_USERNAME` (default `admin`) and your `QUEUE_BULL_BOARD_PASSWORD`

Disable in production unless tightly access-controlled.

## Related documentation

- **[Frontend Billing Console](./frontend-billing-console.md)** UI routes and SSR
- **[Architecture Components](../architecture/components.md)** Infrastructure dependencies
- **[Data Flow](../architecture/data-flow.md)** Sequence diagrams
- **[Environment Configuration](../deployment/environment-configuration.md)** Complete env list
- **[Billing Administration](../features/billing-administration.md)** Admin features
- **[API Reference](../api-reference/README.md)** OpenAPI and AsyncAPI

## License

This application is licensed under the **GNU Affero General Public License v3.0 (AGPL-3.0)**.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

This program is free software: you can redistribute it and/or modify it under the terms of the GNU Affero General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the [GNU Affero General Public License](https://www.gnu.org/licenses/agpl-3.0.html) for more details.

**Note**: This component is sublicensed under AGPL-3.0, while other Decabill components (such as the billing console) may use different licenses. Modifications and derivative works of this backend must remain under AGPL-3.0 and must be made available to users, including when accessed over a network.

---

_Canonical OpenAPI source: `libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml`_
