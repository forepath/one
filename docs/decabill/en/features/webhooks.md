<!-- nav: Webhooks -->

# Webhooks (Decabill)

Outbound webhook notifications let tenant administrators register HTTPS endpoints that receive structured billing events.

## Access

- **Admin UI:** `/webhooks` in the billing console (alongside user management)
- **REST API:** `/admin/billing/webhooks` (admin role or API key with `X-Tenant`)
- **Scope:** Endpoints and deliveries are stored per deployment database and scoped by `tenant_id`

## Console

The webhook page of the billing console lists the endpoints with their state, method and number of subscribed events; row actions (deliveries, test, edit, rotate signing secret, enable / disable, copy ID, delete) live in the row's context menu.

- **Readable event names:** the event picker of the create / edit dialog shows each event with a readable name, a one-sentence description and the raw event type (for example `ticket.comment.created`) underneath. The search matches the name, the description and the raw type. Deliveries and test results show the readable name; hover it for the raw type. Event types the console does not know yet are shown with a name derived from the type.
- **Signing secret rotation:** **Rotate signing secret** in the row's context menu asks how long the old secret keeps working (immediately, 1 hour, 24 hours (default) or 7 days). During that overlap every delivery is signed with both secrets. The new secret is shown once with a copy button, together with the date until which the old secret stays valid; it cannot be displayed again after the dialog is closed.
- **Changes at the same time:** if somebody else has changed the webhook in the meantime, the console shows both versions before anything is saved. API clients send the `version` of the webhook in the header `X-Entry-Version` and get 409 with the saved webhook; without the header the last change wins.

## Authentication modes

Each endpoint supports:

| Mode            | Description                                       |
| --------------- | ------------------------------------------------- |
| `none`          | No outbound auth header                           |
| `authorization` | Sets the `Authorization` header                   |
| `custom_header` | Sets a custom header name and value               |
| `query_param`   | Appends a query parameter (**GET** requests only) |

Forepath also signs each delivery with HMAC-SHA256 in the `Forepath-Signature` header.

## Signatures and secret rotation

Every delivery carries `Forepath-Signature: t=<unix seconds>,v1=<hex>`, where `v1` is HMAC-SHA256 with the endpoint's signing secret over `<t>.<raw request body>`. Verify it with a constant-time comparison and reject timestamps older than a few minutes.

The signing secret is shown once, when the endpoint is created. To replace it, use **Rotate signing secret** in the console (see [Console](#console)) or call `POST /admin/billing/webhooks/{id}/rotate-secret` (scope `webhooks:admin`, admin role). The response contains the new `signingSecret` (again shown only once) and `previousSigningSecretExpiresAt`:

- During the overlap window (`overlapHours`, default 24, maximum 168) deliveries carry one `v1=` signature per active secret, newest first (`t=...,v1=<new>,v1=<old>`). Accept a delivery when **any** `v1` value matches the secret you hold, then switch your receiver to the new secret at any time inside the window.
- `{ "overlapHours": 0 }` revokes the old secret immediately (use it after a leak).
- Rotating again during an overlap replaces the older previous secret.

## Delivery safety

Webhook URLs must use HTTPS and resolve to public addresses. The delivery client connects only to addresses that passed this check at connect time (no second DNS lookup between check and connection, so DNS rebinding cannot redirect a delivery to an internal host), never follows redirects, and stores at most 8 KiB of the receiver's response. DNS and network errors are recorded with a generic message; details stay in the server logs. Private / loopback targets and plain HTTP are only allowed when `NODE_ENV` is explicitly `development` or `test`.

## Event naming

Event types follow one convention across all Forepath applications (Stripe / Standard Webhooks style, see [Webhook event naming](../../../forepath/features/webhook-events.md)). The notification module checks it at startup:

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

Events are published from the **billing** service after successful mutations. Changes made inside a database transaction (settlements, bank reconciliation, postings, fiscal year and period locks) publish only after the transaction committed; nothing is published when it rolls back.

Packages that you install can add events of their own. When a package is removed, existing subscriptions to its events stay, but nothing is sent for them.

### Billing and subscriptions

- `invoice.created`, `invoice.issued`, `invoice.voided`
- `invoice.updated`, `invoice.deleted`: a manual invoice draft was edited or deleted (`updated` carries the invoice payload, `deleted` `id`, `subscriptionId`, `projectId`, `offerId`, `userId`, `status`)
- `invoice.paid`: the invoice became settled with cash involved (checkout or auto payment, admin payment, bank match, processor sync, or issuance of a zero-balance invoice); payload includes `paidAt`. Partial payments only emit `payment.succeeded`.
- `invoice.credited`: the invoice became settled by credit notes / customer credit without cash
- `invoice.unpaid`: an admin reversed the payments or undid a bank match (status back to issued / overdue)
- `invoice.sent`: an invoice or the credit note of a voided invoice was sent (`documentKind` `invoice` | `credit_note`, `channel` `email` | `letter` | `manual`, `sentAt`, `spoolJobId`, `supplementary`)
- `invoice.overdue`: the due date passed with an open balance
- `invoice.refunded`: money was paid back from a customer credit
- `invoice.settlement_recorded`, `invoice.written_off`: settlement events
- `credit_note.created`, `payment.refunded`
- `dunning_notice.issued`, `dunning_notice.sent`, `dunning_case.paused`, `dunning_case.resumed`, `dunning_case.charges_waived`, `dunning_case.closed` (see [Dunning and collection](./dunning.md))
- `collection_case.created`, `collection_case.submitted`, `collection_case.failed`, `collection_case.payout_recorded`, `collection_case.closed`
- `offer.created`, `offer.updated` (draft edited), `offer.deleted` (draft deleted; `offerId`, `offerNumber`), `offer.sent`, `offer.archived`, `offer.revoked`, `offer.accepted`, `offer.declined`, `offer.expired`, `offer.line.fulfilled`, `offer.line.fulfillment_failed`, `offer.confirmation.sent` (order confirmation sent), `offer.invoice.held` (invoice of an accepted offer held as a draft, or its release date moved), `offer.invoice.released` (held invoice issued) (see [Offers](./offers.md))
- `article.created`, `article.updated`, `article.deleted`, `article.low_stock`, `inventory_movement.created`, `withdrawal_request.created`, `withdrawal_request.accepted`, `withdrawal_request.rejected`, `withdrawal_request.cancelled` (the subscription / order ended before a decision), `inventory_lending.created`, `inventory_lending.returned` (see [Inventory](./inventory.md)); withdrawal request payloads carry `kind` (`withdrawal` | `lending`), `articleOrderId` and `lendingId`
- `article_order.created`, `article_order.confirmed`, `article_order.declined`, `article_order.cancelled`, `article_order.backordered`, `article_order.shipped`, `article_order.withdrawn` (statutory withdrawal before fulfilment): shop article orders (`id`, `orderNumber`, `userId`, `status`, `currency`, `totalNet`, `shippingNet`, `invoiceId`, line article ids / quantities / prices; never the delivery address or notes; see [Shop and orders](./shop-and-orders.md))
- `checkout.completed`: a customer ordered the cart (`checkoutId`, `userId`, `articleOrderId`, `subscriptionIds`, per component `kind`, `status` (`placed`, `awaiting_confirmation`, `backordered`, `failed`), `articleOrderId` / `subscriptionId` and `promotionLost`; no prices, configuration or addresses). Not deliverable via GET webhooks. See [Cart and checkout](./cart-and-checkout.md)
- `shipment.shipped`, `shipment.delivered`: shipments of withdrawn goods (`id`, `shipmentNumber`, `userId`, `status`, carrier, tracking number and link, dates, contents as request ids, article ids and quantities; never the delivery address; see [Shipments](./shipments.md))
- `subscription.confirmation_pending`, `subscription.confirmed`, `subscription.declined`: orders of plans with confirmation handling (same payload as the other `subscription.*` events)
- `warehouse.created`, `warehouse.updated`, `warehouse.deleted`, `warehouse.compartment.created`, `warehouse.compartment.updated`, `warehouse.compartment.deleted`: storage locations (`id`, `code`, `warehouseId`, `isActive`; never names, descriptions or addresses)
- `cost_center.created`, `cost_center.updated`, `cost_center.deleted`, `cost_center.budget.saved`, `cost_center.budget.deleted`, `cost_center.assignment.updated`, `cost_center.reallocation.booked`, `cost_center.reallocation.reversed`, `cost_center.allocation_key.created`, `cost_center.allocation_key.updated`, `cost_center.allocation_key.deleted`, `cost_center.allocation.booked` (manual and automatic runs), `cost_center.allocation.reversed`; scoped to the written tenant, internal controlling data (see [Cost accounting](./cost-accounting.md))
- `invoice.tax_mode_applied` (non-domestic tax modes at issue time)
- `payment.initiated`, `payment.succeeded`, `payment.failed`
- `payment.auto_initiated`, `payment.auto_retry_scheduled`, `payment.auto_exhausted`
- `auto_billing.enabled`, `auto_billing.disabled`
- `payment_method.attached`
- `customer_trust.level_changed`, `supplier_trust.level_changed`, `employee_trust.level_changed`: the trust traffic light of a profile changed (see [Profile Trust Score](./customer-trust-score.md))
- `customer_profile.created`, `customer_profile.updated`, `customer_profile.deleted`: identifiers only (`profileId`, `userId`, `customerNumber`, `language`)
- `customer_profile.custom_data_added`, `customer_profile.custom_data_updated`, `customer_profile.custom_data_deleted`
- `supplier_profile.created`, `supplier_profile.updated`, `supplier_profile.deleted`
- `supplier_profile.custom_data_added`, `supplier_profile.custom_data_updated`, `supplier_profile.custom_data_deleted`
- `supplier_invoice.created`, `supplier_invoice.issued`, `supplier_invoice.voided`
- `supplier_invoice.updated`, `supplier_invoice.deleted`: a supplier invoice draft was edited or deleted (`invoiceId`, `supplierId`)
- `supplier_invoice.marked_paid`, `supplier_invoice.marked_unpaid`, `supplier_invoice.document_uploaded`
- `datev.creditor_range_exhausted`
- `supplier_creditor.allocated`
- `subscription.created`, `subscription.updated`, `subscription.cancel_scheduled`, `subscription.canceled`, `subscription.resumed`, `subscription.period_charged`
- `subscription.config_change_requested`, `subscription.config_changed`, `subscription.config_change_failed`
- `subscription.provisioned`, `subscription.provision_failed` (itemId plus hostname/service/providerReference or errorMessage; never secrets). `subscription.provisioned` also carries `osImage`, the canonical OS image id the server was created from (`null` for providers without OS image support)
- `subscription.ssh_access_granted` (metadata only: subscription/item ids, hostname, grantedAt — never the private key)
- `addon.activated`, `addon.deactivated`, `addon.provision_failed`, `addon.teardown_failed`
- `addon.collection_failed` (webhook-only; no email — an add-on module could not collect information from the service, e.g. Containers Docker data, antivirus, update or network status)
- `addon.action_performed` (webhook-only; no email — an add-on module ran an action on the service, e.g. The Containers add-on started a container or removed an image)
- `addon.notice` (webhook and live notification; no email — an add-on, provider, stack or script module reported a state change of a service, e.g. `update_manager.reboot_required` or `antivirus.signatures_outdated`)
- `addon.notice_resolved` (webhook only; no email — the condition of an earlier warning or error notice is over, e.g. the virus scanner runs again or no security updates are pending anymore)
- `meter.created`, `meter.updated`, `meter.deleted`
- `service_plan.meter_attached`, `service_plan.meter_updated`, `service_plan.meter_detached`
- `addon.meter_attached`, `addon.meter_updated`, `addon.meter_detached`
- `service_type.meter_attached`, `service_type.meter_updated`, `service_type.meter_detached`
- `service_type.allowed_providers_changed`, `service_plan.allowed_providers_changed` (see [Customer provider selection](./customer-provider-selection.md))
- `service_plan.allowed_os_images_changed` (webhook-only; no email): customer OS selection or the allowed OS images of a plan changed. Payload: `servicePlanId`, `servicePlanName`, `tenantId`, `serviceTypeId`, `previousAllowCustomerOsImageSelection`, `previousAllowedOsImages`, `nextAllowCustomerOsImageSelection`, `nextAllowedOsImages` (canonical image ids). Sent on create when the flag is on or the list is not empty, and on update when either changed (see [Customer operating system selection](./customer-os-image-selection.md))
- `service_type.created`, `service_type.updated`, `service_type.deleted`, `service_plan.created`, `service_plan.updated`, `service_plan.deleted`, `addon.created`, `addon.updated`, `addon.deleted`, `script.created`, `script.updated`, `script.deleted`: catalog CRUD (see below; script payloads carry `id`, `key`, `name`, `provisioningMode`, `isActive`, `integrated` and `moduleKey`, never templates or environment variables)
- `promotion.created`, `promotion.updated`, `promotion.deactivated` (the delete route deactivates), `promotion.redemption.created` (see [Promotions](./promotions.md))
- `backorder.created`, `backorder.fulfilled`, `backorder.canceled` (see [Backorders](./backorders.md))
- `dunning_level.updated`: the tenant dunning levels were replaced or reset (see [Dunning and collection](./dunning.md))
- `service_plan.price_recalculated`, `subscription.price_changed` (see [Automatic price recalculation](./automatic-price-recalculation.md))
- `subscription.service.renamed`, `subscription.service.started`, `subscription.service.stopped`, `subscription.service.restarted`, `subscription.service.suspended`, `subscription.service.unsuspended`, `subscription.service.removed` (see [Service details](./service-details.md))
- `subscription.service.deletion_failed`: the server of an ended service could not be deleted on the platform's provider account and the first retry failed too (`subscriptionId`, `subscriptionNumber`, `itemId`, `providerId`, `providerReference`, `attempts`; sent once per server, no provider error text)
- `subscription.service.deletion_resolved`: a server reported before is gone (same fields without `attempts`, plus `resolution`: `deleted` or `marked_deleted`)
- `usage.recorded`, `usage.updated`, `usage.deleted` (high volume; no email)

`subscription.period_charged` may include `meterCharges[]` (`meterId`, `attachmentType`, optional `addonId`, `aggregatedValue`, `effectiveIncludedUsage`, `billableValue`, charge amounts) with `currency` (the subscription currency, EUR by default). `subscription.created` with add-ons adds `addonsCurrency` for the add-on `periodPrice` values, and `subscription.price_changed` carries the subscription `currency`. Meter catalog and attachment events include `defaultIncludedUsage` / `includedUsage` where applicable. See [Usage meters](./usage-meters.md).

Plans with `serviceTypeId: null` (billing-only, no deployment) do not emit `subscription.provisioned` / `provision_failed`; fulfillment is immediate and silent, same as other non-cloud providers. Orders still emit `subscription.created`.

Catalog CRUD emits `service_type.*`, `service_plan.*` and `addon.created|updated|deleted`. Payloads carry metadata only: service types `id`, `key`, `name`, `isActive`; plans `id`, `name`, `serviceTypeId` (`null` for plans without a service type), `isActive`, `billingIntervalType`, `billInAdvance`; addons `id`, `key`, `name`, `implementationType`, `isActive`, `billingIntervalType`. Provider config, defaults, schemas, scripts and prices are never included; `*.deleted` may carry only the `id`. Creating a service type or plan still emits `*.allowed_providers_changed` (previous lists empty) in addition to `*.created`; consumers that only need one of them can ignore the other. `addon.created|updated|deleted` concern the catalog addon; `addon.activated|deactivated|...` concern an addon of a subscription. See [Service Types and Plans](./service-types-and-plans.md#plans-without-a-service-type-null).

Addon payloads include subscription id/number, plan id/name, addon id/key/name, and status timestamps. Config snapshots and secrets are never included. See [Addons](./addons.md).

`addon.collection_failed` also includes `itemId` and a generic `errorMessage` (never Docker stdout or SSH material). `addon.action_performed` carries `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `action`, `resourceType` and `resourceId`; actions on swarms use the resource types `swarm_swarm`, `swarm_node`, `swarm_stack` and `swarm_service`. See [Containers](./container-manager.md).

`addon.notice` carries `moduleKey`, `code` (`<module>.<code>`, e.g. `update_manager.security_updates_pending`), `severity` (`success`, `info`, `warning`, `danger`), `subscriptionId`, `itemId` (both `null` for notices without a service) and `params` (ids, names and counts only). Notices are sent on state transitions and limited to 20 per module and service per minute.

`addon.notice_resolved` carries `moduleKey`, `code` (the code of the original notice, e.g. `antivirus.daemon_inactive`), `subscriptionId` and `itemId`. It is sent only when an open notice of that code and service was resolved (see [Notifications](./notifications.md#resolution)). Like `addon.notice`, it is never delivered via `GET`.

Config-change payloads carry the subscription payload plus `configChangeId`, `appliedSteps` (step keys such as `serverType` or `addonAdd:<addonId>`), `billingOutcome` (`none` | `charged` | `credited` | `deferred`), and `errorCode`. The requested payload is never included because addon configuration can hold credentials.

Subscription payloads include `billInAdvance` and `billingIntervalType`. **Breaking:** cancel requests emit `subscription.cancel_scheduled`; `subscription.canceled` is reserved for final teardown. See [Advance billing and yearly interval](./advance-billing-and-yearly-interval.md).

Admin instant cancel (like statutory withdrawal accept) emits `subscription.updated` when queued, then `subscription.canceled` on teardown. Prepaid unused-period refunds reuse withdrawal refund accounting; the final event stays canceled (not a separate withdrawn type). See [Subscriptions — Admin instant cancel](./subscriptions.md#admin-instant-cancel).

Payment success/failure payloads may include `mode` (`checkout` | `auto`). Auto-billing events are documented in [Auto-Billing](./auto-billing.md).
`customer_trust.level_changed` (`userId`, `profileId`), `supplier_trust.level_changed` (`profileId`, `supplierNumber`) and `employee_trust.level_changed` (`userId`, `profileId`) only include these identifiers plus `previousLevel`, `level` and `score`; they never include address fields or other PII. They fire only when a stored level changes, not on the first computation of a profile.
`customer_profile.created` / `updated` / `deleted` never include address, contact or tax fields. Fetch the profile through the API (`customer_profile:read`) when you need them. `customer_profile.updated` fires for customer self-service and admin edits, for billing currency changes (admin or customer; payload adds `changed: ["currency"]`) and when an admin marks the VAT ID as validated (`changed: ["vat_id_validated"]`). `customer_profile.custom_data_*` events include `profileId`, `userId`, and `key` only — custom data values are never included in webhook payloads.

Dunning and collection payloads carry identifiers and amounts only, never addresses or the case file: `dunning_notice.issued` has `noticeId`, `noticeNumber`, `invoiceId`, `invoiceNumber`, `level`, `levelName`, `noticeDate`, `deadline`, `currency`, `principalDue`, `chargesOpen`, `totalDue`; `dunning_case.*` have `caseId`, `invoiceId`, `invoiceNumber`, `status`, `level`, `nextActionOn`, `pausedUntil`, `closeReason`, `collectionCaseId` (`charges_waived` adds `waived`); `collection_case.*` have `caseId`, `caseNumber`, `invoiceId`, `invoiceNumber`, `provider`, `status`, `outcome`, `currency`, `principalAmount`, `chargesAmount`, `recoveredAmount`, `commissionAmount`, `handedOverAt`, `closedAt` (`failed` adds `reason`, `payout_recorded` adds `amount` and `commission`). Excluding a customer from dunning emits `customer_profile.updated` with `userId` and `dunningBlocked`.

`subscription.service.suspended` carries `subscriptionId`, `itemId`, `source` (`admin` or `dunning`) and `suspendedAt`; `subscription.service.unsuspended` carries `subscriptionId`, `itemId` and the `source` of the lifted suspension. The admin's reason is never included. See [Service details](./service-details.md#suspension).

`supplier_profile.*` and `supplier_invoice.*` events are tenant-scoped admin operations; `client_id` is omitted. Custom data values are never included. See [Supplier profiles](./supplier-profiles.md) and [Supplier invoices](./supplier-invoices.md).

`employee_profile.*` events are tenant-scoped admin operations; `client_id` is omitted. `created` / `updated` / `deleted` carry `profileId`, `userId`, `employeeNumber` and `language` (`updated` adds `changed`, the changed field names; a changed internal hourly cost rate is listed as `hourlyCostRate`, never its value); `employee_profile.custom_data_*` carry `profileId`, `userId` and `key` only. No address, contact or custom data values. See [Employee profiles](./employee-profiles.md).

`supplier_creditor.allocated` fires when DATEV export assigns a new creditor account to a supplier. It includes `tenantId`, `supplierId` and `creditorNumber` (no address fields).

`supplier_profile.custom_data_*` events include `profileId` and `key` only (no values).

### Customer references

- `customer_reference.created`, `customer_reference.updated`, `customer_reference.deleted`: registry entries of a customer's references (`customerReference`: `id`, `userId`, `kind`, `value`, `issuedOn`, `validUntil`, `createdByAdmin`)
- `reference_document.uploaded`, `reference_document.deleted`: documents backing a reference or a supplier invoice (`referenceDocument`: `id`, `ownerType` `customer_reference` | `supplier_invoice`, `ownerId`, `userId`, `contentType`, `byteSize`, `uploadedByAdmin`; no file name)

Payloads of `offer.*`, `invoice.*`, `subscription.*`, `project.*` and `article_order.*` events include `customerReferences` (`orderReference`, `orderDate`, `contractReference`, `projectReference`, `buyerReference`, or `null`). Unlike other free text, reference values are part of payloads on purpose: a purchase order number is the business identifier integrations (ERP, procurement) match documents by. See [Customer references](./customer-references.md).

### Customer cloud accounts

- `customer_cloud_account.created`, `customer_cloud_account.updated`, `customer_cloud_account.deleted`: a customer's own cloud provider accounts (`customerCloudAccountId`, `userId`, `name`, `providerId`, `status`, `isActive`, `verificationErrorCode`; never credentials)
- `customer_cloud_account.verified`, `customer_cloud_account.verification_failed`: result of a credential verification (same fields)
- `customer_dns_account.created`, `customer_dns_account.updated`, `customer_dns_account.deleted`, `customer_dns_account.verified`, `customer_dns_account.verification_failed`: a customer's [own DNS accounts](./dns-manager.md#own-dns-accounts) (`customerDnsAccountId`, `userId`, `name`, `providerType`, `status`, `isActive`, `verificationErrorCode`; never credentials)
- `customer_cloud_account.locked`, `customer_cloud_account.unlocked`, `customer_dns_account.locked`, `customer_dns_account.unlocked`: staff locked or unlocked the account (same fields as the other events of that account)
- `subscription.service.left_in_customer_cloud`: the teardown could not delete the server in the customer's cloud account (`subscriptionId`, `subscriptionNumber`, `itemId`, `customerCloudAccountId`, `providerReference`)

### Documents and e-signatures

- `document.created`, `document.updated`, `document.deleted`: drafts created, changed or deleted
- `document.sent` (sent for signature), `document.completed` (final PDF archived; adds `documentIdShort`), `document.declined`, `document.voided`, `document.expired`
- `document.delivered`: final copy sent to the customer via the spooler (adds `channel`: `email` | `letter`)
- `document.party.invited`, `document.party.viewed`, `document.party.signed`, `document.party.declined`: party events
- `document_template.version_published`, `document_building_block.version_published`: a version was published (`templateId` or `buildingBlockId`, `number`, `version`, `versionId`, `languages`)

Document payloads: `documentId`, `number`, `status`, `language`, `source`, `templateId`, `templateVersionId`, `customerUserId`, `sentAt`, `expiresAt`, `completedAt`, and where relevant `counts` (`signers`, `signed`, `copyRecipients`). Party events add `partyId`, `roleKey`, `kind`, `action`, `partyStatus`, `signingOrder`, `userId` and `method`. Titles, names, emails, field values, decline or void reasons, IP addresses and signature evidence are never included. See [Documents and e-signatures](./documents-and-signatures.md).

### Identity

- `user.created`, `user.updated`, `user.deleted` (shared identity events, same names as Agenstra; `client_id` is omitted)
- `mcp.settings_updated`: an administrator changed the settings of the [MCP server](./mcp-server.md)

### Projects

- `project.created`, `project.updated`, `project.deleted` (payload includes `billingCurrency`: frozen by the first bill, `null` before)
- `project.effort_billed` (bill effort: invoice, time and travel amounts; `currency` is the billing currency of the invoice, `hourlyRateNet`, `travelPricePerKmNet` and `travelPricePerHourNet` are the applied rates in it; see [Projects](./projects.md#bill-effort))

### Project milestones

- `milestone.created`, `milestone.updated`, `milestone.deleted`

### Project time entries

- `time_entry.created`, `time_entry.updated`, `time_entry.deleted` (payload includes `employeeUserId`: whose hours these are, `null` = the recording account; never the internal cost rate)

### Project tickets

- `ticket.created`, `ticket.updated`, `ticket.deleted`
- `ticket.comment.created`
- `attachment.created`, `attachment.deleted`: payload carries `ownerType: "ticket"`, `ownerId` (ticket id), `ticketId`, `projectId`, `fileName`, `contentType`, `byteSize` and `createdByUserId`

Ticket payloads include metadata only; full ticket body content is not included in webhook events.

**Subtasks:** Subtasks are tickets with a `parentId`. Adding a subtask publishes `ticket.created` (with `parentId`). Removing a subtask publishes `ticket.deleted`. Reparenting publishes `ticket.updated`. The parent ticket does not receive a separate event when children change.

**Comments:** Adding a comment publishes `ticket.comment.created`. There is no comment update/delete API, so no corresponding webhook events.

Settlement-driven events from bank reconciliation and the processor sync (`payment.succeeded`, `invoice.paid`, `invoice.credited`, `invoice.unpaid`, `supplier_invoice.marked_paid`, `supplier_invoice.marked_unpaid`) add `source` (`bank_match` | `processor_sync`), `bankTransactionId` and `matchMode` (`manual` | `auto` | `rule`; `null` for an undone match). `payment.succeeded` from a bank match also carries `settlementId` and `amount`. Payment, admin and webhook paths keep publishing as before, so every change is published once.

### Postal letters and spooler

- `letter.submitted` (handed to the postal provider), `letter.sent`, `letter.delivered`, `letter.undeliverable`, `letter.action_required`, `letter.canceled`: one event per provider status (see [Postal delivery](./postal-delivery.md)). Payload: `letterId`, `provider`, `externalId`, `status`, `previousStatus`, `documentType`, `documentId`, `documentNumber`, `supplementary`, `pageCount`, `documentEffect` (`released` | `claimed` | `null`). The recipient address, country and the provider's reason are never included.
- `spool_job.completed`, `spool_job.failed` (final failures only, after the last retry), `spool_job.canceled` (see [Spooler](./spooler.md)). Payload: `spoolJobId`, `kind`, `outputTarget`, `status`, `documentType`, `documentId`, `attempts`, `createdByUserId`, `finishedAt`; `failed` adds `errorCode` (`retries_exhausted` | `permanent_error` | `no_handler`). Title, payload, file name and error text are never included.

Both are scoped to the tenant of the letter / job; `client_id` is the customer for letters and omitted for spool jobs.

### DNS

- `dns_zone.created`, `dns_zone.updated` (also plan offers changed), `dns_zone.deleted`, `dns_zone.verified` (status and nameservers refreshed): zone administration (see [DNS](./dns-manager.md)). Payload: `id`, `name`, `kind`, `providerType`, `status`, `isServiceHostnameZone`.
- `dns_zone.activated` (delegated, records live), `dns_zone.expiring` (unused domain is removed soon, `removalAt`), `dns_zone.expired` (removed), `dns_zone.records_left` (`records`: records of an ended service that could not be deleted in the customer's own DNS account): state of customer domains. Same payload.
- `dns_zone.grant.created`, `dns_zone.grant.updated`, `dns_zone.grant.deleted`: a zone or subdomain granted to a service, its access changed, or released. Payload: `id`, `subscriptionId`, `zoneId`, `scope`, `label` (subdomains only), `access`, `origin`.
- `dns_zone.record.created`, `dns_zone.record.updated`, `dns_zone.record.deleted`: record changes through the DNS add-on. Payload: `subscriptionId`, `grantId`, `zoneId`, `recordId`, `recordType`, `name`, `actor` (`admin` | `customer`). Record content is never included.

### Host management add-ons

Ids, counts and names only; never scan output, file paths, signature names, package logs or rule details beyond ids. Actions of these modules also send `addon.action_performed` (see above).

- `antivirus_scan.completed`, `antivirus_scan.failed`: an antivirus scan finished or failed (not sent for canceled scans). Payload: `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `scanId`, `kind` (`manual` | `scheduled`), `status`, `infectedFiles`, `scannedFiles`.
- `antivirus_threat.detected`: a scan found infected files. Payload: `subscriptionId`, `itemId`, `addonKey`, `moduleKey`, `scanId`, `kind`, `infectedFiles`. Also sends the `antivirus-threat-detected` email (routing group Service). See [Antivirus](./antivirus.md).
- `system_update.completed`, `system_update.failed`: a package task finished (refresh, upgrade, install, remove, hold, unhold, automatic updates, tooling install or uninstall; reboots send none). Payload: `subscriptionId`, `itemId`, `runId`, `addonKey`, `moduleKey`, `action`, `manager`, `packageCount`, `exitCode`. See [Updates](./update-manager.md).
- `firewall_rule.created`, `firewall_rule.deleted`: a firewall rule was added or removed through the Network add-on. Payload: `subscriptionId`, `itemId`, `ruleId`, `backend`.
- `network_change.applied`, `network_change.rolled_back`: a network or firewall change was confirmed, or rolled back because the server was not reachable afterwards. Payload: `subscriptionId`, `itemId`, `changeId`, `kind`. See [Network](./network-manager.md).
- `interconnect_network.created`, `interconnect_network.updated`, `interconnect_network.deleted`: an Interconnect network was created, changed (name, defaults, routing) or deleted. Payload: `networkId`, `name`, plus `changes` (updated: the changed field names).
- `interconnect_member.joined`, `interconnect_member.left`, `interconnect_member.failed`: a server finished joining a network (or an external device was added), a member left, or a server could not join. Payload: `networkId`, `memberId`, `kind` (`server` | `external`), `subscriptionId`, `itemId` (servers), `errorMessage` (failed: a fixed text, never host output).
- `interconnect_link.up`, `interconnect_link.down`: a link between two members came up or went down (collect job). Payload: `networkId`, `linkId`, `memberAId`, `memberBId`, `interfaceName`, `transport`, `subscriptionId`, `itemId` (the reporting server).
- `interconnect_peering.requested`, `interconnect_peering.accepted`, `interconnect_peering.revoked`: a peering invitation was created, accepted or revoked; accepted and revoked go to both network owners (`client_id` is the owner of `networkId`). Payload: `peeringId`, `networkId`, `peerNetworkId` (accepted). Accepted also sends the `interconnect-peering-accepted` email to both owners, revoked the `interconnect-peering-revoked` email to the other side (both sides when an administrator revokes; routing group Service). Never the invitation token, keys or pre-shared keys. See [Interconnect](./interconnect.md).
- `app_installation.installed`, `app_installation.updated`, `app_installation.uninstalled`, `app_installation.failed`, `app_installation.taken_down`: an Application Store installation was installed, changed (update, settings change, redeploy), removed, failed (an operation, or its containers stopped running) or its version was withdrawn by the publisher. Payload: `installationId`, `subscriptionId`, `itemId` (both null in a swarm, which has `swarmId` instead), `app`, `name`, `version`, plus `previousVersion` (updated), `operation`, `errorMessage` (failed: a short text) and `reason` (taken down). Never values, secrets or outputs. Failed also sends the `app-installation-failed` email (routing group Service). See [Application Store](./application-store.md).
- `app_repository.synced`, `app_repository.sync_failed`: a template repository was fetched and verified, or could not be fetched or verified (tenant-wide, no `client_id`). Payload: `repositoryId`, `name`, plus `commit`, `apps`, `versions`, `installable` (synced) or `errorMessage` (failed).
- `backup.completed`, `backup.failed`: a backup of a service finished or failed. Payload: `backupId`, `subscriptionId`, `itemId`, `serviceName`, `planId`, `planName`, `targetName`, `kind` (`backup` | `safety`), `mode` (`incremental` | `full`), `status`, `bytesTotal`, `bytesAdded` and `errorCode` (failed: a fixed code). Failed also sends the `backup-failed` email (routing group Service). See [Backups](./backups.md).
- `backup.overdue`: a plan had no usable backup for twice its interval (once until the next usable backup). Payload: `subscriptionId`, `itemId`, `serviceName`, `planId`, `planName`, `lastSuccessAt`. Also sends the `backup-overdue` email (routing group Service).
- `backup_restore.completed`, `backup_restore.failed`: a backup was restored to a service, or the restore failed. Payload: `restoreId`, `backupId`, `subscriptionId`, `itemId`, `serviceName`, `scope` (`server` | `files` | `volumes` | `projects` | `dump`), `status`, `errorCode`.
- `backup_target.missing`: backups are enabled on a service, but its customer has no backup target. Payload: `subscriptionId`, `itemId`, `serviceName`. None of the backup events carry addresses, credentials, file names or output.
- `alert.triggered`, `alert.resolved`: an alert of a service started or ended. The payload is listed on [Alerts](./alerts.md); it carries names, numbers and codes, never addresses of channels.

### Domains

- `domain.activated`, `domain.failed`, `domain.renewed`, `domain.renewal_failed`, `domain.expiring`, `domain.expired`, `domain.verification_required` (the owner has to confirm the contact data), `domain.transfer_out` (a transfer to another registrar started), `domain.ended`: lifecycle of a domain (see [Domains](./domains.md)). Payload: `domainId`, `name`, `subscriptionId`, `itemId`, `providerId`, `action` (`register` | `transfer` | `connect`), `status`, `expiresAt`, `errorCode` (a fixed code). Never contact data, transfer codes or credentials. Everything except `domain.renewed` also sends an email (routing group Service).

### Node agents

- `node_agent.enrolled`, `node_agent.online` (back after an offline report), `node_agent.offline` (silent longer than `BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS`), `node_agent.key_rotated`, `node_agent.revoked`: lifecycle of the node agent of a service (see [Node agent](./node-agent.md)). Payload: `nodeAgentId`, `subscriptionItemId`, `subscriptionId`, `hostname`, plus `agentVersion` (enrolled), `lastSeenAt` (offline) or `reason` (revoked). `client_id` is the service owner.
- `node_action.failed`: a durable node action (provisioning script, add-on script, stack update, Docker setup, agent update) failed, timed out or expired. Payload: `nodeAgentId`, `subscriptionItemId`, `subscriptionId`, `hostname`, `actionId`, `purpose`, `exitCode`, `error`. Scripts and their output are never included.

### Accounting

Scoped to the tenant of the written record (records without a tenant, such as charts, fiscal years and VAT returns, use the tenant of the request); `client_id` is omitted. Payloads carry ids, numbers, dates, amounts, currencies and statuses only: never counterparty names, IBANs, purpose texts, booking descriptions, account or asset names, file names or error texts (see [Accounting](./accounting.md#webhooks)).

- `accounting.journal_entry.posted`, `accounting.journal_entry.reversed`: manual bookings and reversals made in the console or API (automatic postings do not publish)
- `accounting.posting_issue.created` (first failed attempt of a posting), `accounting.posting_issue.resolved` (an open issue was booked later)
- `accounting.bank_import.completed`, `accounting.bank_import.failed`, `accounting.bank_import.rolled_back`
- `accounting.bank_transaction.matched` (`matchMode` `manual` | `auto` | `rule`, `targets[]` of `{ type, id }` with `type` `invoice` | `supplier_invoice` | `account`, the ledger account number as `id`), `accounting.bank_transaction.unmatched`, `accounting.bank_transaction.ignored`
- `accounting.financial_account.sync_failed`: the processor sync of a financial account failed (`errorCode: "processor_sync_failed"`)
- `accounting.period.locked` (one event per period, also when a VAT return submission locks periods), `accounting.fiscal_year.opened`, `accounting.fiscal_year.closed`
- `accounting.vat_return.computed`, `accounting.vat_return.submitted`, `accounting.vat_return.paid` (figures, filing reference and notes are never included)
- `accounting.account.created`, `accounting.account.updated`, `accounting.account.deleted`, `accounting.chart.created`, `accounting.chart.accounts_imported` (`count` of created and updated accounts)
- `accounting.fixed_asset.created`, `accounting.fixed_asset.disposed`, `accounting.depreciation.booked` (one event per depreciation run that booked anything: `through`, `assetCount`, `amount`, `currency`)

### Fleet

Scoped to the written tenant, internal data (see [Vehicles and logbook](./vehicles.md#webhooks)):

- `vehicle.created`, `vehicle.updated`, `vehicle.deleted`
- `vehicle.trip.created`, `vehicle.trip.updated`, `vehicle.trip.voided`
- `vehicle.fuel_entry.created`, `vehicle.fuel_entry.updated` (notes or supplier invoice link changed), `vehicle.fuel_entry.voided`
- `vehicle.maintenance.created`, `vehicle.maintenance.updated`, `vehicle.maintenance.deleted` (maintenance plan items), `vehicle.maintenance.due`, `vehicle.maintenance.overdue`, `vehicle.maintenance.completed` (performed maintenance recorded), `vehicle.maintenance_record.deleted`
- `vehicle.licence_check.created`, `vehicle.licence_check.due`, `vehicle.licence_check.overdue`, `vehicle.licence_check.deleted`
- `vehicle.accident.created`, `vehicle.accident.updated`, `vehicle.accident.deleted`
- `vehicle.attachment.created`, `vehicle.attachment.deleted`

A manual odometer reading emits `vehicle.updated` with `changed: ["odometer"]`; attaching a GPX track emits `vehicle.trip.updated` with `changed: ["track"]`. Payloads carry ids, numbers, states, readings and amounts only; the driver appears as `driverUserId` (see [Breaking: thin payloads](#breaking-thin-payloads)).

Due and overdue events are sent once per due date by the daily job `vehicle-reminders.coordinator` (`BILLING_VEHICLE_REMINDERS_CRON`, default `15 6 * * *` in `BILLING_ACCOUNTING_TIMEZONE`).

### Settings and files

- `setting.updated`, `setting.deleted`: a settings override was written or reset. Payload: `key`, `level` (`tenant` | `global`), `tenantId` (`null` for the override of all tenants), `isSecret`. The value is never included, also not for non-secret settings.
- `file.created`: a document file was registered in the stored-file registry (generated or uploaded documents). Payload: `fileId`, `scope`, `tenantId`, `sha256`, `byteSize`. Storage key and file name are never included. Regenerating the content of an existing file does not emit the event.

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
  "billingCurrency": null,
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
  "employeeUserId": "manager-user-uuid",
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

### `invoice.sent`

```json
{
  "invoiceId": "invoice-uuid",
  "invoiceNumber": "INV-2026-00042",
  "userId": "customer-user-uuid",
  "documentKind": "invoice",
  "channel": "letter",
  "sentAt": "2026-12-01T09:00:00.000Z",
  "spoolJobId": "spool-job-uuid",
  "supplementary": false
}
```

`offer.sent` has `offerId`, `offerNumber`, `userId` and the same send fields; `dunning_notice.sent` has `noticeId`, `noticeNumber`, `invoiceId`, `level` and the send fields. Documents marked as sent outside Decabill use `channel: "manual"` and `spoolJobId: null`.

### `invoice.paid` (bank match)

```json
{
  "id": "invoice-uuid",
  "userId": "customer-user-uuid",
  "invoiceNumber": "INV-2026-00042",
  "status": "paid",
  "currency": "EUR",
  "totalGross": 119,
  "balanceDue": 0,
  "paidAt": "2026-12-01T12:00:00.000Z",
  "source": "bank_match",
  "bankTransactionId": "bank-transaction-uuid",
  "matchMode": "auto"
}
```

Other invoice fields (`subscriptionId`, `issuedAt`, …) are as for every invoice event.

### `letter.delivered`

```json
{
  "tenantId": "default",
  "letterId": "letter-uuid",
  "provider": "pingen",
  "externalId": "provider-letter-id",
  "status": "delivered",
  "previousStatus": "sent",
  "documentType": "invoice",
  "documentId": "invoice-uuid",
  "documentNumber": "INV-2026-00042",
  "supplementary": false,
  "pageCount": 3,
  "documentEffect": null
}
```

### `spool_job.failed`

```json
{
  "tenantId": "default",
  "spoolJobId": "spool-job-uuid",
  "kind": "document.send",
  "outputTarget": "postal",
  "status": "failed",
  "documentType": "invoice",
  "documentId": "invoice-uuid",
  "attempts": 3,
  "createdByUserId": "admin-user-uuid",
  "finishedAt": "2026-12-01T09:05:00.000Z",
  "errorCode": "retries_exhausted"
}
```

### `accounting.journal_entry.posted`

```json
{
  "tenantId": "default",
  "entryId": "entry-uuid",
  "entryNumber": 1042,
  "fiscalYearId": "fiscal-year-uuid",
  "periodId": "period-uuid",
  "postingDate": "2026-12-01",
  "documentDate": "2026-12-01",
  "documentNumber": "RE-77",
  "kind": "manual",
  "sourceType": "manual",
  "currency": "EUR",
  "total": 250,
  "reversalOfEntryId": null,
  "createdByUserId": "admin-user-uuid"
}
```

`accounting.journal_entry.reversed` describes the reversal entry (`reversalOfEntryId` is the reversed entry).

### `accounting.bank_transaction.matched`

```json
{
  "tenantId": "default",
  "transactionId": "bank-transaction-uuid",
  "financialAccountId": "financial-account-uuid",
  "importId": "import-uuid",
  "bookingDate": "2026-12-01",
  "valueDate": "2026-12-01",
  "amount": 119,
  "currency": "EUR",
  "matchStatus": "matched",
  "matchMode": "manual",
  "targets": [{ "type": "invoice", "id": "invoice-uuid" }],
  "journalEntryId": null,
  "userId": "admin-user-uuid"
}
```

### `accounting.bank_import.completed`

```json
{
  "tenantId": "default",
  "importId": "import-uuid",
  "financialAccountId": "financial-account-uuid",
  "format": "camt.053",
  "status": "completed",
  "statementCount": 1,
  "transactionCount": 42,
  "duplicateCount": 0,
  "matchedCount": 30,
  "uploadedByUserId": "admin-user-uuid",
  "completedAt": "2026-12-01T09:00:00.000Z"
}
```

### `accounting.vat_return.submitted`

```json
{
  "vatReturnId": "vat-return-uuid",
  "definitionKey": "DE-USTVA",
  "periodStart": "2026-11-01",
  "periodEnd": "2026-11-30",
  "status": "submitted",
  "vatBasis": "invoice",
  "currency": "EUR",
  "resultAmount": 1520.4,
  "functionalResultAmount": null,
  "computedAt": "2026-12-05T08:00:00.000Z",
  "submittedAt": "2026-12-05T08:10:00.000Z",
  "paymentEntryId": null
}
```

Other accounting payloads: `posting_issue.*` (`issueId`, `sourceType`, `sourceId`, `sourceEvent`, `attempts`, `resolvedAt`), `period.locked` (`periodId`, `fiscalYearId`, `periodIndex`, `startDate`, `endDate`, `status`, `lockedAt`, `lockedByUserId`), `fiscal_year.*` (`fiscalYearId`, `name`, `startDate`, `endDate`, `chartId`, `status`, `closedAt`, `closedByUserId`), `account.*` (`accountId`, `chartId`, `number`, `type`, `role`, `isActive`, `isAutomatic`), `chart.*` (`chartId`, `code`, `country`, `templateKey`, `accountLength`, plus `count`), `fixed_asset.*` (`assetId`, `assetNumber`, acquisition, depreciation and disposal figures, `status`, `supplierInvoiceId`), `financial_account.sync_failed` (`financialAccountId`, `kind`, `processor`, `currency`, `lastSyncedAt`, `errorCode`).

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

### `service_plan.created`

```json
{
  "id": "6f1b0c7e-3f4a-4b8e-9c1d-2a3b4c5d6e7f",
  "name": "Cloud S",
  "serviceTypeId": "1c9e3d55-4b9a-4f2e-8a3b-7d6c5b4a3f21",
  "isActive": true,
  "billingIntervalType": "month",
  "billInAdvance": true
}
```

### `promotion.redemption.created`

```json
{
  "promotionId": "0b5c4d3e-2f1a-4b9c-8d7e-6f5a4b3c2d1e",
  "redemptionId": "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d",
  "subscriptionId": "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a",
  "articleOrderId": null,
  "code": "SPRING26",
  "userId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
  "currency": "EUR"
}
```

A redemption belongs to a subscription or to an article order (checkout codes on shop articles): exactly one of `subscriptionId` and `articleOrderId` is set, the other one is `null`.

`promotion.created|updated|deactivated` carry `id`, `code`, `isActive`, `advantageType` (`fixed_amount_net`, `free_days`, `free_billing_periods` or `percentage`), `redeemableFrom`, `redeemableTo`, `maxTotalRedemptions`, `maxPerUserRedemptions`, `planScope`, `applicablePlanIds`, `articleScope`, `applicableArticleIds` and `subscriptionEligibility` (never the description or the advantage configuration).

### `backorder.fulfilled`

```json
{
  "backorderId": "5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b",
  "userId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
  "serviceTypeId": "1c9e3d55-4b9a-4f2e-8a3b-7d6c5b4a3f21",
  "planId": "6f1b0c7e-3f4a-4b8e-9c1d-2a3b4c5d6e7f",
  "status": "fulfilled",
  "subscriptionId": "3d2c1b0a-9f8e-4d7c-8b6a-5f4e3d2c1b0a"
}
```

`subscriptionId` is set on `backorder.fulfilled` only. The requested configuration, provider errors and failure reasons are never included.

### `dunning_level.updated`

```json
{
  "reset": false,
  "defaults": false,
  "levels": [
    { "level": 1, "daysAfterPrevious": 7, "paymentDeadlineDays": 10, "costReimbursement": 0 },
    { "level": 2, "daysAfterPrevious": 10, "paymentDeadlineDays": 7, "costReimbursement": 2.5 }
  ]
}
```

One event per replace or reset (`reset: true`, `defaults: true` with the built-in levels). Level names and notice texts are never included.

### `setting.updated`

```json
{
  "tenantId": "default",
  "key": "BILLING_DUNNING_ENABLED",
  "level": "tenant",
  "isSecret": false
}
```

### `file.created`

```json
{
  "tenantId": "default",
  "fileId": "2b1a0f9e-8d7c-4b6a-9f5e-4d3c2b1a0f9e",
  "scope": "invoices",
  "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
  "byteSize": 48213
}
```

### `vehicle.trip.created`

```json
{
  "tenantId": "default",
  "trip": {
    "id": "8c7b6a5f-4e3d-4c2b-9a1f-0e9d8c7b6a5f",
    "vehicleId": "4d3c2b1a-0f9e-4d8c-8b7a-6f5e4d3c2b1a",
    "vehicleNumber": "FZ-0003",
    "sequence": 412,
    "tripType": "business",
    "status": "complete",
    "source": "manual",
    "driverUserId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
    "startedAt": "2026-12-04T07:30:00.000Z",
    "endedAt": "2026-12-04T08:15:00.000Z",
    "durationMinutes": 45,
    "startOdometerKm": 48210,
    "endOdometerKm": 48262,
    "distanceKm": 52,
    "projectId": null,
    "billable": false,
    "invoiceId": null,
    "billedAt": null,
    "trackPointCount": 0,
    "revision": 1,
    "locked": false,
    "voidedAt": null,
    "missingFields": [],
    "createdAt": "2026-12-04T08:20:00.000Z",
    "updatedAt": "2026-12-04T08:20:00.000Z"
  }
}
```

### `inventory_lending.created`

```json
{
  "id": "1f0e9d8c-7b6a-4f5e-8d3c-2b1a0f9e8d7c",
  "status": "open",
  "overdue": false,
  "documentNumber": "LS-2026-0042",
  "articleId": "0e9d8c7b-6a5f-4e4d-9c2b-1a0f9e8d7c6b",
  "quantity": 1,
  "returnedQuantity": 0,
  "outstandingQuantity": 1,
  "borrowerUserId": "7e6d5c4b-3a2f-4e1d-9c8b-7a6f5e4d3c2b",
  "borrowerKind": "staff",
  "sourceCompartmentId": "6b5a4f3e-2d1c-4b0a-9f8e-7d6c5b4a3f2e",
  "dueDate": "2026-12-31",
  "movementIds": ["5a4f3e2d-1c0b-4a9f-8e7d-6c5b4a3f2e1d"],
  "createdAt": "2026-12-05T09:00:00.000Z",
  "returnedAt": null
}
```

`borrowerUserId` is `null` for borrowers without an account.

## Breaking: thin payloads

Fleet and inventory events used to carry the full API representation. They now carry ids, numbers, states, quantities, readings and amounts only; persons appear as user ids. Fetch the record through the API when you need more. Removed fields:

| Event                                                    | Removed fields                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vehicle.created`, `vehicle.updated`                     | `licensePlate`, `vin`, `vinCheckDigitValid`, `make`, `model`, `variant`, `color`, `modelYear`, `firstRegistrationOn`, technical data (`tankCapacityL`, `batteryCapacityKwh`, `seats`, `grossWeightKg`, `co2GKm`), `listPriceGross`, `currency`, `acquiredOn`, `disposedOn`, `initialOdometerKm`, `defaultDriverName`, `fixedAssetNumber`, `inventoryWarehouseCode`, `insurer`, `insurancePolicyNumber`, `expenseAccountNumber`, `costCenterNumber`, `notes`, to-do counters, `tenantId` inside `vehicle` (still on the envelope payload) |
| `vehicle.deleted`                                        | `licensePlate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `vehicle.trip.*`                                         | `licensePlate`, `driverName`, `startAddress`, `startLat`, `startLon`, `endAddress`, `endLat`, `endLon`, `waypoints`, `route`, `purpose`, `businessPartner`, `notes`, `projectName`, `invoiceNumber`, `billedAmountNet`, `trackDistanceKm`, `editableUntil`, `voidReason`, `odometerGapKm`                                                                                                                                                                                                                                                |
| `vehicle.fuel_entry.*`                                   | `licensePlate`, `station`, `address`, `lat`, `lon`, `driverName`, `supplierInvoiceNumber`, `consumptionPer100Km`, `notes`, `voidReason`, `attachmentCount`                                                                                                                                                                                                                                                                                                                                                                               |
| `vehicle.maintenance.due`, `vehicle.maintenance.overdue` | `title`, `licensePlate`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `vehicle.maintenance.completed`                          | `licensePlate`, `title`, `workshop`, `result`, `supplierInvoiceNumber`, `notes`, `attachmentCount`                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| `vehicle.licence_check.created`                          | `driverName`, `driverKey`, `licenceNumber`, `licenceClasses`, `issuingCountry`, `notes`                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `vehicle.licence_check.due`                              | `driverName`, `driverKey`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `vehicle.accident.created`, `vehicle.accident.updated`   | `licensePlate`, `address`, `lat`, `lon`, `driverName`, `tripSequence`, `description`, `circumstances`, `conditions`, `odometerKm`, `injuriesDescription`, `policeReportNumber`, `policeStation`, `otherParties`, `witnesses`, `damageDescription`, `insurer`, `insuranceClaimNumber`, `notes`, `attachments` (replaced by `attachmentCount`)                                                                                                                                                                                             |
| `vehicle.attachment.*`                                   | `fileName`, `caption`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `article.created`, `article.updated`                     | `description`, `manufacturer`, `manufacturerPartNumber`, `supplierArticleNumber`, `purchasePriceNet`, `salesPriceNet`, `averageCost`, weights and dimensions, `hsCode`, `countryOfOrigin`, `locationCount`, `requestedQuantity`                                                                                                                                                                                                                                                                                                          |
| `inventory_movement.created`                             | `articleName`, `source` and `target` (replaced by `sourceCompartmentId` / `targetCompartmentId`), `reference`, `note`, `serialNumbers` (replaced by `serialNumberCount`), `lending` (borrower name and kind), `performedByEmail`                                                                                                                                                                                                                                                                                                         |
| `inventory_lending.*`                                    | `article` (replaced by `articleId`), `borrower` (replaced by `borrowerUserId` / `borrowerKind`; name, email and customer number removed), `source` (replaced by `sourceCompartmentId`), `note`, `outstandingSerialNumbers`                                                                                                                                                                                                                                                                                                               |
| `withdrawal_request.*`                                   | `article` (replaced by `articleId`), `sourceLabel`, `availableQuantity`, `customerEmail`, `decisionNote`                                                                                                                                                                                                                                                                                                                                                                                                                                 |

## GET endpoints

Endpoints that use `GET` receive the event as query parameters. They cannot subscribe to events that carry personal, customer, supplier or financial data, or user content:

- Identity and projects: `user.*`, `project.*`, `milestone.*`, `time_entry.*`, `ticket.created|updated|deleted`, `ticket.comment.created`, `attachment.*`
- Customers and suppliers: `customer_profile.*`, `customer_trust.level_changed`, `supplier_trust.level_changed`, `vat_id.*`, `supplier_profile.*`, `supplier_invoice.*`, `employee_trust.level_changed`
- Billing: `invoice.*`, `credit_note.created`, `dunning_notice.*`, `dunning_case.*`, `collection_case.*`, `payment.*`, `payment_method.attached`, `auto_billing.*`, `offer.*`, `promotion.redemption.created`, `backorder.*`
- Subscriptions: `subscription.created|updated|canceled|cancel_scheduled|resumed|period_charged|price_changed|confirmation_pending|confirmed|declined`
- Shop: `article_order.*`
- Accounting: `accounting.*`
- Letters and spooler: `letter.*`, `spool_job.*` (document numbers and user ids)
- DNS: `dns_zone.*` (customer domains, subdomains and record names)
- Fleet and inventory: `vehicle.trip.*`, `vehicle.fuel_entry.*`, `vehicle.accident.*`, `vehicle.licence_check.*`, `inventory_lending.*`, `inventory_movement.created`, `withdrawal_request.*`
- Settings: `setting.*`

The migration `RemoveSensitiveEventsFromGetWebhooks1796240000000` removed these event types from existing `GET` endpoints. An endpoint left without events is disabled with a `disabledReason` (an empty subscription list never means "all events"); switch it to `POST` and choose the events again.

## Delivery and retries

Deliveries are queued on the `webhooks` BullMQ queue. Each delivery is retried up to **3 times** with exponential backoff (starting at 5 seconds). Every attempt is logged in the delivery history with its attempt number. The endpoint `consecutive_failures` counter increments only after all retries for an event are exhausted. Endpoints auto-disable after **10** consecutive failed events.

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
