<!-- nav: Cost Accounting -->

# Cost accounting

Cost accounting (_Kostenstellenrechnung_) assigns income and expenses to **cost centers** for internal controlling: which department, product line or location earns and spends what, how that compares to its budget, and how overhead is passed on to the cost centers that cause it.

Cost centers are an **internal dimension only**. They never appear on customer documents (invoice and credit note PDFs, e-invoice XML, offers, customer API responses); they live in their own ledger and, with accounting enabled, are stamped on the journal lines and exported to DATEV as KOST1.

The feature works with and without [Accounting](./accounting.md). It is available to admins and managers; there is no master switch: as long as no cost center exists, every booking lands on "unassigned".

## Concepts

| Concept        | Table                                                                        | Notes                                                                                                                                                     |
| -------------- | ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost center    | `billing_cost_centers`                                                       | Per tenant: `number` (unique per tenant), `name`, `description`, `kind`, optional `parentId`, `responsible`, `active`, validity (`validFrom` / `validTo`) |
| Tenant default | `isDefault` on one cost center                                               | At most one per tenant; catches everything the defaults chain does not resolve (setting it on another cost center moves the flag)                         |
| Assignment     | `billing_cost_center_assignments`                                            | Default cost center of a service plan, addon, project, inventory article, supplier or vehicle                                                             |
| Budget         | `billing_cost_center_budgets`                                                | Yearly income and expense plan per cost center, with an optional note                                                                                     |
| Booking        | `billing_cost_center_bookings`                                               | The cost center ledger: signed net amounts per cost center (`null` = unassigned), direction `income` / `expense`, source, origin and document reference   |
| Source state   | `billing_cost_center_source_states`                                          | Idempotency marker per booked document event (every event is booked exactly once)                                                                         |
| Allocation key | `billing_cost_center_allocation_keys`, `billing_cost_center_allocation_runs` | _Umlage_: a sender cost center's monthly expenses distributed to receivers by percent, and the booked monthly runs                                        |

**Kinds:** `primary` (direct income / production), `auxiliary` (internal services) and `overhead`. The kind is descriptive; it does not change how bookings are made.

**Numbers:** 1 to 32 characters, letters, digits, dots, dashes and underscores, starting with a letter or digit (DATEV KOST1 allows 36).

**Hierarchy:** a cost center can have a parent (in the same tenant; cycles are rejected). Lists show each cost center's own figures and the **roll-up totals** including all sub cost centers (`totalIncome`, `totalExpense`, `totalResult`); journal filters, statistics and budget actuals for a cost center include its sub cost centers.

**Validity and active flag:** default assignments and the tenant default only apply while their cost center is active and valid on the booking date. An explicit cost center on a document line always wins (it was chosen deliberately).

**Deleting:** only unused cost centers can be deleted (no bookings, sub cost centers, allocation keys or document lines); deactivate used ones instead (`409` otherwise).

## Defaults chain

The cost center of a booking is resolved **at booking time** with the first match of:

| Step                 | Applies to                                                                                | Origin              |
| -------------------- | ----------------------------------------------------------------------------------------- | ------------------- |
| 1. Explicit line     | `costCenterId` on a manual invoice line, supplier invoice line or fuel entry              | `line`              |
| Vehicle              | Default cost center of the vehicle of a supplier invoice line (`vehicleId`) or fuel entry | `vehicle`           |
| 2. Project           | Assignment of the invoice's project                                                       | `project`           |
| 3. Addon             | Assignment of the billed addon (invoice lines)                                            | `addon`             |
| 4. Service plan      | Assignment of the billed service plan (line or subscription plan)                         | `service_plan`      |
| 5. Inventory article | Assignment of the article of the line or stock movement                                   | `inventory_article` |
| 6. Supplier          | Assignment of the supplier (supplier invoice lines)                                       | `supplier`          |
| 7. Tenant default    | The tenant's default cost center                                                          | `tenant_default`    |
| 8. Unassigned        | No cost center (`costCenterId: null`)                                                     | `unassigned`        |

Shop article orders: each invoice line references its article, so the revenue goes to the article's cost center (the order raises the withdrawal requests itself, the invoice none). The withdrawal of the goods is cost of goods on the same cost center; lending hand-outs and returns of plan articles are not cost of goods. Shipments carry no amounts.

Customer invoices use steps 1 to 5 and 7; supplier invoices use 1, vehicle, 5, 6 and 7; [fleet](./vehicles.md) fuel entries use 1, vehicle and 7; stock movements use 5 and 7. Invoice lines remember the billed service plan and addon, so accumulated invoices that span several subscriptions resolve each line separately.

Other origins: `document` (split along the invoice's booked cost centers), `journal` (cost center number on an accounting journal line), `manual` (reallocations) and `allocation` (allocation runs).

The same resolver feeds the accounting postings, so the cost center ledger and the journal (`costCenter` on journal lines, DATEV KOST1) agree.

## What gets booked

The cost center ledger is independent of the accounting journal: it is filled from the business documents, with or without accounting.

| Source (`sourceType`)   | Event                          | Booking                                                                                                                                                                                                                              |
| ----------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `invoice`               | Issued                         | Income per line (net), dated on the issue date                                                                                                                                                                                       |
| `invoice`               | Voided                         | The issue bookings in reverse, dated on the void date                                                                                                                                                                                |
| `credit_document`       | Partial credit note            | Reduces the income of the invoice's cost centers, **split proportionally** along the invoice's booked lines                                                                                                                          |
| `supplier_invoice`      | Issued / voided                | Expense per line (net) / reversal. With accounting enabled, **capitalized lines** (fixed assets) and **stock article lines** are left out (see below)                                                                                |
| `inventory_movement`    | Withdrawal, return, correction | Valued withdrawals are cost of goods (expense); returns and corrections reduce it (mirrors the accounting valuation)                                                                                                                 |
| `collection_commission` | Collection payout              | Commission as expense, split along the cost centers the underlying invoice was booked on                                                                                                                                             |
| `vehicle_fuel`          | Fuel entry recorded / voided   | [Fleet](./vehicles.md) fuel / charging entries paid by cash, bank or owner: expense (net) / reversal at the same rate; fuel card entries book nothing                                                                                |
| `shipment_carrier_cost` | Carrier cost set / changed     | [Carrier cost](./shipping-costs.md#carrier-cost-per-shipment) of a shipment: expense (net) on the explicit cost center, else the plan or article of its first goods, else the tenant default; a change reverses the previous booking |
| `journal`               | Accounting entry posted        | With accounting enabled only: revenue and expense lines of entries of source type `manual`, `bank_transaction`, `processor_transaction`, `fixed_asset`, `settlement`                                                                 |
| `reallocation`          | Manual reallocation            | See [Reallocations](#reallocations)                                                                                                                                                                                                  |
| `allocation`            | Allocation run                 | See [Allocation keys](#allocation-keys)                                                                                                                                                                                              |

**With accounting enabled**, the cost of capitalized supplier lines arrives over time instead of on the invoice date: assets as monthly **depreciation** entries (`fixed_asset` journal entries), stock articles as **cost of goods** when they are withdrawn. Journal entries whose documents are booked from the documents themselves (invoices, supplier invoices, stock movements) are not taken over a second time. A taken-over journal line uses the cost center whose number it carries (manual entries can set `costCenter` per line), else the tenant default.

Zero-amount lines are skipped. Every booking is stored in the **functional currency** of its tenant (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`, default `EUR`); see [Currencies](#currencies).

### Currencies

- **At booking:** a document in another currency (manual, offer or project invoices, supplier invoices, credit notes and collection commission of such invoices) is converted at the exchange rate of its **booking date**: the latest rate on or before that date, at most 14 days old, a manual rate before the ECB reference rate of the same day. The booking keeps `originalAmount`, `originalCurrency`, `fxRate` (units of the document currency per 1 functional currency) and `fxRateDate`; the journal shows them in the **Document amount** column and the CSV in `original_amount`, `original_currency`, `fx_rate`.
- **Cancellations** reverse the issue at its own rate (no exchange difference in controlling).
- **Without a rate** the document stays unbooked and the catch-up tries again on every run. The overview shows how many documents wait and in which currencies; rates come from the daily ECB job or can be entered on the [Exchange rates](./accounting.md#exchange-rates-without-accounting) screen.
- **Bookings stored unconverted** (before this conversion existed, or after the functional currency changed) are removed and booked again by the next catch-up.
- **Other tenants and `all`:** figures (journal totals, statistics, budgets, summary) are shown in the **viewer's** functional currency; bookings of tenants with another functional currency are converted at their booking date, budgets at today's rate. Amounts without a rate are left out and listed per currency (`unconverted`), with a warning on the page.
- Budgets remember the currency they were entered in. Reallocation amounts are entered in the viewed tenant's currency (shown under the amount field).

### Catch-up and sync

Bookings are written by the **catch-up job** (`cost-center-catch-up.coordinator`, every `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS`, default 5 minutes). It books every document event that is not in the ledger yet, so it also **books the history** after an upgrade. `POST sync` runs it immediately for the current tenant ("Book new documents now"); it returns `{ result: null }` while a run is already in progress on that instance. Each run handles up to 5,000 events per source; the next run continues.

## Journal

`GET bookings` lists the cost center journal, newest first, with filters for range, cost center (sub cost centers included, or `unassigned`), direction, source type, origin and a search on description / document number. The response carries the page plus `total`, `income` and `expense` of the whole filter. `GET bookings/export` returns the filtered journal as CSV (semicolon separated, UTF-8 with BOM, up to 50,000 rows, formula injection guard), columns `date`, `tenant`, `cost_center`, `cost_center_name`, `direction`, `amount`, `currency`, `original_amount`, `original_currency`, `fx_rate`, `source`, `document`, `description`, `origin`. `income`, `expense` and `currency` of the response are in the viewer's functional currency, plus `unconverted` (see [Currencies](#currencies)). `POST bookings/export/spool` produces the same CSV as an `export.cost_center_journal` job of the [Spooler](./spooler.md) and archives it in the [File explorer](./file-explorer.md) under `export/cost-centers` (signed registry, storage key `{tenant}/{year}/{timestamp}-{hash}-{name}`), under the exported tenant or, for `viewTenantId=all`, under the requesting tenant. The console uses the spooled export; the `GET` route stays for API clients and is not archived.

Each booking shows its source document (`sourceType`, `sourceId`, `sourceLineId`, `documentNumber`), its counterparty (customer or supplier) and how its cost center was found (`origin`). Unassigned bookings are a to-do: assign defaults (or a tenant default) and [rebuild](#rebuild) the period.

## Statistics

`GET statistics` (range, optional cost center with its sub cost centers or `unassigned`) returns:

- **KPIs:** income, expense, result, margin, unassigned amount and share, number of cost centers with bookings, budget income / expense for the range and budget utilisation (actual expense of budgeted cost centers / budgeted expense);
- monthly **series** of income, expense and result;
- breakdowns **by cost center**, **by source** and **by origin** (amount and number of bookings);
- **by tenant** in the "All tenants" view;
- **plan vs. actual** per budgeted cost center;
- **calculated internal labour** (`labour`, admins only, else `null`; PATs also need `employee_profile:admin`): project work and driving time at the employees' internal hourly cost rates ([Employee profiles](./employee-profiles.md#internal-hourly-cost-rate)), per month and per cost center (the project's assigned cost center, else the tenant default), plus `resultAfterLabour` (result less labour).

Internal labour is **calculated, never booked**: it creates no ledger rows, no journal entries and no DATEV data, and it is not part of income, expense or result.

`GET summary` returns the header numbers of the cost center pages: number of (active) cost centers, whether a tenant default exists, active allocation keys, income / expense / result of the range and the unassigned bookings.

## Budgets

Budgets are set per cost center and **year** (`PUT {id}/budgets/{year}`, years 2000 to 2100) with an income and an expense plan. Statistics **prorate** them to the months of the selected range (partial months count as whole months: a range of March to May shows 3/12 of the yearly budget). Actuals include the sub cost centers. The cost center list shows the budget of the year of the range end.

## Reallocations

A **reallocation** (_Umbuchung_) moves an amount of income or expense from one cost center to another, for example to correct a misassigned invoice without touching it: the source gets `-amount`, the target `+amount`, both dated on the chosen date with origin `manual`. `POST reallocations/{groupId}/reverse` books the counter-entries (dated on the original date); a reversed reallocation cannot be reversed again.

## Allocation keys

An **allocation key** (_Umlageschlüssel_) distributes a sender cost center's **expenses of a month** to receiving cost centers by percent, typically overhead or auxiliary cost centers to primary ones.

- One **active key per sender**; receivers are unique, the sender cannot receive its own allocation, and shares (up to 4 decimals) must **add up to 100 %**.
- The base is the sender's net expense bookings of the month. **Step ladder:** allocations the sender received from other keys count towards its base; its own outgoing allocations do not.
- A run books `-base` on the sender and each receiver's share (largest remainder in cents, so the shares always add up) as expense, origin `allocation`, dated on the **last day of the month**.
- `POST allocation-keys/{id}/preview` shows the base and the split for a period without booking; `POST allocation-keys/{id}/run` books it. One booked run per key and period: reverse it (`POST allocation-runs/{id}/reverse`, counter-entries on the same date) to run the period again, for example after late supplier invoices. A month without expenses cannot be allocated manually.
- **Automatic runs:** with the tenant setting `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN=true`, the `cost-center-allocation.coordinator` job books every active key of the tenant for the **previous month** (`BILLING_COST_CENTER_ALLOCATION_CRON`, default `30 3 5 * *`, the 5th at 03:30 in `BILLING_ACCOUNTING_TIMEZONE`, which leaves time for late supplier invoices). Keys already booked for the period or without expenses are skipped.
- Keys with runs cannot be deleted; deactivate them instead. Inactive keys cannot be run.

Order keys deliberately when senders also receive: run the keys of the upstream (auxiliary) cost centers first so their received allocations are part of the downstream base.

## Rebuild

Defaults are resolved when a document is booked, so changing an assignment or the tenant default affects new bookings only. `POST rebuild` with a range re-resolves the **automatic bookings** of the tenant in that range (by booking date) with today's defaults chain: it removes them with their idempotency markers and books the documents again. **Reallocations and allocation runs are kept**; allocation runs of the period may need to be reversed and run again, because their base may have changed. The response is `{ removed, result }` (removed bookings and the catch-up result).

## Tenants

Cost centers, assignments, budgets, bookings and keys belong to one tenant; every write checks that all referenced cost centers and master data belong to it, and explicit cost centers on document lines must exist in the document's tenant (`400 Unknown cost center`).

With `TENANTS_ALLOW_GLOBAL_VIEWS`, allowlisted tenants can pass `viewTenantId`:

- **another tenant id:** read and write that tenant's cost accounting;
- **`all`:** a **read-only** aggregation over all tenants (lists, journal, statistics with a per-tenant breakdown, allocation keys and runs). Writes and the assignment target list need one tenant (`400` for `all`).

Other tenants get `403` for any `viewTenantId` other than their own. Accounting journal entries without a tenant (entity-wide entries such as closings or VAT payments) are not taken over.

## DATEV (KOST1 / KOST2)

With accounting enabled, journal lines carry the **cost center number** (`costCenter`): revenue lines of invoices are grouped by tax code **and** cost center, supplier invoice lines and inventory cost of goods lines get the cost center of their line or article. The DATEV Buchungsstapel exports it as **KOST1**. Unified (all tenants) exports carry the **tenant in KOST2** (previously KOST1). Tell the tax advisor before the first export after the upgrade if they evaluate KOST1.

## Settings and environment

Console settings category **Cost accounting** (section Bookkeeping; see [Environment configuration](../deployment/environment-configuration.md#cost-accounting)):

| Variable                                   | Scope  | Description                                                                            | Default      |
| ------------------------------------------ | ------ | -------------------------------------------------------------------------------------- | ------------ |
| `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN`  | Tenant | Book all active allocation keys for the previous month automatically                   | `false`      |
| `BILLING_COST_CENTER_ALLOCATION_CRON`      | Global | Schedule of the automatic allocation job (restart required)                            | `30 3 5 * *` |
| `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS` | Global | Interval of the catch-up job that books documents onto cost centers (restart required) | `300000`     |

## Console

**Administration → Cost centers** (Finance group, admins and managers). Every page shows the section tabs first and
then a page-specific summary bar, and the tenant switch in the header for tenants on `TENANTS_ALLOW_GLOBAL_VIEWS`:

| Page                 | Summary bar                                                                                                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost centers         | Key figures of the year to date: active cost centers, income, expense, result, unassigned volume, active allocation keys                                                            |
| Cost center (detail) | Income, expense, result, margin, expense budget, budget used                                                                                                                        |
| Journal              | Bookings, income, expense and result of the whole filter                                                                                                                            |
| Statistics           | Income, expense, result, margin, unassigned share, budget used                                                                                                                      |
| Allocations          | Active keys, booked runs, automatic runs, last allocated period                                                                                                                     |
| Assignments          | Per record type (service plans, addons, projects, inventory articles, suppliers): with default cost center / all records; the strip stays the same when the record type tab changes |

| Page                 | Content                                                                                                                                                                                                                                                               |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cost centers         | Hierarchy with period figures (own and including sub cost centers) and yearly expense budget; statistics lane (income vs. expense per month, per cost center, assignment quality); create, edit, delete; **Book new documents now** (catch-up) and **Rebuild period** |
| Cost center (detail) | Master data, KPIs (income, expense, result, margin, budget and its use), monthly and result charts, sources, budgets per year, default assignments, sub cost centers, bookings                                                                                        |
| Journal              | All bookings with filters (cost center or unassigned, type, source, assigned by, period), period totals, CSV export (spooled, downloaded automatically, archived under `export/cost-centers`), manual reallocations and their reversal                                |
| Statistics           | KPIs and a chart grid: income vs. expense per month, result and cumulative result, volume by source, assignment quality, per cost center, per tenant (aggregate view) and plan vs. actual                                                                             |
| Allocations          | Allocation keys with shares, preview and booking per month, booked runs (manual or automatic) and their reversal                                                                                                                                                      |
| Assignments          | Default cost center per service plan, addon, project, inventory article and supplier; inactive records carry an **Inactive** badge                                                                                                                                    |

Document forms: manual invoice lines and supplier invoice lines have an optional **Cost center (internal)** field; the
manual journal entry of the accounting has a cost center per line (stored as its number, DATEV KOST1).

Cost center pickers are **typeaheads** (search by number or name): invoice lines, supplier invoice lines, default
assignments, reallocation from / to, allocation sender and receivers, and the parent cost center.

The CSV export of the journal runs through the [Spooler](./spooler.md) (`spooler:admin` needed in addition): the page
downloads the file automatically once the job completed; the job and its file stay on the Spooler page until the
retention removes them, and the CSV is archived in the file explorer under `export/cost-centers`.

## Webhooks

Writes publish webhook events in the scope of the written tenant: `cost_center.created`, `cost_center.updated`,
`cost_center.deleted`, `cost_center.budget.saved`, `cost_center.budget.deleted`, `cost_center.assignment.updated`,
`cost_center.reallocation.booked`, `cost_center.reallocation.reversed`, `cost_center.allocation_key.created`,
`cost_center.allocation_key.updated`, `cost_center.allocation_key.deleted`, `cost_center.allocation.booked` (manual
and automatic runs, `trigger` in the payload) and `cost_center.allocation.reversed`. Document bookings themselves do not
emit events; subscribe to the document events (`invoice.issued`, …) instead.

## API

Base path `/api/admin/billing/cost-centers`, admin or manager role and PAT scope **`cost_centers:admin`** (see [Authentication](./authentication.md#scope-model)). Every route takes the optional `viewTenantId` (query for reads and deletes, body for other writes).

| Area        | Routes                                                                                                                                                                                                                                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Master data | `GET /` (`from`, `to`, `search`, `activeOnly`), `GET summary` (`from`, `to`), `GET {id}`, `POST /`, `POST {id}` (update), `DELETE {id}`                                                                                                                                                                                                  |
| Budgets     | `PUT {id}/budgets/{year}`, `DELETE {id}/budgets/{year}`                                                                                                                                                                                                                                                                                  |
| Assignments | `GET assignment-targets/coverage` (records and assigned per type, one tenant), `GET assignment-targets` (`targetType`, `search`, `costCenterId`, `limit`, `offset`; items with `active`, page with `total` and `assigned`), `POST assignments` (`{ targetType, targetId, costCenterId }`, `costCenterId: null` removes it)               |
| Journal     | `GET bookings`, `GET bookings/export` (`from`, `to`, `costCenterId`, `direction`, `sourceType`, `origin`, `search`, `limit` up to 500, `offset`), `POST bookings/export/spool` (same filters as JSON body, `202` spool job, scopes `cost_centers:admin` + `spooler:admin`), `POST reallocations`, `POST reallocations/{groupId}/reverse` |
| Statistics  | `GET statistics` (`from`, `to`, `costCenterId`); `labour` for admins only                                                                                                                                                                                                                                                                |
| Allocations | `GET allocation-keys`, `POST allocation-keys`, `POST allocation-keys/{id}` (update), `DELETE allocation-keys/{id}`, `POST allocation-keys/{id}/preview`, `POST allocation-keys/{id}/run`, `GET allocation-runs` (`keyId`), `POST allocation-runs/{id}/reverse`                                                                           |
| Maintenance | `POST sync`, `POST rebuild` (`{ from, to }`)                                                                                                                                                                                                                                                                                             |

Document lines:

- Manual invoices: `costCenterId` per line item (create, update, issue); the admin detail returns `lineCostCenterIds` (explicit cost center per line, in line order).
- Supplier invoices: `costCenterId` per line item, returned on the line items of the detail; optional `vehicleId` per line (the vehicle's cost center is the line default right after an explicit one).
- [Fleet](./vehicles.md): `costCenterId` on vehicles (default, assignment target `vehicle`) and on fuel entries (explicit).

Assignment targets: each item carries `active` (service plans, addons and inventory articles can be inactive; projects and suppliers are always `true`); the page carries `assigned`, the number of records of the filter with a default cost center (next to `total`).

The full request and response schemas are in the OpenAPI spec (tag `CostAccounting`).

## Limitations

- Foreign-currency documents are booked only once an exchange rate of their date exists (ECB rates cover the major currencies; others need a manual rate).
- Bookings arrive with the **catch-up job** (default every 5 minutes) or after **Book new documents now**, not in the same transaction as the document.
- Credit notes and collection commission are split **proportionally** along the invoice's booked cost centers, not per credited line.
- Defaults are resolved at booking time; changes apply to earlier periods only after a [rebuild](#rebuild).
- Accounting journal entries **without a tenant** (entity-wide entries) are skipped; depreciation lines carry no cost center and land on the tenant default.
- Budget proration counts partial months as whole months.

## Related documentation

- [Accounting](./accounting.md) - journal lines, DATEV KOST1
- [Supplier invoices](./supplier-invoices.md) - capitalization and stock article lines
- [Inventory](./inventory.md) - cost of goods
- [Vehicles and logbook](./vehicles.md) - vehicle cost centers and fuel entries
- [Dunning and collection](./dunning.md) - collection commission
- [Billing administration](./billing-administration.md) - manual invoices and DATEV export
- [Multi-tenancy](./multi-tenancy.md) - `TENANTS_ALLOW_GLOBAL_VIEWS`
