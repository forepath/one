<!-- nav: Frontend Billing Console -->

# Frontend Billing Console

Angular web application with localized builds and an Express SSR server for customer self-service and billing administration.

## Purpose

The billing console is the primary user interface for Decabill. It connects to the billing manager REST API and dashboard WebSocket gateway. It does not embed business rules for invoicing or provisioning; those remain server-side.

Customers use it to manage subscriptions, pay invoices, and view provisioned server status. Administrators manage service types, service plans, manual invoices, customer billing profiles, and users.

## Features

This application provides:

- **Overview dashboard** Subscription cards, server status, start/stop/restart actions
- **Orders** Browse and order service plans, manage subscription lifecycle
- **Invoices** Two-column customer view (open/overdue and invoice history), detail, download, and Stripe checkout redirect
- **Customer profile** Billing metadata required before ordering
- **Administration** Service types, scripts, service plans, billing KPIs, manual invoices, billing profiles (admin only)
- **Identity UI** Login, registration, password reset, email confirmation, user management
- **Real-time status** Socket.IO subscription on the overview page
- **Projects** Assigned project list, read-only board, and ticket comments
- **Project board WebSocket** Live ticket updates on the `projects` namespace
- **Localization** English and German builds with locale-prefixed SSR paths
- **Runtime configuration** Express `/config` endpoint for deployed environments

## Architecture

Built with:

- **Angular** Components, routing, and i18n
- **NgRx** State, effects, and facades from `@forepath/decabill/frontend/data-access-billing-console`
- **Express** SSR static file server (`src/server.ts`)
- **Bootstrap 5** Layout and components
- **Socket.IO client** Dashboard status namespace
- **Identity bundle** `@forepath/identity/frontend` for auth routes and guards

Feature components live in `@forepath/decabill/frontend/feature-billing-console` and are wired through `billingConsoleRoutes`.

## Routes Overview

All routes render inside `ConsoleFrameComponent` unless noted. Paths below omit the optional locale prefix (`/en`, `/de`) that the Express server injects in SSR mode.

### Default and customer routes

| Path                   | Guard       | Component      | Description                                   |
| ---------------------- | ----------- | -------------- | --------------------------------------------- |
| `/`                    | none        | redirect       | Redirects to `dashboard`                      |
| `/dashboard`           | `authGuard` | Overview       | Tasks, account state, services and modules    |
| `/subscriptions`       | `authGuard` | Subscriptions  | Plans list and ordering                       |
| `/invoices`            | `authGuard` | Invoices       | Open/overdue + history lists, payment, detail |
| `/projects`            | `authGuard` | Projects       | Assigned projects list                        |
| `/projects/:projectId` | `authGuard` | Project detail | Read-only board and KPI summary               |

Stripe return URLs typically land on `/invoices?payment=success` or `?payment=cancel`. The invoices page shows a waiting message until the webhook marks the invoice paid (or a canceled message on cancel).

### Identity routes (from `identityAuthRoutes`)

| Path                                   | Guard                               | Description                                                                   |
| -------------------------------------- | ----------------------------------- | ----------------------------------------------------------------------------- |
| `/login`                               | `loginGuard`                        | Email/password, OIDC or SAML entry                                            |
| `/register`                            | `signupDisabledGuard`, `loginGuard` | Self-service registration                                                     |
| `/request-password-reset`              | `loginGuard`                        | Request reset code                                                            |
| `/request-password-reset-confirmation` | `loginGuard`                        | Confirmation message                                                          |
| `/reset-password`                      | `loginGuard`                        | Submit reset code and new password                                            |
| `/confirm-email`                       | `loginGuard`                        | Email confirmation code                                                       |
| `/withdrawal`                          | `publicWithdrawalAccessGuard`       | Public statutory withdrawal form (authenticated users go to `/subscriptions`) |
| `/users`                               | `authGuard`, `adminGuard`           | Admin user management                                                         |

### Administration routes (`billingAdminGuard` plus `authGuard`)

| Path                                                             | Component                 | Description                                      |
| ---------------------------------------------------------------- | ------------------------- | ------------------------------------------------ |
| `/administration/service-types`                                  | ServiceTypesPage          | Provider and service type catalog                |
| `/administration/scripts`                                        | ScriptsPage               | Script templates                                 |
| `/administration/service-plans`                                  | ServicePlansPage          | Priced plans and ordering highlights             |
| `/administration/billing`                                        | AdminBillingPage          | KPIs, bill-now, open/overdue lists               |
| `/administration/customer-profiles`                              | AdminCustomerProfilesPage | Customer billing profile CRUD                    |
| `/administration/subscriptions`                                  | AdminSubscriptionsPage    | Contracts list, nested services, meters          |
| `/administration/subscriptions/:subscriptionId/services/:itemId` | ServiceDetailPage         | Admin service details (metadata, rename, charts) |
| `/administration/projects`                                       | AdminProjectsPage         | Project CRUD, time billing, board                |

Unknown paths redirect to the shell root (`**` to ``).

## Express SSR Server

Production and Docker deployments run the compiled Express server from `src/server.ts`.

### Responsibilities

- Security headers via `createSecurityHeadersMiddleware()`: enforced CSP with a per-response script nonce injected into `index.html`, `connect-src` limited to the runtime `CONFIG` origins and `CSP_CONNECT_SRC_EXTRA`, `X-Powered-By` disabled, plain-text errors without stack traces
- Runtime config registration via `registerRuntimeConfigEndpoint(app)` (`/config`)
- Locale detection from URL prefix, `Accept-Language`, or `DEFAULT_LOCALE`
- Static serving of per-locale Angular browser bundles
- SPA fallback: non-file routes receive `index.html` for client routing
- Monaco assets under `assets/monaco`: the browser requests the bundled editor (`min/vs`) when the first code editor is displayed, never on page load. ApexCharts likewise loads with the first chart.

### Environment variables (server)

| Variable                | Default                                              | Purpose                                    |
| ----------------------- | ---------------------------------------------------- | ------------------------------------------ |
| `HOST`                  | `127.0.0.1` (image: `0.0.0.0`)                       | Bind address                               |
| `PORT`                  | `4202` in generic server; **4202** in Docker compose | Listen port                                |
| `DEFAULT_LOCALE`        | `en`                                                 | Fallback locale                            |
| `CSP_ENFORCE`           | `true`                                               | `false` sends CSP report-only              |
| `CSP_CONNECT_SRC_EXTRA` | API origin                                           | Allow API and WebSocket in CSP connect-src |

Local `nx serve` uses the Angular dev server on port **4202** without Express unless you build and run `serve-server`.

## Configuration

### Build-time environment

Development builds replace `environment.ts` with `environment.billing-console.ts` in `@forepath/decabill/frontend/util-configuration`:

```typescript
billing: {
  tenantId: 'decabill',
  urls: {
    restApi: 'http://localhost:3200/api',
    frontend: 'http://localhost:4202',
    websocket: 'http://localhost:3200/socket/billing', // or { default, projects }
  },
},
authentication: {
  config: { type: 'users', disableSignup: false },
  marketing: /* brand copy */,
},
```

Production uses `environment.billing-console.production.ts`. Align `authentication.config.type` with backend `AUTHENTICATION_METHOD`. For `mtls` use `config: { type: 'mtls' }` (optional `assertionLifetimeSeconds`, `audience`): the login page then asks for a PEM client certificate file instead of an API key (see [Authentication](../features/authentication.md#mtls-client-certificate-authentication)).

When `billing.urls.websocket.projects` is omitted, the console derives it from the primary websocket URL via `resolveApiWebsocketUrl` (swapping `/socket/billing` for `/socket/projects`).

### Docker image

**Image**: `ghcr.io/forepath/decabill-billing-console-server:latest`

Build locally:

```bash
nx run decabill-frontend-billing-console:container-image
```

Compose file: `apps/decabill/frontend-billing-console/docker-compose.yaml`

## NgRx State Slices

The route providers register facades and reducers for:

- `subscriptions`, `subscriptionServerInfo`, `servicePlans`, `serviceTypes`
- `invoices`, `customerProfile`, `backorders`, `availability`
- `adminBilling`, `adminInvoiceManager`, `adminCustomerProfiles`, `adminProjects`
- `projects`, `projectTickets`, `projectMilestones`, `projectTimeEntries`
- `billingDashboardSocket` (WebSocket lifecycle and status payloads)
- `projectBoardSocket` (projects namespace lifecycle and board events)

Effects call the billing manager HTTP client and socket service; see `billing-console.routes.ts` and the folder `parts` for the full effect list.

## Development Commands

```bash
# Dev server (port 4202)
nx serve decabill-frontend-billing-console

# Production build (localized)
nx build decabill-frontend-billing-console

# SSR server after build
nx run decabill-frontend-billing-console:serve-server

# Unit tests
nx test decabill-frontend-billing-console
```

## Docker Compose

```bash
cd apps/decabill/frontend-billing-console
docker compose up -d
```

Ensure `CSP_CONNECT_SRC_EXTRA` includes the browser-reachable billing manager origin (for example `http://host.docker.internal:3200` on Docker Desktop).

## Related documentation

- **[Backend Billing Manager](./backend-billing-manager.md)** API and WebSocket endpoints
- **[Authentication](../features/authentication.md)** Login methods
- **[Dashboard and Server Control](../features/dashboard-and-server-control.md)** Overview behavior
- **[Real-time Status](../features/real-time-status.md)** WebSocket events
- **[Projects](../features/projects.md)** Assignment, CRUD, and bill-time
- **[Project Board](../features/project-board.md)** Live board and `projects` WebSocket
- **[Getting Started](../getting-started.md)** Local setup
- **[Docker Deployment](../deployment/docker-deployment.md)** Container deployment

---

_For HTTP request schemas, see **[API Reference](../api-reference/README.md)**._

## License

This application is licensed under the **Business Source License 1.1 (BUSL-1.1)** with an Additional Use Grant.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

BUSL permits non-production use and limited production use subject to the Additional Use Grant (typically for organizations below the Total Finances threshold on the [Decabill pricing page](https://decabill.com/pricing)). The license converts to **AGPL-3.0** after the Change Date (three years from release date).

See the LICENSE file in the billing console app directory for the full text, and [Licensing](../README.md#licensing) for the product split. Alternative commercial licensing: [decabill.com](https://decabill.com).
