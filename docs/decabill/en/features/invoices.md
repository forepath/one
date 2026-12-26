<!-- nav: Invoices -->

# Invoices

Invoice issuance, ZUGFeRD PDF generation, open position accumulation, and payment initiation for Decabill customers and administrators.

## Overview

Decabill stores invoices in PostgreSQL with immutable issued states. PDFs follow ZUGFeRD conventions with EN 16931 XML embedded. Customers pay via Stripe Checkout or auto-billing when enabled; admins can create manual invoices and adjust payment status.

### Currencies

Every invoice has a `currency` (ISO 4217, returned on list and detail responses). Subscription and open-position invoices are in the **subscription currency** (the customer's billing currency when the subscription was ordered, EUR by default); manual invoices, invoices from offers and project invoices use the currency of their source. Wherever no currency is given, **EUR** is assumed, so existing EUR-only installations behave as before.

New input accepts **known currencies only**: the active ISO 4217 codes (no funds, precious metals, SDR or test codes), shared by backend validation (`IsKnownCurrency`, trimmed and upper-cased, so `usd` works) and the console currency pickers (typeahead by code or name). This applies to manual invoices, supplier invoices, offers, projects, inventory articles, exchange rates, financial accounts and the currency settings (`BILLING_DEFAULT_CURRENCY`, `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`). Inbound e-invoices with an unknown `currencyID` are rejected; a missing `currencyID` means EUR. Documents stored earlier keep their code. Amounts are shown with the currency's own decimals (JPY none, KWD three). Reports, dashboards and accounting convert other currencies into the functional currency (see [Accounting: foreign currency](./accounting.md#foreign-currency)).

## Invoice Statuses

| Status           | Description                                              |
| ---------------- | -------------------------------------------------------- |
| `draft`          | Editable; admin manual invoices only                     |
| `issued`         | Finalized; line items and amounts immutable              |
| `paid`           | Settled, at least partly by cash (payments)              |
| `partially_paid` | Part of the balance is settled                           |
| `overdue`        | Past due date without full settlement                    |
| `credited`       | Settled by credit notes / customer credit only (no cash) |
| `written_off`    | Remaining balance written off as uncollectible           |
| `void`           | Voided; void document PDF available                      |

Dunning does not change the status: a dunned invoice stays `overdue` (or `partially_paid`) while its dunning case runs. Invoice responses carry the dunning state next to it: `dunningLevel` (highest notice level issued, `0` = none) and `dunningStatus` (`active`, `paused`, `in_collection`, `closed`, or `null` without dunning). Admin list items add `collectionCaseId` (open or last collection case). See [Dunning and collection](./dunning.md).

**Immutability:** Only `draft` invoices can be edited or deleted. Issued invoices can be voided while nothing was paid, credited or written off; otherwise settle the balance instead.

**Voided subscription periods:** A period whose invoice was voided is not billed again automatically. To bill it again, create an invoice for the subscription. Until then the period costs nothing: a cancellation refunds nothing for it, a price change neither charges nor credits it, and invoices of earlier periods stay untouched. Once there is a replacement invoice, refunds go to that one.

## Settlements

Balance due and status are derived from the invoice total and its **settlements** (`billing_document_settlements`, also used for supplier invoices):

| Settlement                                      | Effect on the balance | Created by                                                                                                                                                 |
| ----------------------------------------------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payment`                                       | −                     | Stripe webhook / auto charge (real amount and event time), admin _mark paid_ (optional partial `amount`, `paidAt`), bank reconciliation, processor sync    |
| `payment_reversal`                              | +                     | Admin _mark unpaid_ (reverses all cash received; credits stay applied — an invoice settled only by credit notes has no cash to reverse), undone bank match |
| `credit`                                        | −                     | Partial credit notes (withdrawal, configuration change, price recalculation)                                                                               |
| `refund`                                        | +                     | Processor refund of a customer credit, admin _refund_ (`POST /admin/billing/invoices/:id/refund`)                                                          |
| `write_off`                                     | −                     | Admin _write off_ (`POST /admin/billing/invoices/:id/write-off`)                                                                                           |
| `write_off_reversal`                            | −                     | A payment or credit note arrives after a write-off: the write-off is taken back by that amount first, only the rest becomes customer credit                |
| `credit_transfer_in` / `credit_transfer_out`    | − / +                 | Customer credit (negative balance) automatically applied to the customer's next invoice at issuance                                                        |
| `default_interest` / `dunning_charge`           | +                     | Part of a payment on a dunned invoice that exceeded the open principal and settled default interest / the flat fee and documented costs (source `dunning`) |
| `interest_reversal` / `dunning_charge_reversal` | −                     | Takes collected charges back when the payment that paid them is reversed, refunded or its credit moved (source `dunning`)                                  |

A credit that exceeds the open balance leaves the **customer credit** on the invoice (negative balance) — it is applied to the next invoice or refunded; there is no negative carry-forward revenue line, so revenue and VAT are reduced exactly once. Credit notes keep the tax of the credited invoice (`credit_tax`, `tax_rate`) and never exceed the invoiced net. Payouts recorded for a collection case are `payment` settlements with source `collection`; their excess settles the dunning charges the same way (see [Dunning and collection](./dunning.md#payments-and-booking)). Settlements are idempotent per source (a webhook and the synchronous auto-charge of the same payment are recorded once) and run under a row lock in the same transaction as the booking. History: `GET /admin/billing/invoices/:id/settlements`.

## Payment reference

Every issued invoice carries an ISO 11649 creditor reference (`RF…`, `paymentReference`) printed on the PDF and used as BT-83 in the e-invoice; with accounting enabled it is also the structured reference of the SEPA GiroCode (otherwise the GiroCode keeps the invoice number as remittance text). The reference is unique across tenants. Bank reconciliation matches it deterministically. See [Accounting](./accounting.md#banking) and [E-invoice formats](./e-invoice-formats.md).

Invoice numbers (`INV-{year}-{nnnnn}`) are allocated from a shared pool by default; see [Numbering](./numbering.md) and `TENANTS_SHARED_NUMBERS`.

## Open Positions and Billing Day

Recurring and final subscription charges are recorded as **open positions** instead of creating an invoice immediately.

A scheduler runs on each user's **billing day** (stored on the user record; default is registration day of month capped at 28). On that day, one accumulated invoice per user is created containing all unbilled open positions as line items.

Each period charge stores the time it covers (`bill_from` to `bill_until`), and the next charge starts where the last one ended. Periods that wait for their invoice, e.g. because the amount is too small, are collected in one position and invoiced together; none is lost or charged twice. The invoicing period printed on the invoice is this time.

Open positions carry the currency of their subscription. A customer whose positions are in more than one currency (e.g. EUR subscriptions from before a billing currency change and newer USD ones) gets **one accumulated invoice per currency**; each is held or issued on its own, and a failure in one currency (e.g. no exchange rate for a usage price) does not hold the others back. Amounts are rounded to the currency's minor units, and the smallest billable amount is one unit of its smallest coin (EUR 0.01, JPY 1).

If the resulting payable amount (invoice total gross after promotions and tax) is greater than zero but below **`BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`** (default `1.00`, EUR; other currencies compared at today's rate), the invoice is **not** created. Open positions stay unbilled and are reconsidered on the next billing day (or the next admin bill-now). Fully promotional zero-gross invoices are still issued.

This is separate from the service plan's `billing_day_of_month`, which controls subscription period alignment.

```mermaid
sequenceDiagram
    participant Sched as Billing Day Scheduler
    participant API as InvoiceCreationService
    participant DB as PostgreSQL

    Sched->>DB: Find users whose billing day is today
    loop Each user with open positions
        Sched->>API: Create accumulated invoice
        alt Payable amount below checkout minimum
            API-->>Sched: Hold positions (no invoice)
        else Amount meets minimum or is zero (promotional)
            API->>DB: Insert invoice + line items from open positions
            API->>DB: Mark positions as billed
        end
    end
```

Configure scheduler interval with `OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL` (default daily).

## Customer Invoice Access

### Summary and Lists

- `GET /invoices/summary` - Aggregated counts and amounts for the authenticated user
- `GET /invoices/open-overdue` - Open and overdue invoices for the user (`issued`, `partially_paid`, `overdue`)
- `GET /invoices/history` - Paid and void invoices for the user (drafts are never shown to customers)

The customer invoices page shows these as two columns: **Open and overdue invoices** and **Invoice history**. Both lists are user-scoped (not filtered by subscription). Subscription-scoped `GET /invoices/{subscriptionId}` remains available for other flows and also excludes drafts.

Customer invoice list and detail endpoints (including by-ref and subscription-scoped paths) never return `draft` invoices. Drafts remain admin-only until issued.

### By Reference

Invoices are addressed by stable `invoiceRefId`:

- `GET /invoices/ref/{invoiceRefId}` - Invoice detail
- `GET /invoices/ref/{invoiceRefId}/pdf` - Download ZUGFeRD PDF
- `GET /invoices/ref/{invoiceRefId}/void-document/pdf` - Void document PDF when voided
- `POST /invoices/ref/{invoiceRefId}/pay` - Initiate Stripe Checkout
- `GET /invoices/ref/{invoiceRefId}/dunning` - Dunning level, charges, amount due, issued notices and the collection agency once handed over
- `GET /invoices/ref/{invoiceRefId}/dunning-notices/{noticeId}/pdf` - Download a dunning notice

Subscription-scoped paths mirror the same operations under `/invoices/{subscriptionId}/ref/{invoiceRefId}`.

### Void (Customer Context)

Customers may void eligible invoices via subscription-scoped void endpoint where policy allows.

## Admin Invoice Operations

Admin routes under `/admin/billing/invoices`:

- List all invoices with filters
- Open and overdue lists across tenants (scoped by `X-Tenant`)
- Manual invoice workflow (see [Billing Administration](./billing-administration.md))
- Mark paid or unpaid
- Audit logs per invoice
- PDF and void document download
- Send an invoice or credit note that was finalized without notification: by email, as a physical letter, or mark it as sent outside Decabill (see below)
- Dunning (notices, pause, resume, waive charges) and collection handover per invoice: `GET …/{invoiceRefId}/dunning`, `POST …/{invoiceRefId}/dunning/*`, `POST …/{invoiceRefId}/collection/handover` (scopes `dunning:admin` / `collection:admin`, see [Dunning and collection](./dunning.md))

### Finalize and send

Issuing an invoice and voiding it (credit note) normally email the customer in the same step. The console asks first: the issue dialog, the void dialog, the bulk void confirmation and the project bill effort dialog each carry an **Email … to the customer** checkbox (on by default; for a void it defaults to on only when the invoice itself was sent). Unchecked, the document is finalized, booked and visible in the customer's account as before, but nothing goes out; the list shows it as **… (not sent)** and the row menu offers the send actions below.

When the tenant has a postal provider configured, the issue, single void and bill effort dialogs show a **Send to the customer** choice instead of the checkbox: **By email**, **As a letter** or **Don't send yet** (a credit note defaults to the channel the invoice went out on). Choosing the letter finalizes the document without email and spools the letter right after. In the row menu, **Send to customer** / **Send credit note** ask for the channel the same way, and **Mark as sent** / **Mark credit note as sent** record a delivery made outside Decabill with its date.

An unsent invoice or credit note can be delivered on one of three channels:

| Channel  | Invoice endpoint                    | Credit note endpoint                            | What happens                                                                                                                                                |
| -------- | ----------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`  | `POST …/{invoiceRefId}/send`        | `POST …/{invoiceRefId}/send-credit-note`        | Spooled: the PDF is emailed (project invoices with the effort report attached)                                                                              |
| `letter` | `POST …/{invoiceRefId}/send-letter` | `POST …/{invoiceRefId}/send-credit-note-letter` | Spooled: the PDF is printed and posted by the tenant's postal provider (see [Postal delivery](./postal-delivery.md)); PAT scope `letters:admin` in addition |
| `manual` | `POST …/{invoiceRefId}/mark-sent`   | `POST …/{invoiceRefId}/mark-credit-note-sent`   | Nothing is sent: records that the document went out another way (printed and posted by hand, handed over); optional body `{ "sentAt": "<ISO date>" }`       |

All paths are under `/admin/billing/invoices`; scope `invoices:admin`.

| Endpoint                                             | Body                                        |
| ---------------------------------------------------- | ------------------------------------------- |
| `POST /admin/billing/invoices/{invoiceRefId}/issue`  | `notifyCustomer?` (default `true`)          |
| `POST /admin/billing/invoices/{invoiceRefId}/void`   | `note?`, `notifyCustomer?` (default `true`) |
| `POST /admin/billing/projects/{projectId}/bill-time` | `…`, `notifyCustomer?` (default `true`)     |

**Spooled sends.** Email and letter sends run as `document.send` jobs of the [Spooler](./spooler.md) instead of inside the request. The document counts as sent the moment the request returns: `sentAt` (or `voidDocumentSentAt`) and the channel are set atomically, so a second send on any channel is refused and concurrent requests send once. The response is the admin list item with `spoolJobId`. The spool job then emails the document or hands it to the postal provider, with up to 3 attempts. When the job fails for good or is cancelled on the Spooler page, the claim is released: the document shows as unsent again and can be sent another way (or the job retried). For letters, the provider's later status can also release it again (see [Postal delivery](./postal-delivery.md#letter-lifecycle)).

**Checks before anything is claimed** (400, nothing sent): drafts, voided invoices (for `send` / `send-letter`), invoices that are not voided (credit note actions) and already sent documents are refused. Email needs a billing email address of the customer. A letter needs a configured postal provider (`GET /admin/billing/capabilities` → `postalDelivery.available`), a complete issuer, and a complete postal address in the customer's billing profile (name or company, street, postal code, city, two-letter country).

**Mark as sent.** `sentAt` defaults to now; it must not be in the future (5 minutes of clock skew are tolerated) and not before the day the invoice was issued (credit note: voided). The audit log records `invoice.mark_sent` / `invoice.void_document_mark_sent`; spooled sends record `invoice.send` / `invoice.send_letter` (credit note: `invoice.void_document_send` / `invoice.void_document_send_letter`) when the send actually happened.

`sentAt` / `voidDocumentSentAt` record when the invoice / credit note was sent, `sentVia` / `voidDocumentSentVia` how (`email`, `letter`, `manual`; null while unsent). Admin list items carry them with `canSend` / `canSendCreditNote`. Subscription invoices from the billing run and invoices created on offer acceptance are still emailed automatically (directly, not spooled; `sentVia: email`). Offers with `delayed` or `manual` invoicing hold their invoice as a locked draft instead (list status **Held for offer**, `heldForOffer`, `offerId`, `scheduledIssueAt`); it cannot be edited or deleted and is issued with the offer's terms, on its release date or through **Issue** (see [Offers](./offers.md#invoicing-of-accepted-offers)). Documents finalized before this option existed count as sent; documents sent before the channel was recorded report `email`.

**Bill now:** `POST /admin/billing/bill-now` forces invoice generation for selected users outside the scheduler.

## PDF Generation

Invoice, credit-note and offer PDFs are **Factur-X 1.0 / ZUGFeRD 2.x hybrid documents** (profile EN 16931): PDF/A-3b with XMP identification and the Factur-X extension schema, an sRGB output intent (ICC profile generated in code), and the CII XML attached as `factur-x.xml` (`text/xml`, AFRelationship `Alternative`). Validate with a Factur-X validator such as Mustang (`--action validate`).

Open EUR invoices also print a **SEPA payment QR code** (EPC069-12 "GiroCode", version 002, error correction M) next to the bank details: beneficiary `BILLING_ISSUER_NAME`, `BILLING_ISSUER_IBAN` (mod-97 checked) and optional `BILLING_ISSUER_BIC`, the balance due, and the invoice number as remittance text. It is omitted for other currencies, missing or invalid IBANs, zero balances, credit notes, offers, and supplier invoice copies.

PDFs are stored under `{FILE_STORAGE_ROOT}/customer/invoices` when using the local provider (compose default `/data/customer/invoices`), or as S3 object keys `customer/invoices/...` when `FILE_STORAGE_PROVIDER=s3`. Issuer details come from environment:

- `BILLING_ISSUER_*` (name, VAT ID, address, email, IBAN)
- `BILLING_TAX_RATE_STANDARD` and `BILLING_TAX_RATE_REDUCED`

Issued invoices (and credit notes) also enqueue customer emails via BullMQ; see [Email notifications](./email-notifications.md).

Invoice PDFs print the service period and the invoice's payment and delivery terms; the XML embeds them as BG-14, BT-20 / BT-9 and an `AAR` note. Terms resolve from the document, the subscription's service plan, or the `BILLING_DEFAULT_*` environment and are frozen on issue. See [Payment and delivery terms](./document-terms.md).

Manual and project invoices, and credit notes created by an admin void, can carry an optional free-text note: printed in a "Notes" section and embedded as invoice note (BT-22). See [Document notes](./document-notes.md).

## Customer references

Invoices carry the customer's references (see [Customer references](./customer-references.md)): taken from the accepted offer, the subscription, the project, the article order or the manual invoice input, with the profile's standing order reference as fallback, and frozen at issuance. The PDF prints them as header cards; the e-invoice carries the order reference as BT-13 (otherwise the subscription number as before), the contract as BT-12, the project as BT-11 and a per-document buyer reference as BT-10. Credit notes, partial credits and dunning notices use the references of their invoice. Open positions with different reference sets are billed on separate invoices (per currency and reference set). `customerReferences` is returned on invoice lists and details and in `invoice.*` webhook payloads; manual invoice drafts accept `customerReferences` on create and update.

## Usage on Invoices

When the subscription’s plan or billable addons have meter attachments, invoice creation emits a **separate line per attachment** (plan vs each addon). Each line bills `max(0, aggregatedValue - effectiveIncludedUsage) × effectiveUnitPriceNet`. Same catalog meter on plan and addons does not merge into one line. See [Usage meters](./usage-meters.md).

Legacy: if there are no meter attachments, usage cost is taken from the latest `usagePayload` (`totalCost` / `usageCost` / `units`×`unitPrice`) on the subscription base line.

Usage is posted via `POST /admin/usage/record` (admin or API key only). Customers can read usage via `GET /usage/summary/{subscriptionId}` and subscription meter summaries but cannot submit records. Prepaid plans skip meter and legacy usage costs.

## Payment

Customer payment flow:

1. `POST .../pay` creates a Stripe Checkout Session
2. User completes checkout on Stripe and returns to `/invoices?payment=success` (UI shows waiting until confirmation)
3. Stripe webhook updates invoice to paid (idempotent); the invoices page then shows payment confirmed

Checkout and saved-payment-method charges require a balance due of at least **`BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`** (default **1.00**). Below that, `canPay` is false, the pay button is disabled with an explanation, and the API rejects payment.

The minimum is an EUR amount. Balances of invoices in another currency are compared at today's ECB / manual rate (the rejection names the minimum in the invoice currency); EUR invoices compare as before. Stripe payments must also reach Stripe's own minimum charge of the invoice currency (see [Payment Processing](./payment-processing.md#minimum-charge-amounts)). Without a rate the unconverted balance is compared and a warning is logged, so a missing rate never blocks a payment. The same rule applies to auto-billing and to project bill-time. Invoice responses carry `belowMinimumPayment` (the server-side result, lists load the rates of their currencies first so they agree with the detail view); `GET /invoices/summary` returns `minCheckoutPaymentAmount` with `minCheckoutPaymentCurrency` (`EUR`), and the console shows the minimum in that currency.

For a dunned invoice the checkout charges the open principal plus the open dunning charges (default interest, flat fee, documented costs); automatic charges of a saved payment method stay at the invoice balance. See [Dunning and collection](./dunning.md#payments-and-booking).

See [Payment Processing](./payment-processing.md) and [Auto-Billing](./auto-billing.md). When auto-billing is **in progress** or **retrying** for an invoice, `canPay` is false until the attempt settles, retries are exhausted, or auto-billing is disabled (scheduled alone does not block).

## Project Time Billing

Admins bill tracked project hours via `POST /admin/billing/projects/{projectId}/bill-time` with a `{ from, to }` body. The billing console modal defaults that range from `GET .../unbilled-time-bounds`. The operation:

1. Validates the assigned customer's billing profile is complete
2. Aggregates unbilled time entries fully within the requested range
3. Creates and immediately issues a draft invoice with one line item (project name, quantity = billed hours, unit price net = hourly rate)
4. Marks those time entries with `invoiceId` and `billedAt`

This is separate from open-position accumulation on the user's billing day. Project invoices link to the project through `projectId` on the invoice record.

See **[Projects](./projects.md)** for KPIs, reassignment rules, and minimum billable amount.

## Manual Invoice Workflow (Admin)

1. `POST /admin/billing/invoices/manual` - Create draft with user, optional subscription, custom line items, optional `note`
2. `POST /admin/billing/invoices/{invoiceRefId}` - Update draft line items (and `note`; omitted keeps it)
3. `POST /admin/billing/invoices/{invoiceRefId}/issue` - Issue draft (requires complete customer profile); optional `dueInDays` and delivery terms override the plan / global defaults; `notifyCustomer: false` issues without emailing (send later via `…/send`)
4. `DELETE /admin/billing/invoices/{invoiceRefId}` - Delete draft only

## API Endpoints Summary

| Audience | Key paths                                                                                                                                                                                                                                           |
| -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Customer | `/invoices/summary`, `/invoices/open-overdue`, `/invoices/history`, `/invoices/ref/{invoiceRefId}`, `/invoices/ref/{invoiceRefId}/pdf`, `/invoices/ref/{invoiceRefId}/pay`, `/invoices/ref/{invoiceRefId}/dunning`                                  |
| Admin    | `/admin/billing/invoices`, `/admin/billing/invoices/manual`, `/admin/billing/invoices/{invoiceRefId}/issue`, `/admin/billing/bill-now`, `/admin/billing/invoices/{invoiceRefId}/dunning`, `/admin/billing/dunning/*`, `/admin/billing/collection/*` |

Full schemas: [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Webhooks

Sending an invoice or the credit note of a voided invoice (email, letter or marked as sent) publishes `invoice.sent` with `documentKind`, `channel`, `sentAt`, `spoolJobId` and `supplementary`. Bank reconciliation and the processor sync publish `payment.succeeded`, `invoice.paid` / `invoice.credited` and `invoice.unpaid` (undone match) with `source`, `bankTransactionId` and `matchMode`. See [Webhooks](./webhooks.md).

## Related documentation

- **[Payment Processing](./payment-processing.md)** Stripe checkout and webhooks
- **[Billing Administration](./billing-administration.md)** Manual invoices and KPIs
- **[Customer Profiles](./customer-profiles.md)** Required for issuance
- **[Projects](./projects.md)** Bill-time from tracked hours
- **[Postal delivery](./postal-delivery.md)** Sending invoices and credit notes as physical letters
- **[Spooler](./spooler.md)** Background sends and printouts, retry and cancel
- **[Dunning and collection](./dunning.md)** Dunning notices, default interest and collection handover for overdue invoices
- **[Subscriptions](./subscriptions.md)** Source of open positions
- **[Multi-tenancy](./multi-tenancy.md)** Tenant-scoped invoice data

---

_For invoice payment sequence details, see [Payment Processing](./payment-processing.md)._
