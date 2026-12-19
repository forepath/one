<!-- nav: Employee Profiles -->

# Employee Profiles

Staff records of the admin and manager accounts of a tenant: employee number, name, postal address and contact details. Managed by admins under **Administration → HR → Employees** (`/administration/employee-profiles`).

## Overview

Customer profiles describe an account as a **customer** (user mode). Admins and managers can have one as well, for their own orders. An employee profile describes the same account as **staff** and is independent of the customer profile:

- One employee profile per admin or manager account. A regular user cannot get one (`400`).
- On create, the billing manager allocates a read-only **employee number** `EMP-######`. It has its own counter (`billing_employee_number_sequences`), separate from customer (`CUS-`) and supplier (`SUP-`) numbers, in the same number scope (`TENANTS_SHARED_NUMBERS`). Numbers are never reassigned, not even after a delete. See [Numbering](./numbering.md).
- Fields: first and last name, address lines, postal code, city, state, country, email, phone, **language** (preferred output language `en` / `de` of documents and emails addressed to the employee, such as lending documents, and of account emails; also the default language of signable documents where the employee is the first party; empty = tenant default, prefilled with the console language, see [Document languages](./document-languages.md)), and admin-only custom data. Customer-only data (company, VAT ID, currency, payment methods, trust score, dunning) is not part of it.
- The profile keeps its own tenant. When its account is demoted to a regular user, or deleted, the profile stays and is shown as **Former**; admins delete it by hand when it is no longer needed.

## Console

- **Top bar.** In admin mode the number badge in the top bar shows the signed-in admin's or manager's **employee number** (same badge, click to copy). In user mode it keeps showing the customer number. Without the matching profile, no badge is shown.
- **Employees page** (admins only; managers neither see the navigation entry nor can open the page). Same data list as Customers: search, paging, bulk delete and the context menu actions **Custom data**, **Edit**, **Revalue hours**, **Delete** and **Copy ID**. Columns: completeness state, employee, employee number, account (login email), role (with a **Former** badge), contact email and **Internal rate**. Creating a profile picks an admin or manager account; the form has the internal rate fields (rate, currency, rates in other currencies).
- **Action center.** Admins see the to-do **Incomplete employee profiles** (`decabill.employees.incomplete`): admin and manager accounts without an employee profile or with name, email or postal address missing. See [Action Center](./action-center.md).
- **Inventory lending.** Lending to an admin or manager account uses the employee profile: the borrower is recorded with its name and employee number (the lending PDF shows "Staff, EMP-…"). Without an employee profile the previous behaviour applies (customer profile, then email). See [Inventory](./inventory.md).
- **Fleet.** A trip, accident or licence check with a driver account but no typed driver name shows the employee profile's name (otherwise the login email) in the logbook and accident PDFs and in licence checks.

## Internal hourly cost rate

An employee profile can carry the employee's **internal hourly cost rate** (net): what an hour of this employee costs the company. It is HR data, admin-only like the profile, and is never billed or booked.

| Field                    | Description                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------------------------- |
| `hourlyCostRateNet`      | Rate per hour (net, at most 4 decimals); `null` removes it                                        |
| `hourlyCostRateCurrency` | Currency of the rate (default the tenant's functional currency)                                   |
| `hourlyCostRatePrices`   | Explicit rates in other currencies (`[{ currency, amount }]`, target type `employee_hourly_rate`) |

Project time entries (by `employeeUserId`, else the recording account) and business trips (by driver) are valued at the rate of their day in the tenant's functional currency: the explicit rate in that currency, else the rate converted at that day's exchange rate (ECB rates are also fetched when a rate currency is not EUR). The value is frozen on the row, so a later rate change does not rewrite valued hours. After a correction, **Revalue hours** (`POST …/{id}/revalue`, optional `from` / `to` days) clears and values the employee's rows of the period again and returns `{ cleared, valued }`. Rows without a rate stay unvalued and are retried by the cost-center catch-up job.

The values feed the internal cost figures of the [project statistics](./projects.md#statistics), the [admin overview](./admin-overview.md), the [fleet statistics](./vehicles.md#statistics) and the calculated labour of the [cost accounting statistics](./cost-accounting.md#statistics); all of them are shown to admins only.

## API

### Own profile

| Method | Path                | Purpose                                  |
| ------ | ------------------- | ---------------------------------------- |
| GET    | `/employee-profile` | The caller's employee profile, or `null` |

Admins and managers only (`@UsersRoles(ADMIN, MANAGER)`); read-only. PAT scope: `employee_profile:admin`.

### Administration (admins only)

| Method | Path                                               | Purpose                                                        |
| ------ | -------------------------------------------------- | -------------------------------------------------------------- |
| GET    | `/admin/billing/employee-profiles`                 | Paginated list (`limit` up to 200, `offset`, `search`)         |
| GET    | `/admin/billing/employee-profiles/{id}`            | Detail including `numberScope` and decrypted `customData`      |
| POST   | `/admin/billing/employee-profiles`                 | Create for `userId` (admin or manager account; `409` if taken) |
| POST   | `/admin/billing/employee-profiles/{id}`            | Update fields (`''` clears a field)                            |
| DELETE | `/admin/billing/employee-profiles/{id}`            | Delete                                                         |
| POST   | `/admin/billing/employee-profiles/{id}/revalue`    | Value the employee's hours of a period again (`from`, `to`)    |
| POST   | `/admin/billing/employee-profiles/{id}/data`       | Add a custom data key (`409` if it exists)                     |
| POST   | `/admin/billing/employee-profiles/{id}/data/{key}` | Update a custom data key (`404` if missing)                    |
| DELETE | `/admin/billing/employee-profiles/{id}/data/{key}` | Delete a custom data key (`404` if missing)                    |

`@UsersRoles(ADMIN)`: managers get `403` even with the scope. PAT scope: `employee_profile:admin`. The number, the account and the tenant are never taken from a request; unknown body fields are rejected (`400`).

List and detail responses add `userEmail`, `userRole` (current role of the account; `null` when it was deleted), `isFormer`, `hourlyCostRateNet` and `hourlyCostRateCurrency`; the detail adds `hourlyCostRatePrices`. Custom data is stored encrypted at rest (AES-256-GCM, `ENCRYPTION_KEY`) and only returned by the detail and custom data routes.

Searching uses the billing search index (`employee-profiles`: number, names, email, city, country) with a SQL fallback, like customer profiles.

## Webhook Events

- `employee_profile.created`, `employee_profile.updated`, `employee_profile.deleted`: `profileId`, `userId`, `employeeNumber`; `updated` adds `changed` (the changed field names; a changed internal rate, its currency or its per-currency rates are listed as `hourlyCostRate`, never the value). No address or contact values.
- `employee_profile.custom_data_added`, `employee_profile.custom_data_updated`, `employee_profile.custom_data_deleted`: `profileId`, `userId`, `key` (never the value).

The events are tenant-scoped admin operations (`client_id` omitted) and are never delivered to `GET` webhooks. See [Webhooks](./webhooks.md).

## Related

- [Customer profiles](./customer-profiles.md)
- [Billing Administration](./billing-administration.md)
- [Authentication: Manager role](./authentication.md#manager-role)
- [Numbering](./numbering.md)
