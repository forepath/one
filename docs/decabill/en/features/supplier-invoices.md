<!-- nav: Supplier Invoices -->

# Supplier Invoices (Accounts Payable)

Admin-only inbound expense invoices linked to [supplier profiles](./supplier-profiles.md). Supports manual entry, document upload, EN16931 XML parse preview, issue/void lifecycle, and DATEV AP booking export.

## Overview

Supplier invoices track money owed **to** vendors (AP), distinct from customer **AR** invoices under [Invoices](./invoices.md). They reuse the same status vocabulary (`draft`, `issued`, `paid`, `overdue`, `void`, etc.) but are stored in separate tables and numbered with `SINV-{year}-{nnnnn}`.

There is no customer-facing or Stripe checkout flow for supplier invoices.

## Access Control

All routes are under `/admin/billing/supplier-invoices` and require admin role plus PAT scopes:

| Operation                        | Scope                     |
| -------------------------------- | ------------------------- |
| List, get, statistics, download  | `supplier_invoices:admin` |
| Create, update, issue, void, pay | `supplier_invoices:admin` |

## Workflow

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager
    participant Storage as File Storage

    Admin->>API: POST /supplier-invoices/parse-document (optional)
    API-->>Admin: Line-item preview + warnings
    Admin->>API: POST /supplier-invoices (draft + optional PDF/XML)
    API->>Storage: Store uploaded document when provided
    Admin->>API: POST /supplier-invoices/{id} (edit draft)
    Admin->>API: POST /supplier-invoices/{id}/issue
    alt No uploaded document
        API->>Storage: Generate PDF at issue
    end
    Admin->>API: POST mark-paid / mark-unpaid / void
```

**Immutability:** Only `draft` invoices can be edited or deleted. Issued documents are immutable except for void and manual payment status changes.

### Typical Steps

1. **Parse (optional):** `POST /admin/billing/supplier-invoices/parse-document` with multipart field `document` (PDF or EN16931 XML). Returns preview line items and warnings; nothing is persisted. Documents are limited to 15 MiB (upload and parser; larger ones get `413` / `400`). In PDFs at most 20 embedded files are checked, only unfiltered or FlateDecode streams are decoded and each is inflated to at most 5 MiB (decompression bomb guard); other streams are skipped with a warning.
2. **Create draft:** `POST /admin/billing/supplier-invoices` with supplier id, line items, optional dates, and optional `document` upload.
3. **Update draft:** `POST /admin/billing/supplier-invoices/{id}` — draft only; optional new document upload.
4. **Issue:** `POST /admin/billing/supplier-invoices/{id}/issue` — assigns invoice number, requires issue/due dates (on draft or in body). Generates PDF when no uploaded document exists.
5. **Payment / void:** `mark-paid`, `mark-unpaid`, or `void` on issued invoices.

## API Summary

| Method | Path                                                | Purpose                      |
| ------ | --------------------------------------------------- | ---------------------------- |
| GET    | `/admin/billing/supplier-invoices/statistics`       | Total gross + count (issued) |
| GET    | `/admin/billing/supplier-invoices`                  | Paginated list               |
| GET    | `/admin/billing/supplier-invoices/{id}`             | Detail with line items       |
| GET    | `/admin/billing/supplier-invoices/{id}/document`    | Download PDF                 |
| POST   | `/admin/billing/supplier-invoices/parse-document`   | Parse upload preview         |
| POST   | `/admin/billing/supplier-invoices`                  | Create draft                 |
| POST   | `/admin/billing/supplier-invoices/{id}`             | Update draft                 |
| POST   | `/admin/billing/supplier-invoices/{id}/issue`       | Issue draft                  |
| POST   | `/admin/billing/supplier-invoices/{id}/void`        | Void issued invoice          |
| POST   | `/admin/billing/supplier-invoices/{id}/mark-paid`   | Mark paid manually           |
| POST   | `/admin/billing/supplier-invoices/{id}/mark-unpaid` | Revert paid status           |
| DELETE | `/admin/billing/supplier-invoices/{id}`             | Delete draft only            |

List filters: `supplierId`, `status`, `search`, pagination.

## Document Sources

| Source      | When set                                   |
| ----------- | ------------------------------------------ |
| `uploaded`  | Operator attached PDF/XML at create/update |
| `generated` | System PDF created at issue when no upload |

Stored under the `supplierInvoices` file-storage scope (`supplier/invoices` under `FILE_STORAGE_ROOT` / S3 prefix).

## Tax Treatment

Line items use standard/reduced tax categories. Tax is computed from the **supplier country** and issuer configuration (same engine as AR invoices, inverted for AP expense accounts in DATEV). Snapshots are stored on the invoice at issue time.

## Vehicle costs

Each line item takes an optional `vehicleId` (fuel card statement, repair, leasing; `null` = none), returned on the line items of the detail. The vehicle must belong to the invoice's tenant (`400 Unknown vehicle`). In the [cost accounting defaults chain](./cost-accounting.md#defaults-chain), the vehicle's cost center comes right after an explicit line cost center, and the fleet statistics count the line as vehicle cost. Fuel entries paid by `supplier_invoice` can reference the covering invoice. See [Vehicles and logbook](./vehicles.md#bookkeeping-and-controlling).

## References and supporting documents

- `ourOrderReference` (our purchase order the supplier invoices against, BT-13 of their invoice), `ourOrderDate` and `buyerReference` (BT-10, our reference at the supplier) on create / update and in details.
- The parse preview (`POST /admin/billing/supplier-invoices/parse-document`) also extracts `invoiceNumber` (BT-1), `buyerReference` (BT-10), `orderReference` (BT-13) and `contractReference` (BT-12) of an EN 16931 e-invoice to prefill the form.
- Supplier invoice numbers are unique per supplier (two suppliers may both issue `1001`).
- Supporting documents (delivery note, our purchase order, ...) next to the invoice document: `GET` / `POST /admin/billing/supplier-invoices/:id/supporting-documents`, `GET .../supporting-documents/:documentId/download`, `DELETE .../supporting-documents/:documentId` (`supplier_invoices:admin`). PDF, PNG, JPEG or XML detected from the content, at most 10 per invoice; deletable while the invoice is a draft.
- Bank reconciliation also matches outgoing payments by our order reference; DATEV exports it as document info (`Beleginfo-Art 1` / `Beleginfo-Inhalt 1`).

## DATEV Export

Issued (and voided) supplier invoices are included in monthly DATEV Buchungsstapel exports alongside AR invoices. Bookings use **AP polarity** (haben on creditor account, expense account on soll). Creditor numbers are resolved per supplier via [Supplier profiles](./supplier-profiles.md).

Expense GL accounts and BU keys are configured per tenant (`BILLING_DATEV_EXPENSE_*`). See [Billing Administration — DATEV AP](./billing-administration.md#datev-accounts-payable).

## Webhook Events

- `supplier_invoice.created`, `supplier_invoice.issued`, `supplier_invoice.voided`, `supplier_invoice.marked_paid`, `supplier_invoice.marked_unpaid`, `supplier_invoice.document_uploaded`

Payloads include invoice id, supplier id, invoice number, status, and amounts — not full line-item detail or document paths.

## Related

- [Supplier profiles](./supplier-profiles.md)
- [Numbering](./numbering.md)
- [Webhooks](./webhooks.md)
- [Billing Administration](./billing-administration.md)
- [Vehicles and logbook](./vehicles.md)
