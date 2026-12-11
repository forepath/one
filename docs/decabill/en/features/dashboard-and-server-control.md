<!-- nav: Dashboard and Server Control -->

# Dashboard and Server Control

Customer overview of subscriptions with live server status and power actions for provisioned infrastructure.

## Overview

The billing console **Dashboard** page (`/dashboard`) lists live subscriptions with provisioned items
(`active`, `pending_cancel`, `pending_withdrawal`, `pending_instant_cancel`, and other non-terminal live statuses).
Instances stay on the dashboard until deprovisioned (`canceled` or provider reference cleared).
For each item, users see hostname, FQDN, IP addresses, provider status, and action buttons to start, stop, or restart the cloud server.

Status updates come from the [Real-time Status](./real-time-status.md) WebSocket when configured, or from REST polling via `GET .../server-info`.

## Overview Page

### Summary Bar

The page header carries the **Place order** button (cart icon, right): it opens the order type choice (subscriptions or goods) on the orders page and is disabled until the billing profile is complete.

Active plans, active projects, backorders, **awaiting delivery**, open and overdue invoices, billing profile and delivery address.

**Awaiting delivery** counts the customer's deliveries still to arrive: own goods orders not dispatched yet (awaiting confirmation, backordered or confirmed) plus own shipments on the way (dispatched, not delivered yet). It links to the **Shipments** tab of the orders page; the number comes from `GET /api/shipments/summary` (`awaitingDelivery`, scope `orders:read`, own data only).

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
