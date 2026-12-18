<!-- nav: Offers -->

# Customer offers

Decabill customer offers let admins compose draft quotations for a customer, archive them as numbered PDF offers, and let customers accept or decline. Accepted offers provision subscriptions, projects, and invoices according to line type.

## Terminology

- **Archive** (offer) — finalize a draft: number, frozen prices and terms, PDF (not the same as invoice issuance). By default the offer is sent to the customer in the same step; it can also be archived without sending it.
- **Send** — deliver the offer PDF to the customer: emailed on archive, or later for an offer archived without sending, by email, as a physical letter or marked as sent outside Decabill (`sentAt` records when, `sentVia` how). Like invoices, archived offers are visible in the customer's account either way.
- **Pending** — `archived` status, sent, not expired, awaiting customer action.
- **History** — accepted, declined, expired, or revoked offers.

Offer numbers use the `OFF-{year}-{nnnnn}` pattern (see [Numbering](./numbering.md)).

## Lifecycle

See also the [offer lifecycle sequence diagram](../offers-lifecycle.mmd).

| Status     | Meaning                                                    |
| ---------- | ---------------------------------------------------------- |
| `draft`    | Admin-editable; not visible to customer                    |
| `archived` | Finalized; PDF stored; visible to the customer; may expire |
| `accepted` | Customer accepted (or admin recorded it); fulfillment runs |
| `declined` | Customer declined (or admin recorded it)                   |
| `expired`  | Past `expires_at` while still archived                     |
| `revoked`  | Admin revoked from `draft` or `archived`                   |

Revocation is allowed only in `draft` or `archived`. Terminal states cannot be revoked.

### Finalize and send

The console asks before archiving (row action or bulk **Archive**) whether to send the offer right away (default on) and whether to email the customer when it expires (default on). An offer archived without sending is shown as **Pending response (not sent)**; like a silently issued invoice it is still visible in the customer's account and can be accepted there, only the delivery is held back.

An unsent offer can be delivered later on one of three channels (row menu or the preview):

| Channel  | Endpoint                                      | What happens                                                                                                                                                                  |
| -------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`  | `POST /admin/billing/offers/{id}/send`        | Spooled: the offer PDF is emailed                                                                                                                                             |
| `letter` | `POST /admin/billing/offers/{id}/send-letter` | Spooled: the PDF is printed and posted by the tenant's postal provider (see [Postal delivery](./postal-delivery.md)); PAT scope `letters:admin` in addition to `offers:admin` |
| `manual` | `POST /admin/billing/offers/{id}/mark-sent`   | Nothing is sent: records that the offer went out another way; optional body `{ "sentAt": "<ISO date>" }`                                                                      |

Email and letter sends run as `document.send` jobs of the [Spooler](./spooler.md). The offer counts as sent as soon as the request returns (`sentAt` and `sentVia` are claimed atomically, so concurrent clicks send once and a second send is refused); the response carries `spoolJobId`. When the job fails for good or is cancelled, the offer is released and shows as unsent again; for letters the provider's later status can release it as well (see [Postal delivery](./postal-delivery.md#letter-lifecycle)).

Sending is refused (400, nothing changes) for offers that were already sent, are no longer archived or are past their expiry date, and, per channel, when the customer has no billing email address (email) or postal delivery is not configured, the issuer is incomplete or the customer's billing profile has no complete postal address (letter). Mark as sent only requires an archived, unsent offer; `sentAt` defaults to now, must not be in the future and not before the day the offer was archived. Audit entries: `offer.send` / `offer.send_letter` when the spooled send happened, `offer.mark_sent` for manual sends.

### Accept or decline for the customer

An offer that was not sent through the system has usually reached the customer another way, so admins can record the customer's answer: **Accept** and **Decline** (row menu or the preview) apply to exactly the offers the customer could answer in their account, sent or not: accept while archived and not past its expiry date, decline while archived. Both run the same checks and the same fulfillment as the customer path (accept also requires a complete customer profile). The status change is claimed atomically, so a customer and an admin answering at the same time (or a double click) fulfill the offer once; the loser gets a 400.

The accept dialog asks whether to send the customer the order confirmation and whether to send the invoices the acceptance issues right away (both default on). Sending means email, plus a letter for customers who prefer letters; documents not sent can be sent later from the offer or the invoices, and held invoices are sent when they are issued. The order confirmation is generated either way (see [Order confirmation](#order-confirmation)). Subscriptions created by plan lines send their usual subscription emails either way. The decline dialog asks whether to email a decline confirmation (default on); a customer declining in their account is not emailed. The audit log records these answers with `recordedByAdmin`, the admin user and the notification choice.

Revoking asks whether to notify the customer, like voiding an invoice: the checkbox defaults to on when the offer was sent, off otherwise (bulk revoke: on). The expiry email follows the choice made when archiving. Offers archived before this option existed keep their previous behaviour (sent, no expiry email).

## Order confirmation

Every acceptance (customer or admin) generates an **order confirmation**, numbered after the offer (`{offerNumber}-OC`, like `{invoiceNumber}-CN` for credit notes). It lists the accepted lines, totals and frozen terms, is dated at acceptance, refers to the offer, says who accepted it (customer, or recorded by an admin) and how each kind of position is billed (invoicing mode below, subscriptions, projects, open positions). Like the offer PDF it embeds ZUGFeRD XML with document type 325. It is stored next to the offer PDF (`customer/offers/{userId}/{offerId}-confirmation.pdf`), signed when stored-file signing is on, and listed in the file explorer.

The confirmation is emailed with the acceptance confirmation (`offer-accepted-confirmation`, PDF attached) and, for customers who prefer letters, posted as well (like invoices, also when no email could be queued; the letter is supplementary and does not mark the confirmation as sent). It is sent **before** the fulfillment runs: the acceptance is binding, so a failing line (`offer.line.fulfillment_failed`) never suppresses the confirmation or the `offer.accepted` event. An admin recording the acceptance with `notifyCustomer: false` (or a customer without billing email) leaves the confirmation unsent; it can be sent later by email or letter (`POST :id/confirmation/send`, `…/send-letter`). A PDF that cannot be rendered at acceptance is logged (`offer.confirmation.failed`) and rendered on the next download; offers accepted before order confirmations existed get theirs on first download (nothing is emailed).

## Invoicing of accepted offers

`invoicingMode` decides when the **standard and article lines** of an accepted offer are invoiced:

| Mode                  | On fulfillment of the lines                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `immediate` (default) | The invoice is issued and emailed right away (unchanged behaviour)                                                          |
| `delayed`             | A draft invoice is **held** and issued automatically `invoiceDelayDays` (1 to 365) later by the `offer-invoice-release` job |
| `manual`              | A draft invoice is **held** until an admin issues it                                                                        |

The global defaults come from `BILLING_OFFER_INVOICING_MODE` and `BILLING_OFFER_INVOICE_DELAY_DAYS` (default 14; Administration → Settings → Documents). Drafts can override both (offer editor: empty = default); the resolved values are frozen when the offer is archived and printed on the order confirmation.

Held drafts carry the offer (`offer_id`), its frozen payment / delivery terms and, for `delayed`, `scheduled_issue_at`. They are unnumbered and unbooked, invisible to the customer, and **locked**: lines and amounts match the accepted offer, so they cannot be edited or deleted. Admins can only issue one now (offer preview **Issue now**, the invoice list's **Issue**, or `POST :id/invoices/:invoiceId/issue`) or move its release date (`PATCH :id/invoices/:invoiceId`, `scheduledIssueAt: null` holds it until issued manually). Issuing numbers and books the invoice, sets the due date from the offer's terms, and emails it unless `notifyCustomer` is `false`. The lines count as fulfilled when the draft is held (`resultInvoiceId` points to it), and article withdrawals are requested right away.

The mode does not apply to plan lines (subscriptions bill per period), project lines, or standard lines billed to open positions (`billToOpenPositions` with a plan line). Lines with a future `scheduledAt` are fulfilled when due; the delay counts from then.

## Line types

| Type               | On acceptance                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| `standard`         | Invoice line (issued or held per `invoicingMode`) or open position (per offer flag)                                     |
| `article`          | Like `standard`, plus an inventory withdrawal request for the line's article and quantity ([Inventory](./inventory.md)) |
| `project_template` | Creates a customer project from stored template payload                                                                 |
| `plan_template`    | Creates a subscription using prepared plan/addon snapshots                                                              |

Subscriptions and open positions are billed in the customer's billing currency (EUR unless the customer has another one). `plan_template` lines and `billToOpenPositions` are therefore only allowed when the offer currency equals the customer's billing currency (`CustomerCurrencyService.resolve`); otherwise create, update, finalize (archive) and send answer 400 with the reason, and the console disables both options (with a hint) for such offers. Fulfillment checks again and fails the line instead of creating a subscription or open position in the wrong currency. Plan template lines of an offer in a currency other than EUR are priced in that currency (plan + addons, like the customer price preview; `pricingSnapshot` adds `currency` and `periodUnitPriceNet`), and the subscription created on fulfillment bills the accepted line price in that currency (open positions from the offer carry it too). EUR offers behave as before. Standard, article and project lines of offers in any currency are billed with an invoice in the offer currency.

### Project template pricing

A `project_template` payload carries the project's `hourlyRateNet`, optional `targetHours`, and a `pricingModel`:

| `pricingModel`     | Offer line amount                           | Created project                                    |
| ------------------ | ------------------------------------------- | -------------------------------------------------- |
| `hourly` (default) | `targetHours` (else 1) × `hourlyRateNet`    | Billed hourly, unlimited                           |
| `capped`           | `priceLimitNet` (maximum price), quantity 1 | Billed hourly, total never exceeds `priceLimitNet` |
| `fixed`            | `priceLimitNet` (fixed price), quantity 1   | Billed at the fixed price (at once or instalments) |

`priceLimitNet` is required for `capped` and `fixed`. Both values are stored in the template payload and applied to the project created on acceptance (see [Projects](./projects.md#pricing-models)).

Plan template lines store encrypted GCM snapshots (`effectiveConfigSnapshot`, `addonConfigsSnapshot`) at draft save time via `SubscriptionOrderPreparationService`.

Optional `scheduledAt` defers fulfillment to a BullMQ job.

## Admin API

Base path: `/admin/billing/offers` — scope `offers:admin`.

- List with pagination and `?search=` (OpenSearch + PostgreSQL ILIKE fallback)
- `GET /statistics` — pipeline KPIs (not invoice turnover)
- CRUD on drafts, `POST :id/archive` (`{ notifyCustomer?, notifyOnExpiry? }`, both default `true`), `POST :id/send`, `POST :id/send-letter` (also `letters:admin`), `POST :id/mark-sent` (`{ sentAt? }`), `POST :id/revoke` (`{ notifyCustomer? }`, default `true`)
- `POST :id/accept` (`{ notifyCustomer?, notifyInvoices? }`, both default `true`), `POST :id/decline` (`{ notifyCustomer? }`, default `true`): record the customer's answer
- `GET :id/confirmation/pdf`, `POST :id/confirmation/pdf/spool` (also `spooler:admin`), `POST :id/confirmation/send`, `POST :id/confirmation/send-letter` (also `letters:admin`): order confirmation of an accepted offer
- `POST :id/invoices/:invoiceId/issue` (`{ notifyCustomer? }`), `PATCH :id/invoices/:invoiceId` (`{ scheduledIssueAt }`): held invoices (also `invoices:admin`)
- Drafts take `invoicingMode` and `invoiceDelayDays` (null = global default)
- List items and details carry `sentAt`, `sentVia` (`email`, `letter`, `manual`; null while unsent), `canSend`, `notifyOnExpiry`, `canAccept`, `canDecline`, `acceptedByAdmin`, `confirmationNumber`, `confirmationSentAt`, `confirmationSentVia`, `canDownloadConfirmation` and `canSendConfirmation`; details also `invoicingMode`, `invoiceDelayDays`, `effectiveInvoicing` and `heldInvoices`
- `GET :id/pdf`, `GET :id/audit-logs`

## Customer API

Base path: `/offers` — scopes `offers:read`; accept/decline also require `offers:write`. Accepting is refused (403) while the tenant's dunning order block applies to the customer (see [Dunning and collection](./dunning.md#order-block-and-service-suspension)); admins can still record an acceptance.

- `GET /summary` — pending and history counts
- `GET /pending`, `GET /history` — full lists with optional `?search=`
- `GET /:id`, `GET /:id/pdf`
- `GET /:id/confirmation/pdf` — order confirmation of an own accepted offer (404 otherwise)
- `POST /:id/accept`, `POST /:id/decline`

List items carry `confirmationNumber` and `canDownloadConfirmation`; details also `invoicing` (`mode`, `delayDays`).

## Fulfillment

`OfferFulfillmentService` runs synchronously on accept (after the order confirmation) for immediate lines and via `offer-fulfillment` BullMQ jobs for scheduled lines. It may call:

- `SubscriptionService.createSubscriptionFromPrepared()`
- `ProjectsAdminService.create()`
- `InvoiceIssuanceService` (`immediate`), a held draft (`delayed` / `manual`), or open-position recording when `billToOpenPositions` is true

Created invoices reference `offer_id`. `OfferInvoiceReleaseService` issues held drafts: the `offer-invoice-release` coordinator (`OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL`, default 5 minutes) enqueues one unit per due draft and tenant; a draft issued or moved meanwhile is skipped, and a release racing an admin issues it once.

## PDF and e-invoice

Offer PDFs mirror invoice layout (`offer-pdf.template.html`). Embedded ZUGFeRD uses document type **325 (proforma invoice)** without payment means: EN 16931 has no quotation code (BR-CL-01), and 330 means "request for quote".

Offers carry optional payment and delivery terms (offer editor; empty = global default). They are frozen on archive, printed on the PDF, embedded in the XML, and carried over to the invoice created on acceptance. See [Payment and delivery terms](./document-terms.md).

Offers can also carry an optional free-text note (offer editor), printed on the PDF and embedded as document note (BT-22). Unlike the terms, the note is not carried over to the invoice. See [Document notes](./document-notes.md).

## Notifications and email

Webhook events: `offer.created`, `offer.updated` (draft edited), `offer.deleted` (draft deleted; `offerId`, `offerNumber`), `offer.sent` (sent by email, as a letter or marked as sent; `channel`, `sentAt`, `spoolJobId`), `offer.archived`, `offer.revoked`, `offer.accepted` (with `acceptedByAdmin`, `invoicingMode`, `invoiceDelayDays`, `confirmationNumber`), `offer.declined`, `offer.expired`, `offer.line.fulfilled`, `offer.line.fulfillment_failed`, `offer.confirmation.sent` (order confirmation sent; `confirmationNumber`, `channel`, `sentAt`, `spoolJobId`), `offer.invoice.held` (draft held or its release date moved; `invoiceId`, `totalGross`, `currency`, `scheduledIssueAt`) and `offer.invoice.released` (held draft issued; `invoiceId`, `invoiceNumber`, `releasedBy`: `schedule` or `admin`).

| Event            | Email template                | Attachment             | Sent when                                                                   |
| ---------------- | ----------------------------- | ---------------------- | --------------------------------------------------------------------------- |
| `offer.archived` | `offer-archived`              | Offer PDF              | Archived with notification, or sent later by email                          |
| `offer.accepted` | `offer-accepted-confirmation` | Order confirmation PDF | Customer accepted, or admin recorded it (or the confirmation is sent later) |
| `offer.declined` | `offer-declined-confirmation` | No                     | Admin recorded a decline with notification                                  |
| `offer.revoked`  | `offer-revoked`               | No                     | Revoked with notification                                                   |
| `offer.expired`  | `offer-expired`               | No                     | Expired, archived with the expiry notification                              |

The `offer.archived` webhook fires on archive whether or not the offer was sent to the customer.

## Customer references

Offers carry the customer's references ("your reference": purchase order, contract, project and buyer reference; see [Customer references](./customer-references.md)). Admins set known references and `customerReferenceRequired` on the draft; the customer gives or changes them when accepting (`POST /offers/:id/accept` with an optional `{ customerReferences }` body, or the admin acceptance with `customerReferences`). Given references are merged over the offer's own and the profile's standing order reference and frozen with the acceptance. 400 when an order reference is required (offer `customerReferenceRequired` or profile `orderReferenceRequired`) and none results.

The offer and the order confirmation print them as header cards ("Your reference", "Your order of", "Contract", "Project reference", "Buyer reference"); the embedded XML carries the order reference as BT-13 (instead of the document number), the contract as BT-12, the project as BT-11 and the buyer reference as BT-10. The fulfillment passes the references to the created subscriptions, projects, open positions and invoices. Responses (admin and customer) and `offer.*` webhook payloads include `customerReferences` and `customerReferenceRequired`.

## Search

Offers are indexed in the billing OpenSearch index (`entityType: offers`) with fields `offerNumber`, `status`, `userEmail`, `userId`, `id`. Reindex runs via the standard billing search reindex coordinator.

## Audit

Offer-scoped audit entries use `offer_id` on `billing_audit_logs`. Line-level preparation and fulfillment produce separate audit rows. Order confirmations log `offer.confirmation.generated` (or `.failed`) and `offer.confirmation_send` / `_letter`; held invoices log `offer.invoice.held`, `offer.invoice.rescheduled` and `offer.invoice.released`.

## UI

- Customer: `/offers` — two-lane pending/history layout (mirrors invoices)
- Admin: `/administration/offers` — batch-prefetch list, statistics lane, CRUD modals with line editor and the **Invoicing** card; the preview shows the invoicing and order confirmation, lists held invoices (**Issue now**, **Change release**) and downloads / sends the order confirmation
- Customer offer history: **Order confirmation** download for accepted offers and a note on when one-off positions are invoiced

## Related documentation

- [Invoices](./invoices.md)
- [Subscriptions](./subscriptions.md)
- [Projects](./projects.md)
- [Postal delivery](./postal-delivery.md)
- [Spooler](./spooler.md)
- [Numbering](./numbering.md)
- [Webhooks](./webhooks.md)
- [Email notifications](./email-notifications.md)
- [Search indexes](./search-indexes.md)
- [Customer profiles](./customer-profiles.md)
