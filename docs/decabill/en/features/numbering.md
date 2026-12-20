<!-- nav: Numbering -->

# Numbering

How Decabill assigns invoice, subscription, customer, supplier, and DATEV debtor/creditor numbers across tenants.

## Overview

Assigned business numbers use a configurable pool mode controlled by **`TENANTS_SHARED_NUMBERS`**:

| Mode             | Env                                            | Behavior                                                                    |
| ---------------- | ---------------------------------------------- | --------------------------------------------------------------------------- |
| Shared (default) | unset, `true`, or any value other than `false` | One global pool. The same literal cannot be issued twice in the deployment. |
| Tenant-scoped    | `TENANTS_SHARED_NUMBERS=false`                 | Separate pool per tenant. The same literal may exist in different tenants.  |

Credit notes and void documents derive their document numbers from the invoice number (for example `INV-2026-00001-CN`) and therefore inherit the invoice pool’s scoping.

**Out of scope:** reserved hostnames remain globally unique regardless of this flag.

## Formats

| Kind           | Format                | Notes                                                                                                                 |
| -------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Invoice        | `INV-{year}-{nnnnn}`  | Yearly counter; five-digit pad                                                                                        |
| Subscription   | `SUB-{nnnnnn}`        | Six-digit pad; used in public withdrawal                                                                              |
| Customer       | `CUS-{nnnnnn}`        | Six-digit pad; allocated once on billing profile create                                                               |
| Supplier       | `SUP-{nnnnnn}`        | Six-digit pad; allocated once on supplier profile create                                                              |
| Supplier inv   | `SINV-{year}-{nnnnn}` | Yearly counter; five-digit pad; allocated at issue                                                                    |
| Offer          | `OFF-{year}-{nnnnn}`  | Yearly counter; five-digit pad; allocated at archive (see [Offers](./offers.md))                                      |
| Article        | `ART-{nnnnnn}`        | Six-digit pad; allocated on article create (see [Inventory](./inventory.md))                                          |
| Putaway        | `PUT-{year}-{nnnnn}`  | Yearly counter; allocated inside the movement transaction                                                             |
| Transfer       | `TRF-{year}-{nnnnn}`  | Yearly counter; allocated inside the movement transaction                                                             |
| Withdrawal     | `WDR-{year}-{nnnnn}`  | Yearly counter; allocated inside the movement transaction                                                             |
| Dunning notice | `DUN-{year}-{nnnnn}`  | Yearly counter; allocated when the notice is issued (see [Dunning](./dunning.md))                                     |
| Collection     | `COL-{year}-{nnnnn}`  | Yearly counter; allocated at the collection handover (see [Dunning](./dunning.md))                                    |
| Document       | `DOC-{year}-{nnnnn}`  | Yearly counter; allocated when the draft is created (see [Documents and e-signatures](./documents-and-signatures.md)) |
| Doc. template  | `TPL-{nnnnnn}`        | Six-digit pad; allocated when the template is created; versions are counted per template (`TPL-000012 v3`)            |
| Building block | `BLK-{nnnnnn}`        | Six-digit pad; allocated when the building block is created; versions per block                                       |
| DATEV debtor   | integer               | Allocated within tenant DATEV range (`debtorAccountStart`–`debtorAccountEnd`)                                         |
| DATEV creditor | integer               | Allocated within (`creditorAccountStart`–`creditorAccountEnd`, default 70000–99999)                                   |

## Storage

- Invoice counters: `billing_invoice_number_sequences` keyed by `(scope, year)` (`tenant_id` column holds the scope key)
- Subscription counters: `billing_subscription_number_sequences` keyed by `scope_key`; subscriptions store `number_scope` with a unique `(number_scope, number)`
- Customer counters: `billing_customer_number_sequences` keyed by `scope_key`; profiles store `number_scope` with a unique `(number_scope, customer_number)`
- Supplier counters: `billing_supplier_number_sequences` keyed by `scope_key`; profiles store `number_scope` with a unique `(number_scope, supplier_number)`
- Employee counters: `billing_employee_number_sequences` keyed by `scope_key` (`EMP-######`, independent of customer numbers); profiles store `number_scope` with a unique `(number_scope, employee_number)`
- Supplier invoice counters: `billing_supplier_invoice_number_sequences` keyed by `(scope, year)`; invoices store `number_scope` with issued `invoice_number`
- Inventory counters: `billing_inventory_number_sequences` keyed by `(scope_key, kind, year)` (`ART` uses year 0); articles and movements store `number_scope` with unique numbers
- Dunning and collection counters: `billing_dunning_number_sequences` keyed by `(scope_key, kind, year)` (`DUN`, `COL`); notices and collection cases store `number_scope` with a unique `(number_scope, number)`
- Document counters: `billing_document_number_sequences` keyed by `(scope_key, kind, year)` (`DOC`; `TPL` and `BLK` use year 0); documents, templates and building blocks store `number_scope`
- Debtors: `billing_datev_debtor_accounts.allocation_scope` with unique `(allocation_scope, debtor_number)`
- Creditors: `billing_datev_creditor_accounts.allocation_scope` with unique `(allocation_scope, creditor_number)`

Shared mode uses the sentinel scope `__shared__`. Tenant-scoped mode uses the current `X-Tenant` id as the scope.

## DATEV ranges and unified export

Per-tenant DATEV debtor ranges still apply for start/end of allocation. When numbers are **shared**, overlapping ranges across tenants are expected and do not produce uniqueness collisions. When numbers are **tenant-scoped**, overlapping ranges can collide in **unified** DATEV exports; the billing manager logs a warning at startup in that mode.

If the configured range is exhausted, allocation fails and emits webhook `datev.debtor_range_exhausted` or `datev.creditor_range_exhausted` (see [Webhooks](./webhooks.md)).

## Operator guidance

- Treat `TENANTS_SHARED_NUMBERS` as **deploy-time** configuration. Switching after production data exists can break uniqueness assumptions.
- Enabling shared mode requires that no duplicate invoice or debtor numbers already exist across tenants (the shared-number migration fails loudly on duplicate debtors).
- Numbers are always allocated by the server; no API (and no PAT scope) sets or resets a counter. The DATEV debtor and creditor ranges are settings (`BILLING_DATEV_*_ACCOUNT_START` / `_END`, admin role, PAT scope `settings:admin`).
- Reserved hostnames and other global identifiers are unrelated; see multi-tenancy docs for tenant isolation of catalog and user data.

## Related

- [Multi-tenancy](./multi-tenancy.md)
- [Environment configuration](../deployment/environment-configuration.md)
- [Customer profiles](./customer-profiles.md)
- [Supplier profiles](./supplier-profiles.md)
- [Employee profiles](./employee-profiles.md)
- [Supplier invoices](./supplier-invoices.md)
- [Webhooks](./webhooks.md)
