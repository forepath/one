# Billing Feature

Backend billing module providing subscription management, backorders, availability checks, and custom invoicing with ZUGFeRD PDFs and Stripe payments.

## Contents

- WebSocket dashboard status stream: see [`spec/asyncapi.yaml`](spec/asyncapi.yaml) (namespace `billing`, permission-locked; mirrors REST subscription ownership).
- WebSocket project board stream: see [`spec/asyncapi.yaml`](spec/asyncapi.yaml) (namespace `projects`, room `project:{projectId}`; see [`docs/project-board-realtime.mmd`](docs/project-board-realtime.mmd)).
- **Projects:** Customer-assigned work tracking with admin CRUD, milestones, tickets, time entries, KPI summaries, and `POST /admin/billing/projects/{projectId}/bill-time` (see [`docs/project-bill-time.mmd`](docs/project-bill-time.mmd)).
- Service types and plans (admin endpoints), including optional per-plan customer geography selection when the provider schema supports it, and billing-only plans with `serviceTypeId: null` (no deployment).
- Script templates (admin CRUD) and order-fields for custom service plans.
- Subscription ordering, cancel, resume, and statutory withdrawal for authenticated users.
- Backorder management for provider capacity failures.
- Availability snapshots and pricing previews.
- Invoice issuance in Postgres with ZUGFeRD-style PDFs (EN 16931 XML embedded), preview, download, void, partial credit notes on statutory withdrawal, and Stripe checkout.
- **Open positions and user billing day:** Recurring and final subscription charges are recorded as open positions.
  On each user's billing day (default: day of month of registration, capped at 28), one accumulated invoice per user
  is created with all of that user's unbilled positions as line items. This reduces the number of invoices (one per
  user per billing day). The user billing day is independent of the service plan's `billing_day_of_month`.
- Customer profile management for invoicing metadata.
- **Admin manual invoices:** Draft → edit → issue workflow via `/admin/billing/invoices/manual` (see `docs/agenstra/en/features/billing-administration.md`).
- **Admin customer profiles:** CRUD via `/admin/billing/customer-profiles` (admin only).
- **Admin customer trust score:** Traffic-light ranking and factor detail under `/admin/billing/customer-profiles/{id}/trust-score`.
- Usage-based pricing supported via usage records.
- **Dunning and collection:** numbered dunning notices with statutory default interest, collection agency handover, order block and service suspension (`/admin/billing/dunning`, `/admin/billing/collection`; see `docs/decabill/en/features/dunning.md`).

## Auth

All endpoints require authentication. Admin-only routes use the same role guard as the agent controller (roles come from the local users table in every mode):

- @UsersRoles(UserRole.ADMIN)

API key auth is supported through the shared HybridAuthGuard at the app level.

## Multi-tenancy

- Clients send `X-Tenant` on HTTP requests (frontend: `billing.tenantId` in runtime config; defaults to `default`).
- Server validates against `TENANTS` env (comma-separated; includes `default` unless `TENANTS_ALLOW_DEFAULT=false`).
- Per-tenant billing console URLs for Stripe return redirects: `BILLING_FRONTEND_URL` (default tenant) and `TENANT_FRONTEND_URLS` on the backend.
- Users, service types, invoices, and subscriptions are scoped per tenant; same email can register separately per tenant.
- Background jobs iterate all configured tenants. Stripe webhooks resolve tenant from checkout session metadata.

### API key auth and tenant scope

When **`AUTHENTICATION_METHOD=api-key`** (or api-key is inferred from **`STATIC_API_KEY`**):

- **`STATIC_API_KEY_TENANT_ID`** (optional) — when set, API key requests are only accepted when **`X-Tenant`** matches this value.
- When **`STATIC_API_KEY_TENANT_ID`** is **unset**, a valid **`STATIC_API_KEY`** grants **admin access to every tenant** listed in **`TENANTS`**, selected per request via **`X-Tenant`**. This is **intentional and accepted** (single shared automation key); see **[AR-007](../../../docs/agenstra/en/security/accepted-risks.md#ar-007--billing-multi-tenant-api-key-scope-static_api_key_tenant_id-unset)**.
- Interactive auth (**oidc** / **saml** / **users**) always enforces the user’s **`tenant_id`** regardless of the above.

## Environment

- `TENANTS` (optional; comma-separated tenant ids, e.g. `one,two`) – allowed tenant ids for `X-Tenant` requests. Includes `default` unless `TENANTS_ALLOW_DEFAULT=false`. When unset or empty and default is allowed, only `default` is allowed.
- `TENANTS_ALLOW_DEFAULT` (optional; default allow) – set to `false` to exclude `default` from the allowlist. Missing, blank, or `default` **`X-Tenant`** values are then rejected.
- `TENANTS_ALLOW_GLOBAL_VIEWS` (optional; default `default`) – tenant ids allowed to use cross-tenant admin views (DATEV unified + File Explorer tenant tabs / consolidation).
- `STATIC_API_KEY_TENANT_ID` (optional) – when set, API key auth is only accepted for this tenant id (must match `X-Tenant`). When unset, one **`STATIC_API_KEY`** may access **all** configured tenants via **`X-Tenant`** (accepted risk **AR-007**).
- Public catalog (`/public/service-plan-offerings`) is unauthenticated; tenant is selected via `X-Tenant` (defaults to `default`). Restrict allowed tenants with `TENANTS`.
- `BILLING_FRONTEND_URL` (optional; default derived from `STRIPE_CHECKOUT_SUCCESS_URL` origin or `http://localhost:4202`) – billing console base URL for the `default` tenant; used for Stripe success/cancel redirects.
- `TENANT_FRONTEND_URLS` (optional; `tenantId=https://billing.example.com` pairs, comma-separated) – per-tenant billing console base URLs for Stripe return redirects.
- BILLING*ISSUER*\* (name, VAT ID, address, email, IBAN) and BILLING_TAX_RATE_STANDARD / BILLING_TAX_RATE_REDUCED
- BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS (default 14) — statutory withdrawal window after provisioning
- FILE*STORAGE_PROVIDER (`local` | `s3`), FILE_STORAGE_ROOT, FILE_STORAGE_LEGACY_MIGRATION_ENABLED, FILE_STORAGE_LAYOUT_MIGRATION_ENABLED, FILE_STORAGE_LAYOUT_DUAL_READ_ENABLED, FILE_STORAGE_S3*\* (shared file storage; deprecated BILLING_INVOICE_PDF_STORAGE_PATH / BILLING_DATEV_EXPORT_STORAGE_PATH as migration sources)
- `BILLING_FILE_SIGNING_SECRET` (required in production) – global HMAC secret for `billing_stored_files` signatures
- BILLING_DEFAULT_PAYMENT_PROCESSOR
- STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_CHECKOUT_SUCCESS_URL, STRIPE_CHECKOUT_CANCEL_URL (path portion used with tenant frontend base; legacy full URL still sets default-tenant origin)
- DB_HOST, DB_PORT, DB_USERNAME, DB_PASSWORD, DB_DATABASE
- HETZNER_API_TOKEN
- DIGITALOCEAN_API_TOKEN
- VULTR_API_KEY
- LINODE_API_TOKEN
- AWS_PROVISIONING_ACCESS_KEY_ID
- AWS_PROVISIONING_SECRET_ACCESS_KEY
- AZURE_PROVISIONING_TENANT_ID
- AZURE_PROVISIONING_CLIENT_ID
- AZURE_PROVISIONING_CLIENT_SECRET
- AZURE_PROVISIONING_SUBSCRIPTION_ID
- DATAFOREST_API_TOKEN
- DATAFOREST_PROJECT_ID
- OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL (optional; default 86400000 ms = daily)
- SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL (optional; default 86400000 ms = 24 hours; SSH update scheduler)
- DUNNING_SCHEDULER_INTERVAL (optional; default 3600000 ms = hourly), DUNNING_SCHEDULER_BATCH_SIZE (optional; default 100) – dunning coordinator
- Dunning and collection tenant settings (console **Administration → Settings → Dunning / Collection**): DUNNING_MODE, DUNNING_MIN_AMOUNT, DUNNING_INTEREST_RULE, DUNNING_INTEREST_FIXED_RATE_PERCENT, DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT, DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM, DUNNING_FLAT_FEE_BUSINESS, DUNNING_ORDER_BLOCK_THRESHOLD, DUNNING_SUSPENSION_THRESHOLD, COLLECTION_MODE, COLLECTION_HANDOVER_GRACE_DAYS, BILLING_DEFAULT_COLLECTION_PROVIDER, COLLECTION_AGENCY_NAME, COLLECTION_AGENCY_EMAIL (see `docs/decabill/en/deployment/environment-configuration.md#dunning`)
- BILLING_DEFAULT_DNS_PROVIDER (optional; default `cloudflare`) – DNS provider for new zones and customer domains (tenant setting)
- CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID (tenant settings, console **Settings → Providers → DNS**, no restart) – built-in Cloudflare DNS provider; the token needs Zone:DNS:Edit on managed zones and Zone:Zone:Edit on the account to create customer zones; the account id is only needed to create zones
- CLOUDFLARE_ZONE_ID, DNS_BASE_DOMAIN (legacy; optional, default base domain `spirde.com`) – used for service host names only while the tenant has no hostname zone; adopted once at startup as a platform hostname zone for tenants without DNS zones. DNS zones are managed under **Administration → Providers → DNS** (see `docs/decabill/en/features/dns-manager.md`)
- BILLING_PUBLIC_API_URL (optional; `https:` base URL including `/api`) – enables remote cloud-init delivery for providers with `supportsRemoteUserData` (all built-in providers): servers get a bootstrap stub that fetches the full script from `GET /public/scripts/payloads/:id`; BILLING_SCRIPT_REMOTE_DELIVERY (default `true`), BILLING_SCRIPT_PAYLOAD_TTL_MINUTES (default 60), SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL (default 300000 ms)
- `PORT` (optional; default `3200`) – HTTP REST, Socket.IO, and Engine.IO on one port
- `WEBSOCKET_NAMESPACE` (optional; default `socket/billing`) – Dashboard status Socket.IO namespace
- `PROJECTS_WEBSOCKET_NAMESPACE` (optional; default `socket/projects`) – Project board Socket.IO namespace
- **Migration:** `WEBSOCKET_PORT` removed; re-provision stacks so nginx proxies `/api/`, `/socket/`, and `/socket.io/` to `PORT`
- `STATUS_POLL_INTERVAL` (optional; default `15000`) – default dashboard status poll interval in **milliseconds**; optional `subscribeDashboardStatus` body field `pollIntervalMs` is clamped between 10s and 120s
- `WEBSOCKET_CORS_ORIGIN` (optional) – Socket.IO CORS `origin`; falls back to `CORS_ORIGIN`, then `*` (same pattern as agent controller / agent manager)

## Users Authentication

When AUTHENTICATION_METHOD=users, this service uses a local users table identical to the agent-controller schema.
The users table migration is compiled from `libs/domains/identity/backend/util-auth/src/lib/migrations/1765000000000_CreateUsersTable.ts` into the billing manager deploy artifact.

## Customer Profile

Use `GET /customer-profile` to retrieve the profile and `POST /customer-profile` to update it. Stripe customer IDs are stored on the profile when payments are initiated.

**Required for ordering (step 0):** Subscription creation (`POST /subscriptions`) requires a complete customer billing
profile. The backend returns 400 if the profile is missing or incomplete. Required fields: first name, last name, email,
address line, city, country. See `docs/billing-profile-required-for-order-spec.md` and `docs/sequence-subscription-order.mmd`.

Usage meters (catalog + plan/addon attachments) are documented in `docs/decabill/en/features/usage-meters.md`.
Catalog fields include `defaultUnitPriceNet` and `defaultIncludedUsage` (default 0). Attachments accept nullable
`unitPriceNet` and `includedUsage` overrides. Records are posted to `POST /admin/usage/record` (admin JWT or
`STATIC_API_KEY` only; customers cannot self-report). With meter attachments, provide `meterId`/`value`/`attachmentType`/`addonId`. Without attachments,
legacy `usagePayload` with `totalCost` or `usageCost` (or `units` and `unitPrice`) still applies.
Declared meters may set `collectionIntervalMs`; the `meter-collect` BullMQ job (every minute by default) pulls
samples via provider/addon `collectMeters` into usage history with `usageSource: collector`.

## Provider details

`GET /service-types/providers` returns all registered provisioning providers with id, display name, and optional config schema. This is used by the billing console to show a provider dropdown when creating service types and to render provider default config fields when creating/editing service plans. First-party Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure and dataforest register via contributor Nest modules (`HetznerContributorModule`, `DigitalOceanContributorModule`); additional metadata-only plugins load from `DYNAMIC_BILLING_PROVIDER_METADATA`; full runtime modules from `DYNAMIC_BILLING_PROVIDER_MODULES` (optional `nestModule`, `contributor/provider/{key}` path allowlist).

**Dynamic provider plugins:**

- `DYNAMIC_PAYMENT_PROCESSORS` - Comma-separated extra payment processor packages (critical; use with `DYNAMIC_PROVIDERS_FAIL_FAST=true` in production)
- `DYNAMIC_POSTAL_PROVIDERS` - Comma-separated extra postal provider packages for letters (optional; Pingen is built in, see `docs/decabill/en/features/postal-delivery.md`)
- `DYNAMIC_COLLECTION_PROVIDERS` - Comma-separated extra collection agency provider packages (optional; the `manual` provider is built in, see `docs/decabill/en/features/dunning.md`)
- `DYNAMIC_DNS_PROVIDERS` - Comma-separated extra DNS provider packages implementing `DnsProvider` (optional; Cloudflare is built in, see `docs/decabill/en/features/dynamic-provider-plugins.md#dns-providers`)
- `DYNAMIC_BILLING_PROVIDER_METADATA` - Comma-separated packages exporting `providerMetadata` for the billing UI registry
- `DYNAMIC_BILLING_PROVIDER_MODULES` - Comma-separated runtime provider modules (`collectMeters`, optional `provision` / lifecycle / catalog hooks, optional `jobs` / `migrations` / `nestModule`)
- `DYNAMIC_ADDON_MODULES` - Addon lifecycle modules (`provision` / `teardown` / optional `collectMeters` / optional `serviceTabs` / optional `jobs` / optional `migrations` / optional `nestModule`)
- `DYNAMIC_INTEGRATED_STACK_MODULES` - Integrated stack modules (`buildUserData` / `buildUpdateCommand` / `serviceTabs` / `jobs` / `migrations` / optional `nestModule`)
- `DYNAMIC_SCRIPT_MODULES` - script code modules keyed by template `key` (`serviceTabs` / `jobs` / `migrations` / optional `nestModule`)
- Provider plugins of every kind (DNS, payment, postal, collection, provisioning modules) may declare optional `settings` (`ProviderSettingDefinition`: `key`, `type`, `scope` default `tenant`, `title` / `description` fallback labels); they appear under console **Settings → Providers** in their kind's category, grouped per provider. Static catalog keys win; reserved keys (`ENCRYPTION_KEY`, `DB_*`, `DATABASE_*`, `DYNAMIC_*`, `TENANTS*`, `KEYCLOAK_*`, `JWT_*`, `CORS_*`, `AUTH_*`, `VALKEY_*`, `REDIS_*`, `OPENSEARCH_*`, …) are refused
- `BILLING_METER_COLLECT_ENABLED` - When `false`, disables the meter-collect coordinator (default `true`)
- `BILLING_METER_COLLECT_INTERVAL` - Coordinator interval ms (default `60000`)
- `BILLING_CONTRIBUTOR_COLLECT_ENABLED` - When `false`, disables the contributor-collect coordinator (default `true`)
- `BILLING_CONTRIBUTOR_COLLECT_INTERVAL` - Contributor-collect coordinator tick ms (default `30000`)
- `BILLING_CONTAINER_MANAGER_COLLECT_INTERVAL` - Containers `collect-stats` job interval ms (default `60000`, clamped 15s–24h)
- `BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY` - Max concurrent SSH collects per tenant (default `3`)
- `DYNAMIC_PROVIDERS_FAIL_FAST` - When `true`, abort startup if critical dynamic providers fail to load
- `DYNAMIC_PROVIDER_PLUGIN_PATH` - Plugin root for post-build loading (compose default: `/var/lib/forepath/provider-plugins`)
- `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Startup `npm install` targets into the plugin path

Plugins can be baked into the billing backend deploy graph or mounted after image build. See `@forepath/shared/backend/util-dynamic-provider-registry` README and `apps/decabill/backend-billing-manager/docker-compose.yaml` (`./provider-plugins` volume).

**Config schema shape:** The optional `configSchema` is a JSON-schema-like object with a `properties` map. Each property may include:

- `type`: `'string'` or `'number'`
- `description`: optional label/help text
- `enum`: optional array of allowed values (e.g. `['fsn1', 'nbg1']`). When present, the billing console renders a select instead of a text/number input.
- `scope`: optional `server` or `product`. Server fields (`serverType`, geography, `firewallId`) appear under **Provider default config**; product fields appear under **Product defaults** when required by selected customer options.
- Product fields apply to the integrated stacks that declare them (`productConfigFields` on `IntegratedStackModule`); `productServices` is no longer read. The `service` enum is served live from the registered stacks.

**Base price from field:** The schema may include a top-level `basePriceFromField` (e.g. `'serverType'`). When set, the billing console fetches options from `GET /service-types/providers/:providerId/server-types` for that field and uses the selected option’s `priceMonthly` as the plan base price when the user selects a server type.

**Server types endpoint:** `GET /service-types/providers/:providerId/server-types` returns server types with specs and pricing for the given provider (e.g. `hetzner`, `aws`); `region` selects the region for providers whose types and prices depend on it (Vultr, Akamai (Linode), AWS, Azure, dataforest). Used by the billing console to show a server type dropdown (name, cores, memory, disk, price) and to auto-set the plan base price when `configSchema.basePriceFromField` is `'serverType'`.

**Locations endpoint:** `GET /service-types/providers/:providerId/locations` returns geography options (`id`, `name`, optional `city`/`country`) for the built-in providers. The billing console uses this to show human-readable labels for `location`/`region` schema enums while keeping technical slugs as stored values. Labels are resolved from the provider API (`/v1/locations`, `/v2/regions`) with static per-provider fallbacks when the API is unavailable; unknown slugs display as-is. Responses are cached in Valkey (default TTL 24h, override with `PROVIDER_LOCATIONS_CACHE_TTL_SECONDS`; disable with `VALKEY_CACHE_ENABLED=false`).

**Customer location selection:** On each service plan, `allowCustomerLocationSelection` (default `false`) controls whether `POST /subscriptions` accepts `region` or `location` in `requestedConfig` to override `providerConfigDefaults`. The admin UI only shows this option when the service type’s merged schema defines `region` or `location` as a string with a non-empty `enum` (same rule as `providerConfigSchemaSupportsLocationSelection` in code). Setting the flag to `true` for other schemas returns 400. When the flag is `false`, geography keys are removed from `requestedConfig` before merging so clients cannot override the plan default. For Hetzner vs DigitalOcean, `region` and `location` are treated as aliases for provisioning geography; after merge, both keys are mirrored to the resolved value for availability and provisioning.

**Customer server type selection:** On each service plan, `allowCustomerServerTypeSelection` (default `false`) and `allowedServerTypes` control whether customers may choose among server types at checkout when the effective provider schema has `basePriceFromField: 'serverType'`. When the flag is `true`, admins multi-select allowed types (empty = every server type of the provider, checked against its catalog); `providerConfigDefaults.serverType` defaults to the first selection. Customers pass `serverType` in `requestedConfig` only when the flag is true and the value is allowed; without the flag `serverType` is stripped before merge. Resolved infrastructure price is snapshotted as `configSnapshot.billingBasePrice` on subscription items. Public offerings expose `totalPriceFrom` (minimum total across allowed types) for marketing “from €X” copy. See `docs/customer-server-type-selection.md`.

**OS images endpoint:** `GET /service-types/providers/:providerId/os-images` returns the operating system images a provider offers (`id` = provider-neutral canonical id such as `ubuntu-26.04`, `providerImage`, `distribution`, `version`, `label`, `architectures`, optional `regions`). Providers declare support with `supportsOsImageSelection` and the optional `getOsImages` module hook (all built-in providers); others return `[]` and provision their own default image. Deprecated images are filtered out. Catalogs are cached in Valkey (default TTL 24h, override with `PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS`); provider API failures fall back to a static Ubuntu 22.04 / 24.04 / 26.04 catalog cached for 5 minutes.

**Customer OS image selection:** On each service plan, `allowCustomerOsImageSelection` (default `false`) and `allowedOsImages` (canonical ids; empty = every catalog image) control whether customers may choose the operating system at checkout (`requestedConfig.osImage`). `providerConfigDefaults.osImage` / `osImageByProvider` preselect the image (default `ubuntu-26.04`). Scripts, addons and integrated stacks declare `compatibleOsImages` (exact ids, globs such as `ubuntu-*` or version comparisons such as `ubuntu>=24.04`; empty = every image); built-in provisioning requires `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9`. The server resolves the image from catalog ∩ allow-list ∩ every compatibility list, stores `osImage` and `osImageProviderRef` in the item `configSnapshot` and passes both to `provision()`. The image cannot be changed later; config-change addon eligibility respects it. See `docs/customer-os-image-selection.md`.

## Provisioning Config

Subscription creation (`POST /subscriptions`) first checks that the customer billing profile is complete (see Customer
Profile above); otherwise the request is rejected with 400. It then accepts provider-specific configuration that is
validated against the service type schema.
For provisioning, the following provider-specific config keys are used:

- `hetzner`:
  - `location` or `region` (string; registered default schema uses `location` with enum; values are aliases server-side)
  - `serverType` (string, required; options and price from GET .../server-types; selection can auto-set plan base price)
  - `firewallId` (number, optional)
- `digital-ocean`:
  - `region` (string, required by default schema; enum pre-populated in UI)
  - `serverType` (string, required; options and price from GET .../server-types; selection can auto-set plan base price)
- `vultr`, `linode`, `aws`, `azure`:
  - `region` and `serverType` (string, required)
  - `aws` and `azure`: `diskSizeGb` (number, default 32, part of the price)
  - `aws`: `subnetId`, `securityGroupId` (string, optional); `azure`: `networkSecurityGroupId` (resource ID, optional). Without a group, one that allows all inbound traffic is created per server.

A provider is only usable with a complete credential set (customer cloud account, service type `providerDefaults` or tenant settings/env; sets are never mixed). Plans with `autoRecalculatePriceDaily` store a price per provider, region and server type (`billing_service_plan_price_variants`) in the nightly run; `GET /service-plan-prices/{planId}` returns them, `GET /service-plan-prices/changes` is a dry run of the next one.

Optional instance configuration (requestedConfig) can include authentication (users, api-key, oidc, saml), SMTP, and optional provisioning tokens so the instance can provision additional servers itself:

- hetznerApiToken (string, optional) – Hetzner API token for nested provisioning from the instance
- digitaloceanApiToken (string, optional) – DigitalOcean API token for nested provisioning from the instance

The cloud-init user data installs Docker and deploys a docker-compose stack containing:

- postgres
- backend-agent-controller
- frontend-agent-console

Nginx proxies traffic to the backend/frontend containers and serves ACME HTTP-01 challenges from
`/.well-known/acme-challenge/`.

TLS is provisioned with Let's Encrypt using Certbot (pip/venv installation under `/opt/certbot`) from cloud-init:

- initial bootstrap certificate is generated with OpenSSL so NGINX can start immediately
- certs are requested via `certbot certonly --webroot` for the instance FQDN (`<hostname>.<hostname zone>`; legacy `hostname.DNS_BASE_DOMAIN`)
- on success, the NGINX config is switched to `/etc/letsencrypt/live/<fqdn>/fullchain.pem` and `privkey.pem`
- automatic renewal is configured in `/etc/crontab` and reloads the NGINX container via deploy-hook

To register a real ACME account email, set `LETS_ENCRYPT_EMAIL` in the billing-manager environment.
Cloud-init also waits for the DNS A record (`proxied: false`) to resolve to the provisioned host before requesting
the certificate.

## Server info

`GET /subscriptions/{subscriptionId}/items/{itemId}/server-info` returns live server info for a provisioned subscription
item (status, public/private IP, hostname, FQDN).

## Subscription item update scheduler

A scheduler runs at a configurable interval (`SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL`, default 24 hours), connects to each
provisioned subscription host via SSH (using the key stored on the subscription item), and runs
`docker compose up -d --pull=always` in the app directory (`/opt/agent-controller` or `/opt/agent-manager`). This pulls
the latest images and recreates containers so updates are applied. Failures are logged on the host to
`/var/log/agent-controller-update.log` or `/var/log/agent-manager-update.log`. See
`docs/sequence-subscription-item-update.mmd` for the flow.

## Diagrams

- docs/overview.mmd
- docs/sequence-subscription-order.mmd (order flow: step 0 = profile completeness, then availability and provisioning)
- docs/billing-profile-required-for-order-spec.md (spec for profile-required-for-order behavior)
- docs/sequence-invoicing.mmd
- docs/sequence-open-positions-billing-day.mmd (open positions, user billing day, billing-day invoice scheduler)
- docs/sequence-backorder-retry.mmd
- docs/sequence-subscription-item-update.mmd (update scheduler: SSH + docker compose pull)
- docs/provisioning-architecture.mmd
- docs/subscription-lifecycle.mmd
- docs/auth-flow.mmd
- docs/sequence-invoice-payment.mmd (Stripe checkout + webhook)
- docs/manual-invoice-administration.mmd (admin manual invoice draft → issue flow)
- docs/project-board-realtime.mmd (project board WebSocket setProject and room broadcasts)
- docs/project-bill-time.mmd (admin bill-time → issued invoice)
- docs/config-validation-flow.mmd
- docs/customer-location-selection.md (plan flag, customer override rules, backorder retry)

## License

This library is licensed under the **GNU Affero General Public License 3.0 (AGPL-3.0)** with an additional permission: you may combine it with our other parts, and extensions that only use the host API may have their own license. See [LICENSE](./LICENSE).
