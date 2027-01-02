<!-- nav: API Reference -->

# API Reference

Complete API specifications for the Decabill billing manager. Specifications are published as OpenAPI 3.1.0 (HTTP REST) and AsyncAPI 3.0.0 (WebSocket gateways).

## Billing Manager HTTP API

The billing manager exposes all billing, subscription, invoice, catalog, and admin operations over HTTP on port **3200** with global prefix **`/api`**.

### OpenAPI Specification

**Specification file**: [openapi.yaml](/spec/billing-manager/openapi.yaml)

- **View in Swagger Editor**: [Open in Swagger Editor](https://editor.swagger.io/?url=https://docs.decabill.com/spec/billing-manager/openapi.yaml)
- **Download**: [openapi.yaml](/spec/billing-manager/openapi.yaml)

Canonical source in the monorepo: `libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml`. Areas and contributors add their own `src/spec/` files, which the build merges.

The HTTP API includes:

- **Public offerings** Unauthenticated plan listings for marketing pages
- **Service catalog** Service types, service plans, and scripts (admin)
- **Subscriptions and backorders** Order, cancel, resume, retry, and availability
- **Customer profile** Self-service billing metadata
- **Invoices and open positions** Issue, preview, download, void, pay, and billing-day accumulation
- **Admin billing** Manual invoices, customer profiles, statistics, audit logs, bill-now
- **Projects** Customer project reads, admin CRUD, board tickets/milestones/time entries, bill-time
- **Authentication and users** Login, register, and user management when `AUTHENTICATION_METHOD=users`
- **Stripe webhook** Signed payment event handling
- **Configuration** `GET /config` for operator-visible settings

### Authentication

Unless documented as public, operations require authentication:

- **Bearer JWT** when using built-in users
- **Bearer OIDC access token** when using `oidc` (SAML sign-in yields an app session JWT used like users mode)
- **Bearer or ApiKey static key** when using `AUTHENTICATION_METHOD=api-key`

Send **`X-Tenant`** on every request for multi-tenant deployments. Invalid tenant ids return **400**.

See **[Authentication](../features/authentication.md)**.

### Protection against overwriting

Entries that you can edit contain a `version`. Documents, document templates and building blocks call it `entryVersion`, because their `version` is the published one. Send it back in the header **`X-Entry-Version`** when you change or delete the entry. If somebody else has changed it meanwhile, nothing is saved and the answer is **409** with the code `ENTRY_CHANGED` and the current entry. Without the header, nothing is compared, so existing integrations keep working. The routes that support the header name it in the OpenAPI specification.

The code `ENTRY_BUSY` means that another change to the same entry takes unusually long. Try again shortly.

### Admin manual invoices and customer profiles

Admin CRUD for manual invoices and customer billing profiles is documented in the OpenAPI **`/admin/billing/*`** paths.

Product-oriented guide: **[Billing Administration](../features/billing-administration.md)**

### Shop and orders

Customer shop catalog (`/shop/articles`, `/shop/plan-articles/{planId}`, `catalog:read`), article orders (`/article-orders`, `orders:read` / `orders:write`), delivery addresses (`/customer-profile/delivery-addresses`, `customer_profile:*`), admin article orders (`/admin/billing/article-orders`, `orders:admin`), plan order confirmation (`/admin/billing/subscriptions/{id}/confirm|decline`, `subscriptions:admin`) and article pictures (`/admin/billing/inventory/articles/{articleId}/images`, `inventory:admin`). See [Shop and orders](../features/shop-and-orders.md).

Cart and checkout (`/cart`, `/cart/summary`, `/cart/items[/{id}]`, `/cart/promotion-code`, `/cart/items/{id}/promotion-code`, `cart:read` / `cart:write`; `POST /cart/checkout` also needs `orders:write` for articles and `subscriptions:write` for plans when called with a token). See [Cart and checkout](../features/cart-and-checkout.md).

Shipments (`/shipments`, `orders:read`; admin `/admin/billing/shipments`, `inventory:admin`): open shipments collect accepted withdrawal requests of one customer and destination, shipping records carrier and tracking number and notifies the customer. See [Shipments](../features/shipments.md).

Admin backorders (`/admin/billing/backorders`, `subscriptions:admin` + `orders:admin`; article retry `POST /admin/billing/article-orders/{id}/retry`, `orders:admin`): open plan backorders and backordered article orders of all customers. See [Backorders](../features/backorders.md#admin-api).

Provider prices (`GET /service-plan-prices/{planId}`, `GET /service-plan-prices/changes?planId=`, scope `catalog:admin`, admins and managers): stored prices per provider, region and server type and a dry run of the next recalculation. See [Automatic price recalculation](../features/automatic-price-recalculation.md#review-prices). Server types and OS images take an optional `region` (`GET /service-types/providers/{providerId}/server-types`, `/os-images`), needed for Vultr, Akamai (Linode), AWS, Azure and dataforest.

### Projects REST API

Project endpoints are tagged **`Projects`**, **`Project Board`**, and **`Admin Billing`** in OpenAPI:

| Audience | Example paths                                                            | Notes                             |
| -------- | ------------------------------------------------------------------------ | --------------------------------- |
| Customer | `GET /projects`, `GET /projects/{projectId}/summary`                     | Assigned projects only; read-only |
| Board    | `GET/POST /projects/{projectId}/tickets`, `/milestones`, `/time-entries` | Admin write; customer comments    |
| Admin    | `GET/POST/DELETE /admin/billing/projects`, `POST .../bill-time`          | CRUD and time billing             |

#### Time entries

| Method | Path                                               | `operationId`            | Auth                                                |
| ------ | -------------------------------------------------- | ------------------------ | --------------------------------------------------- |
| GET    | `/projects/{projectId}/time-entries`               | `listProjectTimeEntries` | `time_entries:read` (assigned customers and admins) |
| POST   | `/projects/{projectId}/time-entries`               | `createProjectTimeEntry` | `time_entries:admin`                                |
| POST   | `/projects/{projectId}/time-entries/{timeEntryId}` | `updateProjectTimeEntry` | `time_entries:admin`; billed entries immutable      |
| DELETE | `/projects/{projectId}/time-entries/{timeEntryId}` | `deleteProjectTimeEntry` | `time_entries:admin`; billed entries immutable      |

List supports query params `limit`, `offset`, and optional `ticketId`.

#### Contract hygiene (deferred gaps, P0.1)

Implemented in Nest but intentionally **not** expanded in OpenAPI yet (internal or non-partner):

| Method | Path                                                          | Reason                   |
| ------ | ------------------------------------------------------------- | ------------------------ |
| GET    | `/service-plans/{id}/order-provisioning-options`              | Internal provisioning UX |
| POST   | `/admin/billing/customer-profiles/{id}/vat-id/revalidate`     | Admin ops tooling        |
| POST   | `/admin/billing/customer-profiles/{id}/vat-id/mark-validated` | Admin ops tooling        |

OpenAPI also documents composite surfaces without controllers in `feature-billing-manager` (auth/users from identity when bundled; admin webhook CRUD; otel metrics). Those ops are left published; do not delete without a deprecation note. Cosmetic Nest `:id` vs OpenAPI `{projectId}`/`{ticketId}` param names are deferred.

Product guides: **[Projects](../features/projects.md)** and **[Project Board](../features/project-board.md)**

### Breaking change: Cloud-Init configs renamed to Scripts

- `/cloud-init-configs` and `/cloud-init-configs/{id}` are now `/scripts` and `/scripts/{id}` (the old routes are removed).
- `/service-plans/{id}/cloud-init-configs/{configId}/order-fields` is now `/service-plans/{id}/scripts/{scriptId}/order-fields`.
- Order, cart and plan configs use `scriptId` / `scriptIds` instead of `cloudInitConfigId` / `cloudInitConfigIds`; add-ons use `implementationType: script` instead of `cloud_init_script`; service tabs use `source: script` instead of `cloud-init`; item details return `scriptDelivery` instead of `cloudInitDelivery`.
- The public payload route is `/public/scripts/payloads/{payloadId}`; `/public/cloud-init/payloads/{payloadId}` stays as a deprecated alias for servers that are still booting with an older stub.

## Billing Manager WebSocket Gateways

The billing manager runs Socket.IO on the shared HTTP port **3200** (default) with two namespaces (`/socket/billing`, `/socket/projects`). Engine.IO path `/socket.io/`; REST `/api/`.

Static API key authentication is **not** sufficient for dashboard or project board streams. Connections require an end-user JWT (users / SAML) or OIDC identity, matching REST billing rules.

### AsyncAPI Specification

**Specification file**: [asyncapi.yaml](/spec/billing-manager/asyncapi.yaml)

- **View in AsyncAPI Studio**: [Open in AsyncAPI Studio](https://studio.asyncapi.com/?url=https://docs.decabill.com/spec/billing-manager/asyncapi.yaml)
- **Download**: [asyncapi.yaml](/spec/billing-manager/asyncapi.yaml)

Canonical source in the monorepo: `libs/domains/decabill/backend/feature-billing-manager/spec/asyncapi.yaml`. Areas and contributors add their own `src/spec/` files, which the build merges.

### Dashboard status (`billing`)

| Direction        | Event                        | Description                                                        |
| ---------------- | ---------------------------- | ------------------------------------------------------------------ |
| Client to server | `subscribeDashboardStatus`   | Start polling provisioned server status for the authenticated user |
| Client to server | `unsubscribeDashboardStatus` | Stop polling for this socket                                       |
| Server to client | `dashboardStatusUpdate`      | Periodic status payload (same shape as REST server-info)           |
| Server to client | `error`                      | Application errors scoped to the initiating socket                 |

Namespace: **`socket/billing`** (env: `WEBSOCKET_NAMESPACE`).

Pass **`X-Tenant`** in handshake metadata (`auth.tenantId` in browser clients, `extraHeaders` in Node clients).

See **[Real-time Status](../features/real-time-status.md)**.

### Project board namespace (`projects`)

| Direction        | Event                                                                                                                                                                                   | Description                                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| Client to server | `setProject`                                                                                                                                                                            | Join `project:{projectId}` room after access check |
| Server to client | `setProjectSuccess`                                                                                                                                                                     | Confirmation for initiating socket                 |
| Server to client | `ticketUpsert`, `ticketRemoved`, `ticketCommentCreated`, `ticketActivityCreated`, `milestoneUpsert`, `milestoneRemoved`, `timeEntryUpsert`, `timeEntryRemoved`, `projectSummaryChanged` | Room broadcasts after REST mutations               |
| Server to client | `error`                                                                                                                                                                                 | Application errors scoped to the initiating socket |

Namespace: **`socket/projects`** (env: `PROJECTS_WEBSOCKET_NAMESPACE`).

See **[Project Board](../features/project-board.md)**.

### Live notifications namespace (`notifications`)

| Direction        | Event               | Description                                                                                                      |
| ---------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Server to client | `notification`      | One live notification (`type`, `severity`, `params` with ids, names and counts, `defaultMessage`)                |
| Server to client | `notificationState` | A change of the user's stored notifications (`{ action: 'read' \| 'read_all' \| 'removed' \| 'cleared', ids? }`) |

Namespace: **`socket/notifications`** (env: `NOTIFICATIONS_WEBSOCKET_NAMESPACE`). Interactive console sessions only (personal access tokens, app tokens and the static API key are refused); rooms are joined on the server side. Admins and managers switch customer events with `GET` / `PATCH /notification-preferences`. The stored history (30 days, at most 500 per user) is served by `GET /in-app-notifications`, `POST /in-app-notifications/read` and `DELETE /in-app-notifications[/{id}]` (scopes `notifications:read` / `notifications:write`); see [Notifications](../features/notifications.md#stored-history).

### Live updates namespace (`live`)

The console opens one Socket.IO connection per browser tab to **`socket/live`**. When an entry changes, no matter whether by a person, a background job or a webhook, the console gets a notice and loads the entry again through the REST API. The connection never carries contents.

- **Client to server**: `watch` with `{ watches: [{ area, id? }] }` is the complete list of what the open page shows. The answer names the areas that the account may watch.
- **Server to client**: `changed` with `{ changes: [{ area, id?, action }] }`, where `action` is `created`, `updated` or `deleted`. Without an `id`, several entries of the area have changed.
- **Access**: an account only learns about entries that it may read. Access tokens need `websocket:live:read` and the read scope of the area. The session is checked every 30 seconds and right after a change of role or a lock.
- **Without a connection**, open pages load again every 60 seconds.
- **Several API processes** share the notices through the key-value store.

## Using the Specifications

### Swagger Editor

[Swagger Editor](https://editor.swagger.io/) helps you:

- Browse endpoints and schemas interactively
- Validate request and response models
- Export client stubs or documentation

Load the spec via the docs.decabill.com URL above or the local `/spec/billing-manager/openapi.yaml` path served by the docs site build.

### AsyncAPI Studio

[AsyncAPI Studio](https://studio.asyncapi.com/) helps you:

- Visualize dashboard socket message flows
- Inspect payload schemas for `dashboardStatusUpdate`
- Validate the AsyncAPI document

## Generated Client Package

The repository generates a TypeScript Axios client from the OpenAPI spec:

```bash
nx run decabill-backend-billing-manager:openapi-client-js
```

Published npm package (GitHub Packages): **`@forepath/decabill-billing-manager-client`**

Configure `@forepath` scope in `.npmrc` to install from GitHub Packages. Clients are regenerated on release to stay aligned with the spec. Output lands under `dist/clients/billing-manager/js` (gitignored).

## Related documentation

- **[Backend Billing Manager](../applications/backend-billing-manager.md)** Ports, queue roles, and deployment
- **[Frontend Billing Console](../applications/frontend-billing-console.md)** How the UI calls the API
- **[Architecture Data Flow](../architecture/data-flow.md)** HTTP, WebSocket, Stripe, and provisioning sequences
- **[Features Overview](../features/README.md)** Product capability index

---

_For operational deployment variables, see **[Environment Configuration](../deployment/environment-configuration.md)**._
