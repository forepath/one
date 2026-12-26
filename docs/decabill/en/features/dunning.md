<!-- nav: Dunning -->

# Dunning and collection

Decabill reminds customers of overdue invoices with numbered dunning notices, charges the statutory default interest
(and, optionally, the flat fee for business debtors and documented dunning costs), books those charges when they are
paid and hands invoices that stay unpaid over to a collection agency. Customers whose invoices reach a configured
dunning level can be blocked from ordering and their services can be suspended. Everything is configured per tenant.

## Overview

- Every overdue invoice gets a **dunning case**. The case follows the tenant's **dunning levels**: each level is issued
  as a numbered **notice** (`DUN-{year}-{nnnnn}`, PDF) and delivered like an invoice (email with the PDF attached, as a
  letter through the [postal provider](./postal-delivery.md), or marked as sent).
- The background job (`dunning.coordinator`, hourly; `DUNNING_SCHEDULER_INTERVAL`) opens cases, refreshes the accrued
  interest and runs due steps. With `DUNNING_MODE=proposal` (default) due notices are listed as **proposals** that admins
  release; with `automatic` the job issues and emails them; `off` opens no new cases.
- After the deadline of the last level has passed (plus `COLLECTION_HANDOVER_GRACE_DAYS`), the invoice is **ready for
  collection**. Admins hand it over (`COLLECTION_MODE=manual`, default) or the job does (`automatic`).
- The invoice status is untouched: it stays `overdue` (or `partially_paid`) while dunning runs. The dunning state is
  shown next to it (`dunningLevel`, `dunningStatus` on invoice responses: `active`, `paused`, `in_collection`,
  `closed`).

## Levels

Administration → Dunning → Levels holds the tenant's levels (1 to 9). While a tenant has none, three built-in levels
apply:

| Level | Name             | Due                                | Payment deadline | Costs |
| ----- | ---------------- | ---------------------------------- | ---------------- | ----- |
| 1     | Payment reminder | 7 days after the invoice due date  | 10 days          | none  |
| 2     | Dunning notice   | 3 days after the previous deadline | 10 days          | none  |
| 3     | Final notice     | 3 days after the previous deadline | 7 days           | none  |

Each level has a name (the notice title), the days after the previous step (level 1: after the invoice due date;
later levels: after the previous notice's payment deadline; at least 1), the payment deadline printed on the notice,
an optional **documented cost reimbursement** and an intro and a closing text. Level texts are frozen on every issued
notice, as are its amounts.

Saving or resetting the levels emits one `dunning_level.updated` webhook (level numbers, days, deadlines and costs;
names and texts are not included).

## Charges (Germany and EU)

German and EU law does not allow fixed "dunning fees". Decabill therefore only charges what may be claimed:

| Charge                        | Setting                                       | Rule                                                                                                                                                                                                                                         |
| ----------------------------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default interest              | `DUNNING_INTEREST_RULE`                       | `de_bgb_288`: base rate (§ 247 BGB) + 5 percentage points (consumers) / + 9 (businesses); `eu_late_payment`: ECB reference rate + 8 pp, business debtors only; `fixed`: agreed rate (`DUNNING_INTEREST_FIXED_RATE_PERCENT`); `off` (default) |
| Flat fee for business debtors | `DUNNING_FLAT_FEE_BUSINESS` (default `false`) | 40 EUR once per invoice (§ 288 (5) BGB, Directive 2011/7/EU Art. 6), only for business debtors in default; to be offset against later collection costs                                                                                       |
| Documented dunning costs      | Per level (`costReimbursement`, 0 to 5 EUR)   | Only actually incurred material / postage costs; level 1 can never carry costs (the notice that puts the customer in default is not recoverable)                                                                                             |

The flat fee and the level costs are EUR amounts. On an invoice in another currency they are charged as their
equivalent in the invoice currency at the notice date (latest ECB / manual rate of at most 14 days, rounded to cents);
the case file names the EUR basis. Without a rate the charge is left out of that notice and logged; the flat fee then
follows with the next notice that has a rate.

- **Default** starts conservatively on the day after the first notice's payment deadline: interest accrues from that
  day, actual days / 365, on the open principal (partial payments lower it from their day on). The interest rule is
  frozen on the case when the default starts.
- **Rates** come from a dated table in the code (§ 247 BGB base rates, ECB main refinancing rates; the directive uses the
  rate in force on 1 January / 1 July of each half-year). A newer rate can be entered per tenant until a release ships
  it: `DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT` with `DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM` (a 1 January or 1 July
  date).
- The buyer type comes from the invoice (`buyerCustomerType`, else the customer profile); unknown buyers are treated as
  consumers (the lower rate).
- Every notice lists the outstanding invoice amount, the interest (with its periods and rates), the flat fee and costs
  charged so far, charges already paid or waived and the total amount due, plus payment details and a GiroCode.
- Admins can **waive** the charges of an invoice: open charges are dropped and nothing further accrues.

## Payments and booking

A payment that exceeds the open principal of a dunned invoice settles the open charges with the excess: documented
costs and the flat fee first, then interest (§ 367 BGB). The excess is recorded as `dunning_charge` /
`default_interest` settlements (source `dunning`); anything beyond the charges stays customer credit. The invoice is
then `paid` and its dunning case closes. Charges that are still open when the principal is paid are not pursued
further (waive them or let them lapse).

Collected charges never exceed the money received above the principal: when a payment is reversed (chargeback,
"mark unpaid"), refunded or its credit moved to another invoice, the charges it paid are taken back
(`interest_reversal` first, then `dunning_charge_reversal`; their income is reversed in the ledger), the principal is
open again, and a closed case resumes dunning.

- **Online payment** (customer console "Pay") charges the open principal plus the open charges. Automatic charges of a
  saved payment method stay at the invoice balance.
- **Bank matching** treats a transfer as an exact match when it equals the balance, the balance plus the open charges
  or the latest notice's amount due.
- **Accounting** (when enabled) books collected charges as income, VAT-free (damages, not consideration for a supply):
  default interest to the role `default_interest_income`, the flat fee and costs to `dunning_charges_income`. Charges
  are only booked when received (nothing is booked on issue, so waivers need no reversal). Cash-basis statements (EÜR)
  count them when collected; cash-basis VAT (Ist-Versteuerung) is unaffected. Collection agency commission is booked to
  `collection_costs`. Charts created before these roles existed get the accounts from their template on first use
  (SKR03 2650 / 2700 / 4950, SKR04 7100 / 4830 / 6825; other countries see their chart templates).

Releasing proposals (and automatic mode) only issues notices that are due, so a repeated release never skips a
level's waiting period; "issue next notice" accepts `expectedLevel` (the console sends it) and answers 409 when that
level was issued meanwhile.

## Pause and exclusion

- **Pause** a case (optionally until a date, with a reason), e.g. for a dispute or a payment plan. A paused case issues
  nothing; it resumes automatically on the given date or manually. Pausing also lifts services suspended by dunning
  (unless another advancing case of the customer still reaches the suspension threshold); paused cases never suspend.
- **Exclude a customer** from dunning (`PUT /admin/billing/dunning/customers/{userId}/block`): no new cases and no steps
  for open ones.
- Invoices below `DUNNING_MIN_AMOUNT` (EUR) get no case. Open balances in other currencies are compared at today's
  rate; without a rate the unconverted balance is compared (a missing rate never prevents dunning).

## Collection handover

An invoice can be handed over once a notice was issued and its payment deadline has passed. The handover creates a
**collection case** (`COL-{year}-{nnnnn}`) with the open principal and charges, marks the dunning case `in_collection`
(no further notices) and submits it to the tenant's collection provider:

- `BILLING_DEFAULT_COLLECTION_PROVIDER` selects the provider; the built-in `manual` provider works with any agency:
  it builds a **case file** (summary PDF with creditor, debtor, claim, dunning history and payments, followed by the
  invoice and every notice) and a JSON export, stores both through the signed file archive (`customer/collections`) and,
  when `COLLECTION_AGENCY_EMAIL` is set, emails them to the agency (`COLLECTION_AGENCY_NAME` is used in the email and on
  the case). Without an agency email, admins download the case file.
- Further providers with an API are plugins (`DYNAMIC_COLLECTION_PROVIDERS`, interface `CollectionProvider`): they
  submit the case, may support withdrawing it and reporting direct payments, and report payouts and outcomes through
  signed webhooks at `POST /api/webhooks/collection/{type}` (the case and its tenant are resolved from the provider's
  case id, then the signature is verified with that tenant's secret). See
  [Dynamic Provider Plugins](./dynamic-provider-plugins.md).
- A failed submission marks the case `failed` (listed in the action center); retry it on the case.

| Case status | Meaning                                         |
| ----------- | ----------------------------------------------- |
| `pending`   | Created, being submitted                        |
| `submitted` | With the agency                                 |
| `failed`    | The provider could not take it (see the reason) |
| `closed`    | Finished; `outcome` says how                    |

**Payouts.** Record what the agency collected from the debtor (gross amount applied to the invoice) and the commission it
kept. The amount becomes a payment on the invoice (source `collection`; its excess settles the dunning charges), the
commission is booked as collection costs against the bank. A payout reference makes recording idempotent. When the
invoice is settled, the case closes as `recovered`.

**Closing.** `uncollectible` (or `partially_recovered` after payouts) writes the remaining balance off (bad debt);
`withdrawn` withdraws the case (at the provider when supported) and pauses dunning while the invoice stays open;
`recovered` requires a settled invoice. A payout that arrives after closing takes the write-off back by its amount
instead of becoming customer credit. Invoices paid directly while in collection are listed in the action center
(`decabill.collection.settled`) so the case can be closed.

## Order block and service suspension

| Setting                         | Values                       | Effect                                                                                                                    |
| ------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `DUNNING_ORDER_BLOCK_THRESHOLD` | `off`, `1`-`9`, `collection` | Customers with an invoice at that level or higher (or in collection) cannot order, accept offers or change configurations |
| `DUNNING_SUSPENSION_THRESHOLD`  | `off`, `1`-`9`, `collection` | When an invoice reaches it, the customer's deployed services are **suspended** (source `dunning`)                         |

Dunning suspensions are lifted automatically once no open case of the customer reaches the threshold any more (paid,
written off, withdrawn). See [Service suspension](./service-details.md#suspension) for what a suspension does; admins
can also suspend services themselves, independent of dunning (never lifted automatically).

## In the console

- **Administration → Dunning**: all three lists are searchable (invoice number, customer name or email; collection
  cases also by case number, agency and provider case id). Proposals (release selected, emailed or issued without sending), cases (issue the next
  notice, pause, resume, waive charges, hand over), collection cases (payouts, close, notes, case files) and the level
  editor. The overview shows the tenant's modes, interest rule and thresholds; the settings themselves are under
  Administration → Settings → Dunning / Collection.
- **Administration → Billing → Statistics**: "Dunning and collection" (default interest and dunning charges collected,
  recovered by collection and written off after collection, per day or month of the selected period) and "Open
  receivables by dunning level" (today's open amounts: overdue without notice, each level, paused, in collection;
  `GET /admin/billing/statistics/dunning`, scope `billing:admin`).
- **Administration → Billing → Invoices**: dunning level / status per invoice and the dunning dialog (notices, charges, actions).
- **Customer invoices**: dunning level, charges and amount due, notice downloads and the agency once handed over.
- **Action center**: `decabill.dunning.due` (proposals), `decabill.dunning.ready_for_collection`,
  `decabill.dunning.notices_unsent`, `decabill.collection.failed`, `decabill.collection.settled`,
  `decabill.subscriptions.services_suspended`.

## API

| Endpoint                                                                                        | Scopes                           |
| ----------------------------------------------------------------------------------------------- | -------------------------------- |
| `GET /admin/billing/dunning/overview`                                                           | `dunning:admin`                  |
| `GET` / `PUT` / `DELETE /admin/billing/dunning/levels`                                          | `dunning:admin`                  |
| `GET /admin/billing/dunning/cases?view=due\|active\|paused\|in_collection\|closed\|all&search=` | `dunning:admin`                  |
| `POST /admin/billing/dunning/release` `{ invoiceIds, channel }`                                 | `dunning:admin`                  |
| `GET /admin/billing/invoices/{id}/dunning`                                                      | `dunning:admin`                  |
| `POST /admin/billing/invoices/{id}/dunning/notices` `{ channel: email\|none }`                  | `dunning:admin`                  |
| `POST /admin/billing/invoices/{id}/dunning/pause` `{ until?, reason? }`, `/resume`, `/waive`    | `dunning:admin`                  |
| `POST /admin/billing/dunning/notices/{noticeId}/send`                                           | `dunning:admin`                  |
| `POST /admin/billing/dunning/notices/{noticeId}/send-letter`                                    | `dunning:admin`, `letters:admin` |
| `POST /admin/billing/dunning/notices/{noticeId}/mark-sent` `{ sentAt? }`                        | `dunning:admin`                  |
| `GET /admin/billing/dunning/notices/{noticeId}/pdf`                                             | `dunning:admin`                  |
| `PUT /admin/billing/dunning/customers/{userId}/block` `{ blocked }`                             | `dunning:admin`                  |
| `GET /admin/billing/collection/cases?view=&search=&userId=`, `GET .../cases/{caseId}`           | `collection:admin`               |
| `POST /admin/billing/invoices/{id}/collection/handover`                                         | `collection:admin`               |
| `POST /admin/billing/collection/cases/{caseId}/retry`, `/payouts`, `/close`, `/notes`           | `collection:admin`               |
| `GET /admin/billing/collection/cases/{caseId}/file?kind=pdf\|json`                              | `collection:admin`               |
| `GET /invoices/ref/{id}/dunning`                                                                | `invoices:read` (own invoices)   |
| `GET /invoices/ref/{id}/dunning-notices/{noticeId}/pdf`                                         | `invoices:read` (own invoices)   |

Webhook events: `dunning_notice.issued`, `dunning_notice.sent` (sent by email, as a letter or marked as sent; `channel`, `sentAt`),
`dunning_case.paused`, `dunning_case.resumed`, `dunning_case.charges_waived`,
`dunning_case.closed`, `collection_case.created`, `collection_case.submitted`, `collection_case.failed`,
`collection_case.payout_recorded`, `collection_case.closed`, `subscription.service.suspended`,
`subscription.service.unsuspended`. Audit log processes: `invoice.dunning_*`, `invoice.collection_handover`,
`collection_case.*`, `subscription.service.suspend` / `unsuspend`.

## Settings

All tenant settings (Administration → Settings → Dunning / Collection; resolution tenant → all tenants → environment):

| Setting                                      | Default    | Description                                             |
| -------------------------------------------- | ---------- | ------------------------------------------------------- |
| `DUNNING_MODE`                               | `proposal` | `off`, `proposal`, `automatic`                          |
| `DUNNING_MIN_AMOUNT`                         | `0`        | Invoices with a smaller open balance (EUR) get no case  |
| `DUNNING_INTEREST_RULE`                      | `off`      | `off`, `de_bgb_288`, `eu_late_payment`, `fixed`         |
| `DUNNING_INTEREST_FIXED_RATE_PERCENT`        |            | Agreed rate for `fixed`                                 |
| `DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT`    |            | Newer base / reference rate                             |
| `DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM` |            | Its start (1 January or 1 July)                         |
| `DUNNING_FLAT_FEE_BUSINESS`                  | `false`    | 40 EUR flat fee for business debtors                    |
| `DUNNING_ORDER_BLOCK_THRESHOLD`              | `off`      | See above                                               |
| `DUNNING_SUSPENSION_THRESHOLD`               | `off`      | See above                                               |
| `COLLECTION_MODE`                            | `manual`   | `manual` or `automatic` handover                        |
| `COLLECTION_HANDOVER_GRACE_DAYS`             | `0`        | Days after the last deadline before an invoice is ready |
| `BILLING_DEFAULT_COLLECTION_PROVIDER`        | `manual`   | Provider type                                           |
| `COLLECTION_AGENCY_NAME`                     |            | Agency name (case file, email)                          |
| `COLLECTION_AGENCY_EMAIL`                    |            | Case files are emailed here (manual provider)           |

Deployment-wide: `DUNNING_SCHEDULER_INTERVAL` (default 1 hour), `DUNNING_SCHEDULER_BATCH_SIZE` (100),
`DYNAMIC_COLLECTION_PROVIDERS`.

## Related documentation

- **[Invoices](./invoices.md)**, **[Postal delivery](./postal-delivery.md)**, **[Spooler](./spooler.md)**
- **[Accounting](./accounting.md)** Roles and bookings
- **[Service details](./service-details.md#suspension)** Service suspension
- **[Action Center](./action-center.md)**, **[Webhooks](./webhooks.md)**, **[Authentication](./authentication.md)** (PAT scopes)
