<!-- nav: Subscriptions -->

# Subscriptions

Order service plans, manage subscription lifecycle, and provision cloud infrastructure when the plan includes a provisioning provider.

## Overview

Subscriptions link a user to a service plan. Plans usually reference a service type that may include provisioning at a cloud provider. Plans may also use `serviceTypeId: null` (billing-only, no deployment). Each subscription can have one or more subscription items representing provisioned, pending, or immediately active (non-provisioned) instances.

The order flow requires a complete [Customer Profile](./customer-profiles.md) before `POST /subscriptions` is accepted.

## Subscription Lifecycle

```mermaid
n
```

### Active

Subscription is in good standing. Recurring charges create open positions according to the plan billing interval and `billInAdvance` flag (arrear at period end, or advance at period start). See [Advance billing and yearly interval](./advance-billing-and-yearly-interval.md).

### Pending Cancel

User requested cancellation. Subscription remains active until `effective_at`. User may resume before that date.

### Pending Instant Cancel

Admin force-removal in progress (`instantRemoval=true`). Not resumeable. See [Admin instant cancel](#admin-instant-cancel).

### Pending Config Change

Customer requested a mid-life configuration change (server type and/or addons). See [Subscription Config Change](./subscription-config-change.md). The subscription returns to `active` when the async worker finishes (success or failure).

### Canceled

Subscription ended. No further recurring charges. Provisioned items may be decommissioned per operator policy.

### Pending Backorder

Capacity was unavailable at order time or provisioning failed with `autoBackorder`. See [Backorders](./backorders.md).

### Pending Confirmation

The plan has `orderHandling = confirmation`: nothing is provisioned, billed or withdrawn until an admin confirms the order (`POST /admin/billing/subscriptions/{id}/confirm`; the schedule starts then). Declining (`…/decline`) or a customer cancellation ends it immediately. See [Shop and orders](./shop-and-orders.md#plans-with-confirmation).

## Ordering a Subscription

In the console, plans are configured in the plan order wizard and put into the [cart](./cart-and-checkout.md); the checkout creates one subscription per plan line with `POST /subscriptions`' logic (fixed backorder rule, the line's promotion code, the cart's delivery address). API clients can still order directly with `POST /subscriptions`.

### Prerequisites

1. Authenticated user in the current tenant
2. Complete customer billing profile (name, email, address, city, country)
3. Plans that ship goods (`requiresDeliveryAddress`): a default delivery address (or `deliveryAddressId`), and every plan article in stock above its minimum stock (409 otherwise; service-type plans with `autoBackorder` and articles that allow backorders become a backorder)
4. Active service plan selected
5. No dunning order block: with `DUNNING_ORDER_BLOCK_THRESHOLD` set, customers with an invoice at that dunning level or higher (or in collection) get 403 on `POST /subscriptions`, configuration changes and offer acceptance until the invoice is settled; admin flows are not affected (see [Dunning and collection](./dunning.md#order-block-and-service-suspension))

### Order Flow

```mermaid
sequenceDiagram
    participant User
    participant API as Billing Manager
    participant Avail as AvailabilityService
    participant Prov as ProvisioningService
    participant DB as PostgreSQL

    User->>API: POST /subscriptions (planId, requestedConfig)
    API->>API: Validate customer profile complete
    API->>Avail: checkAvailability(provider, config)
    alt Available and provisioning enabled
        API->>DB: Create subscription + item
        API->>Prov: provision server (cloud-init)
        Prov-->>API: serverId
        API->>DB: Update item status active
    else Unavailable with autoBackorder
        API->>DB: Create backorder
    end
    API-->>User: Subscription response
```

### Subscription currency

A subscription bills in the customer's **billing currency** at order time (`CustomerCurrencyService`: the billing profile currency, else `BILLING_DEFAULT_CURRENCY`, else EUR), stored as `currency` on the subscription. EUR subscriptions are priced exactly as before (EUR plan, addon and meter prices; nothing else is stored).

For other currencies the order is priced like the customer price preview and the pricing basis is frozen on the subscription item (`billingCurrencyPricing` in the item config, together with the EUR server type base `billingBasePrice`):

- **Plan**: the plan's explicit price in the currency when the plan has no server type price of its own, otherwise the EUR period price (base + margins, provider costs in USD converted to EUR first) × the ECB rate of the order day. Later bills use the frozen rate, so daily FX noise never changes the price.
- **Addons**: the explicit addon price or the EUR price at the order day's rate, frozen per addon in `unit_price_snapshot` with `currency`. Addons added later (configuration change) use the subscription's frozen basis: the explicit addon price, else the EUR price × the frozen rate of the subscription; a subscription priced only by explicit prices (no frozen rate) gets today's rate frozen on the change at submit (`requestedPayload.addonCurrencyRate`), so preview and provisioning always agree.
- **Meters**: unit prices in the currency at billing time (explicit price of the meter or of its override row, else the EUR unit price at today's rate), rounded to the currency's minor units plus two.

Without an exchange rate (and no explicit price) the order is rejected with 400 instead of billing EUR amounts as another currency. Open positions, adjustments, invoices, withdrawal refunds and price-change notices of the subscription use its currency; customers changing their billing currency later keep existing subscriptions in their currency.

### Request Body

- **`planId`** (required) - UUID of the service plan
- **`requestedConfig`** (optional) - Provider-specific configuration validated against the service type schema
- **`autoBackorder`** (optional) - When true, queue a backorder if capacity is unavailable

Provider config keys include `serverType`, `location` or `region`, and optional nested provisioning tokens. See [Service Types and Plans](./service-types-and-plans.md) and [Server Provisioning](./server-provisioning.md).

### Customer Geography

When `allowCustomerLocationSelection` is true on the plan and the provider schema defines `region` or `location` with an enum, customers may override geography in `requestedConfig`. Otherwise geography keys are stripped before merge.

### Customer Server Type

When `allowCustomerServerTypeSelection` is true on the plan, customers may pass `serverType` in `requestedConfig` if the value is listed in `allowedServerTypes` (empty = every server type of the provider). Without the flag `serverType` is stripped before merge. The chosen type’s infrastructure price is stored in `configSnapshot.billingBasePrice` for billing.

### Customer Operating System

Provisioned servers get an operating system image resolved at order time. When `allowCustomerOsImageSelection` is true on the plan, customers may pass `osImage` (canonical id such as `ubuntu-24.04`) in `requestedConfig`; otherwise it is stripped and the plan default (or `ubuntu-26.04`) is preselected. The image must be offered by the provider for the chosen server type and region, be allowed by the plan and be compatible with the provisioning option and every selected addon; otherwise the order is rejected with 400 (for example `No operating system image is compatible with the selected add-ons: <names>`). The image is stored in the item's `configSnapshot` and cannot be changed later. See [Customer operating system selection](./customer-os-image-selection.md).

### Custom Service Plans

When the plan sets `providerConfigDefaults.service` to `custom`, customers supply environment variables in `requestedConfig.env` as a string map. The billing console loads order fields from `GET /service-plans/{planId}/scripts/{configId}/order-fields` (only for configs offered on the selected plan) and renders only variables with `showInOrderForm`.

The backend merges customer values with decrypted admin defaults. Variables without a default and without a customer value cause a validation error at order time. Agenstra Controller and Agenstra Manager authentication fields are not used for custom plans.

See **[Scripts](./scripts.md)**.

## Cancel and Resume

- `POST /subscriptions/{subscriptionId}/cancel` - Schedule cancellation at period end or immediately per plan rules. Advance-billed plans (`billInAdvance`) always defer to period end. Emits `subscription.cancel_scheduled` (not final `subscription.canceled`).
- `POST /subscriptions/{subscriptionId}/resume` - Reverse a pending cancel before `effective_at`

While any service of the subscription is [suspended](./service-details.md#suspension), customers cannot resume a scheduled cancellation or change its configuration (403); admins can. Cancelling and withdrawing stay possible (contract rights).

### Admin instant cancel

Admins can force-remove access immediately via `POST /admin/billing/subscriptions/{subscriptionId}/instant-cancel` (`adminInstantCancelSubscription`). This bypasses `CancellationPolicyService` and `WithdrawalPolicyService`.

Flow (mirrors statutory withdrawal job wiring):

1. Allowed statuses: `active`, `pending_cancel`, `pending_backorder`
2. Sets `status=pending_instant_cancel`, `instantRemoval=true`, `instantCanceledAt=now`
3. Emits webhook `subscription.updated`
4. `subscription-instant-cancel` coordinator/unit runs `processInstantCancel`
5. Final teardown emits `subscription.canceled` (canceled email, not withdrawn)

Settlement:

| Plan mode                         | Behavior                                                                                              |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| Arrear                            | Teardown open position with `billUntil = instantCanceledAt` (bill used time; no unused-period credit) |
| Advance (unbilled period charge)  | Shrink unbilled OP to `instantCanceledAt`                                                             |
| Advance (period already invoiced) | Same unused-period refund as statutory withdrawal (`WithdrawalRefundService`)                         |

Not available to customers. Not resumeable.

## Statutory Withdrawal (Widerruf)

Statutory withdrawal is separate from commercial cancellation. Customers exercise a **Withdraw** action when eligible; **Cancel** remains for period-end or commitment-based termination.

Customers who are not logged in can use the public **[Public Statutory Withdrawal](./public-withdrawal.md)** flow at `/withdrawal`. It reuses the same `executeWithdrawal` logic as `POST /subscriptions/{subscriptionId}/withdraw` after email verification.

### Eligibility

| Phase             | Condition                                                                                                                                                                                                   | Withdraw allowed                 |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Unprovisioned     | No subscription item is `active`                                                                                                                                                                            | Always                           |
| Withdrawal period | Within `BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS` (default 14) of earliest `provisionedAt`, or of `statutoryWithdrawalRestartedAt` when set (e.g. after automatic price migration), and service type allows | Yes                              |
| Expired           | Statutory window elapsed                                                                                                                                                                                    | No (use Cancel per plan rules)   |
| Excluded type     | Service type has `disallowStatutoryWithdrawal` and item is provisioned                                                                                                                                      | No (unprovisioned still allowed) |

After an [automatic price recalculation](./automatic-price-recalculation.md) migrates a subscription to a new price, `statutoryWithdrawalRestartedAt` restarts the statutory window from that moment (unless the service type disallows post-provisioning withdrawal).

`GET /subscriptions` and `GET /subscriptions/{id}` include `withdrawalEligibility` with `canWithdraw`, `phase`, optional `deadline`, and `estimatedRefundGross` for provisioned withdrawals.

### Withdraw vs Cancel

- **Withdraw** (`POST /subscriptions/{subscriptionId}/withdraw`), immediate teardown, bypasses `CancellationPolicyService` (e.g. works during `minCommitmentDays`).
- **Cancel** commercial cancellation subject to notice and commitment rules.

### Refunds on provisioned withdrawal

When withdrawal occurs after provisioning and within the statutory window:

1. The refund is the unused share of what the current period costs: `withdrawnAt` to `currentPeriodEnd` of the whole period (a [first period](./advance-billing-and-yearly-interval.md#first-period) costs its days only), including add-ons and less the promotions of that invoice. Plans billed afterwards have no refund: nothing was paid for the unused time.
2. A **partial credit note** PDF is generated and emailed.
3. **Paid** invoices: Stripe refund (or configured processor) for the credited gross amount, capped by amount paid.
4. **Unpaid** issued/overdue invoices: `balance_due` is reduced; no payment processor call.
5. **Unprovisioned** withdrawal: nothing is charged. A price that was invoiced in advance is given back in full, also for one-time plans. One-time plans are also given back in full after the provisioning (within the statutory window): they have no unused time.
6. **Provisioned** withdrawal: open position bills only from `provisionedAt` to `withdrawnAt`; unused period refunded when applicable.

Withdrawal policy is exposed on service plan reads as `withdrawalPolicy` (`periodDays`, `allowedAfterProvisioning`, `provisionedRefundPolicy`) for checkout disclosure.

## Subscription Items

Each item tracks:

- Provisioning status (`pending`, `active`, `failed`, etc.)
- Provider reference (cloud server id)
- Hostname and FQDN in the tenant's hostname zone (legacy: `DNS_BASE_DOMAIN`), plus the zone and DNS record of the hostname
- Service kind (for example agenstra-controller stack)

### Server Info

`GET /subscriptions/{subscriptionId}/items/{itemId}/server-info` returns live cloud status: server id, name, public and private IP, hostname, FQDN, and provider metadata.

### Server Control

Start, stop, and restart actions are available for provisioned items. See [Dashboard and Server Control](./dashboard-and-server-control.md).

### Suspension

Admins can suspend a deployed item (`POST /admin/billing/subscriptions/{subscriptionId}/items/{itemId}/actions/suspend` / `unsuspend`, `subscriptions:admin`), and dunning suspends the items of customers whose invoices reach `DUNNING_SUSPENSION_THRESHOLD`. Servers are powered off and every customer action is rejected; items carry `suspended`, `suspendedAt` and `suspensionCause` (`payment` or `administrative`). See [Service details](./service-details.md#suspension).

### Automated stack updates

The **subscription-item-update** scheduler refreshes bundled agenstra-controller and agenstra-manager Docker stacks on a schedule. **Custom script subscription items are excluded** from this job; see [Scripts](./scripts.md#automated-image-updates).

## Usage Records

Prefer first-class [usage meters](./usage-meters.md) attached to plans and addons. Metered records require `meterId`, `value`, and attachment scope (`plan` or `addon` + `addonId`). Invoice lines are emitted per attachment; billable usage is `max(0, aggregatedValue - effectiveIncludedUsage)`.

Legacy payload-only recording (`usagePayload` with `totalCost` / `usageCost` / `units`×`unitPrice`) remains when the subscription has **no** plan or billable addon meter attachments. Usage is posted via `POST /admin/usage/record` (billing admin or `STATIC_API_KEY` only; not customer self-service). Customers may read summaries at `GET /usage/summary/{subscriptionId}` and `GET /subscriptions/{id}/meters`.

**Advance-billed plans:** usage recording is rejected. Prepaid periods have no usage window before the charge.

## Pricing Preview

`POST /pricing/preview` returns estimated customer total for a plan and optional config before ordering.

## Config Change (Up-/Downgrade)

Active subscriptions can change server type and addons without switching plans. See **[Subscription Config Change](./subscription-config-change.md)**.

## Availability

- `POST /availability/check` - Check whether requested config is available at the provider
- `POST /availability/alternatives` - Suggest alternative regions or server types

## Customer references

Subscriptions keep the customer's references of their order (checkout, accepted offer or `customerReferences` on `POST /subscriptions`) and print them on every invoice. `PUT /subscriptions/:id/references` (customer, `subscriptions:write`) and `PUT /admin/billing/subscriptions/:subscriptionId/references` (`subscriptions:admin`) replace them for the invoices issued from then on, e.g. with a new purchase order per contract year; issued invoices keep theirs. See [Customer references](./customer-references.md).

## API Endpoints

| Method | Path                                                             | Purpose                                                              |
| ------ | ---------------------------------------------------------------- | -------------------------------------------------------------------- |
| GET    | `/subscriptions`                                                 | List user's subscriptions                                            |
| POST   | `/subscriptions`                                                 | Create subscription                                                  |
| GET    | `/subscriptions/{subscriptionId}`                                | Get subscription detail                                              |
| POST   | `/subscriptions/{subscriptionId}/cancel`                         | Cancel subscription                                                  |
| POST   | `/subscriptions/{subscriptionId}/withdraw`                       | Statutory withdrawal                                                 |
| POST   | `/subscriptions/{subscriptionId}/resume`                         | Resume pending cancel                                                |
| GET    | `/subscriptions/{subscriptionId}/config-change/eligibility`      | Config-change options                                                |
| POST   | `/subscriptions/{subscriptionId}/config-change/preview`          | Advisory pricing delta                                               |
| POST   | `/subscriptions/{subscriptionId}/config-change`                  | Submit config change                                                 |
| GET    | `/subscriptions/services`                                        | The caller's services with their last known state (sidebar)          |
| GET    | `/subscriptions/{subscriptionId}/items`                          | List subscription items (includes `sshAccessGranted`, `displayName`) |
| GET    | `/subscriptions/{subscriptionId}/items/{itemId}`                 | Service detail (active items only; includes server info)             |
| POST   | `/subscriptions/{subscriptionId}/items/{itemId}/display-name`    | Set or clear service display-name override                           |
| GET    | `/subscriptions/{subscriptionId}/items/{itemId}/server-info`     | Live server info                                                     |
| GET    | `/subscriptions/{subscriptionId}/items/{itemId}/ssh-access-key`  | Reveal SSH key (one-time)                                            |
| POST   | `/subscriptions/{subscriptionId}/items/{itemId}/actions/start`   | Start server                                                         |
| POST   | `/subscriptions/{subscriptionId}/items/{itemId}/actions/stop`    | Stop server                                                          |
| POST   | `/subscriptions/{subscriptionId}/items/{itemId}/actions/restart` | Restart server                                                       |
| GET    | `/subscriptions/{subscriptionId}/meters/history`                 | Meter usage history series (`from`, `to`, `groupBy`)                 |

`SubscriptionResponse` embeds `items[]` and `meters[]`. Optional item `displayName` overrides the default service label without changing `SUB-*`.

Admin twins for item detail, display-name, server-info, power actions, suspend / unsuspend, and meter history live under `/admin/billing/subscriptions/...` (`ADMIN` + `subscriptions:admin`; meter history `usage:admin`). See [Service details](./service-details.md) and [Billing administration](./billing-administration.md).

See [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml) for schemas.

## Related documentation

- **[Customer Profiles](./customer-profiles.md)** Required before ordering
- **[Service Types and Plans](./service-types-and-plans.md)** Catalog and provider schemas
- **[Service details](./service-details.md)** Service page, rename, meter charts, realtime
- **[Subscription Config Change](./subscription-config-change.md)** Mid-life server type and addon changes
- **[Invoices](./invoices.md)** Open positions and billing-day accumulation
- **[Dunning and collection](./dunning.md)** Order block and service suspension for overdue invoices
- **[Backorders](./backorders.md)** Capacity retry queue
- **[Server Provisioning](./server-provisioning.md)** Cloud-init and bundled stacks
- **[Dashboard and Server Control](./dashboard-and-server-control.md)** Overview and power actions
- **[Usage meters](./usage-meters.md)** Catalog meters and history API

---

_For the full subscription order sequence, see the billing manager feature module diagrams._
