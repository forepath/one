<!-- nav: Projects -->

# Projects

Customer-assigned work tracking with admin-managed boards, time entries, and billable hours invoicing.

## Overview

Projects let operators track delivery work for a billing customer: milestones, hierarchical tickets, time entries, and KPI summaries. Each project is assigned to exactly one user (`userId`) in the current tenant. Customers see their assigned projects read-only and can comment on tickets. Admins create and manage projects, edit the live board, record time, and bill unbilled hours to an invoice.

Live board updates use the **`projects`** Socket.IO namespace. See [Project Board](./project-board.md).

## Assignment Model

| Concept            | Behavior                                                        |
| ------------------ | --------------------------------------------------------------- |
| Owner              | One `userId` per project (the billing customer)                 |
| Admin access       | Admins read and write all projects in the tenant                |
| Customer access    | Users see only projects where `project.userId` matches their id |
| Reassignment       | Admin may change `userId` until billed time entries exist       |
| Hourly rate        | Locked after the first successful bill-effort operation         |
| Travel prices      | Locked once travel of the project was billed                    |
| Pricing model      | `hourly`, `capped` or `fixed`; locked after the first bill      |
| Currency           | Locked after the first bill (billed time or issued invoice)     |
| Rates per currency | Explicit rates in other currencies; lock with their base rate   |
| Billing currency   | Customer's billing currency, frozen by the first bill           |

Projects inherit tenant scope through the assigned user's `tenant_id`. There is no separate `tenant_id` column on project rows.

## Customer Access (Read-Only)

| Method | Path                            | Purpose                                                                  |
| ------ | ------------------------------- | ------------------------------------------------------------------------ |
| GET    | `/projects`                     | Paginated list of projects assigned to the authenticated user            |
| GET    | `/projects/{projectId}`         | Project detail                                                           |
| GET    | `/projects/{projectId}/summary` | KPI summary                                                              |
| GET    | `/projects/{projectId}/trips`   | Business trips (travel) of the project, read-only (`vehicle_trips:read`) |

Trips show date, times, distance, start, destination, purpose and licence plate; never the driver or a recorded track. See [Vehicles and logbook](./vehicles.md#project-travel).

Customers can list and view tickets, milestones, and ticket comments. Ticket create, update, delete, and lane moves are **admin only**. Customers may add ticket comments.

**Frontend routes:** `/projects`, project list

- `/projects/:projectId`, project detail with read-only board

## Admin CRUD

All admin routes require admin role (`@UsersRoles(ADMIN)`).

| Method | Path                                                         | Purpose                                                             |
| ------ | ------------------------------------------------------------ | ------------------------------------------------------------------- |
| GET    | `/admin/billing/projects`                                    | Paginated list (optional `search`, `userId` filter)                 |
| GET    | `/admin/billing/projects/{projectId}`                        | Detail with summary and assignee email                              |
| GET    | `/admin/billing/projects/{projectId}/summary`                | KPI summary                                                         |
| POST   | `/admin/billing/projects`                                    | Create project (requires `userId`, `name`, `hourlyRateNet`)         |
| POST   | `/admin/billing/projects/{projectId}`                        | Update project                                                      |
| DELETE | `/admin/billing/projects/{projectId}`                        | Delete (blocked when unbilled time entries or unbilled trips exist) |
| GET    | `/admin/billing/projects/{projectId}/unbilled-effort-bounds` | Range of unbilled time entries and billable trips                   |
| POST   | `/admin/billing/projects/{projectId}/bill-effort`            | Bill unbilled time and travel in range to an issued invoice         |
| GET    | `/admin/billing/projects/{projectId}/unbilled-time-bounds`   | Alias of `unbilled-effort-bounds` (kept for API clients)            |
| POST   | `/admin/billing/projects/{projectId}/bill-time`              | Alias of `bill-effort` (kept for API clients)                       |
| GET    | `/admin/billing/projects/statistics`                         | Statistics over all projects (see [Statistics](#statistics))        |
| GET    | `/admin/billing/projects/{projectId}/statistics`             | Statistics of one project                                           |

**Frontend route:** `/administration/projects`

### Create and Update Rules

- **Create:** `userId` must reference an existing user in the request tenant
- **Delete:** Rejected when any unbilled time entries or unbilled trips remain
- **Reassign customer:** Blocked after billed time entries exist
- **Change hourly rate:** Blocked after the first bill-effort operation
- **Change travel prices:** Blocked once travel of the project was billed
- **Change pricing model:** Blocked after the first bill-effort operation; the maximum / fixed price may still change, but not below the already billed amount
- **Change currency:** Blocked once the project has billed time, a billed amount or any issued (non-draft) project invoice (`Currency is locked after first bill`); the price limit stays in the project currency, the billed amount in the billing currency. Sending the unchanged currency is accepted.
- **Rates per currency:** the explicit hourly rates lock with the hourly rate (after the first bill), the explicit travel prices once travel was billed. Sending unchanged rates is accepted. Deleting the project removes them.

### Project Fields

| Field                                                 | Description                                                                                                                            |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                                | Display name                                                                                                                           |
| `description`                                         | Optional long text                                                                                                                     |
| `status`                                              | `active` or `archived`                                                                                                                 |
| `hourlyRateNet`                                       | Net hourly rate for time billing                                                                                                       |
| `pricingModel`                                        | `hourly` (default), `capped` or `fixed`; see [Pricing models](#pricing-models)                                                         |
| `priceLimitNet`                                       | Maximum price (`capped`) or fixed price (`fixed`), net; `null` for `hourly`                                                            |
| `targetHours`                                         | Optional project time budget in hours; shown on detail pages with progress vs tracked time                                             |
| `currency`                                            | Base currency of the hourly rate, the travel prices and the price limit; on create without a currency, the customer's billing currency |
| `travelPricePerKmNet`                                 | Optional net price per kilometre of billable business trips; `null` = not charged                                                      |
| `travelPricePerHourNet`                               | Optional net price per hour driven; `null` = not charged                                                                               |
| `hourlyRatePrices`                                    | Optional explicit hourly rates in other currencies (`[{ currency, amount }]`)                                                          |
| `travelPricePerKmPrices` / `travelPricePerHourPrices` | Optional explicit travel prices in other currencies; only kept while the base travel price is set                                      |
| `billingCurrency`                                     | Response only: currency the project is billed in, frozen by the first bill; `null` before                                              |

A project may set both travel prices, one or neither. Driving time is not work time: it creates no time entries and is charged only through `travelPricePerHourNet`. See [Vehicles and logbook](./vehicles.md#project-travel).

### Rates per currency

The project `currency` is the **base** of its rates. For every other currency (EUR included when the base is not EUR) an admin can set an **explicit** hourly rate and explicit travel prices. They are stored like catalog prices (`billing_catalog_prices`, target types `project_hourly_rate`, `project_travel_km`, `project_travel_hour`), returned on admin responses only, and are not catalog items: the catalog price preview rejects these target types. Without an explicit rate, the base rate is converted at the ECB cross rate (see [Billing currency](#billing-currency)). The console edits them in the project form, under each rate.

### Billing currency

Bill effort invoices in the **customer's billing currency** ([Multi-currency](./multi-currency.md)). Like a subscription freezing its price, the **first bill freezes** the billing currency and its exchange rate on the project (`billingCurrency`, `billingFxRate` and the rate date); later bills reuse both, so later rate moves and customer currency changes do not change the basis.

| Rate              | Billing currency                                                                                    |
| ----------------- | --------------------------------------------------------------------------------------------------- |
| Hourly, travel    | Explicit rate in the billing currency, else base rate x frozen (first bill: today's) ECB cross rate |
| Price limit       | Converted at the same rate                                                                          |
| `billedAmountNet` | Kept in the billing currency                                                                        |

Without an explicit rate and without an exchange rate, bill effort answers `400`. Projects billed before this change were set to billing currency = project currency at rate 1 (migration `AddProjectRatesAndEmployeeCosts`).

### Pricing models

| Model    | Billed amount per bill-effort (time)                                        |
| -------- | --------------------------------------------------------------------------- |
| `hourly` | Billed hours × `hourlyRateNet` (unlimited, previous behaviour)              |
| `capped` | Billed hours × `hourlyRateNet`, limited to `priceLimitNet` − already billed |
| `fixed`  | Optional `amountNet` instalment, else the whole remaining fixed price       |

The project stores the cumulative net amount invoiced for its time (`billed_amount_net`, custom extra lines excluded); it is updated atomically under the bill-time lock. Once a `capped` or `fixed` price is fully invoiced, further bill-time calls without extra lines mark the entries as covered (`billedAt` set, no invoice) and return `invoiceId: null` with `amountNet: 0`. Projects created from an accepted offer inherit the pricing of their `project_template` line (see [Offers](./offers.md#project-template-pricing)).

## Time Entries

Time is recorded under `/projects/{projectId}/time-entries`. Assigned customers and admins with `time_entries:read` can list entries. Create, update, and delete are admin-only and require `time_entries:admin`.

| Method | Path                                           | Purpose               |
| ------ | ---------------------------------------------- | --------------------- |
| GET    | `/projects/{projectId}/time-entries`           | Paginated list        |
| POST   | `/projects/{projectId}/time-entries`           | Create entry          |
| POST   | `/projects/{projectId}/time-entries/{entryId}` | Update unbilled entry |
| DELETE | `/projects/{projectId}/time-entries/{entryId}` | Delete unbilled entry |

Entries may optionally reference a ticket (`ticketId`). Billed entries (`billedAt` set) are immutable and cannot be deleted.

**Employee:** `employeeUserId` names whose hours an entry is: an admin or manager account of the tenant; omitted or `null` = the recording account (`recordedByUserId`). The console's time entry form has an **Employee** picker. The field is returned to admins only (never to customers) and is part of the `time_entry.*` webhooks. It decides the internal cost rate the entry is valued at (see [Statistics](#statistics)).

## Bill effort

`POST /admin/billing/projects/{projectId}/bill-effort` converts **unbilled** time entries and billable business trips that fall fully within a requested datetime range into one issued invoice for the project's assigned customer.

`unbilled-time-bounds` and `bill-time` (the former names) remain as aliases for API clients. They also bill travel unless `includeTravel: false` is sent; projects without travel prices behave exactly as before.

### Unbilled effort bounds

`GET /admin/billing/projects/{projectId}/unbilled-effort-bounds` returns the default range for the billing console modal:

| Field             | Description                                                                                                       |
| ----------------- | ----------------------------------------------------------------------------------------------------------------- |
| `from`            | Start of the oldest unbilled entry or billable trip (or `null`)                                                   |
| `to`              | End of the newest unbilled entry or billable trip (or `null`)                                                     |
| `entryCount`      | Number of unbilled entries on the project                                                                         |
| `tripCount`       | Number of unbilled billable trips (only when the project has a travel price)                                      |
| `billingCurrency` | Currency the next bill is issued in (frozen, else the customer's billing currency)                                |
| `billingRates`    | Hourly rate, travel prices and price limit of the next bill in `billingCurrency`; `null` without an exchange rate |

### Request body

`POST .../bill-effort` requires a JSON body:

| Field            | Description                                                                         |
| ---------------- | ----------------------------------------------------------------------------------- |
| `from`           | Range start (ISO 8601, inclusive)                                                   |
| `to`             | Range end (ISO 8601, inclusive)                                                     |
| `subscriptionId` | Optional subscription link (must belong to project customer)                        |
| `amountNet`      | `fixed` projects only: instalment (≤ remaining fixed price)                         |
| `lineItems`      | Optional extra invoice lines (same shape as manual invoices)                        |
| `note`           | Optional document note on the invoice ([Document notes](./document-notes.md))       |
| `includeTime`    | Bill the unbilled time entries of the range (default `true`)                        |
| `includeTravel`  | Bill the unbilled billable trips of the range at the travel prices (default `true`) |

Only unbilled entries where `startedAt >= from` and `endedAt <= to` are included. `from` must be strictly before `to`. The issued invoice always includes one generated line for the billed time range. **description** = project name plus billed period (`from, to`), **quantity** = billed hours, **unit price (net)** = hourly rate in the billing currency, followed by any optional `lineItems`. When a `capped` project hits its maximum, or for `fixed` projects, the time line is quantity 1 at the capped / fixed amount and its description notes the cap or fixed price. Per-entry detail remains on the attached effort report.

**Travel:** business trips assigned to the project (`billable`) that lie fully inside the range become separate lines: _Travel distance_ (km × `travelPricePerKmNet`) and _Travel time_ (hours driven × `travelPricePerHourNet`). Each line appears only when its price is set and its quantity is positive. Travel is charged **on top of** capped and fixed prices (expenses as incurred): it never consumes the maximum or fixed price, and `billedAmountNet` keeps counting time only. A run with travel only (no time entries) is allowed. Each trip stores the applied prices, its amount and the invoice.

### Preconditions

1. Assigned customer has a **complete** billing profile (same rules as subscription ordering and manual invoice issuance)
2. At least one unbilled time entry or billable trip exists **within the requested range** (`No billable effort in range` otherwise)
3. Billable combined net amount (time line plus optional extras) is at least **0.01** in the billing currency
4. A rate in the billing currency exists (explicit, or the base rate with an exchange rate)
5. A positive gross total reaches `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` (EUR; other billing currencies are compared at today's rate, unconverted when no rate exists)

### Result

The response includes `invoiceId`, `invoiceNumber`, `billedMinutes`, and `amountNet` (total invoice subtotal net, including travel and optional line items), plus `billedTripCount`, `travelKm`, `travelMinutes`, `travelAmountNet` and `currency` (the billing currency of the invoice). Time entries and trips are marked with `invoiceId` and `billedAt`. A `projectSummaryChanged` event is emitted on the project board WebSocket, and the webhook `project.effort_billed` (invoice, time and travel amounts) is sent.

The billing console opens a modal with **From** and **To** datetime fields pre-filled from the bounds endpoint, optional **Subscription**, and optional **additional line items** (same fields as manual invoice lines) before submitting bill-effort.

When bill-effort succeeds, an **effort report PDF** (time entries plus a travel section: date, vehicle, route, purpose, distance and time driven) is generated for the billed entries and trips, stored on the invoice (`effortReportStorageKey`, archived as `customer/effort-reports/…/{invoiceId}-effort-report.pdf`; downloads and email attachments are named `effort-report-{invoiceNumber}.pdf`), attached to the invoice email, and available for re-download from admin and customer invoice actions (`canDownloadEffortReport`).

## Effort report (admin)

Admins can generate a **live** effort report PDF (work and travel of a range) from the **Work** and **Travel** tabs. It is rendered by the spooler (`POST …/effort-report/spool`), like the other printouts:

`POST /admin/billing/projects/{projectId}/effort-report`

| Field          | Description                                                  |
| -------------- | ------------------------------------------------------------ |
| `from`         | Range start (ISO 8601, inclusive)                            |
| `to`           | Range end (ISO 8601, inclusive)                              |
| `unbilledOnly` | When `true`, only unbilled entries and trips (default false) |

The modal reuses the same default **From** / **To** values as bill-effort (`GET .../unbilled-effort-bounds`). The PDF lists the work (time entries: period, description, ticket, billing status, duration; total work) and the travel (business trips: period, vehicle, route, purpose, billing status, distance, time driven; totals) fully within the selected range. Its title is **Effort report**, or **Work report** when the range has no trips. `unbilledOnly` limits both to unbilled positions (trips: unbilled billable ones).

Bill-effort does **not** require ticket or milestone lock and does **not** lock tickets automatically. Board scope lock (ticket/milestone) and billing lock (billed time entries) are separate concerns. See [Project Board (Locking)](./project-board.md#locking).

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager
    participant Profile as CustomerProfilesService
    participant Invoice as InvoiceIssuanceService
    participant WS as Project Board Gateway

    Admin->>API: GET /admin/billing/projects/{id}/unbilled-effort-bounds
    API-->>Admin: 200 { from, to, entryCount, tripCount }
    Admin->>API: POST /admin/billing/projects/{id}/bill-effort { from, to }
    API->>Profile: getByUserId(project.userId)
    alt Profile incomplete
        API-->>Admin: 400 Assigned customer profile is incomplete
    else No unbilled entries or trips in range
        API-->>Admin: 400 No billable effort in range
    else OK
        API->>Invoice: createDraft + store effort report + issueDraft
        API->>API: markBilled(time entry and trip ids in range)
        API->>WS: projectSummaryChanged
        API-->>Admin: 200 BillProjectTimeResponse
    end
```

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager

    Admin->>API: GET /admin/billing/projects/{id}/unbilled-effort-bounds
    API-->>Admin: 200 { from, to, entryCount, tripCount }
    Admin->>API: POST /admin/billing/projects/{id}/effort-report { from, to, unbilledOnly? }
    API-->>Admin: 200 application/pdf
```

See also [Invoices](./invoices.md) and [Customer Profiles](./customer-profiles.md).

> **Renamed in 2026-12 (breaking, no aliases):** time reports are effort reports. API clients must use `…/effort-report`, `…/effort-report/spool` and `…/effort-report/pdf` (were `…/time-report…`), the invoice field `canDownloadEffortReport` (was `canDownloadTimeReport`), the spooled invoice document variant `effort_report` (was `time_report`) and the spool job kind `print.project_effort_report` (was `print.project_time_report`). The migration `RenameTimeReportToEffortReport` renames `billing_invoices.time_report_storage_key` to `effort_report_storage_key` and moves existing spool jobs to the new kind and variant.

## Project List

List items (`GET /projects`, `GET /admin/billing/projects`) carry `unbilledMinutes`, `openBillableAmountNet` (time and open travel) and `unbilledTravelKm` / `unbilledTravelMinutes` (unbilled billable trips; `null` when the project charges no travel). Amounts are in `amountCurrency`: the billing currency (frozen, else the customer's), or the project currency while no exchange rate into the customer's currency exists. The console lists show them as the **Unbilled work**, **Unbilled travel** and **Open amount** columns (the project page shows the same figures as summary cards); a capped project's maximum price is a badge next to its rate.

The admin projects page has two columns: a **statistics lane** on the left (charts of `GET /admin/billing/projects/statistics`) and the project list on the right.

## KPI Summary

`GET /projects/{projectId}/summary` (or admin equivalent) returns:

| Field                        | Description                                                                                                                                                                     |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `amountCurrency`             | Currency of every amount of the summary: the billing currency (frozen, else the customer's), or the project currency while no exchange rate into the customer's currency exists |
| `billingCurrencyUnavailable` | The customer's billing currency when no exchange rate into it exists yet; `null` otherwise                                                                                      |
| `billingHourlyRateNet`       | Hourly rate in `amountCurrency` (what the next bill charges per hour)                                                                                                           |
| `totalTrackedMinutes`        | Sum of all time entry durations                                                                                                                                                 |
| `unbilledMinutes`            | Minutes not yet invoiced                                                                                                                                                        |
| `openBillableAmountNet`      | `unbilledMinutes / 60 × hourlyRateNet`, limited to the remaining maximum price (`capped`); the remaining fixed price (`fixed`); plus open travel                                |
| `billedAmountNet`            | Net amount from billed minutes (`hourly`); net amount actually invoiced for time (`capped` / `fixed`)                                                                           |
| `remainingPriceNet`          | Amount still billable under the maximum / fixed price; `null` for `hourly`                                                                                                      |
| `openTicketCount`            | Tickets not in `done` or `closed`                                                                                                                                               |
| `doneTicketCount`            | Tickets in `done` or `closed`                                                                                                                                                   |
| `milestoneCount`             | Number of milestones                                                                                                                                                            |
| `openMilestoneCount`         | Milestones not yet at 100% completion                                                                                                                                           |
| `totalTravelKm`              | Distance of the project's business trips (all); `totalTravelMinutes` the driving time                                                                                           |
| `unbilledTravelKm`           | Distance of unbilled billable trips; `unbilledTravelMinutes` their driving time, `unbilledTripCount` their number                                                               |
| `openTravelAmountNet`        | Unbilled travel at the travel prices (included in `openBillableAmountNet`)                                                                                                      |
| `billedTravelAmountNet`      | Travel already invoiced (not part of `billedAmountNet`)                                                                                                                         |

## Statistics

Admins and managers (PAT scope `projects:admin`) get statistics in the tenant's **functional currency** (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`): invoices and credit notes at their document date, open amounts at today's rate. Amounts without a rate are left out and listed in `unconverted`.

| Method | Path                                             | Query                                       |
| ------ | ------------------------------------------------ | ------------------------------------------- |
| GET    | `/admin/billing/projects/statistics`             | `from`, `to`, `groupBy`, `userId`, `status` |
| GET    | `/admin/billing/projects/{projectId}/statistics` | `from`, `to`, `groupBy`                     |

`from` / `to` are `YYYY-MM-DD` (default the last 12 months), `groupBy` is `day`, `week` (Monday) or `month` (default).

| Response   | Content                                                                                                                                                                                                  |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kpis`     | Work and driving minutes, billed / unbilled work, revenue (credit notes deducted), unbilled value at today's rates; per project also travel revenue, outstanding balance, list and effective hourly rate |
| `budget`   | One project, whole lifetime: target hours used, price limit used, burn rate (last 30 days) and projected target date                                                                                     |
| `series`   | Per bucket: work, driving time, billed / unbilled work, revenue, internal cost and cumulative margin                                                                                                     |
| Breakdowns | One project: by employee, milestone, ticket (top 10 plus other) and its invoices. All projects: top 10 projects, by pricing model, by employee                                                           |
| `costs`    | Internal cost (work and driving time), margin, margin %, average cost per hour, unvalued minutes                                                                                                         |

**Internal costs** (`costs`, the cost and margin fields, `byEmployee` of all projects) are returned to **admins only**; PATs additionally need `employee_profile:admin`. Managers and other tokens get `null`. They come from the employees' internal hourly cost rates ([Employee profiles](./employee-profiles.md#internal-hourly-cost-rate)): each time entry and each business trip of the project (valued for its driver) is valued at its employee's rate of its day, in the tenant's functional currency (explicit rate in that currency, else converted at the rate of the day), and the value is frozen on the row (`cost_rate_net`, `cost_currency`). The cost-center catch-up job (every `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS`) and every write value open rows; changing an entry's employee or day, or a trip's driver, resets its value, and a functional currency change values everything again. Rows without a rate count as unvalued minutes. Internal costs are calculated only: never booked to the cost center ledger, the journal or DATEV.

**Console:** the project detail page has a **Statistics** tab after **Travel** (admin view only), and the admin projects page shows the statistics lane next to the list.

## Data Storage

| Table                          | Purpose                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------- |
| `billing_projects`             | Project header, hourly rate, pricing model, travel prices, frozen billing currency and rate |
| `billing_catalog_prices`       | Explicit project rates in other currencies (`project_*` target types)                       |
| `billing_project_milestones`   | Milestones with optional lock                                                               |
| `billing_project_tickets`      | Hierarchical tickets with status and priority                                               |
| `billing_project_time_entries` | Tracked minutes, optional ticket and employee, billing state, frozen internal cost rate     |

Ticket activity and comments are stored in separate tables and surfaced through ticket endpoints.

## Project Lifecycle

```mermaid
flowchart TD
    Create[Admin POST /admin/billing/projects] --> Active[status: active]
    Active --> Board[Tickets, milestones, time entries]
    Board --> Bill[Admin POST .../bill-effort]
    Bill --> Invoice[Issued invoice for customer]
    Active --> Archive[Admin sets status: archived]
    Archive --> Board
```

## Authentication Notes

- Project REST endpoints require an interactive user identity (users / SAML JWT or OIDC)
- Static API key auth is rejected for customer project reads (`403 User not authenticated`)
- Dashboard and project board WebSockets also reject API key auth

See [Authentication](./authentication.md) and [Multi-tenancy](./multi-tenancy.md).

## Related documentation

- **[Project Board](./project-board.md)** Live board, swimlanes, and WebSocket events
- **[Billing Administration](./billing-administration.md)** Admin projects UI and cross-links
- **[Customer Profiles](./customer-profiles.md)** Profile required for bill-time
- **[Invoices](./invoices.md)** Issued invoice from project time
- **[Vehicles and logbook](./vehicles.md)** Business trips billed as project travel
- **[Employee profiles](./employee-profiles.md)** Internal hourly cost rates behind the statistics
- **[Multi-currency](./multi-currency.md)** Billing currency and exchange rates
- **[Real-time Status](./real-time-status.md)** Separate `billing` namespace for server status
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Project and board REST schemas

---

_Admins manage projects under `/administration/projects`; customers view assigned work under `/projects`._
