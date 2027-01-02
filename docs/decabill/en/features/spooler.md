<!-- nav: Spooler -->

# Spooler

Admin-triggered document sends, printouts and downloads run as tracked background jobs (BullMQ) instead of inside the console request. The console gets a job back right away, the worker does the work, and admins see every job of the tenant on the **Spooler** page with its status, error, file, retry and cancel.

## What is spooled

| Kind                              | Triggered by                                                                                                       | Output                                                             |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| `document.send`                   | Sending an unsent invoice, credit note, offer, dunning notice or completed signed document by email or as a letter | Email to the customer, or a letter at the postal provider          |
| `print.inventory_labels`          | Printing inventory labels / property stickers in the console                                                       | PDF kept for download                                              |
| `print.inventory_movement`        | Downloading an inventory movement document (putaway, transfer, withdrawal, lending) in the console                 | PDF kept for download                                              |
| `print.project_effort_report`     | Generating a project effort report in the console                                                                  | PDF kept for download                                              |
| `print.invoice_document`          | Downloading an invoice PDF, credit note, effort report or e-invoice XML in the console                             | File kept for download                                             |
| `print.dunning_notice`            | Downloading a dunning notice PDF in the console                                                                    | PDF kept for download                                              |
| `print.collection_case_file`      | Downloading a collection case file (PDF or JSON) in the console                                                    | File kept for download                                             |
| `print.offer_document`            | Downloading an offer PDF in the console                                                                            | PDF kept for download                                              |
| `print.signed_document`           | Downloading the final signed PDF (or the content PDF) of a signable document in the console                        | PDF kept for download                                              |
| `print.supplier_invoice_document` | Downloading a supplier invoice document in the console                                                             | File kept for download                                             |
| `export.datev_download`           | Downloading a DATEV export ZIP in the console                                                                      | ZIP kept for download                                              |
| `export.accounting`               | Accounting exports in the console (journal / trial balance CSV, GDPdU, FEC, SAF-T, XAF)                            | File kept for download, archived under `export/accounting`         |
| `export.accounting_vat_return`    | Downloading a VAT return CSV in the console                                                                        | CSV kept for download, archived under `export/accounting`          |
| `print.accounting_receipt`        | Downloading a booking receipt in the console                                                                       | File kept for download                                             |
| `print.accounting_import_file`    | Downloading the original statement file of a bank / processor import in the console                                | File kept for download                                             |
| `export.cost_center_journal`      | Exporting the cost center journal as CSV in the console                                                            | CSV kept for download, archived under `export/cost-centers`        |
| `print.vehicle_logbook`           | Downloading a vehicle's yearly logbook PDF in the console                                                          | PDF kept for download, archived under `vehicles/reports`           |
| `print.vehicle_accident_report`   | Downloading a vehicle accident report PDF in the console                                                           | PDF kept for download, archived under `vehicles/reports`           |
| `print.vehicle_attachment`        | Downloading a fleet photo or document in the console                                                               | File kept for download (already stored under `vehicles/documents`) |

Not spooled:

- **Customer downloads** (invoice, credit note and offer PDFs in the customer's account / customer portal) stay instant.
- **Ticket attachments** and the **File explorer**'s own downloads stay direct.
- **Emails sent while finalizing** (issuing, voiding, archiving or billing project time with "notify customer" on) and automatic emails (billing run, offer acceptance) are sent as before. Dunning notices are the exception: issued notices are always emailed through a `document.send` job, also when the dunning job issues them automatically.
- **Mark as sent** records a manual delivery right away; nothing is sent.

The synchronous printout and download endpoints stay available for API clients and PATs: `POST /admin/billing/inventory/labels`, `GET /admin/billing/inventory/movements/{id}/pdf`, `POST /admin/billing/projects/{projectId}/effort-report` and the admin `GET` download routes (invoice PDF / credit note / effort report / e-invoice, dunning notice PDF, collection case file, offer PDF, supplier invoice document, DATEV export ZIP, accounting exports, receipts, statement files, VAT return CSV, cost center journal CSV, vehicle logbook and accident report PDFs, fleet files) still return the file in the response. Only the console uses the spool routes. Files downloaded synchronously are not archived.

## Spooling endpoints

| Endpoint                                                                                                                           | Scope                                             | Response                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------- |
| `POST /admin/billing/invoices/{invoiceRefId}/send`                                                                                 | `invoices:admin`                                  | Invoice with `spoolJobId`  |
| `POST /admin/billing/invoices/{invoiceRefId}/send-credit-note`                                                                     | `invoices:admin`                                  | Invoice with `spoolJobId`  |
| `POST /admin/billing/invoices/{invoiceRefId}/send-letter`                                                                          | `invoices:admin` + `letters:admin`                | Invoice with `spoolJobId`  |
| `POST /admin/billing/invoices/{invoiceRefId}/send-credit-note-letter`                                                              | `invoices:admin` + `letters:admin`                | Invoice with `spoolJobId`  |
| `POST /admin/billing/offers/{id}/send`                                                                                             | `offers:admin`                                    | Offer with `spoolJobId`    |
| `POST /admin/billing/offers/{id}/send-letter`                                                                                      | `offers:admin` + `letters:admin`                  | Offer with `spoolJobId`    |
| `POST /admin/billing/dunning/notices/{noticeId}/send`                                                                              | `dunning:admin`                                   | `{ noticeId, spoolJobId }` |
| `POST /admin/billing/dunning/notices/{noticeId}/send-letter`                                                                       | `dunning:admin` + `letters:admin`                 | `{ noticeId, spoolJobId }` |
| `POST /admin/billing/inventory/labels/spool`                                                                                       | `inventory:admin` + `spooler:admin`               | `202` spool job            |
| `POST /admin/billing/inventory/movements/{id}/pdf/spool`                                                                           | `inventory:admin` + `spooler:admin`               | `202` spool job            |
| `POST /admin/billing/projects/{projectId}/effort-report/spool`                                                                     | `projects:admin` + `spooler:admin`                | `202` spool job            |
| `POST /admin/billing/invoices/{invoiceRefId}/documents/spool` (body `{ variant }`: `invoice`, `void`, `effort_report`, `einvoice`) | `invoices:admin` + `spooler:admin`                | `202` spool job            |
| `POST /admin/billing/dunning/notices/{noticeId}/pdf/spool`                                                                         | `dunning:admin` + `spooler:admin`                 | `202` spool job            |
| `POST /admin/billing/collection/cases/{caseId}/file/spool` (body `{ kind? }`: `pdf` (default), `json`)                             | `collection:admin` + `spooler:admin`              | `202` spool job            |
| `POST /admin/billing/offers/{id}/pdf/spool`                                                                                        | `offers:admin` + `spooler:admin`                  | `202` spool job            |
| `POST /admin/billing/documents/{id}/deliver` (body `{ channel }`: `email` (default), `letter`)                                     | `documents:admin` (+ `letters:admin` for letters) | `202` spool job            |
| `POST /admin/billing/documents/{id}/pdf/spool` (body `{ document? }`: `final` (default), `content`)                                | `documents:admin` + `spooler:admin`               | `202` spool job            |
| `POST /admin/billing/supplier-invoices/{id}/document/spool`                                                                        | `supplier_invoices:admin` + `spooler:admin`       | `202` spool job            |
| `POST /admin/billing/datev-exports/{exportId}/download/spool` (body `{ viewTenantId? }`)                                           | `datev:admin` + `spooler:admin`                   | `202` spool job            |
| `POST /admin/billing/accounting/receipts/{storedFileId}/spool` (body `{ viewTenantId? }`)                                          | `accounting_audit:admin` + `spooler:admin`        | `202` spool job            |
| `POST /admin/billing/accounting/exports/spool` (body `{ kind, from, to, viewTenantId? }`)                                          | `accounting_audit:admin` + `spooler:admin`        | `202` spool job            |
| `POST /admin/billing/accounting/vat-returns/{id}/csv/spool`                                                                        | `accounting_audit:admin` + `spooler:admin`        | `202` spool job            |
| `POST /admin/billing/accounting/banking/imports/{id}/file/spool`                                                                   | `accounting_audit:admin` + `spooler:admin`        | `202` spool job            |
| `POST /admin/billing/cost-centers/bookings/export/spool` (body: journal filters)                                                   | `cost_centers:admin` + `spooler:admin`            | `202` spool job            |
| `POST /admin/billing/vehicles/{id}/logbook/spool` (body `{ year, viewTenantId? }`)                                                 | `vehicle_trips:admin` + `spooler:admin`           | `202` spool job            |
| `POST /admin/billing/vehicles/accidents/{id}/report/spool` (body `{ viewTenantId? }`)                                              | `vehicles:admin` + `spooler:admin`                | `202` spool job            |
| `POST /admin/billing/vehicles/attachments/{id}/spool` (body `{ viewTenantId? }`)                                                   | `vehicles:admin` + `spooler:admin`                | `202` spool job            |

The request checks what it can before a job is created (the document can be sent on this channel, the movement, project, invoice, offer, supplier invoice, DATEV export, import, vehicle, accident or fleet file exists in the tenant, the requested view tenant is allowed, statutory accounting exports use `viewTenantId=all`, the date range is valid); the job checks access again when it runs (global views may have been revoked meanwhile). The label content itself (nothing to print, too many labels, missing company name) is checked by the job, which then fails with that reason.

### Exports archived in the file explorer

Spooled accounting exports (`export.accounting`: journal / trial balance CSV, GDPdU, FEC, SAF-T, XAF), VAT return CSVs (`export.accounting_vat_return`) cost center journal CSVs (`export.cost_center_journal`) and vehicle logbook and accident report PDFs (`print.vehicle_logbook`, `print.vehicle_accident_report`) are also archived in the [File explorer](./file-explorer.md) when the job runs: `export/accounting` for accounting exports and VAT returns, `export/cost-centers` for the cost center journal, `vehicles/reports` for the fleet PDFs (under the vehicle's or accident's tenant). Each file is registered in the signed file registry with the storage key `{tenant}/{year}/{timestamp}-{hash}-{name}`, under the exported tenant; exports over all tenants (`viewTenantId=all`, statutory exports, VAT returns) are archived under the requesting tenant. The completed job carries the archive reference. The spool job file itself is removed by the retention like any other job file; the archived copy stays.

### Document sends

A send claims the document when the request runs: `sentAt` and `sentVia` (credit note: `voidDocumentSentAt` / `voidDocumentSentVia`) are set atomically, so the document counts as sent immediately, a second send on any channel is refused and concurrent requests send once. The job then emails the document or submits the letter, but only while the document is still claimed by it. When the job fails for good or is cancelled, the claim is released: the document shows as unsent again (with its to-do in the [Action Center](./action-center.md)) and can be sent another way. A dunning notice is only sent while its invoice is still open: if the invoice was settled while the job waited, the job fails permanently and the customer gets no reminder. See [Invoices](./invoices.md#finalize-and-send), [Offers](./offers.md#finalize-and-send), [Dunning and collection](./dunning.md) and [Postal delivery](./postal-delivery.md).

**Signed documents** (`documentType: signed_document`): the final copy of a completed [signable document](./documents-and-signatures.md#delivery-and-printing) is sent once to its customer (the customer party, else the linked customer). The claim uses `deliveredAt` / `deliveredVia` on the document and is released like the others when the job fails for good or is cancelled. The email is the `document-completed` email with the final PDF, routed through the customer's `documents` notification group; the letter goes through the postal provider with the cover page title "Signed document". The completion emails every party sends automatically are not spooled.

## Job lifecycle

| Status       | Meaning                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------- |
| `queued`     | Waiting for a worker, or for the next attempt after a transient failure (`error` shows the last reason) |
| `processing` | A worker is running it                                                                                  |
| `completed`  | Done; printouts have a file to download (`hasFile`)                                                     |
| `failed`     | Failed for good; `error` holds the reason. Document sends have released their document                  |
| `cancelled`  | Cancelled before it started. Document sends have released their document                                |

**Attempts.** Each job gets 3 attempts with exponential backoff (10 s, then 20 s). Transient errors (network, timeouts, rate limits, provider outages, HTTP 408 / 429 / 5xx) are retried; permanent errors end the job on the first attempt: 4xx-type rejections (for example "Customer has no billing email address", a letter rejected by the postal provider, invalid label input), a document that is no longer waiting for this delivery, or an output above 50 MB. Errors are stored with at most 500 characters.

**Retry** (`failed` only) queues the job again with a fresh budget of 3 attempts. A document send is retried only while the document is still unsent and the channel is still ready (billing email address, configured postal provider, complete postal address); it claims the document again for the new attempt. Otherwise the retry is refused (400) and the job stays failed.

**Cancel** (`queued` only) stops a job that has not started yet, including a job waiting for its next attempt. A running job cannot be cancelled.

## Coordinator and retention

The `spooler.coordinator` repeatable job (`SPOOLER_COORDINATOR_INTERVAL`, default 60 s, restart required) runs across tenants:

- re-enqueues jobs whose queue entry was lost: `queued` for more than 2 minutes, or `processing` for more than 15 minutes (crashed worker; BullMQ's stall detection usually catches these first)
- removes finished jobs (`completed`, `failed`, `cancelled`) and their files after `BILLING_SPOOLER_RETENTION_DAYS` (default `7`, `1` to `365`)

Unit jobs (`spooler.unit`) run in the worker inside the job's tenant. Files are stored in the database (`billing_spool_job_outputs`) and deleted with their job. See [Background Jobs](../deployment/background-jobs.md).

## Spooler page

The **Spooler** page in the administration lists the tenant's jobs, newest first. Completed printouts can be downloaded there, failed jobs retried and queued jobs cancelled.

The list follows the jobs by itself: new jobs and every change of a status appear about a second later, without a refresh. The view, the page and open menus stay as they are.

Pages that print or download admin documents and exports (labels, movement documents, effort reports, invoice documents, dunning notices, collection case files, offers, supplier invoice documents, DATEV exports, accounting exports, receipts, statement files, VAT return CSVs, cost center journal CSVs, vehicle logbooks, accident reports, fleet files) spool the file and download it automatically once the job completed: the page polls the job (every second at first, then every 3 seconds) for up to 5 minutes. If the job takes longer, the page stops waiting and the file stays available on the Spooler page; a failed or cancelled printout shows its error.

Failed jobs appear in the action center as `decabill.spooler.failed` (Platform) until they are retried or removed by the retention.

## API

Base path `/admin/billing/spooler/jobs`, admins and managers, PAT scope `spooler:admin`. Tokens only see the jobs (and status counts) of the domains they hold scopes for; reading, downloading, retrying or cancelling a job with a token additionally needs the scopes of the job's domain (the same scope as the route that created it; unknown kinds are refused):

| Kind                                                                                                            | Domain scope                                                                                                          |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| `document.send`                                                                                                 | `invoices:admin`, `offers:admin`, `dunning:admin` or `documents:admin` by document (plus `letters:admin` for letters) |
| `print.inventory_labels`, `print.inventory_movement`                                                            | `inventory:admin`                                                                                                     |
| `print.project_effort_report`                                                                                   | `projects:admin`                                                                                                      |
| `print.invoice_document`                                                                                        | `invoices:admin`                                                                                                      |
| `print.dunning_notice`                                                                                          | `dunning:admin`                                                                                                       |
| `print.collection_case_file`                                                                                    | `collection:admin`                                                                                                    |
| `print.offer_document`                                                                                          | `offers:admin`                                                                                                        |
| `print.signed_document`                                                                                         | `documents:admin`                                                                                                     |
| `print.supplier_invoice_document`                                                                               | `supplier_invoices:admin`                                                                                             |
| `export.datev_download`                                                                                         | `datev:admin`                                                                                                         |
| `export.accounting`, `export.accounting_vat_return`, `print.accounting_receipt`, `print.accounting_import_file` | `accounting_audit:admin`                                                                                              |
| `export.cost_center_journal`                                                                                    | `cost_centers:admin`                                                                                                  |
| `print.vehicle_logbook`                                                                                         | `vehicle_trips:admin`                                                                                                 |
| `print.vehicle_accident_report`, `print.vehicle_attachment`                                                     | `vehicles:admin`                                                                                                      |

Endpoints:

| Endpoint            | Description                                                                                                                                                                          |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /`             | List (`status`, `kind`, `documentType` (`invoice`, `credit_note`, `offer`, `dunning_notice`, `signed_document`), `documentId`, `limit` 1 to 100, default 25, `offset`) with `counts` |
| `GET /{id}`         | One job                                                                                                                                                                              |
| `GET /{id}/file`    | File of a completed printout or download (404 when there is none or it was removed)                                                                                                  |
| `POST /{id}/retry`  | Retry a failed job                                                                                                                                                                   |
| `POST /{id}/cancel` | Cancel a queued job                                                                                                                                                                  |

Job fields: `id`, `kind`, `status`, `outputTarget` (`download`, `email`, `postal`), `title`, `documentType`, `documentId`, `attempts`, `error`, `hasFile`, `fileName`, `fileSize`, `externalLetterId` (letters), `canRetry`, `canCancel`, `createdByUserId`, `createdAt`, `startedAt`, `finishedAt`.

Audit log entries: `spool_job.complete`, `spool_job.fail`, `spool_job.retry`, `spool_job.cancel` (with the invoice or offer reference for document sends; dunning notice sends reference their invoice).

Webhooks: `spool_job.completed`, `spool_job.failed` (only when the job failed for good, with a generic `errorCode`) and `spool_job.canceled`, without title, payload, file name or error text. Document sends also publish `invoice.sent`, `offer.sent` or `dunning_notice.sent` with the `spoolJobId`. See [Webhooks](./webhooks.md#postal-letters-and-spooler).

Full schemas: [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Related documentation

- **[Invoices](./invoices.md)** and **[Offers](./offers.md)** Sending documents
- **[Postal delivery](./postal-delivery.md)** Letters through a postal provider
- **[Documents and e-signatures](./documents-and-signatures.md)** Sending and printing signed documents
- **[Dunning and collection](./dunning.md)** Sending dunning notices
- **[Inventory](./inventory.md)** Labels and movement documents
- **[Projects](./projects.md)** Effort reports
- **[Accounting](./accounting.md)** and **[Cost accounting](./cost-accounting.md)** Exports archived in the file explorer
- **[File explorer](./file-explorer.md)** `export/accounting`, `export/cost-centers` and `vehicles/reports`
- **[Vehicles and logbook](./vehicles.md)** Logbooks, accident reports and fleet files
- **[Action Center](./action-center.md)** Failed spool jobs
- **[Background Jobs](../deployment/background-jobs.md)** Queue roles and coordinators
