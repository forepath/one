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

## Customer Geography on Retry

When the original plan allowed customer location selection, the encrypted snapshot preserves geography overrides. Retry merges the snapshot with current plan defaults before provisioning.

## Webhooks

`backorder.created`, `backorder.fulfilled` (adds the new `subscriptionId`) and `backorder.canceled` carry `backorderId`, `userId`, `serviceTypeId`, `planId` and `status`; the customer is the client. The requested configuration, provider errors and failure reasons are never included. See [Webhooks](./webhooks.md).

## UI

The billing console lists backorders on the customer subscriptions flow with status, plan name, and retry or cancel actions where permitted.

## Related documentation

- **[Subscriptions](./subscriptions.md)** Order flow and `autoBackorder`
- **[Service Types and Plans](./service-types-and-plans.md)** Availability endpoints
- **[Server Provisioning](./server-provisioning.md)** Provisioning on fulfillment
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Backorder schemas

---

_Backorders prevent lost orders during provider capacity shortages and automate fulfillment when resources become available._
