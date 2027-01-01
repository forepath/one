<!-- nav: Dashboard and Server Control -->

# Dashboard and Server Control

Customer overview of subscriptions with live server status and power actions for provisioned infrastructure.

## Overview

The billing console **Dashboard** page (`/dashboard`) has up to three tabs: **Overview** (the default), **Services** (`?tab=services`, described below) and **Modules** (`?tab=modules`, only while the customer has add-ons with their own page).

The **Services** tab lists live subscriptions with provisioned items (`active`, `pending_cancel`, `pending_withdrawal`, `pending_instant_cancel`, and other non-terminal live statuses).
Instances stay there until deprovisioned (`canceled` or provider reference cleared).
For each item, users see hostname, FQDN, IP addresses, provider status, and action buttons to start, stop, or restart the cloud server.

Status updates come from the [Real-time Status](./real-time-status.md) WebSocket when configured, or from REST polling via `GET .../server-info`.

## Overview Page

### Summary Bar

The page header carries the **Place order** button (cart icon, right): it opens the order type choice (subscriptions or goods) on the orders page and is disabled until the billing profile is complete. With a status page configured (`cookieConsent.urls.status`), the header also has a **Service status** button that opens it in a new tab.

Active plans, active projects, backorders, **awaiting delivery**, and open and overdue invoices. The billing profile and delivery address are part of **Your account** on the Overview tab.

**Awaiting delivery** counts the customer's deliveries still to arrive: own goods orders not dispatched yet (awaiting confirmation, backordered or confirmed) plus own shipments on the way (dispatched, not delivered yet). It links to the **Shipments** tab of the orders page; the number comes from `GET /api/shipments/summary` (`awaitingDelivery`, scope `orders:read`, own data only).

### Overview Tab

- **Today's tasks**: what the customer can act on, most urgent first. A checked task is crossed out until midnight in the customer's time zone. It is open again the next day if its cause still exists, and disappears for good once the cause is gone.
- **Your account**: a gauge with the current step of the customer account and, below it, the checks behind it, worst first. Each check leads to the place where it is changed (see [Account standing](#account-standing)).

Tasks come from the customer's own records:

| Area                 | Task when                                                                                                                                                                              |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Invoices             | Overdue, or due within seven days (not while auto-billing still collects the invoice)                                                                                                  |
| Offers and documents | An offer awaits a decision, a document awaits the customer's signature                                                                                                                 |
| Domains              | The owner is not confirmed yet, nameservers are missing                                                                                                                                |
| Provider accounts    | A cloud or DNS account of the customer has refused credentials                                                                                                                         |
| Services             | Malware findings, stopped scanner, old signatures, pending restart or security updates, Interconnect links down, applications not running, backups failed, overdue or without a target |

Suspended services produce no service tasks. Tasks are calculated from stored data; opening the dashboard contacts no provider and no server.

**Who sees what.** Tasks always belong to the signed-in user's own customer account, whatever their role is. Administrators and managers see the to-dos of the tenant in the [Action Center](./action-center.md) only, and what customers check off never appears there.

API: `GET /api/customer-tasks`, `PUT` and `DELETE /api/customer-tasks/{type}/{itemId}/check` (scopes `notifications:read` / `notifications:write`; access tokens only see tasks from data their other scopes cover; service tasks need `subscriptions:read` and the read scope of the add-on, e.g. `backups:read`).

**Tasks of add-ons.** A module may implement `getCustomerTasks` (`BillingAddonModule`). It gets the user's own services with the add-on active and returns tasks whose type starts with the module key, each with the read scope (`scope`) an access token needs to see it. The console contributor words them with `customerTaskPresenters`.

### Account Standing

The step is the worst state among the checks: **Action needed**, **Needs attention**, **Good** (recommendations only) or **Very good** (everything in order). Nothing else influences it, so a new customer reaches the best step without any history.

| Check                     | Recommended                               | Needs attention             | Action needed                                              |
| ------------------------- | ----------------------------------------- | --------------------------- | ---------------------------------------------------------- |
| Billing profile           |                                           | Not complete                |                                                            |
| Delivery address          | None saved                                |                             |                                                            |
| Two-factor authentication | Email codes only, or no backup codes left | Off                         |                                                            |
| Email address             |                                           | Not confirmed               |                                                            |
| VAT ID                    | Still being checked                       | Invalid                     |                                                            |
| Invoices                  |                                           | Overdue                     | A payment reminder was sent, or a collection case is open  |
| Auto-billing              | Off                                       | On without a payment method | Automatic payment gave up on an invoice that is still open |

Open invoices that are not due yet are in order. Two-factor authentication and the email address are checked only for accounts that sign in here (not with OIDC or SAML), the VAT ID only for business customers who entered one, and auto-billing only with a complete billing profile and a payment provider that supports it.

API: `GET /api/customer-account-standing` (scopes `customer_profile:read` and `invoices:read` together) returns the step and the checks of the signed-in user's own customer account, whatever their role is. The internal [trust score](./customer-trust-score.md) is neither used nor shown.

### Displayed Information

Per subscription item with active provisioning:

- Subscription and plan title
- Provisioning status
- Server name, public IP, hostname, and FQDN
- Catalog service type name (`serviceTypeName` from subscription items / dashboard status)
- Provider-reported power state (running, off, etc.)
- Quick links to invoices and subscription detail

### Server Action Buttons

| Action  | When shown                            | API                                 |
| ------- | ------------------------------------- | ----------------------------------- |
| Start   | Server is stoppable or off            | `POST .../actions/start`            |
| Stop    | Server is online                      | `POST .../actions/stop`             |
| Restart | Server is online                      | `POST .../actions/restart`          |
| SSH key | Instance ready; disabled after reveal | `GET .../ssh-access-key` (one-time) |

Buttons are disabled while an action is in progress. After a successful action, the UI refreshes server info from REST (or waits for the next WebSocket tick when the socket is connected).

### SSH Access Key Reveal

1. User clicks the key button in the server action group.
2. Confirmation modal explains that viewing may limit technical support for that service and that the key can be retrieved only once.
3. On confirm, the API returns the private key once and sets `sshAccessGranted` on the subscription item.
4. Confirm modal closes; a display modal shows the key (copyable). The button becomes permanently disabled and the list shows an “SSH access granted” badge.
5. A second reveal returns `409 Conflict`.

`GET /subscriptions/{subscriptionId}/items` and dashboard status WebSocket items include `sshAccessGranted` and `serviceTypeName` so the UI can reflect prior reveals and show the catalog service type name without calling admin catalog endpoints.

## Data Loading

### With WebSocket

When `billing.urls.websocket` is set in frontend runtime config:

1. NgRx effects connect to the billing status gateway
2. On connect, client emits `subscribeDashboardStatus`
3. Server pushes `dashboardStatusUpdate` on each poll tick
4. Overview binds to the merged subscription and server info state

See [Real-time Status](./real-time-status.md).

### Without WebSocket

When WebSocket URL is not configured:

1. Overview dispatches `loadOverviewServerInfo`
2. Client fetches subscriptions and server info via REST for each item
3. Server actions trigger immediate REST refresh after completion

## Authorization

Users see only their own subscriptions and items. Server control actions verify subscription ownership on every request and are rejected with 403 while the service is [suspended](./service-details.md#suspension) (admins keep full access through the admin routes). Admin users using the customer overview still see only their personal subscriptions unless using admin routes.

API key authentication does not populate an end-user identity on the overview WebSocket path; use oidc, saml or users auth for the dashboard stream.

## Server Control Sequence

```mermaid
sequenceDiagram
    participant User
    participant UI as Billing Console
    participant API as Billing Manager
    participant Cloud as Cloud Provider

    User->>UI: Click Restart
    UI->>API: POST .../actions/restart
    API->>Cloud: Restart server
    Cloud-->>API: Success
    API-->>UI: 200 success
    UI->>API: GET .../server-info
    API->>Cloud: Fetch status
    API-->>UI: Updated server info
```

## Error Handling

- Failed actions show error state in the overview card
- Missing or failed server info displays a loading or error placeholder
- Provisioning failures link to subscription detail and [Backorders](./backorders.md) when applicable

## Related documentation

- **[Real-time Status](./real-time-status.md)** WebSocket dashboard stream
- **[Subscriptions](./subscriptions.md)** Subscription items and server-info endpoint
- **[Server Provisioning](./server-provisioning.md)** What gets provisioned
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Action endpoint schemas

---

_Configure `billing.urls.websocket` in the billing console runtime config for live status without manual refresh._
