<!-- nav: Billing Administration -->

# Billing Administration

Admin-only features in the billing console for manual invoice management, customer billing profile CRUD, operational dashboards, and bill-now.

See also: [API Reference](../api-reference/README.md) for the published OpenAPI and AsyncAPI specifications.

## Access Control

All endpoints under `/admin/billing/*` require the admin or manager role (`@UsersRoles(ADMIN, MANAGER)`, resolved from the local users table in every mode; settings and employee profiles stay admin-only). Frontend routes use `authGuard` + `billingAdminGuard`. Managers have full billing power over every customer account of the tenant, including the customer records of admin users (see [Manager Role](./authentication.md#manager-role)).

**Multi-tenancy:** Admin and user routes are scoped by **`X-Tenant`** and the user's **`tenant_id`**. API key auth with **`STATIC_API_KEY`** and without **`STATIC_API_KEY_TENANT_ID`** can administer **all** configured tenants (accepted risk **[DR-002](../security/accepted-risks.md#dr-002-billing-multi-tenant-api-key-scope-static_api_key_tenant_id-unset)**).

## Billing Dashboard

**Frontend route:** `/administration/billing`

Split layout with dashboard cards and charts on the left, invoice list on the right.

### KPIs and Statistics

| Method | Path                                   | Purpose                                                                                                                  |
| ------ | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/admin/billing/summary`               | High-level billing summary                                                                                               |
| GET    | `/admin/billing/statistics/summary`    | Aggregated statistics                                                                                                    |
| GET    | `/admin/billing/statistics/by-product` | Breakdown by plan or project (Unknown if neither)                                                                        |
| GET    | `/admin/billing/statistics/by-country` | Breakdown by buyer country                                                                                               |
| GET    | `/admin/billing/statistics/dunning`    | Dunning charges collected and collection outcomes over time, open receivables by dunning level ([Dunning](./dunning.md)) |

### Invoice Lists

| Method | Path                                   | Purpose                   |
| ------ | -------------------------------------- | ------------------------- |
| GET    | `/admin/billing/invoices`              | Paginated invoice list    |
| GET    | `/admin/billing/invoices/open-overdue` | Open and overdue invoices |

The invoice list supports batch loading with client-side search in list-group style.

### Bill Now

`POST /admin/billing/bill-now` triggers immediate invoice generation for selected users, bypassing the billing-day scheduler when operators need on-demand billing. It uses the same accumulated-invoice path as the billing-day job: if the payable total is below `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`, open positions are left unbilled for the next billing day.

## Admin Subscriptions

**Frontend routes:**

| Path                                                               | Purpose                                                       |
| ------------------------------------------------------------------ | ------------------------------------------------------------- |
| `/administration/subscriptions`                                    | Contracts list with nested services / usage meters subsection |
| `/administration/subscriptions/{subscriptionId}/services/{itemId}` | Service details (metadata, rename, power, meter charts)       |

| Method | Path                                                                            | Purpose                                                                                                               |
| ------ | ------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| GET    | `/admin/billing/subscriptions`                                                  | Paginated subscription list (embeds `items[]`, `meters[]`)                                                            |
| POST   | `/admin/billing/subscriptions/{id}/cancel`                                      | Schedule cancel (same policy as customer)                                                                             |
| POST   | `/admin/billing/subscriptions/{id}/withdraw`                                    | Statutory withdraw when eligible                                                                                      |
| POST   | `/admin/billing/subscriptions/{id}/instant-cancel`                              | Force instant removal (bypasses cancel/Widerruf policy)                                                               |
| POST   | `/admin/billing/subscriptions/{id}/resume`                                      | Resume pending cancel                                                                                                 |
| GET    | `/admin/billing/subscriptions/{id}/items/{itemId}`                              | Service detail (active + provisioned only; no ownership)                                                              |
| POST   | `/admin/billing/subscriptions/{id}/items/{itemId}/display-name`                 | Set or clear service display-name override                                                                            |
| GET    | `/admin/billing/subscriptions/{id}/items/{itemId}/server-info`                  | Live server info                                                                                                      |
| POST   | `/admin/billing/subscriptions/{id}/items/{itemId}/actions/start\|stop\|restart` | Power actions                                                                                                         |
| POST   | `/admin/billing/subscriptions/{id}/items/{itemId}/actions/suspend\|unsuspend`   | Suspend a service (optional internal `reason`) or lift any suspension ([Suspension](./service-details.md#suspension)) |
| GET    | `/admin/billing/subscriptions/{id}/meters`                                      | Meter summaries for the current period                                                                                |
| GET    | `/admin/billing/subscriptions/{id}/meters/history`                              | Meter history series (`from`, `to`, `groupBy`)                                                                        |

Service-visibility admin APIs require `ADMIN` plus PAT scope `subscriptions:admin`. Meter history and meter-entry list/create/update/delete use `usage:admin`. See [Service details](./service-details.md).

Instant cancel marks `instantRemoval` and queues `subscription-instant-cancel` jobs. See [Subscriptions — Admin instant cancel](./subscriptions.md#admin-instant-cancel).

## Manual Invoice Administration

**Immutability:** Only invoices in `draft` status can be edited or deleted. Once issued (`issued`, `paid`, `partially_paid`, `overdue`, or `void`), line items and amounts are immutable. Admins can still void unpaid issued invoices or mark payment status manually.

**Workflow:**

1. `POST /admin/billing/invoices/manual` - Create draft with user, optional subscription, custom line items
2. `POST /admin/billing/invoices/{invoiceRefId}` - Update draft line items
3. `POST /admin/billing/invoices/{invoiceRefId}/issue` - Issue draft (requires complete customer profile)
4. `DELETE /admin/billing/invoices/{invoiceRefId}` - Delete draft only

Additional admin actions on issued invoices:

- `POST /admin/billing/invoices/{invoiceRefId}/void` - Void invoice
- `POST /admin/billing/invoices/{invoiceRefId}/mark-paid` - Mark paid manually
- `POST /admin/billing/invoices/{invoiceRefId}/mark-unpaid` - Revert paid status
- `GET /admin/billing/invoices/{invoiceRefId}/audit-logs` - Audit trail
- `GET /admin/billing/invoices/{invoiceRefId}/pdf` - Download PDF
- `GET /admin/billing/invoices/{invoiceRefId}/void-document/pdf` - Void document PDF

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager
    participant DB as PostgreSQL

    Admin->>API: POST /admin/billing/invoices/manual
    API->>DB: Insert draft invoice
    Admin->>API: POST /admin/billing/invoices/{id} (edit lines)
    Admin->>API: POST /admin/billing/invoices/{id}/issue
    API->>API: Validate customer profile complete
    API->>DB: Issue invoice (immutable)
```

## Customer Billing Profiles (Admin)

Customer billing data is stored in `billing_customer_profiles` (one profile per user).

| Method | Path                                                          | Purpose                                                |
| ------ | ------------------------------------------------------------- | ------------------------------------------------------ |
| GET    | `/admin/billing/customer-profiles`                            | Paginated list                                         |
| GET    | `/admin/billing/customer-profiles/{id}`                       | Full profile detail (includes encrypted `customData`)  |
| POST   | `/admin/billing/customer-profiles/{id}/data`                  | Add custom data key (409 if exists)                    |
| POST   | `/admin/billing/customer-profiles/{id}/data/{key}`            | Update custom data value (404 if missing)              |
| DELETE | `/admin/billing/customer-profiles/{id}/data/{key}`            | Delete custom data key (404 if missing)                |
| GET    | `/admin/billing/customer-profiles/{id}/overview`              | Detail page context (trust, account, counts)           |
| GET    | `/admin/billing/customer-profiles/{id}/trust-score`           | Trust score detail (recomputed when stale)             |
| POST   | `/admin/billing/customer-profiles/{id}/trust-score/recompute` | Force trust recompute                                  |
| POST   | `/admin/billing/customer-profiles`                            | Create for user                                        |
| POST   | `/admin/billing/customer-profiles/{id}`                       | Update                                                 |
| DELETE | `/admin/billing/customer-profiles/{id}`                       | Delete (blocked if user has invoices or subscriptions) |

Self-service `GET/POST /customer-profile` remains for end users and **never** returns `customData`. See [Customer Profiles](./customer-profiles.md).
Trust ranking remains admin-only. See [Profile Trust Score](./customer-trust-score.md).

**Frontend:** `/administration/customer-profiles` in the billing console; a row opens the profile's detail page (see [Customer profiles](./customer-profiles.md#detail-page)).

## Supplier Billing Profiles (Admin)

AP supplier metadata is stored in `billing_supplier_profiles` (one profile per supplier, not linked to a user account).

| Method | Path                                    | Purpose                                               |
| ------ | --------------------------------------- | ----------------------------------------------------- |
| GET    | `/admin/billing/supplier-profiles`      | Paginated list                                        |
| GET    | `/admin/billing/supplier-profiles/{id}` | Full profile detail (includes encrypted `customData`) |
| POST   | `/admin/billing/supplier-profiles`      | Create supplier                                       |
| POST   | `/admin/billing/supplier-profiles/{id}` | Update                                                |
| DELETE | `/admin/billing/supplier-profiles/{id}` | Delete (blocked when supplier has invoices)           |

PAT scope: `supplier_profile:admin`. See [Supplier profiles](./supplier-profiles.md).

## Employee Profiles (admins only)

Staff records of admin and manager accounts with an `EMP-` number, managed under Administration → HR → Employees (`/administration/employee-profiles`). Admin-only like the settings: managers get `403` and see no navigation entry.

| Method | Path                                    | Purpose                                                |
| ------ | --------------------------------------- | ------------------------------------------------------ |
| GET    | `/admin/billing/employee-profiles`      | Paginated list (with `isFormer` for demoted / deleted) |
| GET    | `/admin/billing/employee-profiles/{id}` | Full profile detail (includes encrypted `customData`)  |
| POST   | `/admin/billing/employee-profiles`      | Create for an admin or manager account                 |
| POST   | `/admin/billing/employee-profiles/{id}` | Update                                                 |
| DELETE | `/admin/billing/employee-profiles/{id}` | Delete (the number is not assigned again)              |

PAT scope: `employee_profile:admin`. See [Employee profiles](./employee-profiles.md).

## Supplier Invoices (Accounts Payable)

Inbound expense invoices under `/admin/billing/supplier-invoices`. PAT scope: `supplier_invoices:admin`.

Draft → issue workflow mirrors manual AR invoices; supports document upload, EN16931 parse preview, void, and manual paid status. See [Supplier invoices](./supplier-invoices.md).

## DATEV Accounts Payable

Monthly DATEV exports include **both** AR customer invoices and AP supplier invoices. Supplier line items book to configured expense accounts with **H** (credit) on the supplier creditor account. Creditor numbers are allocated lazily from `BILLING_DATEV_CREDITOR_ACCOUNT_START`–`END` (defaults `70000`–`99999`). Configure expense GL accounts via `BILLING_DATEV_EXPENSE_ACCOUNT_*` and optional `BILLING_DATEV_EXPENSE_BU_KEY_*`. See [Environment configuration](../deployment/environment-configuration.md) and [Supplier invoices](./supplier-invoices.md).

**Foreign currencies (document-based export, accounting disabled):** the Buchungsstapel is in EUR (with accounting enabled: the functional currency, also for the document-based rows before `BILLING_ACCOUNTING_START_DATE`). Rows of documents in another currency carry the document amount with _WKZ Umsatz_, _Kurs_ (units of the document currency per 1 batch currency), _Basis-Umsatz_ (amount in the batch currency) and _WKZ Basis-Umsatz_, the same columns as the journal-based export. The rate is the one at the document date: invoice issue date (also for its void and partial credits, so they reverse at the same rate), supplier invoice date (fallback issue time); latest ECB / manual rate of at most 14 days. If a rate is missing the export fails with a message naming the documents (`No exchange rate (EUR) for document(s): INV-… (USD, 2026-11-03)`); enter a manual rate on the exchange-rates page and run the export again. A foreign amount is never exported as if it were EUR.

**Spreadsheet formula injection:** the CSV files are also opened in Excel / LibreOffice, so free-text cells (debtor names, company, address, email, Buchungstext, account labels) that start with `=`, `+`, `-`, `@`, tab or carriage return get a leading apostrophe. Amounts, account numbers, dates and Belegfeld 1 stay untouched, and phone numbers keep their leading `+`. DATEV imports the apostrophe as part of the text (it does not strip it the way Excel hides it), so such a text shows with the apostrophe in DATEV.

When the request tenant is listed in `TENANTS_ALLOW_GLOBAL_VIEWS`, the DATEV admin page shows one tab per configured tenant plus Unified (Unified still requires `BILLING_DATEV_UNIFIED_EXPORT_ENABLED`). Cross-tenant listing uses `viewTenantId` while `X-Tenant` stays the operator home tenant.

## Admin Overview

Dashboard of the tenant's key figures (customers, receivables, payables, offers, projects, inventory) with a revenue and expense chart for a selectable period. Frontend route: `/administration/overview`. API: `GET /admin/billing/overview` (`billing:admin`). Tenants in `TENANTS_ALLOW_GLOBAL_VIEWS` switch to another tenant or to all tenants with combined numbers. See [Admin Overview](./admin-overview.md).

## File Explorer

Read-only admin browser for managed storage files (invoice PDFs, supplier documents, DATEV ZIPs). Frontend route: `/administration/file-explorer`. API under `/admin/billing/files` (`files:admin`). Tenant enclosure and Unified consolidation use the same `TENANTS_ALLOW_GLOBAL_VIEWS` allowlist as DATEV. See [File Explorer](./file-explorer.md).

## Admin Projects

Projects are managed under `/admin/billing/projects`. Admins assign each project to a customer user, track time, and bill unbilled hours to an invoice.

| Method | Path                                                         | Purpose                                              |
| ------ | ------------------------------------------------------------ | ---------------------------------------------------- |
| GET    | `/admin/billing/projects`                                    | Paginated list (`search`, `userId` filters)          |
| POST   | `/admin/billing/projects`                                    | Create project                                       |
| POST   | `/admin/billing/projects/{projectId}`                        | Update project                                       |
| DELETE | `/admin/billing/projects/{projectId}`                        | Delete (no unbilled time or trips)                   |
| GET    | `/admin/billing/projects/{projectId}/unbilled-effort-bounds` | Default bill-effort range                            |
| POST   | `/admin/billing/projects/{projectId}/bill-effort`            | Issue invoice from unbilled time and travel in range |

**Frontend:** `/administration/projects`

`unbilled-time-bounds` and `bill-time` remain as aliases. See **[Projects](./projects.md)** for assignment rules, KPIs, and bill-effort preconditions.

## Webhook Notifications

Admin and API-key clients manage tenant-scoped webhook endpoints under `/admin/billing/webhooks`.

| Method | Path                                         | Purpose                                                                        |
| ------ | -------------------------------------------- | ------------------------------------------------------------------------------ |
| GET    | `/admin/billing/webhooks/event-types`        | Supported billing event catalog                                                |
| GET    | `/admin/billing/webhooks`                    | List endpoints for current tenant                                              |
| POST   | `/admin/billing/webhooks`                    | Create endpoint (returns one-time signing secret)                              |
| GET    | `/admin/billing/webhooks/{id}`               | Get endpoint                                                                   |
| POST   | `/admin/billing/webhooks/{id}`               | Update endpoint                                                                |
| DELETE | `/admin/billing/webhooks/{id}`               | Delete endpoint                                                                |
| POST   | `/admin/billing/webhooks/{id}/rotate-secret` | Rotate signing secret (returns it once; old one signs too for 24 h by default) |
| POST   | `/admin/billing/webhooks/{id}/test`          | Send sample event                                                              |
| GET    | `/admin/billing/webhooks/{id}/deliveries`    | Paginated delivery log                                                         |

**Frontend:** `/webhooks` in the billing console (admin only).

See **[Webhooks](./webhooks.md)** for payload envelope, signing, and event types.

## Related documentation

- **[Dashboard and server control](./dashboard-and-server-control.md)** Billing dashboard KPIs, charts, and bill-now (`/administration/billing`)
- **[Customer profiles](./customer-profiles.md)** Admin customer profile CRUD (`/administration/customer-profiles`)
- **[Supplier profiles](./supplier-profiles.md)** Admin supplier profile CRUD (AP)
- **[Employee profiles](./employee-profiles.md)** Admin-only staff records of admins and managers (`/administration/employee-profiles`)
- **[Supplier invoices](./supplier-invoices.md)** Admin supplier expense invoices (AP)
- **[Profile trust score](./customer-trust-score.md)** Admin-only traffic-light ranking of customer, supplier and employee profiles
- **[Projects](./projects.md)** Admin project CRUD and bill-effort (`/administration/projects`)
- **[Webhooks](./webhooks.md)** Tenant-scoped outbound notification endpoints (`/webhooks`)
- **[Service types and plans](./service-types-and-plans.md)** Catalog administration in the billing console
- **[Authentication](./authentication.md)** Shared identity user manager (`/users`)
- **[Invoices](./invoices.md)** Status model and open positions
- **[Dunning and collection](./dunning.md)** Dunning levels, notices, collection cases (`/administration/dunning`)
- **[Multi-tenancy](./multi-tenancy.md)** Tenant scope and DR-002
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Full admin path schemas

---

_For manual invoice diagrams, see the billing manager feature module documentation._
