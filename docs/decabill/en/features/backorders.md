<!-- nav: Backorders -->

# Backorders

Queue subscription requests when cloud provider capacity is unavailable and retry automatically or on demand.

## Overview

When a user orders a plan with provisioning and capacity is unavailable (or provisioning fails with backorder enabled), Decabill creates a **backorder** record. A background processor and manual retry API attempt fulfillment when capacity returns.

Requested configuration is stored as an encrypted snapshot at rest (AES-256-GCM).

## Backorder Statuses

| Status       | Description                                                                     |
| ------------ | ------------------------------------------------------------------------------- |
| `pending`    | Waiting for retry                                                               |
| `retrying`   | Last attempt failed or customer retry queued; will retry                        |
| `fulfilling` | Claimed by a retry that is creating the subscription and provisioning right now |
| `fulfilled`  | Successfully provisioned                                                        |
| `canceled`   | User or operator canceled                                                       |

## Creating Backorders

### At Subscription Order

Pass `autoBackorder: true` on `POST /subscriptions`:

- If availability check fails, a backorder is created instead of failing silently
- If provisioning throws after subscription item creation, a backorder captures the failure with `providerErrors`

Without `autoBackorder`, unavailable capacity returns an error to the client.

### At checkout

The [cart checkout](./cart-and-checkout.md) has no backorder option: plans with a service type always become a backorder when capacity or the stock of their articles is missing (and the articles allow backorders); article orders become `backordered` when every short article allows backorders. The checkout result reports these components as `backordered`.

### Stock of plan articles

Plans that ship articles are also checked for stock (on hand minus reserved minus requested must stay at or above each article's minimum stock). With `autoBackorder` on a plan with a service type, and every short article allowing backorders, the order becomes a backorder; the retry checks the stock again and fulfils the backorder once the articles are available (with the customer's default delivery address). Plans without a service type and plans with confirmation handling are rejected with 409 instead. Plans without a service type provision nothing: `autoBackorder` is ignored for them (the order goes through; the console order form hides the option).

### Article orders

Shop article orders keep their own backorder state (`backordered` on the order, no row in `billing_backorders`): the `article-order-backorder` job (`ARTICLE_ORDER_BACKORDER_INTERVAL_MS`, default 5 minutes) places them again oldest first once every line is in stock. The console lists both kinds on **Orders → Backorders**. See [Shop and orders](./shop-and-orders.md#article-orders).

### Snapshot Contents

Each backorder stores:

- `userId`, `serviceTypeId`, `planId`
- `requestedConfigSnapshot` (encrypted)
- `providerErrors` and optional `failureReason`
- `preferredAlternatives` when suggested by availability service
- `retryAfter` for scheduled backoff

## Retry Processing

A scheduled job processes pending and retrying backorders:

```mermaid
sequenceDiagram
    participant Job as Backorder Retry Job
    participant BO as BackorderService
    participant Avail as AvailabilityService
    participant Prov as ProvisioningService
    participant DB as PostgreSQL

    Job->>DB: SELECT pending/retrying backorders
    loop Each backorder
        Job->>BO: retry(backorderId)
        BO->>Avail: checkAvailability
        alt Available
            BO->>DB: CREATE subscription + item
            BO->>Prov: provision
            BO->>DB: UPDATE backorder fulfilled
        else Not available
            BO->>DB: UPDATE status retrying
        end
    end
```

Fulfillment follows the same hostname reservation, provisioning, and DNS A record steps as immediate orders. See [Server Provisioning](./server-provisioning.md).

**Atomic claim.** Every retry first claims the backorder in one conditional update (`pending` / `retrying` → `fulfilling`). Only one caller wins; a concurrent retry (job unit, customer retry, admin retry) skips it, so a backorder never creates two subscriptions or servers. A failed attempt (exception) releases the claim back to its previous status; an unavailable configuration sets `retrying`, a successful one `fulfilled`. A backorder whose plan was deactivated stays open (`retrying`, failure reason "This plan is no longer available for ordering") until an admin fulfils or cancels it. A process crash during fulfilment leaves the backorder in `fulfilling`; check it and the subscription it may have created before resetting it manually.

## User API

| Method | Path                      | Purpose                |
| ------ | ------------------------- | ---------------------- |
| GET    | `/backorders`             | List user's backorders |
| POST   | `/backorders/{id}/retry`  | Manual retry           |
| POST   | `/backorders/{id}/cancel` | Cancel backorder       |

**Customer retry** (`POST /backorders/{id}/retry` on an own backorder) runs the order checks of a new order first (dunning order block `403`, any suspended service of the customer `403`, plan no longer active `400`), marks the backorder `retrying` and queues the backorder retry job (`backorder-retry.unit`, job id `backorder-retry.<tenant>.<backorderId>`, shared with the scheduler so a backorder is queued once). The response is the backorder in `retrying`; the job fulfils it in the background. A backorder that is being fulfilled answers `409`, other statuses `400`.

**Admin / manager retry** (any backorder) fulfils inline as before, also for deactivated plans, and goes through the same atomic claim.

## Admin API

| Method | Path                                       | Scope                                 | Purpose                                                                                                  |
| ------ | ------------------------------------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/billing/backorders`                | `subscriptions:admin`, `orders:admin` | Open backorders of all customers, oldest first (`kind`, `status`, `userId`, `search`, `limit`, `offset`) |
| GET    | `/admin/billing/backorders/summary`        | `subscriptions:admin`, `orders:admin` | Counts: plan backorders waiting / retrying / failed, backordered article orders                          |
| POST   | `/admin/billing/article-orders/{id}/retry` | `orders:admin`                        | Check the stock of a backordered article order now (instead of waiting for the job)                      |

The list combines plan backorders (`pending`, `retrying`, `fulfilling`, `failed`) and backordered article orders (`backordered`). Plan backorders are retried and cancelled with `POST /backorders/{id}/retry|cancel` (any backorder for administrators; failed backorders can be cancelled, not retried), article backorders are declined with `POST /admin/billing/article-orders/{id}/decline`.

## Customer Geography on Retry

When the original plan allowed customer location selection, the encrypted snapshot preserves geography overrides. Retry merges the snapshot with current plan defaults before provisioning.

## Operating System on Retry

The snapshot keeps the customer's `osImage` when the plan allowed OS selection at order time. Retry applies the plan's **current** rules: `osImage` is stripped when the plan no longer allows customer selection, and the image is resolved again (provider catalog ∩ allowed images ∩ compatibility of the provisioning option). Backorders carry no addons, so addon compatibility does not restrict the image here. When no image fits any more, the retry fails with 400 like an order. See [Customer operating system selection](./customer-os-image-selection.md).

## Webhooks

`backorder.created`, `backorder.fulfilled` (adds the new `subscriptionId`) and `backorder.canceled` carry `backorderId`, `userId`, `serviceTypeId`, `planId` and `status`; the customer is the client. The requested configuration, provider errors and failure reasons are never included. See [Webhooks](./webhooks.md).

## UI

The billing console lists backorders on **Orders → Backorders** (plan backorders and backordered article orders) with status, plan or articles, and retry or cancel actions where permitted.

Administrators and managers see every customer's open backorders on **Administration → Sales → Backorders**: a summary bar (plan backorders waiting, retrying, failed, article backorders), search and filters (kind, status), and per row _Retry now_ and _Cancel backorder_ (plan) or _Retry now_ and _Decline order_ (article order), also as a bulk retry. The action center's failed-backorders item links there.

## Related documentation

- **[Subscriptions](./subscriptions.md)** Order flow and `autoBackorder`
- **[Service Types and Plans](./service-types-and-plans.md)** Availability endpoints
- **[Server Provisioning](./server-provisioning.md)** Provisioning on fulfillment
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Backorder schemas

---

_Backorders prevent lost orders during provider capacity shortages and automate fulfillment when resources become available._
