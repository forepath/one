<!-- nav: Documents and e-signatures -->

# Documents and e-signatures

Decabill lets admins and managers write contracts and other signable documents (or upload existing PDFs), send them to employees, customers and external people for signature, and archive the completed document as a sealed PDF with embedded signatures and a protocol (certificate of completion). Reusable **building blocks** and **templates** keep recurring texts consistent; every issued document is in exactly one language (see [Document languages](./document-languages.md)).

## Terminology

- **Building block** (`BLK-nnnnnn`): a reusable, versioned piece of text (clause, terms, signature passage) with its own role placeholders. Publishing creates an immutable version.
- **Template** (`TPL-nnnnnn`): a versioned document blueprint with roles, blocks and defaults. A published version (`TPL-000012 v3`) has one variant per declared language and an archived specimen PDF per language.
- **Document** (`DOC-{year}-{nnnnn}`): one concrete document with its parties. It is edited as a draft, then **sent** (frozen and invited), signed and finally **completed**.
- **Party**: an employee, customer or external person. A party either **signs** (with a role and a signing order) or receives a **copy** (`cc`, gets the final document only).
- **Role**: the function of a signer in the document (`client`, `contractor`, ...). Fields and signature blocks belong to a role; each role used by a field has exactly one signing party.
- **Content PDF**: the frozen document every signer signs, archived when the document is sent.
- **Final PDF**: the content PDF with all signatures stamped in, the protocol pages appended, one embedded signature per signer and the platform seal.

## Lifecycle

| Status        | Meaning                                                                                                   |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `draft`       | Being written; can be changed and deleted                                                                 |
| `in_progress` | Sent and frozen; the signers of the current tier are invited                                              |
| `completing`  | Every signer signed; the final PDF is being produced (a background job retries this step after a failure) |
| `completed`   | Final PDF with protocol pages archived and sealed                                                         |
| `declined`    | A signer declined (terminal)                                                                              |
| `voided`      | The sender voided it (terminal)                                                                           |
| `expired`     | Not completed before its expiry (terminal)                                                                |

Only drafts can be changed or deleted. In every terminal state the signing links, codes and confirmations of the document stop working.

## Working at the same time

- **Live updates:** lists and open documents load again in the background when somebody changes, sends or signs a document. Customers see this for their own documents. External signers see the current state when they open their link again.
- **Editors** of drafts, templates and building blocks never replace what you have typed. If somebody else has changed the same entry, a notice appears above the editor. **Compare** shows both versions, and you choose for each difference which one to keep.
- **API clients** find the version in the field `entryVersion` of a document, template or building block and send it back in the header `X-Entry-Version`. If the entry has changed meanwhile, nothing is saved and the answer is 409 with the saved entry. Without the header the last change wins. The published versions of templates and building blocks (`v1`, `v2`) are something else and work as before.

## Roles and permissions

| Who                          | Can                                                                                                                                                                               |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Admins                       | Everything below, plus publishing templates and building blocks and managing the signing keys (list, rotate the platform key, download the root certificates)                     |
| Managers                     | Manage drafts, templates and building blocks (without publishing), parties and links; send, void, resend, replace; record paper signatures; deliver and print completed documents |
| Employees (admins, managers) | Sign their own employee parties in the administration                                                                                                                             |
| Customers                    | See their documents (as invited signer, as copy recipient of a completed document, or shared with them), sign or decline their customer parties, download the PDFs                |
| External signers             | Open the emailed link, confirm with an emailed code, sign or decline; no account needed                                                                                           |

Personal access tokens use the scopes `documents:read` (own documents), `documents:write` (sign and decline own documents) and `documents:admin` (administration, templates, building blocks, signing keys). Publishing and the signing keys stay admin-only whatever the scopes; see [Authentication](./authentication.md#scope-model).

## Building blocks

**Administration → Documents → Building blocks** lists the tenant's blocks (number, name, category, latest version). A block has:

- a **name**, an optional **category** and the **locked** flag (default on),
- per language a **title** and **markdown** text, which may contain inline fields and variables,
- its own **role placeholders** (with a label per language), mapped to the roles of the document where the block is used.

Every language variant must have the same fields and roles. **Publish** (admins only) validates the draft and stores an immutable version (`version_published` webhook); later edits change the draft until the next publish. Blocks can be archived and unarchived; archived blocks cannot be published.

Drafts and templates always follow the **latest published version** of a referenced block (the editor shows a hint when a newer version exists). Sending a document freezes the exact version. A **locked** block is used as is; an unlocked block can be **detached** in the editor, which turns it into an ordinary text block of the document that no longer follows new versions.

## Templates and versions

**Administration → Documents → Templates** holds the blueprints. A template declares its **languages**, its **roles** (key plus a label per language) and its blocks (text, building block references, page breaks, signature blocks, contract parties blocks, uploaded PDFs) in one variant per language with an identical field and role structure.

- **Preview** renders the draft as a specimen PDF in one language: variables appear as placeholders (`[customer.company]`), fields are outlined with their role.
- **Publish** (admins only) validates the template, resolves the latest building block versions and creates the version `TPL-nnnnnn vN`. For every language the definition (JSON) and a specimen PDF are archived in the file explorer area `documents/templates` (`{tenant}/{number}/v{n}/{number}-v{n}-{lang}.pdf|.json`); the specimen is sealed and carries its printed Document ID. Webhook `document_template.version_published`.
- Published versions are immutable; specimens can be downloaded per version and language.
- Templates can be archived and unarchived.

## Creating documents

**Administration → Documents → Documents** lists all documents with status, language and customer. A new document starts:

- **from a published template version** (instantiated in the document language),
- **blank**, written in the editor,
- **from an uploaded PDF**, or
- from the **Documents** section of a linked object (offer, subscription, article order, project, customer, supplier or employee profile): the link and the matching parties are prefilled.

The document number (`DOC-{year}-{nnnnn}`) is assigned when the draft is created.

### Content blocks

The editor composes an ordered list of blocks:

| Block            | Content                                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Text             | Markdown with inline fields and variables (raw HTML is never rendered; links only `http(s)` and `mailto`)                            |
| Building block   | Reference to a building block, its role placeholders mapped to document roles                                                        |
| Page break       | Starts a new page                                                                                                                    |
| Signature        | A signature row with one signature field (and stamp space) per listed role, with the role label and the signer's name under the line |
| Contract parties | Name, company and address of each contract party, see below                                                                          |
| PDF              | The pages of an uploaded PDF with fields drawn on them                                                                               |

**Inline fields** are placed in the text for a role: signature, initials, date, location, name, text and checkbox. Fields are required unless marked optional. When the document is sent, the server renders the PDF and measures where each field ended up, so the signing page and the final stamps use exactly these areas.

### Contract parties block

The contract parties block prints the details of the contracting parties, one entry each, with a designation printed above it ("Client", "Contractor"). The source of an entry is:

- **a signing role**: name, company and address of the party filling the role (customer profile, employee profile or the details typed for an external party),
- **the issuer**: the company of the instance from the billing issuer settings (name, address lines, VAT ID),
- **custom**: typed details (name, company, address lines, email and a free extra line for a register number or similar).

The details are resolved when the PDF is rendered, so a party replaced before sending appears with its own data.

### Uploaded PDFs

`POST /admin/billing/document-sources` takes one PDF (multipart field `document`, at most 15 MiB, checked by content, parsed before it is accepted). It is stored in the file explorer area `documents/sources`. The editor shows its pages; fields are drawn on the pages from a palette (one colour per role), and signature fields already present in the PDF are suggested. Uploaded PDFs can be combined with editor blocks in one document (source `mixed`) and can be used in templates.

### Variables

Text may contain variables from a fixed allowlist, resolved from the document's links, its parties and the issuer and formatted in the document language:

`document.number`, `document.title`, `document.date`, `issuer.name`, `issuer.address`, `issuer.vatId`, `issuer.email`, `customer.name`, `customer.company`, `customer.number`, `customer.address`, `customer.email`, `customer.vatId`, `offer.number`, `offer.date`, `offer.total`, `subscription.number`, `subscription.plan`, `subscription.startDate`, `order.number`, `order.date`, `project.name`, `project.number`, `invoice.number`, `invoice.date`, `invoice.total`, `supplier.name`, `supplier.number`, `employee.name`, `employee.number`, `vehicle.licensePlate`, `reference.value`

Values are inserted as plain text (escaped), so they can never add formatting or links. A document cannot be sent while a used variable has no value; link the matching object first.

### Links

A document can be linked to customer, supplier and employee profiles, offers, subscriptions, article orders, shipments, invoices, projects, project tickets, supplier contracts, customer references, vehicles and inventory lendings (at most 50 links). Links are checked against the tenant and must point to an existing record. They supply variables and the document's customer, and the linked object's **Documents** section lists the document.

### Parties and settings

| Setting              | Meaning                                                                                                                                         |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Parties              | Employee (admin or manager account), customer (account with a customer profile) or external (name and email); role, signing order, sign or copy |
| Language             | The one language of the document; default: the profile language of the first customer or employee party, else the tenant default                |
| Message              | Optional personal message in the invitation emails (up to 2,000 characters)                                                                     |
| Expiry               | Signing deadline; default at sending: now plus `DOCUMENT_DEFAULT_EXPIRY_DAYS`                                                                   |
| Reminders            | Days until the first reminder and between reminders (defaults from the settings; empty = no reminders)                                          |
| Paper allowed        | Signers may sign on paper and upload the scan (default `DOCUMENT_ALLOW_PAPER_DEFAULT`)                                                          |
| Shared with customer | The document's customer sees it in their account even without being a party                                                                     |

Signers with the same signing order form a **tier**; tiers are invited one after the other. A document has at most 20 parties.

## Sending for signature

**Send** (`POST /admin/billing/documents/{id}/send`) runs every check first (the draft detail shows the same list): content present, fields and roles consistent, one signing party per role, building blocks published and available in the document language, variables resolved, uploaded PDFs present, expiry in the future. Then it:

1. freezes the definition (exact building block versions, variables substituted),
2. renders the content PDF, seals it with the platform key and archives it in `documents/signed` (`{tenant}/{number}/{number}-content.pdf`, printed Document ID, SHA-256 recorded),
3. stores the measured field areas, sets `in_progress`, the expiry and the reminder schedule,
4. invites the first tier.

Invitations: **employees** get an email and an action center to-do and sign in the administration; **customers** get an email (routed through the `documents` notification group) and sign in their account under **Documents**; **external signers** get an email with a personal signing link (`/sign/{token}`). The link token has 256 bits, only its SHA-256 is stored, and it is valid until the document expires.

## Signing

All signers use the same signing page: the content PDF with their own fields highlighted and the values of earlier signers read-only. The signature is drawn, typed or uploaded (PNG, at most 512 KiB and 2,000 px) and remembered for the next signature of the same identity. The location is prefilled from the profile city, the date is set automatically (in the document language and the signer's time zone), and the signer accepts the consent text (`DOCUMENT_SIGNING_CONSENT_TEXT` in the document language, versioned by its hash).

### Confirmation

Before the key of a signer is used, the signer confirms:

| Signer                                        | Confirmation                                                          |
| --------------------------------------------- | --------------------------------------------------------------------- |
| Account with a local password (users mode)    | Step-up: current password plus the second factor when one is enrolled |
| Account without a local password (OIDC, SAML) | One-time code sent to the login email address                         |
| External signer                               | One-time code sent to the party email address                         |

Codes have 6 characters, are stored encrypted, expire after `DOCUMENT_SIGNING_CODE_TTL_MINUTES` (default 15) and allow 5 attempts. A successful confirmation issues a one-time confirmation token (stored as SHA-256, valid for 30 minutes) that the signature, the paper upload or an external decline consumes. Codes and tokens are never logged.

### What happens on signing

In one transaction the signature image is archived (`documents/signatures`), the party's signer key is created or renewed, and the key signs the SHA-256 of the frozen content PDF together with the party's field values (detached signature). The evidence row records the key, certificate serial and fingerprint, the signed hash, image, location, time zone, IP address, browser, confirmation method and the consent text with its version. Then the party is `signed` (webhook `document.party.signed`) and the next tier is invited, or the document is completed when every signer has signed.

### Paper signatures

When paper is allowed, a signer can download the print version (the content PDF), sign it by hand and upload the scan (PDF, JPEG or PNG, at most 15 MiB) after confirming as for an electronic signature. An employee (`documents:admin`) can also upload the scan on the signer's behalf; the uploader is recorded and the confirmation method is "uploaded by an employee". The browser shows the scan, pre-positions crop boxes on the known field areas, lets the user adjust them and crops the signature (background removed). The scan is archived in `documents/paper`; the signer key still signs the evidence.

### Decline, void, replace and resend

- **Decline**: a signer declines with a reason; the document becomes `declined` (terminal). Account signers decline directly; external signers confirm with their code first, so a forwarded link is not enough.
- **Void**: the sender voids an in-progress document with a reason (`voided`, terminal).
- **Replace**: a signer who has not signed or declined yet can be replaced by another party with the same role and order; the old party's link and codes stop working and the new party is invited when its tier is active.
- **Resend**: sends the invitation of an invited signer again (external signers get a fresh link; the previous one stops working).

Decline, void and expiry notices go to the signers who were already invited; copy recipients only receive the final document.

### Reminders and expiry

Invited signers who have not signed yet are reminded after the first reminder delay and then at the reminder interval while the document is in progress and not expired. When the expiry passes, the document becomes `expired` and every invited signer is notified. Both run as background jobs (`document-reminders.*`, `document-expiration.*`, see [Background jobs](../deployment/background-jobs.md)).

## Completion and protocol pages

When the last signer signs, the document goes `in_progress` → `completing` → `completed`:

1. The content PDF is checked against its recorded SHA-256.
2. Signatures and field values are stamped into the content PDF. Under each signature image a stamp shows "Electronically signed by {name}" or "Signed on paper by {name}", date and time with the signer's time zone, location, signature id (first 8 characters) and the short key fingerprint.
3. Protocol pages in the document language are appended: title, number, Document ID of the final file, language, content SHA-256 and page count, template version (`TPL-nnnnnn vN`) and building block versions, sent and completed time; per signer role, party kind (with customer or employee number), email, signing time with time zone, location, method (electronic, or paper with the scan archived), confirmation method (password and second factor, one-time email code, or paper uploaded by an employee with the uploader), IP address, browser, signature id, key fingerprint, certificate serial and consent version; the copy recipients; the full event log; a QR code and the verification link `<console>/verify?documentId=<Document ID>`.
4. Each signer's key (the key that signed the evidence) adds an embedded PAdES signature in signing order; the tenant's platform seal is added last.
5. The final PDF is archived in `documents/signed` as `{tenant}/{number}/{number}-signed.pdf`.

If a step fails, the document stays `completing`. The `document-completion.coordinator` job (interval `DOCUMENT_COMPLETION_RETRY_INTERVAL`, default 5 minutes) retries completions whose claim is older than 10 minutes. Only one run can finalize a document.

## Verification

The public page **`/verify`** of the billing console checks documents issued by the tenant without login:

- **Upload a file** (`POST /public/documents/verify`, multipart `document`, at most 15 MiB, never stored): the file is matched against the signed file registry (hashes and registry signature), its embedded signatures are checked against the tenant's root certificates (retired keys included) and changes after the last signature are detected. Verdicts: `authentic`, `modified`, `invalid`, `unknown`. The answer lists the embedded signatures (valid, kind, signer name, time, reason, location) as they appear in the file itself.
- **Look up a Document ID** (`GET /public/documents/verify/document-id?documentId=`): confirms whether the printed Document ID exists, when it was registered and whether its registry entry is signed. No file, title or names are returned; ambiguous short IDs answer "not found".

Both endpoints are throttled (10 requests per minute per client) and answer with `Cache-Control: no-store`.

## Delivery and printing

Completion emails the final PDF to every party automatically (see below). Customers who prefer letters also get the signed document posted as a supplementary letter.

Admins can additionally **send** a completed document to its customer (the customer party, else the linked customer) through the [Spooler](./spooler.md): `POST /admin/billing/documents/{id}/deliver` with `{ "channel": "email" | "letter" }` creates a `document.send` job of type `signed_document`. The document is claimed once (`deliveredAt` / `deliveredVia`); a failed or cancelled job releases the claim. Letters go through the postal provider with the cover page title "Signed document" and need `letters:admin` for tokens. Webhook `document.delivered` (with `channel`).

**Print** (`POST /admin/billing/documents/{id}/pdf/spool` with `{ "document": "final" | "content" }`, scopes `documents:admin` and `spooler:admin`) spools a `print.signed_document` job; the file downloads from the spooler once the job completed.

## Emails and routing

All document emails are sent in the document language:

| Template                       | Sent when                                                             | Attachment                                        |
| ------------------------------ | --------------------------------------------------------------------- | ------------------------------------------------- |
| `document-signature-requested` | A signer's tier is invited (or the invitation is resent)              | No                                                |
| `document-signature-reminder`  | Reminder for an invited signer                                        | No                                                |
| `document-signing-code`        | A signer requests a confirmation code                                 | No                                                |
| `document-completed`           | Completed (to every party), or the final copy is sent via the spooler | Final PDF, with Document ID and verification link |
| `document-declined`            | A signer declined                                                     | No                                                |
| `document-voided`              | The document was voided                                               | No                                                |
| `document-expired`             | The document expired                                                  | No                                                |

Customer parties receive their emails through the **`documents`** notification routing group of their customer profile (else the party email, else the profile or login email), including the carbon copies of the route. Signing codes (`document.signing_code`) are never routed. Employees and external signers always receive their emails at the party address. Changing the documents route sends the usual routing-changed security notice. See [Email notifications](./email-notifications.md#recipients-and-custom-notification-routing).

## Webhooks

| Event                                                                                                 | When                                             |
| ----------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `document.created`, `document.updated`, `document.deleted`                                            | Draft created, changed or deleted                |
| `document.sent`                                                                                       | Sent for signature                               |
| `document.completed`                                                                                  | Final PDF archived (adds `documentIdShort`)      |
| `document.declined`, `document.voided`, `document.expired`                                            | Terminal states                                  |
| `document.delivered`                                                                                  | Final copy sent via the spooler (adds `channel`) |
| `document.party.invited`, `document.party.viewed`, `document.party.signed`, `document.party.declined` | Party events                                     |
| `document_template.version_published`                                                                 | Template version published                       |
| `document_building_block.version_published`                                                           | Building block version published                 |

Document payloads carry `documentId`, `number`, `status`, `language`, `source`, `templateId`, `templateVersionId`, `customerUserId`, `sentAt`, `expiresAt`, `completedAt` and, where relevant, `counts` (`signers`, `signed`, `copyRecipients`), `documentIdShort` and `channel`. Party events add `partyId`, `roleKey`, `kind`, `action`, `partyStatus`, `signingOrder`, `userId` and `method`. Version events carry the template or block id, `number`, `version`, `versionId` and `languages`. Titles, names, emails, field values, reasons and evidence are never included. See [Webhooks](./webhooks.md#documents-and-e-signatures).

## Action center

| Type                                    | Condition                                                                  |
| --------------------------------------- | -------------------------------------------------------------------------- |
| `decabill.documents.awaiting_signature` | Employee signers invited to sign (each item is visible to its signer only) |
| `decabill.documents.expiring`           | Documents in progress that expire within 3 days                            |
| `decabill.documents.declined`           | Documents declined in the last 14 days                                     |

Tokens need `documents:admin` to see them. See [Action Center](./action-center.md).

## Search

Documents (`number`, `title`, `status`, `language`, `customerUserId`), templates (`number`, `name`) and building blocks (`number`, `name`, `category`) are indexed in OpenSearch with the usual SQL fallback. See [Search indexes](./search-indexes.md).

## Settings

**Administration → Settings → Documents**:

| Setting                               | Default  | Meaning                                                                                                                               |
| ------------------------------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `DOCUMENT_DEFAULT_EXPIRY_DAYS`        | `30`     | Signing deadline of new documents (1 to 365 days)                                                                                     |
| `DOCUMENT_REMINDER_FIRST_DAYS`        | `3`      | Days until the first reminder (1 to 90)                                                                                               |
| `DOCUMENT_REMINDER_INTERVAL_DAYS`     | `5`      | Days between further reminders (1 to 90)                                                                                              |
| `DOCUMENT_ALLOW_PAPER_DEFAULT`        | `false`  | Paper signatures allowed on new documents                                                                                             |
| `DOCUMENT_SIGNING_CONSENT_TEXT`       | built-in | Consent text on the signing page; per-language variants `_EN`, `_DE` (see [Document languages](./document-languages.md#tenant-texts)) |
| `DOCUMENT_SIGNING_CODE_TTL_MINUTES`   | `15`     | Lifetime of signing codes (5 to 60 minutes)                                                                                           |
| `DOCUMENT_PLATFORM_KEY_ROTATION_DAYS` | `365`    | Automatic rotation of the platform seal key (30 to 3650 days)                                                                         |
| `DOCUMENT_SIGNER_KEY_VALIDITY_DAYS`   | `730`    | Validity of signer keys; renewed on the next signature after expiry (30 to 3650 days)                                                 |

## Keys and legal levels

Every tenant has its own signing PKI (`billing_signing_keys`, private keys encrypted with AES-256-GCM, never returned by the API):

- **Tenant root certificate** (`tenant_ca`): created on first use, valid for 20 years; issues all other certificates.
- **Platform seal** (`platform_seal`): ECDSA P-256 key that seals generated PDFs (invoices, credit notes, offers, order confirmations, dunning notices, effort reports, inventory movement documents, template specimens, content and final PDFs of documents). It rotates after `DOCUMENT_PLATFORM_KEY_ROTATION_DAYS`, or manually: `POST /admin/billing/signing-keys/platform/rotate` (admins only). The list of keys shows new and retired keys without a refresh.
- **Signer keys** (`signer`): one P-256 key per signing identity (user account, or external signer identified by email), certificate issued by the tenant CA (name, email). Renewed after `DOCUMENT_SIGNER_KEY_VALIDITY_DAYS` on the next signature.
- Retired keys and certificates are kept, so older documents keep verifying.

| Signature                    | Level (documented)                                                                                                                                  |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Account signers              | Comparable to an advanced electronic signature: unique key per account, confirmed by password and second factor or email code; no identity proofing |
| External (anonymous) signers | Simple electronic signature with full evidence (email code, IP, browser, time, consent, event log)                                                  |
| Platform seal                | Advanced electronic seal of the tenant                                                                                                              |

The root certificate is generated by Decabill, so PDF readers such as Adobe Acrobat show the signatures as "validity unknown" until the root is trusted. Admins download the root certificates (`GET /admin/billing/signing-keys/root-certificates`, PEM, active and retired) and import them as trusted certificates where needed. The [verification page](#verification) works without that step.

## API

| Area                  | Endpoints                                                                                                                                                                                                                                                                                                  | Access                                                 |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Documents (admin)     | `GET`/`POST /admin/billing/documents`, `GET`/`PUT`/`DELETE …/{id}`, `POST …/{id}/preview`, `POST …/{id}/send`, `POST …/{id}/void`, `POST …/{id}/parties/{partyId}/replace`, `POST …/{id}/resend/{partyId}`, `GET …/{id}/content`, `GET …/{id}/final`, `POST …/{id}/links`, `DELETE …/{id}/links/{linkId}`  | Admins, managers; `documents:admin`                    |
| Delivery and printing | `POST /admin/billing/documents/{id}/deliver`, `POST /admin/billing/documents/{id}/pdf/spool`                                                                                                                                                                                                               | `documents:admin` (+ `letters:admin`, `spooler:admin`) |
| Uploaded PDFs         | `POST /admin/billing/document-sources`, `GET /admin/billing/document-sources/{storedFileId}`                                                                                                                                                                                                               | Admins, managers; `documents:admin`                    |
| Templates             | `GET`/`POST /admin/billing/document-templates`, `GET`/`PUT …/{id}`, `POST …/{id}/publish` (admins), `POST …/{id}/archive`, `POST …/{id}/unarchive`, `POST …/{id}/preview`, `GET …/{id}/versions`, `GET …/{id}/versions/{versionId}`, `GET …/{id}/versions/{versionId}/specimen?language=`                  | Admins, managers; `documents:admin`                    |
| Building blocks       | `GET`/`POST /admin/billing/document-building-blocks`, `GET`/`PUT …/{id}`, `POST …/{id}/publish` (admins), `POST …/{id}/archive`, `POST …/{id}/unarchive`, `GET …/{id}/versions`, `GET …/{id}/versions/{versionId}`                                                                                         | Admins, managers; `documents:admin`                    |
| Employee signing      | `GET /admin/billing/documents/{id}/signing`, `GET …/signing/content`, `POST …/signing/request-code`, `POST …/signing/confirm`, `POST …/signing/sign`, `POST …/signing/decline`, `POST …/signing/paper`; `POST /admin/billing/documents/{id}/parties/{partyId}/paper` (upload on behalf, `documents:admin`) | Admins, managers; `documents:read` / `documents:write` |
| Customer              | `GET /documents`, `GET /documents/{id}`, `GET …/{id}/content`, `GET …/{id}/final`, `GET`/`POST /documents/{id}/signing…` (same signing routes as employees)                                                                                                                                                | `documents:read` / `documents:write`                   |
| External signers      | `GET /public/documents/sign/{token}`, `GET …/{token}/content`, `POST …/{token}/request-code`, `POST …/{token}/verify-code`, `POST …/{token}/sign`, `POST …/{token}/decline`, `POST …/{token}/paper`                                                                                                        | Public, throttled                                      |
| Verification          | `POST /public/documents/verify`, `GET /public/documents/verify/document-id`                                                                                                                                                                                                                                | Public, throttled                                      |
| Signing keys          | `GET /admin/billing/signing-keys`, `POST /admin/billing/signing-keys/platform/rotate`, `GET /admin/billing/signing-keys/root-certificates`                                                                                                                                                                 | Admins only; `documents:admin`                         |

Full schemas: [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Related documentation

- **[Document languages](./document-languages.md)** Language of documents, emails and templates
- **[Spooler](./spooler.md)** Sending and printing completed documents
- **[Email notifications](./email-notifications.md)** Document emails and the `documents` routing group
- **[Webhooks](./webhooks.md)** Document events
- **[File explorer](./file-explorer.md)** `documents/*` areas and Document IDs
- **[Numbering](./numbering.md)** `DOC`, `TPL` and `BLK` numbers
- **[Authentication](./authentication.md)** `documents:*` scopes
- **[Action Center](./action-center.md)** Signature to-dos
