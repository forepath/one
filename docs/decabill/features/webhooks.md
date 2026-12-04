# Webhooks (Decabill)

Outbound webhook notifications let tenant administrators register HTTPS endpoints that receive structured billing events.

## Access

- **Admin UI:** `/webhooks` in the billing console (alongside user management)
- **REST API:** `/admin/billing/webhooks` (admin role or API key with `X-Tenant`)
- **Scope:** Endpoints and deliveries are stored per deployment database and scoped by `tenant_id`

## Authentication modes

Each endpoint supports:

| Mode            | Description                                       |
| --------------- | ------------------------------------------------- |
| `none`          | No outbound auth header                           |
| `authorization` | Sets the `Authorization` header                   |
| `custom_header` | Sets a custom header name and value               |
| `query_param`   | Appends a query parameter (**GET** requests only) |

Forepath also signs each delivery with HMAC-SHA256 in the `Forepath-Signature` header.

## Event naming

Event types follow one convention across all Forepath applications (Stripe / Standard Webhooks style, see [Webhook event naming](../../forepath/features/webhook-events.md)). The notification module checks it at startup:

- `<resource>.<action>`, for example `invoice.paid`, `project.created`
- `<resource>.<child>.<action>` only when `<child>` is a dependent record with its own id, for example `ticket.comment.created`, `offer.line.fulfilled`, `subscription.service.started`
- Lowercase `snake_case` segments, two or three segments in total
- `<resource>` is the singular form of the matching PAT scope resource (`invoices:read` → `invoice.*`, `customer_profile:read` → `customer_profile.*`, `attachments:read` → `attachment.*`)
- `<action>` is a past-tense verb (`created`, `updated`, `deleted`, `paid`, `failed`) or the resulting state (`exhausted`). Attribute and relationship changes use `<noun>_<verb>` (`meter_attached`, `level_changed`, `auto_initiated`)
- Modes, kinds and plugin keys are never a segment. They are payload fields (`mode`, `addonKey`, `ownerType`)
- The same concept uses the same event type in every application. Identity (`user.*`), application updates (`application.*`), search (`search.*`), tickets (`ticket.*`, `ticket.comment.created`) and attachments (`attachment.*`) are shared with Agenstra.

### Renamed events

Migration `UnifyBillingWebhookEventNames1793800000000` rewrites stored endpoint subscriptions and the delivery log. Receivers that switch on `type` must accept the new names:

| Previous                                                 | Current                                                                                       |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `payment.auto.initiated`                                 | `payment.auto_initiated`                                                                      |
| `payment.auto.retry_scheduled`                           | `payment.auto_retry_scheduled`                                                                |
| `payment.auto.exhausted`                                 | `payment.auto_exhausted`                                                                      |
| `addon.container_manager.collection_failed`              | `addon.collection_failed` (the addon is identified by `addonKey`)                             |
| `ticket.attachment.created`, `ticket.attachment.deleted` | `attachment.created`, `attachment.deleted` (payload adds `ownerType: "ticket"` and `ownerId`) |

## Event envelope

```json
{
  "id": "uuid",
  "object": "event",
  "type": "invoice.issued",
  "created": "2026-07-14T14:00:00.000Z",
  "api_version": "2026-07",
  "application": "decabill",
  "tenant_id": "default",
  "client_id": "customer-user-uuid",
  "data": { "object": {} }
}
```

`client_id` is the customer user id when the event relates to a subscription, invoice, or project.

## Event catalog

Events are published from the **billing** service after successful mutations.

### Billing and subscriptions

- `invoice.created`, `invoice.issued`, `invoice.voided`
- `invoice.paid`: the invoice became settled with cash involved (checkout or auto payment, admin payment, bank match, or issuance of a zero-balance invoice); payload includes `paidAt`. Partial payments only emit `payment.succeeded`.
- `invoice.credited`: the invoice became settled by credit notes / customer credit without cash
- `invoice.unpaid`: an admin reversed the payments (status back to issued / overdue)
- `invoice.overdue`: the due date passed with an open balance
- `invoice.refunded`: money was paid back from a customer credit
- `invoice.settlement_recorded`, `invoice.written_off`: settlement events
- `credit_note.created`, `payment.refunded`
- `dunning_notice.issued`, `dunning_case.paused`, `dunning_case.resumed`, `dunning_case.charges_waived`, `dunning_case.closed` (see [Dunning and collection](./dunning.md))
- `collection_case.created`, `collection_case.submitted`, `collection_case.failed`, `collection_case.payout_recorded`, `collection_case.closed`
- `offer.created`, `offer.updated`, `offer.archived`, `offer.revoked`, `offer.accepted`, `offer.declined`, `offer.expired`, `offer.line.fulfilled`, `offer.line.fulfillment_failed` (see [Offers](./offers.md))
- `article.created`, `article.updated`, `article.deleted`, `article.low_stock`, `inventory_movement.created`, `withdrawal_request.created`, `withdrawal_request.accepted`, `withdrawal_request.rejected`, `inventory_lending.created`, `inventory_lending.returned` (see [Inventory](./inventory.md))
- `cost_center.created`, `cost_center.updated`, `cost_center.deleted`, `cost_center.budget.saved`, `cost_center.budget.deleted`, `cost_center.assignment.updated`, `cost_center.reallocation.booked`, `cost_center.reallocation.reversed`, `cost_center.allocation_key.created`, `cost_center.allocation_key.updated`, `cost_center.allocation_key.deleted`, `cost_center.allocation.booked` (manual and automatic runs), `cost_center.allocation.reversed`; scoped to the written tenant, internal controlling data (see [Cost accounting](./cost-accounting.md))
- `invoice.tax_mode_applied` (non-domestic tax modes at issue time)
- `payment.initiated`, `payment.succeeded`, `payment.failed`
- `payment.auto_initiated`, `payment.auto_retry_scheduled`, `payment.auto_exhausted`
- `auto_billing.enabled`, `auto_billing.disabled`
- `payment_method.attached`
- `customer_trust.level_changed`
- `customer_profile.created`, `customer_profile.updated`, `customer_profile.deleted`: identifiers only (`profileId`, `userId`, `customerNumber`)
- `customer_profile.custom_data_added`, `customer_profile.custom_data_updated`, `customer_profile.custom_data_deleted`
- `supplier_profile.created`, `supplier_profile.updated`, `supplier_profile.deleted`
- `supplier_profile.custom_data_added`, `supplier_profile.custom_data_updated`, `supplier_profile.custom_data_deleted`
- `supplier_invoice.created`, `supplier_invoice.issued`, `supplier_invoice.voided`
- `supplier_invoice.marked_paid`, `supplier_invoice.marked_unpaid`, `supplier_invoice.document_uploaded`
- `datev.creditor_range_exhausted`
- `supplier_creditor.allocated`
- `subscription.created`, `subscription.updated`, `subscription.cancel_scheduled`, `subscription.canceled`, `subscription.resumed`, `subscription.period_charged`
- `subscription.config_change_requested`, `subscription.config_changed`, `subscription.config_change_failed`
- `subscription.provisioned`, `subscription.provision_failed` (itemId plus hostname/service/providerReference or errorMessage; never secrets)
- `subscription.ssh_access_granted` (metadata only: subscription/item ids, hostname, grantedAt — never the private key)
- `addon.activated`, `addon.deactivated`, `addon.provision_failed`, `addon.teardown_failed`
- `addon.collection_failed` (webhook-only; no email — Container Manager SSH/Docker collection failed)
- `meter.created`, `meter.updated`, `meter.deleted`
- `service_plan.meter_attached`, `service_plan.meter_updated`, `service_plan.meter_detached`
- `addon.meter_attached`, `addon.meter_updated`, `addon.meter_detached`
- `service_type.meter_attached`, `service_type.meter_updated`, `service_type.meter_detached`
- `service_type.allowed_providers_changed`, `service_plan.allowed_providers_changed` (see [Customer provider selection](./customer-provider-selection.md))
- `service_plan.price_recalculated`, `subscription.price_changed` (see [Automatic price recalculation](./automatic-price-recalculation.md))
- `subscription.service.renamed`, `subscription.service.started`, `subscription.service.stopped`, `subscription.service.restarted`, `subscription.service.suspended`, `subscription.service.unsuspended`, `subscription.service.removed` (see [Service details](./service-details.md))
- `usage.recorded`, `usage.updated`, `usage.deleted` (high volume; no email)

`subscription.period_charged` may include `meterCharges[]` (`meterId`, `attachmentType`, optional `addonId`, `aggregatedValue`, `effectiveIncludedUsage`, `billableValue`, charge amounts) with `currency` (the subscription currency, EUR by default). `subscription.created` with add-ons adds `addonsCurrency` for the add-on `periodPrice` values, and `subscription.price_changed` carries the subscription `currency`. Meter catalog and attachment events include `defaultIncludedUsage` / `includedUsage` where applicable. See [Usage meters](./usage-meters.md).

Plans with `serviceTypeId: null` (billing-only, no deployment) do not emit `subscription.provisioned` / `provision_failed`; fulfillment is immediate and silent, same as other non-cloud providers. Plan catalog CRUD does not emit webhooks. Orders still emit `subscription.created`. See [Service Types and Plans](./service-types-and-plans.md#plans-without-a-service-type-null).

Addon payloads include subscription id/number, plan id/name, addon id/key/name, and status timestamps. Config snapshots and secrets are never included. See [Addons](./addons.md).

`addon.collection_failed` also includes `itemId` and a generic `errorMessage` (never Docker stdout or SSH material). See [Container Manager](./container-manager.md).

Config-change payloads carry the subscription payload plus `configChangeId`, `appliedSteps` (step keys such as `serverType` or `addonAdd:<addonId>`), `billingOutcome` (`none` | `charged` | `credited` | `deferred`), and `errorCode`. The requested payload is never included because addon configuration can hold credentials.

Subscription payloads include `billInAdvance` and `billingIntervalType`. **Breaking:** cancel requests emit `subscription.cancel_scheduled`; `subscription.canceled` is reserved for final teardown. See [Advance billing and yearly interval](./advance-billing-and-yearly-interval.md).

Admin instant cancel (like statutory withdrawal accept) emits `subscription.updated` when queued, then `subscription.canceled` on teardown. Prepaid unused-period refunds reuse withdrawal refund accounting; the final event stays canceled (not a separate withdrawn type). See [Subscriptions — Admin instant cancel](./subscriptions.md#admin-instant-cancel).

Payment success/failure payloads may include `mode` (`checkout` | `auto`). Auto-billing events are documented in [Auto-Billing](./auto-billing.md).
`customer_trust.level_changed` only includes identifiers plus level and score metadata; it never includes billing-profile address fields or other PII.
`customer_profile.created` / `updated` / `deleted` never include address, contact or tax fields. Fetch the profile through the API (`customer_profile:read`) when you need them. `customer_profile.updated` fires for customer self-service and admin edits. `customer_profile.custom_data_*` events include `profileId`, `userId`, and `key` only — custom data values are never included in webhook payloads.

Dunning and collection payloads carry identifiers and amounts only, never addresses or the case file: `dunning_notice.issued` has `noticeId`, `noticeNumber`, `invoiceId`, `invoiceNumber`, `level`, `levelName`, `noticeDate`, `deadline`, `currency`, `principalDue`, `chargesOpen`, `totalDue`; `dunning_case.*` have `caseId`, `invoiceId`, `invoiceNumber`, `status`, `level`, `nextActionOn`, `pausedUntil`, `closeReason`, `collectionCaseId` (`charges_waived` adds `waived`); `collection_case.*` have `caseId`, `caseNumber`, `invoiceId`, `invoiceNumber`, `provider`, `status`, `outcome`, `currency`, `principalAmount`, `chargesAmount`, `recoveredAmount`, `commissionAmount`, `handedOverAt`, `closedAt` (`failed` adds `reason`, `payout_recorded` adds `amount` and `commission`). Excluding a customer from dunning emits `customer_profile.updated` with `userId` and `dunningBlocked`.

`subscription.service.suspended` carries `subscriptionId`, `itemId`, `source` (`admin` or `dunning`) and `suspendedAt`; `subscription.service.unsuspended` carries `subscriptionId`, `itemId` and the `source` of the lifted suspension. The admin's reason is never included. See [Service details](./service-details.md#suspension).

`supplier_profile.*` and `supplier_invoice.*` events are tenant-scoped admin operations; `client_id` is omitted. Custom data values are never included. See [Supplier profiles](./supplier-profiles.md) and [Supplier invoices](./supplier-invoices.md).

`supplier_creditor.allocated` fires when DATEV export assigns a new creditor account to a supplier. It includes `tenantId`, `supplierId` and `creditorNumber` (no address fields).

`supplier_profile.custom_data_*` events include `profileId` and `key` only (no values).

### Identity

- `user.created`, `user.updated`, `user.deleted` (shared identity events, same names as Agenstra; `client_id` is omitted)

### Projects

- `project.created`, `project.updated`, `project.deleted`
- `project.effort_billed` (bill effort: invoice, time and travel amounts; see [Projects](./projects.md#bill-effort))

### Project milestones

- `milestone.created`, `milestone.updated`, `milestone.deleted`

### Project time entries

- `time_entry.created`, `time_entry.updated`, `time_entry.deleted`

### Project tickets

- `ticket.created`, `ticket.updated`, `ticket.deleted`
- `ticket.comment.created`
- `attachment.created`, `attachment.deleted`: payload carries `ownerType: "ticket"`, `ownerId` (ticket id), `ticketId`, `projectId`, `fileName`, `contentType`, `byteSize` and `createdByUserId`

Ticket payloads include metadata only; full ticket body content is not included in webhook events.

**Subtasks:** Subtasks are tickets with a `parentId`. Adding a subtask publishes `ticket.created` (with `parentId`). Removing a subtask publishes `ticket.deleted`. Reparenting publishes `ticket.updated`. The parent ticket does not receive a separate event when children change.

**Comments:** Adding a comment publishes `ticket.comment.created`. There is no comment update/delete API, so no corresponding webhook events.

### Fleet

Scoped to the written tenant, internal data (see [Vehicles and logbook](./vehicles.md#webhooks)):

- `vehicle.created`, `vehicle.updated`, `vehicle.deleted`
- `vehicle.trip.created`, `vehicle.trip.updated`, `vehicle.trip.voided`
- `vehicle.fuel_entry.created`, `vehicle.fuel_entry.voided`
- `vehicle.maintenance.due`, `vehicle.maintenance.overdue`, `vehicle.maintenance.completed`
- `vehicle.licence_check.created`, `vehicle.licence_check.due`
- `vehicle.accident.created`, `vehicle.accident.updated`, `vehicle.accident.deleted`
- `vehicle.attachment.created`, `vehicle.attachment.deleted`

Due and overdue events are sent once per due date by the daily job `vehicle-reminders.coordinator` (`BILLING_VEHICLE_REMINDERS_CRON`, default `15 6 * * *` in `BILLING_ACCOUNTING_TIMEZONE`).

### Search index

- `search.reindex.started`, `search.reindex.completed`, `search.reindex.failed`: the OpenSearch reindex for a tenant started, finished or failed (`tenantId`, `entityTypes`, timestamps; `failed` carries `error`, `message` is kept for compatibility)
- `search.document.sync_failed`: a single document could not be written to or removed from the index (`tenantId`, `entityType`, `id`, `action`, `error`, `failedAt`)

### DATEV exports

- `datev_export.started`, `datev_export.completed`, `datev_export.failed`
- `datev.debtor_range_exhausted`, `datev.creditor_range_exhausted`
- `vat_id.validation_succeeded`, `vat_id.validation_failed`, `vat_id.validation_pending`, `vat_id.validation_unavailable`
- `oss.threshold_exceeded`

DATEV export events are tenant-scoped admin operations; `client_id` is omitted. Export file contents and storage paths are never included in webhook payloads.

`datev.debtor_range_exhausted` fires when DATEV debtor number allocation cannot assign the next account because the configured range (`debtorAccountStart`–`debtorAccountEnd`) is full. Payload fields: `tenantId`, `nextCandidate`, `rangeStart`, `rangeEnd`, `allocationScope` (no customer PII).

`datev.creditor_range_exhausted` fires when DATEV **creditor** (supplier AP) allocation cannot assign the next account because the configured range (`creditorAccountStart`–`creditorAccountEnd`) is full. Same payload shape as debtor exhaustion with creditor range fields.

### Application updates

Webhook-only (no email). Emitted by the billing-manager update-check job and instance heartbeats:

- `application.update_available` — a newer GitHub release was detected versus the previously stored latest
- `application.update_check_failed` — GitHub Releases API unreachable or returned an error
- `application.instance_outdated` — after a successful check, an instance transitioned to `update_available`
- `application.dependency_health_changed` — Valkey, queue, or database health flipped for a tracked instance

See [Application updates](./application-updates.md).

### Action center events

Webhook-only (no email). Emitted when an admin silences a to-do for everyone in the [Action Center](./action-center.md) or lifts such a silence (personal silences are not published):

- `action_center.silence.created` — a type or record was silenced for everyone (or its end changed)
- `action_center.silence.removed` — a silence was lifted

Payload: `{ silenceId, itemType, itemId, audience: "everyone", until, actorUserId }` (`itemId` / `until` are `null` for a whole type / until lifted).

## Payload examples

### `project.created`

```json
{
  "id": "project-uuid",
  "userId": "customer-user-uuid",
  "name": "Website redesign",
  "description": "Q3 delivery",
  "status": "active",
  "hourlyRateNet": 120,
  "pricingModel": "capped",
  "priceLimitNet": 4800,
  "targetHours": 40,
  "currency": "EUR",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

### `milestone.updated`

```json
{
  "id": "milestone-uuid",
  "projectId": "project-uuid",
  "name": "Phase 1",
  "description": null,
  "targetDate": "2026-08-01T00:00:00.000Z",
  "sortOrder": 0,
  "lockedAt": null,
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

### `time_entry.created`

```json
{
  "id": "time-entry-uuid",
  "projectId": "project-uuid",
  "ticketId": "ticket-uuid",
  "recordedByUserId": "admin-user-uuid",
  "durationMinutes": 60,
  "description": "Implementation",
  "startedAt": "2026-07-03T08:00:00.000Z",
  "endedAt": "2026-07-03T09:00:00.000Z",
  "invoiceId": null,
  "billedAt": null,
  "createdAt": "2026-07-03T09:00:00.000Z"
}
```

### `ticket.created`

```json
{
  "id": "ticket-uuid",
  "projectId": "project-uuid",
  "parentId": null,
  "milestoneId": "milestone-uuid",
  "title": "Homepage",
  "status": "todo",
  "priority": "medium",
  "locked": false,
  "createdByUserId": "admin-user-uuid",
  "createdAt": "2026-07-01T10:00:00.000Z",
  "updatedAt": "2026-07-02T10:00:00.000Z"
}
```

Delete events may omit optional fields when only identifiers are available.

### `ticket.comment.created`

```json
{
  "id": "comment-uuid",
  "ticketId": "ticket-uuid",
  "projectId": "project-uuid",
  "userId": "admin-user-uuid",
  "body": "Looks good",
  "createdAt": "2026-07-01T11:00:00.000Z"
}
```

User email is never included.

### `datev_export.completed`

```json
{
  "id": "export-uuid",
  "scope": "tenant",
  "tenantId": "default",
  "periodYear": 2026,
  "periodMonth": 6,
  "status": "completed",
  "fileName": "datev-export-2026-06.zip",
  "bookingCount": 12,
  "invoiceCount": 4,
  "debtorCount": 3,
  "includedTenantIds": ["default"],
  "triggeredBy": "scheduler",
  "errorMessage": null,
  "startedAt": "2026-07-01T08:00:00.000Z",
  "completedAt": "2026-07-01T08:05:00.000Z",
  "createdAt": "2026-07-01T08:00:00.000Z",
  "updatedAt": "2026-07-01T08:05:00.000Z"
}
```

`datev_export.failed` uses the same shape with `status: "failed"` and a populated `errorMessage`.

### `datev.debtor_range_exhausted`

```json
{
  "tenantId": "default",
  "nextCandidate": 70000,
  "rangeStart": 10000,
  "rangeEnd": 69999,
  "allocationScope": "__shared__"
}
```

## GET endpoints

Endpoints that use `GET` receive the event as query parameters. They cannot subscribe to events that carry personal or financial data: `user.*`, `ticket.created|updated|deleted`, `ticket.comment.created`, `payment.initiated|succeeded|failed`, `invoice.created|issued|voided|paid` and `subscription.created|updated|canceled`.

## Delivery and retries

Deliveries are queued on the `billing` BullMQ queue. Each delivery is retried up to **3 times** with exponential backoff (starting at 5 seconds). Every attempt is logged in the delivery history with its attempt number. The endpoint `consecutive_failures` counter increments only after all retries for an event are exhausted. Endpoints auto-disable after **10** consecutive failed events.

## Delivery log retention

Each webhook endpoint maintains its own delivery log. Retention is enforced **per endpoint** in two phases:

1. **Age-based:** Delete delivery rows older than the configured retention window.
2. **Count-based:** If the endpoint still has more rows than the configured maximum, delete the oldest excess entries (newest entries are kept).

| Setting          | Endpoint field             | Platform default                                |
| ---------------- | -------------------------- | ----------------------------------------------- |
| Retention window | `deliveryLogRetentionDays` | `WEBHOOK_DELIVERY_LOG_RETENTION_DAYS` (30 days) |
| Max entries      | `deliveryLogMaxEntries`    | `WEBHOOK_DELIVERY_LOG_MAX_ENTRIES` (500)        |

Set either field to `null` on update to revert to platform defaults. Omit both on create to use defaults immediately.

Pruning runs:

- After each delivery log insert (fire-and-forget, scoped to that endpoint)
- On a scheduled coordinator job (`webhook-delivery-retention.coordinator`, default every hour via `WEBHOOK_DELIVERY_RETENTION_INTERVAL_MS`)
- Immediately when retention settings are changed on an endpoint

## Endpoint deletion

Deleting a webhook endpoint removes all associated delivery logs immediately (application-level cleanup plus database `ON DELETE CASCADE`). In-flight delivery jobs that finish after deletion skip persisting a delivery log rather than creating orphaned rows.

See [Billing Administration](./billing-administration.md) for other admin features.
