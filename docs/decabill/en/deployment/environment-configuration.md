<!-- nav: Environment Configuration -->

# Environment Configuration

Complete reference for environment variables used in Decabill.

## Console settings overrides

Most settings below (everything except infrastructure, cryptography, authentication, CORS / rate limits, tenancy, file storage and dynamic plugins) can be overridden in the billing console under **Administration → Settings**. A sidebar groups them by category; each row shows where the current value comes from and offers **Save** and **Reset to default**.

Resolution, most specific first:

1. **Tenant** override: applies to that tenant only. Available for settings read per request or job (issuer, document terms and branding, tax, withdrawal, minimum payable amount, email / SMTP, postal delivery, DNS providers and their credentials, dunning and collection, DATEV accounts and numbers, accounting ledger parameters).
2. **All tenants** override: applies to every tenant without its own value.
3. The **environment variable** (as documented below), then the built-in default.

Resetting removes the override, so the next layer applies again; the environment itself is never changed. Settings marked **Restart required** (scheduler intervals, cron schedules, kill switches, Stripe keys) are read at startup and apply after the backend processes restart. Other processes pick up changes within `SETTINGS_OVERRIDES_REFRESH_INTERVAL_MS` (default `30000`).

Access: billing admins manage the tenant settings of their own tenant. Admins of tenants listed in `TENANTS_ALLOW_GLOBAL_VIEWS` also manage the overrides for all tenants and the settings of every configured tenant (tenant switch in the page header). API: `GET/PUT/DELETE /api/admin/billing/settings[/:settingKey]?level=global|tenant&viewTenantId=…` (scope `settings:admin`).

If somebody else changes the same value while you are editing it, nothing is overwritten: the console shows both values and you decide which one stays. Changes made by others appear on the open page by themselves, and your unsaved input is kept. API callers can send the field `version` of a setting in the header `X-Entry-Version`; if the setting has changed since, the answer is `409` with the code `ENTRY_CHANGED`.

The sidebar section **Providers** holds the credentials and options of the providers, one category per provider kind: **Provisioning** (`HETZNER_API_TOKEN`, `DIGITALOCEAN_API_TOKEN`, `VULTR_API_KEY`, `LINODE_API_TOKEN`, `AWS_PROVISIONING_*`, `AZURE_PROVISIONING_*`, `DATAFOREST_*`), **DNS** (`BILLING_DEFAULT_DNS_PROVIDER`, Cloudflare settings, legacy hostname zone), **Payment** (`STRIPE_*`), **Postal** (`PINGEN_*`) and **Collection**. Within a category, settings are grouped per provider. The sidebar section **Add-ons** below it has one tab per add-on module with its declared settings, named after the module (e.g. **Containers** `BILLING_CONTAINER_MANAGER_*`, **Antivirus** `BILLING_ANTIVIRUS_*`, **Updates** `BILLING_UPDATE_MANAGER_*`, **Network** `BILLING_NETWORK_MANAGER_*`, **Application Store** `BILLING_APP_STORE_*`). The SSH key of template repositories is environment-only: `BILLING_APP_STORE_SSH_PRIVATE_KEY` (with `BILLING_APP_STORE_SSH_KNOWN_HOSTS` for SSH hosts other than github.com), see [Application Store](../features/application-store.md#template-repositories). Provider plugins and add-on modules can add their own settings there (see [Dynamic provider plugins](../features/dynamic-provider-plugins.md#provider-settings)).

Values are stored in `billing_settings_overrides`, encrypted with `ENCRYPTION_KEY` (AES-256-GCM). Secret settings are write-only: the API never returns their values, and tenant admins without global access do not see the values they inherit (only that one is configured and from which layer).

Tenant safeguards:

- **SMTP** settings of a tenant apply only as a set, when the tenant sets its own `SMTP_HOST`: port, user, password and `EMAIL_FROM` then come from the tenant level only (deployment credentials are never sent to a tenant server). Without a tenant host, tenant SMTP and sender overrides are ignored, so the deployment relay cannot send as arbitrary senders. A tenant SMTP server must resolve to public addresses (no private, loopback or link-local networks) and use port 25, 465, 587 or 2525; the connection is pinned to the checked address.
- The **consolidated DATEV export** ignores tenant overrides (only the operator's `BILLING_DATEV_TENANT_CONFIG`, the values for all tenants and the environment apply). Debtor and creditor number ranges are deployment-wide.

## Backend Billing Manager

### Application Configuration

| Variable                             | Description                                                                                                                                                                                                                                                                                                                                   | Default                                                                      |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| `HOST`                               | HTTP bind address                                                                                                                                                                                                                                                                                                                             | `0.0.0.0`                                                                    |
| `PORT`                               | HTTP / Socket.IO port (`/api/`, `/socket/`, `/socket.io/`)                                                                                                                                                                                                                                                                                    | `3200`                                                                       |
| `WEBSOCKET_NAMESPACE`                | Dashboard status Socket.IO namespace                                                                                                                                                                                                                                                                                                          | `socket/billing`                                                             |
| `PROJECTS_WEBSOCKET_NAMESPACE`       | Project board Socket.IO namespace                                                                                                                                                                                                                                                                                                             | `socket/projects`                                                            |
| `INVENTORY_WEBSOCKET_NAMESPACE`      | Inventory Socket.IO namespace (admins)                                                                                                                                                                                                                                                                                                        | `socket/inventory`                                                           |
| `INVENTORY_REQUESTS_POLL_INTERVAL`   | Poll interval (ms, 5000–120000) announcing requests raised by workers                                                                                                                                                                                                                                                                         | `15000`                                                                      |
| `ACTION_CENTER_WEBSOCKET_NAMESPACE`  | Action center Socket.IO namespace (admins and managers)                                                                                                                                                                                                                                                                                       | `socket/action-center`                                                       |
| `NOTIFICATIONS_WEBSOCKET_NAMESPACE`  | Live notifications Socket.IO namespace (console toasts and notification center)                                                                                                                                                                                                                                                               | `socket/notifications`                                                       |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | Days a stored server notification is kept per user (notification center history; cleanup every 6 hours)                                                                                                                                                                                                                                       | `30`                                                                         |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | Stored server notifications per user; the oldest are dropped when a new one arrives                                                                                                                                                                                                                                                           | `500`                                                                        |
| `WEBSOCKET_CORS_ORIGIN`              | WebSocket CORS origins (comma-separated); falls back to `CORS_ORIGIN`, then `*`                                                                                                                                                                                                                                                               | unset (app falls through)                                                    |
| `NODE_ENV`                           | `development` or `production`. Security relaxations (development encryption key, private / plain-HTTP webhook targets, Bull Board default user, disabled rate limiting, open origin checks, plain-HTTP OIDC providers, SMTP without STARTTLS) apply only when it is explicitly `development` or `test`; unset or unknown counts as production | `production` in the container image; `development` in the local compose file |

**Migration:** `WEBSOCKET_PORT` is removed. Socket.IO shares `PORT`. Operators must re-provision existing stacks so nginx proxies `/api/`, `/socket/`, and `/socket.io/` to that port.

### Action center

Live to-dos for admins and managers (see [Action Center](../features/action-center.md)). Intervals are clamped to their ranges.

| Variable                                       | Description                                                                     | Default |
| ---------------------------------------------- | ------------------------------------------------------------------------------- | ------- |
| `ACTION_CENTER_RECOMPUTE_DEBOUNCE_MS`          | Delay (0–10000 ms) between a change and the recompute (coalesces bursts)        | `400`   |
| `ACTION_CENTER_REVISION_POLL_INTERVAL_MS`      | How often API processes check Valkey for changes of other processes (500–60000) | `2000`  |
| `ACTION_CENTER_REFRESH_INTERVAL_MS`            | Full recompute of watched scopes for time-based to-dos (10000–3600000)          | `60000` |
| `ACTION_CENTER_SESSION_REVALIDATE_INTERVAL_MS` | Re-validation of connected sessions (10000–600000)                              | `60000` |

### Database Configuration

| Variable      | Description       | Default     |
| ------------- | ----------------- | ----------- |
| `DB_HOST`     | Database host     | `localhost` |
| `DB_PORT`     | Database port     | `5432`      |
| `DB_USERNAME` | Database username | `postgres`  |
| `DB_PASSWORD` | Database password | `postgres`  |
| `DB_DATABASE` | Database name     | `postgres`  |

### Authentication

| Variable                                            | Description                                                                                                                                                                                      |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------ |
| `AUTHENTICATION_METHOD`                             | Explicit: `api-key`, `mtls`, `users`, `oidc`, or `saml`. If unset, inferred (see DR-004; `mtls` is never inferred); other values fail at boot                                                    |
| `STATIC_API_KEY`                                    | Static API key when using api-key mode                                                                                                                                                           |
| `STATIC_API_KEY_TENANT_ID`                          | Optional tenant bind for API key auth (see DR-002); in mtls mode it binds client certificates the same way                                                                                       |
| `MTLS_CA_CERT` / `MTLS_CA_CERT_FILE`                | mtls mode: PEM bundle of the CA(s) issuing API client certificates (required; boot fails without it). See [Authentication](../features/authentication.md#mtls-client-certificate-authentication) |
| `MTLS_ALLOWED_FINGERPRINTS`                         | mtls mode: optional comma-separated SHA-256 fingerprints allowed to authenticate                                                                                                                 |
| `MTLS_ALLOWED_SUBJECTS`                             | mtls mode: optional comma-separated subject common names allowed to authenticate (a certificate must match one allowlist when either is set)                                                     |
| `MTLS_REVOKED_FINGERPRINTS`                         | mtls mode: optional comma-separated SHA-256 fingerprints that are always rejected                                                                                                                |
| `MTLS_ASSERTION_MAX_LIFETIME`                       | mtls mode: maximum certificate assertion lifetime in seconds (default `300`, max `3600`)                                                                                                         |
| `MTLS_ASSERTION_AUDIENCE`                           | mtls mode: optional required `aud` of certificate assertions                                                                                                                                     |
| `MTLS_SERVER_CERT[_FILE]`, `MTLS_SERVER_KEY[_FILE]` | mtls mode: optional HTTPS listener requesting client certificates (otherwise plain HTTP behind a TLS-terminating proxy)                                                                          |
| `DISABLE_SIGNUP`                                    | When `true`, disables self-registration for users mode                                                                                                                                           |
| `DISABLE_FORCE_LOGIN_2FA`                           | When `true`, login 2FA is opt-in only; when unset/`false`, every users-mode login requires email OTP or enrolled TOTP                                                                            |
| `PRODUCT_NAME`                                      | TOTP issuer label in authenticator apps (otpauth); defaults to `Forepath`                                                                                                                        |
| `JWT_SECRET`                                        | Required for users, oidc and saml modes (sessions / PAT exchange)                                                                                                                                |
| `OIDC_*`                                            | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_TOKEN_VALIDATION`, `OIDC_AUDIENCE`, `OIDC_AUTHORIZED_PARTIES`, …                                                                    |
| `TRUST_PROXY`                                       | Express `trust proxy` (opt-in: hop count such as `1`, `loopback` or address list). Only when the API is reachable exclusively through the proxy                                                  | Prefer address-based values (`uniquelocal` or the proxy/docker subnet) over hop counts when the API port is also published directly. |
| `EXTERNAL_AUTH_AUTO_PROVISION_TENANTS`              | Tenants where unknown OIDC / SAML identities are auto-created (default all; list or `none`). Recommended with several tenants behind one IdP                                                     |
| `OIDC_ALLOW_*`, `*_TRUST_EMAIL`                     | `OIDC_ALLOW_INSECURE_HTTP`, `OIDC_ALLOW_UNRESTRICTED_AUDIENCE` (production opt-outs), `OIDC_TRUST_EMAIL` / `SAML_TRUST_EMAIL` (trust emails without `email_verified`)                            |
| `SAML_*`                                            | `SAML_IDP_SSO_URL`, `SAML_IDP_CERT`, `SAML_IDP_ISSUER`, `SAML_SP_ENTITY_ID`, `SAML_SP_ACS_URL`, `SAML_FRONTEND_CALLBACK_URL`, …                                                                  |

See **[Authentication](../features/authentication.md)** for the full OIDC / SAML variable reference.

### MCP server

| Variable      | Description                                                                                              | Default |
| ------------- | -------------------------------------------------------------------------------------------------------- | ------- |
| `MCP_ENABLED` | `false` switches the [MCP server](../features/mcp-server.md) (`/api/mcp`) off for the whole installation | `true`  |

### Multi-tenancy

Billing data and users are partitioned by **`tenant_id`**. HTTP clients send **`X-Tenant`**; the billing console attaches it via `environment.billing.tenantId` (defaults to `default`).

| Variable                   | Description                                                                                                                                                                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `TENANTS`                  | Comma-separated tenant ids allowed for **`X-Tenant`**. Includes `default` unless disabled below. Unset means only `default` when default is allowed.                                                                                                                       |
| `TENANTS_ALLOW_DEFAULT`    | When `false`, excludes `default` from the allowlist and rejects missing, blank, or `default` **`X-Tenant`** values. Unset or any other value keeps current behavior.                                                                                                       |
| `TENANTS_SHARED_NUMBERS`   | When `false`, invoice / subscription / customer / supplier / DATEV debtor and creditor numbers are allocated per tenant (same literal may exist in different tenants). Unset or any other value uses one shared pool (default). See [Numbering](../features/numbering.md). |
| `STATIC_API_KEY_TENANT_ID` | When set with **`STATIC_API_KEY`**, API key requests are accepted only when **`X-Tenant`** matches.                                                                                                                                                                        |
| `BILLING_FRONTEND_URL`     | Billing console base URL for the `default` tenant (Stripe return redirects).                                                                                                                                                                                               |
| `TENANT_FRONTEND_URLS`     | Per-tenant console URLs: `tenantId=https://…` pairs, comma-separated.                                                                                                                                                                                                      |

**API key scope (accepted risk [DR-002](../security/accepted-risks.md#dr-002-billing-multi-tenant-api-key-scope-static_api_key_tenant_id-unset)):** With **`STATIC_API_KEY`** and **without** **`STATIC_API_KEY_TENANT_ID`**, one deployment key grants **admin access to every tenant** in **`TENANTS`**, selected per request via **`X-Tenant`**. Set **`STATIC_API_KEY_TENANT_ID`** to bind the key to one tenant, or use **oidc** / **saml** / **users** for interactive multi-tenant console access.

### CORS and Rate Limiting

| Variable             | Description                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `CORS_ORIGIN`        | Allowed CORS origins (comma-separated), with credentials (refresh-token cookie); the preflight accepts `X-CSRF-Token` and `X-Session-Transport`. **Required in production** (and whenever `NODE_ENV` is not `development` / `test`). Unset in development / test: the local dev servers (`localhost` / `127.0.0.1` on ports 4100-4103, 4200-4202, 4300, 4301, 4400, 4401, 4500) and other loopback origins. A literal `*` allows every origin without credentials. |
| `RATE_LIMIT_ENABLED` | Enable rate limiting (default `true` unless `NODE_ENV` is `development` / `test`, including an unset `NODE_ENV`)                                                                                                                                                                                                                                                                                                                                                   |
| `RATE_LIMIT_TTL`     | Window in seconds (default `60`)                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `RATE_LIMIT_LIMIT`   | Max requests per window (default `100`)                                                                                                                                                                                                                                                                                                                                                                                                                            |

### Encryption and Issuer Details

| Variable                                        | Description                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENCRYPTION_KEY`                                | Encrypts sensitive stored data (API tokens, snapshots, webhook auth/signing secrets); base64-encoded 32 bytes. Required unless `NODE_ENV` is `development` / `test` (startup fails otherwise). Values that cannot be decrypted fail the read instead of reading as empty                                                                                                            |
| `BILLING_ISSUER_*`                              | Legal entity on invoices and public withdrawal addressee (name, VAT, address, bank); also fallback for email brand header/footer                                                                                                                                                                                                                                                    |
| `BILLING_DEFAULT_PAYMENT_DUE_DAYS`              | Default payment terms: invoices are payable within N days of the invoice date (default `14`, `0`–`365`). Service plans, offers and manual invoices override it; see [Payment and delivery terms](../features/document-terms.md)                                                                                                                                                     |
| `BILLING_DEFAULT_DELIVERY_TERMS_CODE`           | Default delivery terms: an Incoterms® 2020 rule (`EXW`, `FCA`, `CPT`, `CIP`, `DAP`, `DPU`, `DDP`, `FAS`, `FOB`, `CFR`, `CIF`) or `CUSTOM`; empty prints none                                                                                                                                                                                                                       |
| `BILLING_DEFAULT_DELIVERY_TERMS_PLACE`          | Named place for the default Incoterms rule (optional)                                                                                                                                                                                                                                                                                                                               |
| `BILLING_DEFAULT_DELIVERY_TERMS_TEXT`           | Free-text default delivery terms; required when the code is `CUSTOM`                                                                                                                                                                                                                                                                                                                |
| `BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN`, `_DE` | Per-language variants of the free-text delivery terms; a document uses the variant of its language, else the plain text ([Document languages](../features/document-languages.md))                                                                                                                                                                                                   |
| `BILLING_DEFAULT_LANGUAGE`                      | Default output language of documents and emails (`en` or `de`, default `en`) when the recipient's profile has no language ([Document languages](../features/document-languages.md))                                                                                                                                                                                                 |
| `BILLING_OFFER_INVOICING_MODE`                  | When one-off (standard / article) positions of accepted offers are invoiced: `immediate` (default, on acceptance), `delayed` (after `BILLING_OFFER_INVOICE_DELAY_DAYS`) or `manual` (held until an admin issues them). Offers can override it; frozen when an offer is archived                                                                                                     |
| `BILLING_OFFER_INVOICE_DELAY_DAYS`              | Days between fulfillment and the invoice for `delayed` offer invoicing (1 to 365, default `14`)                                                                                                                                                                                                                                                                                     |
| `OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL`      | How often held offer invoices whose release date has come are issued (default `300000`, 5 minutes)                                                                                                                                                                                                                                                                                  |
| `PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS`      | Hours until a public withdrawal confirmation code expires (default `48`)                                                                                                                                                                                                                                                                                                            |
| `BILLING_TAX_RATE_STANDARD`                     | Issuer-country override for standard rate when EU table entry missing (default `19`)                                                                                                                                                                                                                                                                                                |
| `BILLING_TAX_RATE_REDUCED`                      | Issuer-country override for reduced rate when EU table entry missing (default `7`)                                                                                                                                                                                                                                                                                                  |
| `BILLING_OSS_REGISTERED`                        | When `true`, always use destination-country VAT for EU B2C (skip €10k threshold ledger)                                                                                                                                                                                                                                                                                             |
| `BILLING_OSS_THRESHOLD_EUR`                     | Cross-border EU B2C net threshold (default `10000`)                                                                                                                                                                                                                                                                                                                                 |
| `BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT`       | When `true`, non-EU issuer → EU B2B charges customer-country VAT instead of default no-VAT                                                                                                                                                                                                                                                                                          |
| `BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS`      | Days after provisioning (or price-migration restart) during which statutory withdrawal is allowed (default `14`)                                                                                                                                                                                                                                                                    |
| `FILE_STORAGE_PROVIDER`                         | Active file storage backend: `local` (default) or `s3` (S3-compatible: AWS, R2, B2, Ceph, MinIO, …)                                                                                                                                                                                                                                                                                 |
| `FILE_STORAGE_ROOT`                             | Canonical file root for `local`; scopes live under `{root}/customer/*`, `{root}/supplier/*`, `{root}/export/datev` (compose default `/data`)                                                                                                                                                                                                                                        |
| `FILE_STORAGE_LEGACY_MIGRATION_ENABLED`         | When not `false`, startup copies non-empty legacy env roots into previous flat segments (default enabled; `local` only)                                                                                                                                                                                                                                                             |
| `FILE_STORAGE_LAYOUT_MIGRATION_ENABLED`         | When not `false`, startup migrates previous segments into customer/supplier/export layout (default enabled; local + S3)                                                                                                                                                                                                                                                             |
| `FILE_STORAGE_LAYOUT_DUAL_READ_ENABLED`         | When not `false`, reads fall back to previous segments if the new path is missing (default enabled)                                                                                                                                                                                                                                                                                 |
| `BILLING_FILE_SIGNING_KEYS`                     | Key ring for stored-file HMAC signatures: `kid:secret,kid:secret,...` (key id `A-Za-z0-9_.-`, up to 32 characters; secret at least 16 characters; invalid entries are ignored with a warning). The first key signs v2 signatures that name its key id, every key verifies. Rotate by putting a new key first and keeping the old ones as long as files signed with them must verify |
| `BILLING_FILE_SIGNING_SECRET`                   | Original single HMAC secret (v1 signatures). Without a key ring it keeps signing; with a key ring it only verifies v1 signatures made before. Production refuses to start when neither this nor `BILLING_FILE_SIGNING_KEYS` is set                                                                                                                                                  |
| `FILE_STORAGE_S3_BUCKET`                        | Required when `FILE_STORAGE_PROVIDER=s3`: bucket name                                                                                                                                                                                                                                                                                                                               |
| `FILE_STORAGE_S3_ACCESS_KEY_ID`                 | Required when using `s3`: access key                                                                                                                                                                                                                                                                                                                                                |
| `FILE_STORAGE_S3_SECRET_ACCESS_KEY`             | Required when using `s3`: secret key                                                                                                                                                                                                                                                                                                                                                |
| `FILE_STORAGE_S3_REGION`                        | S3 region (default `auto`; follow your provider’s docs)                                                                                                                                                                                                                                                                                                                             |
| `FILE_STORAGE_S3_ENDPOINT`                      | Custom S3 API endpoint for non-AWS providers (R2, B2, Ceph, MinIO, …)                                                                                                                                                                                                                                                                                                               |
| `FILE_STORAGE_S3_FORCE_PATH_STYLE`              | `true`/`false`; defaults to `true` when an endpoint is set, otherwise `false`                                                                                                                                                                                                                                                                                                       |
| `FILE_STORAGE_S3_KEY_PREFIX`                    | Optional object key prefix (e.g. `decabill/prod`)                                                                                                                                                                                                                                                                                                                                   |
| `BILLING_INVOICE_PDF_STORAGE_PATH`              | **Deprecated.** Legacy migration source for invoice PDFs (was `/data/invoices`)                                                                                                                                                                                                                                                                                                     |
| `BILLING_SKIP_FILE_CACHE`                       | Skip PDF file cache when `true`                                                                                                                                                                                                                                                                                                                                                     |
| `PDF_RENDERER_ALLOWED_HOSTS`                    | Comma-separated hosts the PDF renderer (headless Chromium) may fetch from over HTTPS; every other request except `data:` URLs is blocked and JavaScript is disabled. Default `fonts.googleapis.com,fonts.gstatic.com` (template web fonts); empty = no network at all                                                                                                               |
| `PDF_RENDERER_NO_SANDBOX`                       | `false` starts Chromium with its sandbox. Default: `--no-sandbox` (most containers run as root without user namespaces, where the sandbox cannot start)                                                                                                                                                                                                                             |
| `BILLING_SPOOLER_RETENTION_DAYS`                | Days finished spool jobs (`completed`, `failed`, `cancelled`) and their files are kept (default `7`, `1`–`365`). See [Spooler](../features/spooler.md)                                                                                                                                                                                                                              |

### Automatic daily price recalculation

Nightly refresh of opt-in service-plan catalog prices from the provider. See [Automatic daily price recalculation](../features/automatic-price-recalculation.md). Disabled entirely when `BILLING_PRICE_RECALC_ENABLED=false` (no coordinator registration).

| Variable                        | Description                                         | Default         |
| ------------------------------- | --------------------------------------------------- | --------------- |
| `BILLING_PRICE_RECALC_ENABLED`  | Master kill switch for the nightly price-recalc job | `true`          |
| `BILLING_PRICE_RECALC_CRON`     | BullMQ cron for the coordinator                     | `0 0 * * *`     |
| `BILLING_PRICE_RECALC_TIMEZONE` | Timezone for cron and run-date (`YYYY-MM-DD`)       | `Europe/Berlin` |

Per-plan opt-in remains `autoRecalculatePriceDaily` (default `false`) on the service plan API/UI.

### DATEV EXTF Export

Monthly DATEV Buchungsstapel exports (category 21) with optional PDF document bundle. Disabled entirely when `BILLING_DATEV_EXPORT_ENABLED=false` (no jobs, admin routes return 404, billing console hides the DATEV page via capabilities).

| Variable                                       | Description                                                                                                                             | Default              |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| `BILLING_DATEV_EXPORT_ENABLED`                 | Master kill switch                                                                                                                      | `true`               |
| `BILLING_DATEV_EXPORT_STORAGE_PATH`            | **Deprecated.** Legacy migration source for DATEV ZIPs                                                                                  | _(unset)_            |
| `BILLING_DATEV_EXPORT_CRON`                    | BullMQ cron for monthly coordinator (1st of month)                                                                                      | `0 0 1 * *`          |
| `BILLING_DATEV_EXPORT_TIMEZONE`                | Timezone for cron and previous-month period calculation                                                                                 | `Europe/Berlin`      |
| `BILLING_DATEV_CONSULTANT_NUMBER`              | DATEV Beraternummer (required per tenant for export)                                                                                    | -                    |
| `BILLING_DATEV_CLIENT_NUMBER`                  | DATEV Mandantennummer (required per tenant for export)                                                                                  | -                    |
| `BILLING_DATEV_CHART_OF_ACCOUNTS`              | `SKR03` or `SKR04`                                                                                                                      | `SKR03`              |
| `BILLING_DATEV_ACCOUNT_LENGTH`                 | Sachkontenlänge in EXTF header                                                                                                          | `4`                  |
| `BILLING_DATEV_REVENUE_ACCOUNT_STANDARD`       | Revenue account for 19% (SKR03 default `8400`, SKR04 `4400`)                                                                            | env / chart default  |
| `BILLING_DATEV_REVENUE_ACCOUNT_REDUCED`        | Revenue account for 7% (SKR03 default `8300`, SKR04 `4300`)                                                                             | env / chart default  |
| `BILLING_DATEV_DEBTOR_ACCOUNT_START`           | First debtor number in range                                                                                                            | `10000`              |
| `BILLING_DATEV_DEBTOR_ACCOUNT_END`             | Last debtor number in range                                                                                                             | `69999`              |
| `BILLING_DATEV_CREDITOR_ACCOUNT_START`         | First creditor number in range                                                                                                          | `70000`              |
| `BILLING_DATEV_CREDITOR_ACCOUNT_END`           | Last creditor number in range                                                                                                           | `99999`              |
| `BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD`       | Expense G/L for standard tax (SKR03 default `4900`)                                                                                     | env / chart default  |
| `BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED`        | Expense G/L for reduced tax                                                                                                             | env / chart default  |
| `BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE` | Expense G/L for reverse charge                                                                                                          | env / chart default  |
| `BILLING_DATEV_EXPENSE_ACCOUNT_OSS`            | Expense G/L for OSS                                                                                                                     | env / chart default  |
| `BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY`  | Expense G/L for third country                                                                                                           | env / chart default  |
| `BILLING_DATEV_EXPENSE_BU_KEY_STANDARD`        | Override BU-Schlüssel for expense standard                                                                                              | empty                |
| `BILLING_DATEV_EXPENSE_BU_KEY_REDUCED`         | Override BU-Schlüssel for expense reduced                                                                                               | empty                |
| `BILLING_DATEV_BU_KEY_STANDARD`                | Override BU-Schlüssel for standard tax (empty for Automatikkonten)                                                                      | empty                |
| `BILLING_DATEV_BU_KEY_REDUCED`                 | Override BU-Schlüssel for reduced tax                                                                                                   | empty                |
| `BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS`       | Include PDF bundle + Beleglink in Buchungsstapel                                                                                        | `true`               |
| `BILLING_DATEV_EXPORT_DICTATION_ABBR`          | Diktatkürzel in EXTF header                                                                                                             | `DEC`                |
| `BILLING_DATEV_FISCAL_YEAR_START_MONTH`        | Wirtschaftsjahresbeginn (1-12)                                                                                                          | `1`                  |
| `BILLING_DATEV_TENANT_CONFIG`                  | JSON map of per-tenant (and optional `unified`) DATEV overrides                                                                         | -                    |
| `BILLING_DATEV_UNIFIED_EXPORT_ENABLED`         | Enable cross-tenant consolidated monthly export                                                                                         | `false`              |
| `TENANTS_ALLOW_GLOBAL_VIEWS`                   | Comma-separated tenant ids allowed to use cross-tenant admin views (DATEV unified export, File Explorer + Admin Overview tenant switch) | `default` when unset |

Per-tenant exports are scoped to the request **`X-Tenant`** (or admin `viewTenantId` when global views are allowed). Unified exports aggregate all configured tenants but are only accessible from allowlisted operator tenants (`TENANTS_ALLOW_GLOBAL_VIEWS`). The same allowlist gates the admin [File Explorer](../features/file-explorer.md). Validate sample exports with **DatevFormatPruefProgramm** before production handoff.

Debtor account numbers follow **`TENANTS_SHARED_NUMBERS`** (shared by default). Creditor (supplier AP) numbers follow the same scoping rules in `billing_datev_creditor_accounts`. With shared numbers, overlapping per-tenant debtor or creditor ranges do not create uniqueness collisions; with `TENANTS_SHARED_NUMBERS=false`, overlapping ranges can collide in unified exports (startup warning). See [Numbering](../features/numbering.md).

Per-tenant JSON overrides in `BILLING_DATEV_TENANT_CONFIG` also accept `creditorAccountStart`, `creditorAccountEnd`, `expenseAccountStandard`, `expenseAccountReduced`, `expenseBuKeyStandard`, and related expense fields. See [Supplier invoices](../features/supplier-invoices.md).

### Accounting

Double-entry bookkeeping, bank / processor statement import, VAT returns and statutory exports (see [Accounting](../features/accounting.md)). Off unless `BILLING_ACCOUNTING_ENABLED=true` **and** the billing issuer is complete (`BILLING_ISSUER_NAME`, `…_ADDRESS_LINE1`, `…_POSTAL_CODE`, `…_CITY`, `…_COUNTRY`); otherwise routes return 404, no accounting jobs are scheduled and the console hides the section.

| Variable                                          | Description                                                                                                  | Default                                            |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| `BILLING_ACCOUNTING_ENABLED`                      | Master switch                                                                                                | `false`                                            |
| `BILLING_ACCOUNTING_COUNTRY`                      | Country profile (ISO code); `*`-fallback = generic IFRS profile                                              | `BILLING_ISSUER_COUNTRY`                           |
| `BILLING_ACCOUNTING_CHART_TEMPLATE`               | Template of the first chart (must belong to the profile, e.g. `DE-SKR04`)                                    | profile default (`DE-SKR03`)                       |
| `BILLING_ACCOUNTING_METHOD`                       | `accrual` or `cash`                                                                                          | `accrual`                                          |
| `BILLING_ACCOUNTING_VAT_BASIS`                    | `invoice` (Soll) or `payment` (Ist)                                                                          | `invoice`                                          |
| `BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH`      | First month of the fiscal year (1–12)                                                                        | `BILLING_DATEV_FISCAL_YEAR_START_MONTH` or `1`     |
| `BILLING_ACCOUNTING_START_DATE`                   | Bookkeeping start (`YYYY-MM-DD`); earlier open items become opening balances                                 | start of the current fiscal year                   |
| `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`          | Ledger and reporting currency (known ISO 4217 code); the same for all tenants sharing the books (enforced)   | `EUR`                                              |
| `BILLING_ACCOUNTING_TIMEZONE`                     | Time zone turning timestamps into booking dates                                                              | `BILLING_DATEV_EXPORT_TIMEZONE` or `Europe/Berlin` |
| `BILLING_ACCOUNTING_VAT_RETURN_PERIOD`            | Default VAT return period in the console (`month`, `quarter`, `year`)                                        | `month`                                            |
| `BILLING_ACCOUNTING_FX_SOURCE`                    | `ecb` (fetch reference rates) or `manual`                                                                    | `ecb`                                              |
| `BILLING_ACCOUNTING_ECB_RATES_URL`                | HTTPS URL of the ECB daily feed                                                                              | ECB `eurofxref-daily.xml`                          |
| `BILLING_ACCOUNTING_FX_CRON`                      | Rate fetch schedule (Europe/Berlin)                                                                          | `30 16 * * 1-5`                                    |
| `BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS`         | Backfill / retry of failed postings                                                                          | `900000`                                           |
| `BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON`          | Processor balance sync (Stripe)                                                                              | `15 * * * *`                                       |
| `BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES`        | Max. statement upload size (≤ 200 MB)                                                                        | `52428800`                                         |
| `BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD`         | Minimum score for automatic reconciliation (0–1)                                                             | `0.9`                                              |
| `BILLING_ACCOUNTING_ASSET_GWG_LIMIT`              | Low-value asset limit (immediate write-off)                                                                  | `800`                                              |
| `BILLING_ACCOUNTING_ASSET_POOL_ENABLED`           | German pool (Sammelposten)                                                                                   | `false`                                            |
| `BILLING_ACCOUNTING_ASSET_POOL_LOWER` / `…_UPPER` | Pool range                                                                                                   | `250` / `1000`                                     |
| `BILLING_ISSUER_TAX_NUMBER`                       | Tax number (DE/AT Steuernummer, NL/BE/LU/ES/IT/CH/GB VAT registration) — needed for the national VAT returns | -                                                  |
| `BILLING_ISSUER_SIREN`                            | French SIREN (9 digits) — needed for FEC                                                                     | -                                                  |
| `BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS`      | Include bookings from bank statement lines in DATEV exports (also per tenant: `includeBankPostings`)         | `true`                                             |
| `BILLING_EINVOICE_FORMAT`                         | Issuer default e-invoice format (see [E-invoice formats](../features/e-invoice-formats.md))                  | by issuer country                                  |
| `BILLING_DEFAULT_CURRENCY`                        | Default currency for new billing profiles (stored at creation) and landing page prices                       | `EUR`                                              |
| `BILLING_DOCUMENT_LOGO`                           | PDF logo: base64 `data:` image URI (see [Document branding](../features/document-branding.md))               | no logo                                            |
| `BILLING_DOCUMENT_BRAND_COLOR`                    | PDF accent color (`#rrggbb`)                                                                                 | `#32a852`                                          |

`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`, `BILLING_ACCOUNTING_FX_SOURCE`, `BILLING_ACCOUNTING_ECB_RATES_URL` and `BILLING_ACCOUNTING_FX_CRON` also apply **without accounting**: reports convert foreign-currency documents into the functional currency of the tenant, and the ECB job runs whenever a tenant uses accounting or a non-EUR functional currency, or a document in another currency than EUR exists (EUR-only installations make no outbound call). The first fetch reads the 90-day history feed next to the configured daily feed once (backfill). Rates can be checked, set and fetched on the console page _Exchange rates_ (see [Accounting: exchange rates without accounting](../features/accounting.md#exchange-rates-without-accounting)).

### Cost accounting

Cost centers for internal controlling (see [Cost accounting](../features/cost-accounting.md)). Console settings category **Cost accounting**; works with and without accounting.

| Variable                                   | Description                                                                                                       | Default      |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- | ------------ |
| `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN`  | Tenant setting: book all active allocation keys for the previous month automatically                              | `false`      |
| `BILLING_COST_CENTER_ALLOCATION_CRON`      | Schedule of the automatic allocation job (`BILLING_ACCOUNTING_TIMEZONE`, default `Europe/Berlin`); restart needed | `30 3 5 * *` |
| `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS` | Interval of the catch-up job booking documents onto cost centers (ms); restart needed                             | `300000`     |

### Fleet

Vehicles, logbook, maps and geocoding (see [Vehicles and logbook](../features/vehicles.md#settings)). Console settings category **Fleet**; works without accounting, cost centers and geocoding.

| Variable                                        | Description                                                                                                                             | Default                                          |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `BILLING_VEHICLE_TRIP_EDIT_DAYS`                | Tenant setting: days a logbook entry stays freely editable; later changes need a reason (`0` to `365`)                                  | `7`                                              |
| `BILLING_VEHICLE_POSITION_RETENTION_DAYS`       | Tenant setting: days positions without a trip are kept (`0` keeps them)                                                                 | `30`                                             |
| `BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS` | Tenant setting: months until the next driver licence check (`1` to `60`)                                                                | `6`                                              |
| `BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT`          | Tenant setting: expense account of fuel entries without a vehicle account (else role `vehicle_costs`, else the default expense account) | –                                                |
| `BILLING_SHIPPING_REVENUE_ACCOUNT`              | Tenant setting: revenue account of shipping charges with domestic VAT (journal and DATEV export); empty books them like the goods       | –                                                |
| `BILLING_VEHICLE_ATTACHMENT_MAX_BYTES`          | Maximum size of a fleet photo or document (bytes, up to 40 MB)                                                                          | `20971520`                                       |
| `BILLING_REFERENCE_DOCUMENT_MAX_BYTES`          | Maximum size of a reference document (customer purchase order, supplier supporting document; bytes)                                     | `15728640`                                       |
| `BILLING_GEOCODING_ENABLED`                     | Address search and reverse lookup through the backend proxy; `false` = pick locations on the map                                        | `true`                                           |
| `BILLING_GEOCODING_URL`                         | Nominatim server (HTTPS); point it to a self-hosted instance                                                                            | `https://nominatim.openstreetmap.org`            |
| `BILLING_GEOCODING_USER_AGENT`                  | Identifying User-Agent sent to the geocoding server (usage policy)                                                                      | `Decabill-Fleet/1.0 (self-hosted)`               |
| `BILLING_GEOCODING_EMAIL`                       | Optional contact email sent with geocoding requests                                                                                     | –                                                |
| `BILLING_MAP_TILE_URL`                          | Map tile URL template (HTTPS); allow its host in the console's `CSP_IMG_SRC_EXTRA`                                                      | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` |
| `BILLING_MAP_ATTRIBUTION`                       | Attribution shown on the maps                                                                                                           | `© OpenStreetMap contributors`                  |
| `BILLING_VEHICLE_REMINDERS_CRON`                | Schedule of the daily due / overdue job `vehicle-reminders.coordinator` (`BILLING_ACCOUNTING_TIMEZONE`); restart needed                 | `15 6 * * *`                                     |

### Stripe and Payment Processors

The `STRIPE_*` settings are listed in the console under **Providers → Payment** (group **Stripe**).

| Variable                                       | Description                                                                                                                                                                                    |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BILLING_DEFAULT_PAYMENT_PROCESSOR`            | Default processor (default `stripe`)                                                                                                                                                           |
| `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`          | Minimum invoice balance for Checkout / PM charges in EUR (default `1`). Billing-day and bill-now also hold open positions below this payable total until the next billing day.                 |
| `STRIPE_SECRET_KEY`                            | Stripe secret API key                                                                                                                                                                          |
| `STRIPE_WEBHOOK_SECRET`                        | Stripe webhook signing secret                                                                                                                                                                  |
| `STRIPE_CHECKOUT_SUCCESS_URL`                  | Redirect after successful checkout                                                                                                                                                             |
| `STRIPE_CHECKOUT_CANCEL_URL`                   | Redirect after cancelled checkout                                                                                                                                                              |
| `INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL`      | Auto-pay coordinator interval ms (default 60000)                                                                                                                                               |
| `BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS`        | Delay after 1st auto-pay failure (default 1 day)                                                                                                                                               |
| `BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS`        | Delay after 2nd auto-pay failure (default 3 days)                                                                                                                                              |
| `BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS` | Safety delay for pending/SCA off-session charges and incomplete-profile deferral (default 15 minutes)                                                                                          |
| `DYNAMIC_PAYMENT_PROCESSORS`                   | Comma-separated extra payment processor packages                                                                                                                                               |
| `DYNAMIC_BILLING_PROVIDER_METADATA`            | Extra billing provider metadata packages                                                                                                                                                       |
| `DYNAMIC_POSTAL_PROVIDERS`                     | Comma-separated extra postal provider packages (optional; see [Postal delivery](../features/postal-delivery.md))                                                                               |
| `DYNAMIC_COLLECTION_PROVIDERS`                 | Comma-separated extra collection provider packages (optional; the `manual` provider is built in; see [Dynamic provider plugins](../features/dynamic-provider-plugins.md#collection-providers)) |
| `DYNAMIC_DNS_PROVIDERS`                        | Comma-separated extra DNS provider packages (optional; Cloudflare is built in; see [Dynamic provider plugins](../features/dynamic-provider-plugins.md#dns-providers))                          |
| `DYNAMIC_PROVIDERS_FAIL_FAST`                  | Abort startup if critical dynamic provider fails                                                                                                                                               |
| `DYNAMIC_PROVIDER_PLUGIN_PATH`                 | Plugin root (e.g. `/var/lib/forepath/provider-plugins`)                                                                                                                                        |
| `DYNAMIC_PROVIDER_PLUGIN_INSTALL`              | `npm install` targets at container startup                                                                                                                                                     |
| `DECABILL_CONTRIBUTORS`                        | Packages to load next to the application, separated by commas (optional, see [Packages](../features/packages.md))                                                                              |
| `DECABILL_CONTRIBUTORS_CONFIRMED`              | Checksums of packages without a trusted signature that may run                                                                                                                                 |
| `CONTRIBUTOR_TRUSTED_KEYS`                     | Public keys (PEM) of publishers whose packages run without a question                                                                                                                          |

### Email (SMTP)

Transactional email uses BullMQ (`email-deliver`). See [Email notifications](../features/email-notifications.md).

| Variable                      | Description                                                                                                                          | Local default       |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------- |
| `SMTP_HOST`                   | SMTP server host (required to enable sending)                                                                                        | `mailhog`           |
| `SMTP_PORT`                   | SMTP port                                                                                                                            | `1025`              |
| `SMTP_USER`                   | SMTP username. With credentials, ports other than `465` require STARTTLS; unauthenticated relays skip TLS only in development / test | empty               |
| `SMTP_PASSWORD`               | SMTP password                                                                                                                        | empty               |
| `EMAIL_FROM`                  | Envelope From address                                                                                                                | `noreply@localhost` |
| `EMAIL_COMPANY_NAME`          | Brand name in email header/footer (falls back to `BILLING_ISSUER_NAME`)                                                              | empty               |
| `EMAIL_COMPANY_ADDRESS_LINE1` | Footer address line 1 (falls back to `BILLING_ISSUER_ADDRESS_LINE1`)                                                                 | empty               |
| `EMAIL_COMPANY_POSTAL_CODE`   | Footer postal code (falls back to `BILLING_ISSUER_POSTAL_CODE`)                                                                      | empty               |
| `EMAIL_COMPANY_CITY`          | Footer city (falls back to `BILLING_ISSUER_CITY`)                                                                                    | empty               |
| `EMAIL_COMPANY_COUNTRY`       | Footer country ISO-2 (falls back to `BILLING_ISSUER_COUNTRY`)                                                                        | empty               |
| `EMAIL_COMPANY_VAT_ID`        | Footer VAT id (falls back to `BILLING_ISSUER_VAT_ID`)                                                                                | empty               |
| `EMAIL_COMPANY_EMAIL`         | Footer contact email (falls back to `BILLING_ISSUER_EMAIL`)                                                                          | empty               |

When `EMAIL_COMPANY_*` is unset, Decabill typically relies on `BILLING_ISSUER_*` so invoice and email branding stay aligned.

### Documents and e-signatures

Tenant settings of [Documents and e-signatures](../features/documents-and-signatures.md), category **Documents** in the console.

| Variable                              | Description                                                                                    | Default  |
| ------------------------------------- | ---------------------------------------------------------------------------------------------- | -------- |
| `DOCUMENT_DEFAULT_EXPIRY_DAYS`        | Signing deadline of new documents in days (1 to 365)                                           | `30`     |
| `DOCUMENT_REMINDER_FIRST_DAYS`        | Days from the invitation to the first reminder (1 to 90)                                       | `3`      |
| `DOCUMENT_REMINDER_INTERVAL_DAYS`     | Days between further reminders (1 to 90)                                                       | `5`      |
| `DOCUMENT_ALLOW_PAPER_DEFAULT`        | Paper signatures allowed on new documents                                                      | `false`  |
| `DOCUMENT_SIGNING_CONSENT_TEXT`       | Consent text on the signing page (up to 4,000 characters); `_EN` / `_DE` variants per language | built-in |
| `DOCUMENT_SIGNING_CODE_TTL_MINUTES`   | Lifetime of emailed signing codes (5 to 60)                                                    | `15`     |
| `DOCUMENT_PLATFORM_KEY_ROTATION_DAYS` | Age after which the platform seal key is rotated automatically (30 to 3650)                    | `365`    |
| `DOCUMENT_SIGNER_KEY_VALIDITY_DAYS`   | Validity of signer keys; renewed on the next signature after expiry (30 to 3650)               | `730`    |

Signing keys are created per tenant on first use and stored encrypted with `ENCRYPTION_KEY`. Admins rotate the platform seal key manually with `POST /admin/billing/signing-keys/platform/rotate` (older documents keep verifying) and download the root certificates from `GET /admin/billing/signing-keys/root-certificates`.

### Postal delivery

Sending invoices, credit notes and offers as physical letters. All variables are tenant settings, so each tenant can use its own provider account. The general options are in the console category **Postal delivery**, the `PINGEN_*` credentials under **Providers → Postal** (group **Pingen**). See [Postal delivery](../features/postal-delivery.md).

| Variable                          | Description                                                                                                         | Default      |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ------------ |
| `BILLING_DEFAULT_POSTAL_PROVIDER` | Postal provider type used for letters (built-in: `pingen`; more via `DYNAMIC_POSTAL_PROVIDERS`)                     | `pingen`     |
| `BILLING_POSTAL_COVER_PAGE`       | Prepend a cover page carrying the recipient address in the envelope window (`false` sends the document pages only)  | `true`       |
| `BILLING_POSTAL_ADDRESS_POSITION` | Address window position: `left` (DIN 5008, EU window envelopes) or `right` (Swiss window envelopes)                 | `left`       |
| `PINGEN_ENVIRONMENT`              | `production` or `staging` (Pingen's sandbox: letters are never printed or posted)                                   | `production` |
| `PINGEN_CLIENT_ID`                | Client id of the Pingen API app (client credentials)                                                                | empty        |
| `PINGEN_CLIENT_SECRET`            | Client secret of the Pingen API app (secret setting)                                                                | empty        |
| `PINGEN_ORGANISATION_ID`          | Pingen organisation UUID                                                                                            | empty        |
| `PINGEN_WEBHOOK_SIGNING_KEY`      | Signing key of the Pingen webhooks (20 to 32 letters and digits; secret setting). Without it, webhooks are rejected | empty        |
| `PINGEN_DELIVERY_PRODUCT`         | `fast`, `cheap`, `bulk`, `premium` or `registered` (Pingen picks the matching product for the destination country)  | `cheap`      |
| `PINGEN_PRINT_MODE`               | `simplex` or `duplex`                                                                                               | `simplex`    |
| `PINGEN_PRINT_SPECTRUM`           | `color` or `grayscale`                                                                                              | `grayscale`  |

Letters are available in a tenant once `PINGEN_CLIENT_ID`, `PINGEN_CLIENT_SECRET` and a valid `PINGEN_ORGANISATION_ID` are set (for the default provider `pingen`). Dunning notices can be sent as letters as well.

### Dunning

Dunning notices, default interest, order block and service suspension for overdue invoices. All variables are tenant settings (console category **Dunning**); the dunning levels themselves are edited under **Administration → Dunning → Levels**. See [Dunning and collection](../features/dunning.md).

| Variable                                     | Description                                                                                                                                                             | Default    |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| `DUNNING_MODE`                               | `off` (no new cases), `proposal` (due notices are proposed for admins to release) or `automatic` (the job issues and emails them)                                       | `proposal` |
| `DUNNING_MIN_AMOUNT`                         | Invoices with a smaller open balance get no dunning case                                                                                                                | `0`        |
| `DUNNING_INTEREST_RULE`                      | `off`, `de_bgb_288` (base rate + 5 / + 9 percentage points for consumers / businesses), `eu_late_payment` (ECB reference rate + 8 pp, business debtors only) or `fixed` | `off`      |
| `DUNNING_INTEREST_FIXED_RATE_PERCENT`        | Agreed annual rate for `fixed` (`0` to `100`)                                                                                                                           | empty      |
| `DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT`    | Newer base / reference rate than the built-in table (`-10` to `50`)                                                                                                     | empty      |
| `DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM` | Start of the override (`YYYY-01-01` or `YYYY-07-01`)                                                                                                                    | empty      |
| `DUNNING_FLAT_FEE_BUSINESS`                  | Charge the 40 EUR flat fee to business debtors in default (EUR invoices, once per invoice)                                                                              | `false`    |
| `DUNNING_ORDER_BLOCK_THRESHOLD`              | `off`, a level `1` to `9` or `collection`: customers with an invoice at that level or higher (or in collection) cannot order, accept offers or change configurations    | `off`      |
| `DUNNING_SUSPENSION_THRESHOLD`               | `off`, a level `1` to `9` or `collection`: reaching it suspends the customer's deployed services (lifted automatically when the dunning clears)                         | `off`      |

### Collection

Handing invoices that stay unpaid over to a collection agency. All variables are tenant settings (console category **Collection**). See [Dunning and collection](../features/dunning.md#collection-handover).

| Variable                              | Description                                                                                                     | Default  |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------- | -------- |
| `COLLECTION_MODE`                     | `manual` (invoices are listed as ready, admins hand them over) or `automatic` (the dunning job hands them over) | `manual` |
| `COLLECTION_HANDOVER_GRACE_DAYS`      | Days after the last notice's deadline before an invoice is ready for collection (`0` to `365`)                  | `0`      |
| `BILLING_DEFAULT_COLLECTION_PROVIDER` | Collection provider type (built-in: `manual`; more via `DYNAMIC_COLLECTION_PROVIDERS`)                          | `manual` |
| `COLLECTION_AGENCY_NAME`              | Agency name shown on the case and in the case file email                                                        | empty    |
| `COLLECTION_AGENCY_EMAIL`             | The manual provider emails the case file (PDF and JSON) here; without it, admins download the case file         | empty    |

### Provisioning and DNS

Console section **Providers** (categories **Provisioning** and **DNS**). See [DNS](../features/dns-manager.md).

| Variable                             | Description                                                                                                                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `HETZNER_API_TOKEN`                  | Hetzner API token (default for all service types)                                                                                                                                    |
| `DIGITALOCEAN_API_TOKEN`             | DigitalOcean API token (default for all service types)                                                                                                                               |
| `VULTR_API_KEY`                      | Vultr API key (default for all service types)                                                                                                                                        |
| `LINODE_API_TOKEN`                   | Akamai (Linode) API token (default for all service types)                                                                                                                            |
| `AWS_PROVISIONING_ACCESS_KEY_ID`     | AWS access key ID (default for all service types)                                                                                                                                    |
| `AWS_PROVISIONING_SECRET_ACCESS_KEY` | AWS secret access key (default for all service types)                                                                                                                                |
| `AZURE_PROVISIONING_TENANT_ID`       | Azure tenant ID (default for all service types)                                                                                                                                      |
| `AZURE_PROVISIONING_CLIENT_ID`       | Azure client ID (default for all service types)                                                                                                                                      |
| `AZURE_PROVISIONING_CLIENT_SECRET`   | Azure client secret (default for all service types)                                                                                                                                  |
| `AZURE_PROVISIONING_SUBSCRIPTION_ID` | Azure subscription ID (default for all service types)                                                                                                                                |
| `DATAFOREST_API_TOKEN`               | dataforest API token (default for all service types)                                                                                                                                 |
| `DATAFOREST_PROJECT_ID`              | dataforest project ID (default for all service types)                                                                                                                                |
| `BILLING_DEFAULT_DNS_PROVIDER`       | DNS provider for new zones and customer domains (built-in: `cloudflare`; more via `DYNAMIC_DNS_PROVIDERS`). Tenant setting, default `cloudflare`                                     |
| `CLOUDFLARE_API_TOKEN`               | Cloudflare API token. Tenant setting, no restart. Permissions: **Zone → DNS → Edit** on the managed zones; **Zone → Zone → Edit** on the account to create and delete customer zones |
| `CLOUDFLARE_ACCOUNT_ID`              | Cloudflare account (32 hex characters) for new zones; only needed to create zones. Tenant setting                                                                                    |
| `CLOUDFLARE_ZONE_ID`                 | Legacy: zone of the service host names when the tenant has no hostname zone. Tenant setting                                                                                          |
| `DNS_BASE_DOMAIN`                    | Legacy: base domain of the service host names when the tenant has no hostname zone (falls back to `spirde.com`). Tenant setting                                                      |

DNS zones, including the service hostname zone, are managed under **Administration → Providers → DNS**. At startup, a tenant without DNS zones adopts `CLOUDFLARE_ZONE_ID` and `DNS_BASE_DOMAIN` once as its hostname zone; after that the two legacy settings are no longer read for new services.

Limits and expiry of customer domains (`BILLING_DNS_MAX_DOMAINS_PER_CUSTOMER`, `BILLING_DNS_PENDING_DOMAIN_DAYS`) are settings of the DNS add-on, see [DNS](../features/dns-manager.md).

Per-service-type overrides for the cloud provider credentials can be configured in the billing console under **Administration → Providers → Provider defaults**. Overrides are stored encrypted in the database using `ENCRYPTION_KEY` (AES-256-GCM). When unset for a service type, the global environment variables above apply. Incomplete sets are skipped and never mixed with the global values. A provider without a complete set is not usable, see [Usable providers](../features/customer-provider-selection.md#usable-providers). Required permissions per provider: [Server provisioning](../features/server-provisioning.md#supported-providers).

Provisioning SSH posture is documented under accepted risk **[DR-001](../security/accepted-risks.md#dr-001-provisioning-ssh-cloud-init-templates)**.

#### Remote script delivery (cloud-init)

| Variable                                    | Default  | Purpose                                                                                                                                                                                             |
| ------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BILLING_PUBLIC_API_URL`                    | empty    | Public `https:` base URL of the billing API including the global prefix (e.g. `https://billing.example.com/api`). New servers of providers with `supportsRemoteUserData` fetch their script from it |
| `BILLING_SCRIPT_REMOTE_DELIVERY`            | `true`   | `false` keeps every script in the provider's user data                                                                                                                                              |
| `BILLING_SCRIPT_PAYLOAD_TTL_MINUTES`        | `60`     | How long a payload can be fetched (5 to 1440); acknowledged payloads are wiped earlier                                                                                                              |
| `SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL` | `300000` | Interval of the coordinator that wipes expired payloads                                                                                                                                             |
| `SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL`  | `60000`  | Interval of the coordinator that runs due retries of failed server deletions                                                                                                                        |

The former names `BILLING_CLOUD_INIT_REMOTE_DELIVERY`, `BILLING_CLOUD_INIT_PAYLOAD_TTL_MINUTES` and `CLOUD_INIT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL` (before "Cloud-Init configs" became "Scripts") still apply while the new name is unset; the billing manager logs a deprecation warning at startup. Console overrides stored under the old names are migrated. `DYNAMIC_CLOUD_INIT_MODULES` is merged into `DYNAMIC_SCRIPT_MODULES` the same way.

With `BILLING_PUBLIC_API_URL` empty, every script stays inline as before. See [Server Provisioning](../features/server-provisioning.md) (remote user data delivery).

#### Node agent

| Variable                                    | Default              | Purpose                                                                                                                                         |
| ------------------------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `BILLING_NODE_AGENT_DELIVERY`               | `true`               | New servers of providers with `supportsNodeAgent` get the node agent; it runs the scripts and later operations (needs `BILLING_PUBLIC_API_URL`) |
| `BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES` | `120`                | Validity of the one-time enrollment token (10 to 2880)                                                                                          |
| `BILLING_NODE_AGENT_KEY_ROTATION_DAYS`      | `7`                  | Identity key rotation interval of agents                                                                                                        |
| `BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS`  | `90`                 | Silence after which an agent counts as offline (operations fall back to SSH)                                                                    |
| `BILLING_NODE_AGENT_HEARTBEAT_SECONDS`      | `30`                 | Heartbeat interval                                                                                                                              |
| `BILLING_NODE_AGENT_METRICS_SECONDS`        | `300`                | Host metrics interval                                                                                                                           |
| `BILLING_NODE_AGENT_METRICS_RETENTION_DAYS` | `30`                 | Retention of host metric samples                                                                                                                |
| `BILLING_NODE_AGENT_ACTION_TTL_HOURS`       | `24`                 | Expiry of queued actions no agent picked up                                                                                                     |
| `BILLING_NODE_AGENT_LISTEN_PORT`            | `17443`              | Port of the agent's own TLS listener                                                                                                            |
| `BILLING_NODE_AGENT_SOCKET_URL`             | empty                | https URL agents connect to (default: origin of `BILLING_PUBLIC_API_URL` + `/socket/node-agents`)                                               |
| `NODE_AGENT_WEBSOCKET_NAMESPACE`            | `socket/node-agents` | Socket.IO namespace of the agents (restart required)                                                                                            |
| `NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL` | `60000`              | Interval of the node agent maintenance coordinator                                                                                              |
| `BILLING_NODE_AGENT_BUNDLE_PATH`            | image layout         | Path of `agent.cjs` (development only; the image ships `/app/node-agent/agent.cjs`)                                                             |

See [Node agent](../features/node-agent.md).

### Domain registrars

All are tenant settings under **Administration → Settings** and apply without a restart. Credentials can also be stored on a service type or in a customer account, see [Domains](../features/domains.md#registrars).

| Variable                                                            | Description                                                                                                          |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `OPENSRS_USERNAME`, `OPENSRS_API_KEY`                               | OpenSRS reseller account and private key. The address of the installation must be allowed at OpenSRS                 |
| `DYNADOT_API_KEY`, `DYNADOT_API_SECRET`                             | Dynadot API key and secret                                                                                           |
| `RESELLERINTERFACE_USERNAME`, `RESELLERINTERFACE_PASSWORD`          | ResellerInterface API user                                                                                           |
| `CLOUDFLARE_REGISTRAR_API_TOKEN`, `CLOUDFLARE_REGISTRAR_ACCOUNT_ID` | Cloudflare token and account for the registrar (separate from the DNS token)                                         |
| `OPENSRS_SANDBOX`, `DYNADOT_SANDBOX`, `RESELLERINTERFACE_SANDBOX`   | `true`: test system of the registrar (default `false`)                                                               |
| `BILLING_DOMAIN_RENEWAL_LEAD_DAYS`                                  | Days before the expiry a domain is renewed (default `14`, 2 to 60)                                                   |
| `BILLING_DOMAIN_MIN_BALANCE`                                        | Staff to-do below this registrar balance (default `0`: never)                                                        |
| `BILLING_OUTBOUND_ADDRESSES`                                        | Addresses the requests come from, comma-separated; shown to customers whose registrar only accepts allowed addresses |

### Scheduler Intervals (BullMQ Coordinators)

These variables control repeatable **coordinator** intervals in milliseconds:

| Variable                                         | Default         | Purpose                                                                           |
| ------------------------------------------------ | --------------- | --------------------------------------------------------------------------------- |
| `BILLING_SCHEDULER_INTERVAL`                     | `60000`         | Subscription billing coordinator                                                  |
| `BILLING_SCHEDULER_BATCH_SIZE`                   | `100`           | Batch size for billing runs                                                       |
| `EXPIRATION_SCHEDULER_INTERVAL`                  | `60000`         | Subscription expiration                                                           |
| `EXPIRATION_SCHEDULER_BATCH_SIZE`                | `100`           | Expiration batch size                                                             |
| `WITHDRAWAL_SCHEDULER_INTERVAL`                  | `60000`         | Subscription withdrawal teardown                                                  |
| `WITHDRAWAL_SCHEDULER_BATCH_SIZE`                | `100`           | Withdrawal batch size                                                             |
| `INSTANT_CANCEL_SCHEDULER_INTERVAL`              | `60000`         | Admin instant-cancel teardown                                                     |
| `INSTANT_CANCEL_SCHEDULER_BATCH_SIZE`            | `100`           | Instant-cancel batch size                                                         |
| `PROVISIONING_SCHEDULER_INTERVAL`                | `30000`         | Subscription server provisioning                                                  |
| `PROVISIONING_SCHEDULER_BATCH_SIZE`              | `100`           | Provisioning batch size                                                           |
| `CONFIG_CHANGE_SCHEDULER_INTERVAL`               | `30000`         | Mid-life subscription config change                                               |
| `CONFIG_CHANGE_SCHEDULER_BATCH_SIZE`             | `100`           | Config-change coordinator batch size                                              |
| `CONFIG_CHANGE_PROCESSING_TIMEOUT_MS`            | `900000`        | Stuck config-change reclaim (15m)                                                 |
| `BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS`           | `120000`        | Mid-life / teardown addon SSH script timeout                                      |
| `BILLING_ADDON_METRICS_COLLECT_INTERVAL`         | `300000`        | Add-on metrics scripts over SSH                                                   |
| `BILLING_ADDON_METRICS_RETENTION_DAYS`           | `30`            | Add-on metric sample retention (days)                                             |
| `BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL`     | `60000`         | Containers usage collection interval (ms, 15s to 24h)                             |
| `BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY`  | `3`             | Parallel servers during the collection of Containers                              |
| `BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS` | `30`            | Containers usage sample retention (days)                                          |
| `BILLING_ANTIVIRUS_COLLECT_INTERVAL`             | `300000`        | Antivirus status collection (ms)                                                  |
| `BILLING_ANTIVIRUS_COLLECT_CONCURRENCY`          | `3`             | Parallel antivirus status requests                                                |
| `BILLING_ANTIVIRUS_SCAN_RETENTION_DAYS`          | `90`            | Antivirus scan history retention (days)                                           |
| `BILLING_ANTIVIRUS_DATABASE_MIRROR`              | (empty)         | Optional private ClamAV database mirror (`https://` URL)                          |
| `BILLING_UPDATE_MANAGER_CHECK_INTERVAL`          | `21600000`      | Check for pending updates (ms)                                                    |
| `BILLING_UPDATE_MANAGER_CHECK_CONCURRENCY`       | `3`             | Parallel update checks                                                            |
| `BILLING_UPDATE_MANAGER_RUN_RETENTION_DAYS`      | `90`            | Update task history retention (days)                                              |
| `BILLING_NETWORK_MANAGER_COLLECT_INTERVAL`       | `900000`        | Network status collection (ms)                                                    |
| `BILLING_NETWORK_MANAGER_COLLECT_CONCURRENCY`    | `3`             | Parallel network status requests                                                  |
| `BILLING_NETWORK_MANAGER_CHANGE_RETENTION_DAYS`  | `90`            | Network change history retention (days)                                           |
| `BILLING_APP_STORE_RECONCILE_INTERVAL`           | `30000`         | Application Store queue of installs, updates and removals (ms)                    |
| `BILLING_APP_STORE_COLLECT_INTERVAL`             | `300000`        | Application Store installation status (ms)                                        |
| `BILLING_APP_STORE_REFRESH_MINUTES`              | `360`           | Application Store template repository refresh (minutes)                           |
| `BILLING_BACKUPS_INTERVAL`                       | `30000`         | Backups worker: starts and follows backups and restores (ms)                      |
| `BILLING_BACKUPS_CONCURRENCY`                    | `5`             | Servers contacted in parallel by the Backups worker                               |
| `BILLING_BACKUPS_TIMEZONE`                       | `Europe/Berlin` | Time zone of the nightly plan created on activation                               |
| `BILLING_BACKUPS_MAX_HOURS`                      | `24`            | Longest run of a backup or restore (hours)                                        |
| `BILLING_BACKUPS_HISTORY_DAYS`                   | `90`            | Failed and canceled backup history retention (days)                               |
| `BILLING_BACKUPS_SAFETY_DAYS`                    | `14`            | Safety backups made before a restore: retention (days)                            |
| `BILLING_ALERTS_MAX_CHANNELS`                    | `20`            | Alerts: Channels per customer besides the login email                             |
| `BILLING_ALERTS_MAX_PRESETS`                     | `20`            | Alerts: Presets per customer                                                      |
| `BILLING_ALERTS_MAX_RULES`                       | `50`            | Alerts: Own alerts and alerts of presets per service                              |
| `BILLING_ALERTS_MESSAGES_PER_HOUR`               | `60`            | Alerts: Messages per channel and hour                                             |
| `BILLING_ALERTS_CUSTOMER_MESSAGES_PER_HOUR`      | `200`           | Alerts: Messages per customer and hour, over all channels                         |
| `BILLING_ALERTS_HISTORY_DAYS`                    | `90`            | Alerts: Ended alerts and messages older than this are deleted                     |
| `BILLING_ALERTS_CONCURRENCY`                     | `4`             | Alerts: Services checked in parallel                                              |
| `BILLING_ALERTS_PROVIDER_CALLS`                  | `30`            | Alerts: Requests to providers within a minute; every period read counts           |
| `REMINDER_SCHEDULER_INTERVAL`                    | `3600000`       | Renewal reminders                                                                 |
| `REMINDER_SCHEDULER_BATCH_SIZE`                  | `100`           | Reminder batch size                                                               |
| `REMINDER_DAYS`                                  | `3`             | Days before renewal to remind                                                     |
| `BACKORDER_RETRY_INTERVAL_MS`                    | `60000`         | Backorder retry coordinator                                                       |
| `BACKORDER_RETRY_BATCH_SIZE`                     | `100`           | Backorder batch size                                                              |
| `INVOICE_OVERDUE_SCHEDULER_INTERVAL`             | `86400000`      | Invoice overdue coordinator                                                       |
| `INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE`           | `100`           | Overdue batch size                                                                |
| `DUNNING_SCHEDULER_INTERVAL`                     | `3600000`       | Dunning coordinator (cases, notices, interest, handover, suspensions)             |
| `DUNNING_SCHEDULER_BATCH_SIZE`                   | `100`           | Dunning coordinator page size (invoices per query)                                |
| `OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL`       | `86400000`      | Open position invoicing                                                           |
| `SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL`         | `86400000`      | Subscription item updates                                                         |
| `SPOOLER_COORDINATOR_INTERVAL`                   | `60000`         | Spooler: re-enqueue lost / stuck jobs, purge finished jobs past retention         |
| `DOCUMENT_REMINDERS_SCHEDULER_INTERVAL`          | `3600000`       | Signing reminders of documents in progress                                        |
| `DOCUMENT_EXPIRATION_SCHEDULER_INTERVAL`         | `900000`        | Expiry of documents not completed in time                                         |
| `DOCUMENT_COMPLETION_RETRY_INTERVAL`             | `300000`        | Retry of document completions stuck in `completing` (claim older than 10 minutes) |
| `STATUS_POLL_INTERVAL`                           | `15000`         | Dashboard status polling                                                          |

DATEV export uses a **cron** coordinator (not `everyMs`):

| Coordinator job name       | Env variables                                                | Default schedule      |
| -------------------------- | ------------------------------------------------------------ | --------------------- |
| `datev-export.coordinator` | `BILLING_DATEV_EXPORT_CRON`, `BILLING_DATEV_EXPORT_TIMEZONE` | `0 0 1 * *` (monthly) |

Registered only when `BILLING_DATEV_EXPORT_ENABLED=true`. Stale repeatables are removed on scheduler startup when the feature is disabled.

See **[Background Jobs](./background-jobs.md)** for queue roles and job names.

## Frontend Applications (Express SSR)

**decabill-frontend-billing-console** and **decabill-frontend-docs** use the shared Express layer for `GET /config` and security headers.

### Runtime Configuration (`CONFIG`)

| Variable                     | Description                                                                                                                                                                            |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CONFIG`                     | URL to remote JSON merged at runtime via `/config` (repo examples: `configs/<domain>/billing.json`, `landingpage.json`)                                                                |
| `CONFIG_ALLOWED_HOSTS`       | Hostname allowlist for `CONFIG`. **Required in production** when `CONFIG` is set                                                                                                       |
| `CONSOLE_PARTS_API_URL`      | Billing console only: address of the billing manager API from which the server fetches the [pages of packages](../features/packages.md). Default: `billing.urls.restApi` from `CONFIG` |
| `CONFIG_ALLOW_INSECURE_HTTP` | Allow `http://` CONFIG URLs in production when `true` (default `false`)                                                                                                                |
| `CONFIG_ALLOW_INTERNAL_HOST` | Allow private/loopback CONFIG targets when `true` (default `false`)                                                                                                                    |
| `CONFIG_FETCH_TIMEOUT_MS`    | Fetch timeout (default `10000`)                                                                                                                                                        |
| `CONFIG_FETCH_MAX_BYTES`     | Max response size (default `262144`)                                                                                                                                                   |
| `CONFIG_JSON_MAX_DEPTH`      | Max JSON depth (default `12`)                                                                                                                                                          |
| `CONFIG_JSON_MAX_KEYS`       | Max JSON keys (default `512`)                                                                                                                                                          |
| `CONFIG_CACHE_TTL_MS`        | In-process CONFIG success-cache TTL in ms (default `60000`; `0` disables). Also used when injecting warm config into console `index.html`.                                             |

The links to the legal disclosure, terms of service, privacy policy and status page (sign-in pages, bottom of the console pages, end of the docs pages) come from `cookieConsent.urls` (`legalDisclosure`, `terms`, `privacyPolicy`, `status`). Installations with their own legal pages set their URLs there; an empty string hides a link. In apps with a cookie prompt, a "Cookie Settings" link follows, which reopens the prompt; it does not appear when `cookieConsent.enabled` is `false`. The status link also appears in the landing page footer.

### Content Security Policy (Express)

| Variable                | Description                                                                                                                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CSP_ENFORCE`           | Enforcing CSP by default; `false` sends report-only (see DR-003)                                                                                                                         |
| `CSP_ALLOW_UNSAFE_EVAL` | `true` adds `'unsafe-eval'` to `script-src` (default off)                                                                                                                                |
| `CSP_CONNECT_SRC_EXTRA` | Extra `connect-src` origins (with WebSocket counterparts); needed for billing API origins that are not in the runtime `CONFIG`                                                           |
| `CSP_SCRIPT_SRC_EXTRA`  | Extra `script-src` origins (also allowed in `connect-src`)                                                                                                                               |
| `CSP_STYLE_SRC_EXTRA`   | Extra `style-src` origins                                                                                                                                                                |
| `CSP_IMG_SRC_EXTRA`     | Extra `img-src` origins; the compose default allows the map tiles of the fleet pages (`https://tile.openstreetmap.org`); set your tile host when `BILLING_MAP_TILE_URL` points elsewhere |
| `CSP_FONT_SRC_EXTRA`    | Extra `font-src` origins                                                                                                                                                                 |
| `CSP_WORKER_SRC_EXTRA`  | Extra `worker-src` origins                                                                                                                                                               |
| `CSP_FRAME_SRC_EXTRA`   | Extra `frame-src` origins                                                                                                                                                                |
| `CSP_DEFAULT_SRC_EXTRA` | Extra `default-src` origins                                                                                                                                                              |
| `CSP_BASE_URI_EXTRA`    | Extra `base-uri` origins                                                                                                                                                                 |
| `CSP_FRAME_ANCESTORS`   | Full override for `frame-ancestors`                                                                                                                                                      |

`script-src` is `'self'` plus a per-response nonce that the server injects into every `<script>` of the served HTML (and as `ngCspNonce` on `<app-root>`), plus the hash of Angular's critical-CSS `onload` handler; there is no `'unsafe-inline'` or `'unsafe-eval'`. `style-src` keeps `'unsafe-inline'`. `connect-src` allows `'self'`, the origins of every URL in the runtime `CONFIG` (billing API, WebSocket, OIDC issuer) with their `ws(s)` / `http(s)` counterparts, the script hosts and `CSP_CONNECT_SRC_EXTRA`; there is no blanket `https:` / `wss:` (only `NODE_ENV=development` / `test` adds scheme keywords). The landing additionally allows Google Tag Manager and Cloudflare Turnstile, the docs Google Tag Manager.

Billing console compose default: `CSP_CONNECT_SRC_EXTRA=http://host.docker.internal:3200`.

### Billing Console Server

| Variable         | Description                                                            | Default                |
| ---------------- | ---------------------------------------------------------------------- | ---------------------- |
| `PORT`           | HTTP port                                                              | `4202` (console image) |
| `HOST`           | Bind address (the console image sets `0.0.0.0`)                        | `127.0.0.1`            |
| `DEFAULT_LOCALE` | Default locale                                                         | `en`                   |
| `API_URL`        | Build-time API URL                                                     | See app config         |
| `WEBSOCKET_URL`  | Build-time Socket.IO URL (e.g. `http://localhost:3200/socket/billing`) | See app config         |

Runtime `/config` JSON may include `billing.urls.websocket` as a string or `{ default, projects }` object (for example `projects: http://localhost:3200/socket/projects`). When `projects` is omitted, the billing console derives it from the primary websocket URL via `resolveApiWebsocketUrl`.

### Docs Server

| Variable         | Description    | Default           |
| ---------------- | -------------- | ----------------- |
| `PORT`           | HTTP port      | `4201`            |
| `HOST`           | Bind address   | `0.0.0.0`         |
| `DEFAULT_LOCALE` | Default locale | `en`              |
| `CSP_ENFORCE`    | Enforce CSP    | `true` in compose |

## Valkey (or Redis) and BullMQ (Background Jobs)

The bundled Compose stacks run **[Valkey](https://valkey.io)**, the open-source, Redis-compatible in-memory store. Valkey and Redis (7.2+) are interchangeable here. Configure the connection with the `VALKEY_*` variables or the legacy `REDIS_*` names. When both are set, the family matching `CACHE_CLIENT` wins (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`) and the other one is the fallback.

Used by **backend billing manager only**. See **[Background Jobs](./background-jobs.md)**.

| Variable                           | Description                                                                                                          | Default                                                                 |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `VALKEY_HOST`                      | Valkey host                                                                                                          | `localhost` (compose: `valkey`)                                         |
| `VALKEY_PORT`                      | Valkey port inside container/network                                                                                 | `6379`                                                                  |
| `VALKEY_HOST_PORT`                 | Host port published by compose                                                                                       | `6380`                                                                  |
| `VALKEY_PASSWORD`                  | Optional password                                                                                                    | empty                                                                   |
| `VALKEY_DB`                        | Valkey DB index                                                                                                      | `0`                                                                     |
| `VALKEY_KEY_PREFIX`                | Key prefix                                                                                                           | `decabill-billing`                                                      |
| `CACHE_CLIENT`                     | Client library for all Valkey connections (BullMQ queues, caches, update state): `glide` (Valkey GLIDE) or `ioredis` | `glide`                                                                 |
| `QUEUE_ROLE`                       | `api`, `scheduler`, `worker`, or `all`                                                                               | `all` locally; `api` in API container                                   |
| `QUEUE_WORKER_CONCURRENCY`         | Parallel jobs of a queue without a value of its own                                                                  | `5`                                                                     |
| `QUEUE_WORKER_CONCURRENCY_<QUEUE>` | Parallel jobs of one queue, see [Queues](./background-jobs.md#queues)                                                | see the table of queues                                                 |
| `QUEUE_WORKER_QUEUES`              | Queues this worker serves, separated by commas                                                                       | empty (all)                                                             |
| `QUEUE_HISTORY_CLEANUP_INTERVAL`   | How often finished jobs past their time are deleted                                                                  | `1h`                                                                    |
| `DB_POOL_SIZE`                     | Database connections per process                                                                                     | `20`                                                                    |
| `QUEUE_BULL_BOARD_ENABLED`         | Enable Bull Board on API / `all`                                                                                     | `false`                                                                 |
| `QUEUE_BULL_BOARD_PATH`            | Bull Board path                                                                                                      | `/admin/queues`                                                         |
| `QUEUE_BULL_BOARD_USERNAME`        | Bull Board HTTP Basic user                                                                                           | `admin` in development / test; required otherwise when Bull Board is on |
| `QUEUE_BULL_BOARD_PASSWORD`        | Bull Board HTTP Basic password                                                                                       | empty; required when Bull Board is on                                   |

## OpenSearch (Search Indexes)

Used by **backend billing manager** for list/typeahead search. See **[Search indexes](../features/search-indexes.md)** and **[System requirements](./system-requirements.md)**.

| Variable                  | Description                                    | Default                                    |
| ------------------------- | ---------------------------------------------- | ------------------------------------------ |
| `OPENSEARCH_ENABLED`      | Set `false` to disable indexing/search         | `true`                                     |
| `OPENSEARCH_HOST`         | OpenSearch host                                | `localhost` (compose: `opensearch`)        |
| `OPENSEARCH_PORT`         | OpenSearch port                                | `9200` (compose host publish often `9201`) |
| `OPENSEARCH_NODE`         | Full node URL (overrides host/port when set)   | `http://opensearch:9200` in compose        |
| `OPENSEARCH_USERNAME`     | Optional basic auth user                       | empty                                      |
| `OPENSEARCH_PASSWORD`     | Optional basic auth password                   | empty                                      |
| `OPENSEARCH_INDEX_PREFIX` | Index name prefix                              | `decabill`                                 |
| `OPENSEARCH_HOST_PORT`    | Host port published by compose                 | `9201`                                     |
| `SEARCH_REINDEX_INTERVAL` | Periodic reindex coordinator interval (`15m`…) | `15m`                                      |

Production must not expose OpenSearch publicly; use private networking, TLS, and credentials from secrets. Provisioned `decabill-billing` stacks keep OpenSearch on the compose network only (no `OPENSEARCH_HOST_PORT` publish).

The local development compose file binds the published Valkey, OpenSearch and MailHog ports (`VALKEY_HOST_PORT`, `OPENSEARCH_HOST_PORT`, `SMTP_HOST_PORT`, `MAILHOG_HOST_PORT`) to `127.0.0.1`, so they are reachable from the developer machine only and not from the LAN. Containers on the compose network keep using the service names (`valkey`, `opensearch`, `mailhog`).

## OpenTelemetry

Applies to **Backend Billing Manager**. See [OpenTelemetry](../features/opentelemetry.md).

| Variable                              | Description                                                                            |
| ------------------------------------- | -------------------------------------------------------------------------------------- |
| `OTEL_ENABLED`                        | Must be exactly `true` to enable (default: disabled)                                   |
| `OTEL_USERNAME` / `OTEL_PASSWORD`     | HTTP Basic credentials for the metrics scrape endpoint (both required when enabled)    |
| `OTEL_METRICS_PATH`                   | Prometheus path on the HTTP root, outside `/api` (default `/otel/metrics`)             |
| `OTEL_SERVICE_NAME`                   | Service resource name (default `decabill-billing-manager`)                             |
| `OTEL_EXPORTER_OTLP_ENDPOINT`         | Optional OTLP HTTP endpoint for traces, logs and metrics push (`/v1/metrics` appended) |
| `OTEL_METRIC_EXPORT_INTERVAL`         | OTLP metrics push interval in milliseconds (default `60000`)                           |
| `OTEL_ACTION_CENTER_INTERVAL_SECONDS` | Action center gauge polling interval (default `300`)                                   |

## Environment-Specific Defaults

### Development

- `NODE_ENV=development` (must be set explicitly: an unset `NODE_ENV` gets the production defaults below)
- `CORS_ORIGIN` unset: local dev servers and loopback origins allowed, with credentials
- `RATE_LIMIT_ENABLED=false`
- `QUEUE_ROLE=all` for single-process local runs

### Production

- `NODE_ENV=production` (also applies when `NODE_ENV` is unset or has another value)
- `CORS_ORIGIN` **required** `RATE_LIMIT_ENABLED=true`
- `ENCRYPTION_KEY` **required** for encrypted fields
- Strong `STATIC_API_KEY` or oidc / saml / users auth
- `QUEUE_BULL_BOARD_USERNAME` and `QUEUE_BULL_BOARD_PASSWORD` **required** when Bull Board is enabled (startup fails otherwise)
- `CONFIG_ALLOWED_HOSTS` when `CONFIG` is set on frontends

## Related documentation

- **[Local Development](./local-development.md)** Local setup
- **[Docker Deployment](./docker-deployment.md)** Containerized deployment
- **[Production Checklist](./production-checklist.md)** Production deployment
- **[Background Jobs](./background-jobs.md)** BullMQ roles and coordinators
- **[Accepted risks](../security/accepted-risks.md)** DR-001, DR-002, DR-003, DR-004

---

_For feature-specific details, see [Features](../features/README.md)._
