<!-- nav: File Explorer -->

# Admin File Explorer

Read-only browsing and download of billing files stored through the shared `FileStorageProvider` (active backend selected by `FILE_STORAGE_PROVIDER`).

## Overview

Administrators open **Administration → Files** in the billing console. The UI shows a virtual file tree built from **database storage keys** (not a raw bucket listing). Fixed structural folders (`customer/{invoices,offers,effort-reports,dunning,collections}`, `supplier/invoices`, `export/{datev,accounting,cost-centers}`, `inventory/documents/{putaways,transfers,withdrawals,lendings,lending-returns}`, `vehicles/{documents,reports}`) are always shown; dynamic folders (DATEV year/month, subscription keys, …) appear only when files exist. Orphan objects on disk/S3 that are not referenced by tenant-scoped entities are never shown or downloadable.

Supported actions:

- Browse folders (lazy expand; refresh keeps open folders and reloads those paths)
- See new files without a refresh: about a second after files were stored, the open folders load again in the background. The selection, open folders and open dialogs stay as they are
- Download a single file
- Download a folder (and its subtree) as ZIP
- Find and download a file by printed Document ID (when signing is enabled)
- Verify authenticity of an uploaded file against the signed registry (when signing is enabled; upload is never persisted)

Upload, rename, move, and delete are out of scope here (fleet files are uploaded and deleted on their vehicle, accident, fuel entry or maintenance record).

## Tree row layout

The explorer renders a flattened list of visible files and folders with depth-based indentation. Download actions overlay the right edge on hover or keyboard focus instead of reserving name space. Names can extend behind the actions without changing width when actions appear. Persistent file metadata (hash badge and signature status) remains in the row layout, and names truncate only after using the remaining width. Hidden actions do not intercept pointer clicks.

## Storage layout

Files live under `{FILE_STORAGE_ROOT}`:

| Virtual path              | Scope                     | Sources                                                                                                                                                                                                                           |
| ------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customer/invoices`       | `customerInvoices`        | Invoice PDFs, void/credit docs                                                                                                                                                                                                    |
| `customer/offers`         | `customerOffers`          | Archived offer PDFs                                                                                                                                                                                                               |
| `customer/effort-reports` | `customerEffortReports`   | Project effort reports (work and travel; before 2026-12 `customer/timesheets`, copied on startup, earlier files keep `-time-report.pdf` names; registry scope id `customerTimesheets` until then, moved and re-signed at startup) |
| `customer/dunning`        | `customerDunning`         | Dunning notice PDFs (`{userId}/{invoiceId}/{DUN-number}.pdf`, [Dunning](./dunning.md))                                                                                                                                            |
| `customer/collections`    | `customerCollections`     | Collection case files, PDF and JSON export (`{userId}/{COL-number}.pdf` / `.json`)                                                                                                                                                |
| `supplier/invoices`       | `supplierInvoices`        | Supplier invoice documents                                                                                                                                                                                                        |
| `export/datev`            | `datevExports`            | Completed DATEV export ZIPs                                                                                                                                                                                                       |
| `export/accounting`       | `accountingExports`       | Spooled accounting exports (journal / trial balance CSV, GDPdU, FEC, SAF-T, XAF) and VAT return CSVs                                                                                                                              |
| `export/cost-centers`     | `costCenterExports`       | Spooled cost center journal CSVs ([Cost accounting](./cost-accounting.md))                                                                                                                                                        |
| `inventory/documents`     | `inventoryDocuments`      | Inventory movement PDFs ([Inventory](./inventory.md))                                                                                                                                                                             |
| `vehicles/documents`      | `vehicleDocuments`        | Fleet photos and documents of vehicles, accidents, fuel entries and maintenance records (`{tenant}/{ownerType}/{ownerId}/{id}-{name}`, [Vehicles](./vehicles.md))                                                                 |
| `vehicles/reports`        | `vehicleReports`          | Spooled vehicle logbook and accident report PDFs ([Vehicles](./vehicles.md))                                                                                                                                                      |
| `documents/sources`       | `documentSources`         | Uploaded source PDFs of documents and templates (`{tenant}/{year}/{uuid}.pdf`, [Documents and e-signatures](./documents-and-signatures.md))                                                                                       |
| `documents/templates`     | `documentTemplates`       | Specimen PDF and definition JSON per published template version and language (`{tenant}/{TPL-number}/v{n}/{TPL-number}-v{n}-{lang}.pdf` / `.json`)                                                                                |
| `documents/signed`        | `documentsSigned`         | Content PDF of sent documents and final signed PDF of completed documents (`{tenant}/{DOC-number}/{DOC-number}-content.pdf` / `-signed.pdf`)                                                                                      |
| `documents/paper`         | `documentPaperScans`      | Scans of paper signatures (`{tenant}/{DOC-number}/{partyId}-paper.{pdf,jpg,png}`)                                                                                                                                                 |
| `documents/signatures`    | `documentSignatureImages` | Signature and initials images of signers (`{tenant}/{DOC-number}/{partyId}-signature.png` / `-initials.png`)                                                                                                                      |

Files in `export/accounting`, `export/cost-centers` and `vehicles/reports` are written by the [Spooler](./spooler.md) when an admin exports or prints from the console (synchronous API downloads are not archived). They are registered in the signed registry with the storage key `{tenant}/{year}/{timestamp}-{hash}-{name}` and listed from the registry. Exports of one tenant are archived under that tenant (fleet PDFs under the vehicle's or accident's tenant); exports over all tenants (`viewTenantId=all`, statutory exports, VAT returns) under the requesting tenant.

A default-on layout migrator copies objects from the previous segments (`invoices/`, `supplier-invoices/`, `datev-exports/`) into this layout (local + S3). Dual-read remains enabled until cutover.

Reference documents (customer purchase orders and supplier supporting documents, see [Customer references](./customer-references.md)) are listed under `reference/documents` from the signed registry. The `documents/*` areas of [signable documents](./documents-and-signatures.md) are listed from the signed registry as well.

## Registry, hashes, and signatures

Every managed file has a `billing_stored_files` row with:

- UUID id and ticket-style identity SHA (`shas.short` / `shas.long`)
- Content digests: MD5, SHA-1, SHA-256, SHA-512
- HMAC-SHA256 signature over an envelope that **always includes tenant id**: v2 signatures name the key id of the key ring `BILLING_FILE_SIGNING_KEYS` (`kid:secret,...`, the first key signs, every key verifies); v1 signatures (single secret `BILLING_FILE_SIGNING_SECRET`) keep verifying. Without a key ring the single secret keeps signing v1 signatures

BullMQ job `stored-files.backfill.*` fills hashes/signatures for backfilled rows. File Explorer shows a short-hash badge and lock icon with tooltip details.

When signing is enabled, newly generated invoice / void / credit / offer / effort report / inventory movement / dunning notice / collection case file PDFs, template specimens and signable documents print `Document ID: {shortSha}` (the same identity short SHA as the explorer badge). The content HMAC is not embedded in PDF bytes (that would invalidate the signature). Generated PDFs additionally carry an embedded PAdES seal of the tenant's platform key, applied before they are registered (best effort for existing document types; mandatory for signable documents). See [Documents and e-signatures](./documents-and-signatures.md#keys-and-legal-levels).

## Authenticity verify

With `BILLING_FILE_SIGNING_KEYS` or `BILLING_FILE_SIGNING_SECRET` set, File Explorer shows a verify control before Refresh. Admins upload a file; the API hashes it in memory, looks up `content_sha256`, verifies the HMAC, and returns a verdict (`authentic` / `unknown` / `unsigned` / `signing_disabled`). The upload is never written to storage or the database. Global-view operator tenants may match rows across tenants. Customers and anyone else can check documents of the tenant on the public [verification page](./documents-and-signatures.md#verification) (`/verify`), which also checks the embedded signatures and reveals no file content or names.

## Find by Document ID

With signing enabled, File Explorer also shows a search control. Admins enter the 7-character Document ID printed on a PDF (or the full 40-character identity hash). The API resolves the registry row, scopes by tenant (or across tenants for global-view operators), and streams the file bytes. Ambiguous short IDs that match more than one row require the full hash.

## Multi-tenant views

Like DATEV admin exports, File Explorer is tenant-enclosed by default:

- Request tenant comes from `X-Tenant` (console `billing.tenantId`).
- List/download use an optional `viewTenantId` query for the selected tab.
- Foreign `viewTenantId` is accepted only when the request tenant is listed in **`TENANTS_ALLOW_GLOBAL_VIEWS`**.

When global views are allowed, the page shows one tab per configured tenant plus a **Unified** tab.

## API

Admin-only (`ADMIN` roles + `files:admin`):

- `GET /admin/billing/files`
- `GET /admin/billing/files/download`
- `GET /admin/billing/files/archive`
- `GET /admin/billing/files/by-document-id?documentId=`
- `POST /admin/billing/files/verify` (multipart `document`; never persisted)

## Security

- Path traversal and absolute paths are rejected.
- Every download/archive member must be in the DB allow-set for the resolved view.
- Signature status is shown in the UI; download/archive never blocks on missing or failed verification (failures are logged).
- Clients never receive storage roots, signing secrets, or provider credentials.
