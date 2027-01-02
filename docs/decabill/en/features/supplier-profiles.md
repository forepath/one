<!-- nav: Supplier Profiles -->

# Supplier Profiles

Billing metadata for accounts-payable (AP) supplier invoices and DATEV creditor export. One profile per supplier per tenant.

## Overview

Supplier profiles store legal and contact information for inbound supplier invoices (expenses). They mirror [Customer profiles](./customer-profiles.md) structurally but are **admin-only** — there is no customer self-service surface.

On **first create**, the billing manager allocates a read-only **supplier number** (`SUP-######`) from the same `TENANTS_SHARED_NUMBERS` pool as customers and subscriptions. Updates never reallocate. See [Numbering](./numbering.md).

Profiles are managed through admin CRUD under `/admin/billing/supplier-profiles`.

## Admin Management

| Method | Path                                                          | Purpose                                      |
| ------ | ------------------------------------------------------------- | -------------------------------------------- |
| GET    | `/admin/billing/supplier-profiles`                            | Paginated list                               |
| GET    | `/admin/billing/supplier-profiles/{id}`                       | Full profile detail                          |
| POST   | `/admin/billing/supplier-profiles`                            | Create supplier                              |
| POST   | `/admin/billing/supplier-profiles/{id}`                       | Update profile fields                        |
| DELETE | `/admin/billing/supplier-profiles/{id}`                       | Delete (blocked when supplier has invoices)  |
| POST   | `/admin/billing/supplier-profiles/{id}/vat-id/revalidate`     | Queue VIES VAT ID revalidation               |
| POST   | `/admin/billing/supplier-profiles/{id}/vat-id/mark-validated` | Admin override VAT validated status          |
| GET    | `/admin/billing/supplier-profiles/{id}/overview`              | Detail page context (trust snapshot, counts) |
| GET    | `/admin/billing/supplier-profiles/{id}/trust-score`           | Trust score and factor breakdown             |
| POST   | `/admin/billing/supplier-profiles/{id}/trust-score/recompute` | Force trust recompute                        |

**PAT scope:** `supplier_profile:admin` (class-level on the controller).

Admin profile **detail** also returns:

- `numberScope` — the pool key used when the supplier number was allocated
- `datevCreditorNumber` — nullable DATEV creditor account number when one already exists (lazy allocation on DATEV export; not writable from this UI)

Neither field is writable.

List and detail responses also return the trust snapshot `trustScore`, `trustLevel` and `trustScoreUpdatedAt`; the list shows it in the _Trust_ column. See [Profile Trust Score](./customer-trust-score.md).

## Detail page

Clicking a row in **Administration → Supplier profiles** opens the supplier's detail page at `/administration/supplier-profiles/{profileId}/{tab}` (the tab is part of the URL). **Edit** stays in the row menu of the list and is also a header action of the page.

- **Header.** Back link to the list, supplier number badge and trust badge. Quick actions: **Copy ID**, **Custom data**, **Edit** and **Delete**, with the dialogs and confirmations of the list; deleting is still refused while the supplier has invoices.
- **Overview tab.** Summary cards (open invoices, open payables, spend in the last 12 months, contracts, articles), the profile details (including our customer number and the DATEV creditor number), the trust score panel (score, traffic light, factor breakdown with localized labels, **Recompute**) and a chart of the spend with the supplier in the last 12 months. Suppliers have no account, so there is no account panel.
- **Tabs.** Invoices embeds the supplier invoice list of Administration → Billing (without its page header and statistics) with all its actions (create, edit, issue, delete, void, mark paid or unpaid, downloads); the supplier is preset in the create dialog. Articles lists the inventory articles of this supplier (`GET /admin/billing/inventory/articles?supplierId=`) with new article (supplier preset), edit and delete. Contracts lists the supplier's contracts (read only: contracts are created with supplier invoices). Documents lists and creates linked documents.

`GET /admin/billing/supplier-profiles/{id}/overview` (`supplier_profile:admin`, admins and managers) returns `profileId`, `trust` (`score`, `level`, `updatedAt`; a stale snapshot is refreshed first) and `counts`.

## Changes at the same time

The list and the detail page show changes of other people by themselves. Open dialogs keep what was typed. If somebody else has saved the supplier in the meantime, the console shows both versions before anything is saved. API clients send `version` (for custom data `customDataVersion`) in the header `X-Entry-Version` and get **409** with the saved profile. Without the header the last change wins.

## Custom Data (Admin Only)

Operators can attach arbitrary string key/value pairs for integrations (ERP ids, vendor codes, and similar).

| Method | Path                                               | Purpose                                 |
| ------ | -------------------------------------------------- | --------------------------------------- |
| POST   | `/admin/billing/supplier-profiles/{id}/data`       | Add a key (409 if it already exists)    |
| POST   | `/admin/billing/supplier-profiles/{id}/data/{key}` | Update an existing key (404 if missing) |
| DELETE | `/admin/billing/supplier-profiles/{id}/data/{key}` | Delete an existing key (404 if missing) |

Storage: `custom_data` column on `billing_supplier_profiles`, encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`).

Webhook events (values never included): `supplier_profile.custom_data_added`, `supplier_profile.custom_data_updated`, `supplier_profile.custom_data_deleted`. See [Webhooks](./webhooks.md).

## Supplier Contracts

Optional contract numbers link supplier invoices to recurring or project-specific agreements.

| Method | Path                                                                    | Purpose                           |
| ------ | ----------------------------------------------------------------------- | --------------------------------- |
| GET    | `/admin/billing/supplier-profiles/{supplierId}/contracts`               | Search contracts (`search` query) |
| POST   | `/admin/billing/supplier-profiles/{supplierId}/contracts/get-or-create` | Get or create by `contractNumber` |

Contract endpoints live on the supplier-invoices admin controller but require `supplier_profile:admin`.

## DATEV Creditor Accounts

Creditor numbers are allocated lazily during monthly DATEV export (same pattern as customer debtor accounts). Range configuration uses `BILLING_DATEV_CREDITOR_ACCOUNT_START` / `BILLING_DATEV_CREDITOR_ACCOUNT_END`. See [Environment configuration](../deployment/environment-configuration.md) and [Numbering](./numbering.md).

When the creditor range is exhausted, the export emits webhook `datev.creditor_range_exhausted`. When a new creditor is assigned, `supplier_creditor.allocated` fires.

## Our customer number

`ourCustomerNumber` stores our customer / account number at the supplier (printed on their documents); it helps matching their invoices and our payments.

## Webhook Events

- `supplier_profile.created`, `supplier_profile.updated`, `supplier_profile.deleted`
- `supplier_profile.custom_data_*` (key only; no values)
- `supplier_trust.level_changed`: the trust level changed (`profileId`, `supplierNumber`, `previousLevel`, `level`, `score`)

Payloads include `profileId` and `supplierNumber` where applicable; no address or VAT PII beyond identifiers.

## Related

- [Supplier invoices](./supplier-invoices.md)
- [Billing Administration](./billing-administration.md)
- [VAT and tax treatment](./vat-and-tax-treatment.md)
- [Numbering](./numbering.md)
- [Profile Trust Score](./customer-trust-score.md)
