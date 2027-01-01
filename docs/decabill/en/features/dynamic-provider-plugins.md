<!-- nav: Dynamic Provider Plugins -->

# Dynamic Provider Plugins

Extend the billing manager with extra payment processors, postal, collection and DNS providers, provisioning providers and billing UI provider metadata at runtime without forking the application image.

## Overview

Decabill uses the shared `@forepath/shared/backend/util-dynamic-provider-registry` loader. Provider packages can be **baked into** the billing manager deploy graph or **mounted post-build** into `DYNAMIC_PROVIDER_PLUGIN_PATH`.

This page covers **Decabill billing manager** registries only.

## Registries

| Env var                             | Criticality | Registers                                                                                                                                                                                                                                                                                  |
| ----------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DYNAMIC_PAYMENT_PROCESSORS`        | critical    | Payment processor implementations                                                                                                                                                                                                                                                          |
| `DYNAMIC_BILLING_PROVIDER_METADATA` | optional    | Admin UI provider metadata (`providerMetadata` export)                                                                                                                                                                                                                                     |
| `DYNAMIC_BILLING_PROVIDER_MODULES`  | optional    | Runtime provider modules (`collectMeters`, optional `provision` / lifecycle / catalog hooks, `jobs`, `migrations`, optional `nestModule`) — distinct from metadata-only plugins                                                                                                            |
| `DYNAMIC_ADDON_MODULES`             | optional    | Addon lifecycle modules (`provision` / `teardown` / optional `collectMeters`, `configFields`, `meters`, `serviceTabs`, `childAddons`, `jobs`, `migrations`, `nestModule`)                                                                                                                  |
| `DYNAMIC_INTEGRATED_STACK_MODULES`  | optional    | Integrated stack modules (`buildUserData` / `buildUpdateCommand` / `serviceTabs` / `childAddons` / `jobs` / `migrations` / optional `nestModule`)                                                                                                                                          |
| `DYNAMIC_SCRIPT_MODULES`            | optional    | Script code modules keyed by template `key` (`serviceTabs`, `childAddons`, `jobs`, `migrations`, optional `nestModule`)                                                                                                                                                                    |
| `DYNAMIC_POSTAL_PROVIDERS`          | optional    | Postal providers (`PostalProvider`: `sendLetter`, webhook signature and event mapping) next to the built-in Pingen; selected per tenant with `BILLING_DEFAULT_POSTAL_PROVIDER`, see [Postal delivery](./postal-delivery.md#custom-providers)                                               |
| `DYNAMIC_COLLECTION_PROVIDERS`      | optional    | Collection agency providers (`CollectionProvider`: `submitCase`, optional withdraw / direct payment, webhook signature and event mapping) next to the built-in `manual`; selected per tenant with `BILLING_DEFAULT_COLLECTION_PROVIDER`, see [Collection Providers](#collection-providers) |
| `DYNAMIC_DNS_PROVIDERS`             | optional    | DNS providers (`DnsProvider`: zones and records) next to the built-in Cloudflare; selected per tenant with `BILLING_DEFAULT_DNS_PROVIDER`, see [DNS Providers](#dns-providers)                                                                                                             |

Provider metadata capability flags (all **fail closed** when omitted, treated as `false`):

| Flag                          | When to set `true`                                                           |
| ----------------------------- | ---------------------------------------------------------------------------- |
| `supportsAddons`              | Provider has addon hook points (module or cloud-init)                        |
| `supportsServerTypeUpgrade`   | In-place resize to a more expensive server type works                        |
| `supportsServerTypeDowngrade` | In-place resize to a cheaper server type works                               |
| `supportsOsImageSelection`    | The module implements `getOsImages` and `provision` honours the chosen image |

Optional metadata for interchangeable providers on one service type:

| Field                | Meaning                                                                                                                       |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `compatibilityGroup` | Shared group id (e.g. `host-cloud-init` for the built-in providers). Omitted/empty ⇒ provider is only compatible with itself. |

See [Customer provider selection](./customer-provider-selection.md), [Addons](./addons.md) and [Subscription Config Change](./subscription-config-change.md). Operators shipping dynamic providers must set the resize flags explicitly; the built-in providers already register them.

### OS images

Provider modules may implement the optional hook `getOsImages(providerDefaults)` returning `OsImageDto[]` (`id` = canonical `<distribution>-<version>` such as `ubuntu-26.04`, `providerImage` = the provider's own image reference, `distribution`, `version`, `label`, `architectures`, optional `regions` and `deprecated`). OS selection is only enabled when the metadata also sets `supportsOsImageSelection: true`; otherwise the catalog endpoint returns `[]`, plans offer no OS selection for the provider and `provision` gets no image keys (the provider uses its own default image). Server types should report `architecture` (`x86` or `arm`) so only matching images are offered.

With OS selection enabled, `provision` receives `osImage` (canonical id) and `osImageProviderRef` (the catalog's `providerImage`) in its config; items without a resolved image get `ubuntu-26.04`. Map unknown references defensively and never forward free-form strings to the provider API.

Integrated stack modules (`DYNAMIC_INTEGRATED_STACK_MODULES`) may declare `compatibleOsImages` (exact ids, globs such as `ubuntu-*` or version comparisons such as `ubuntu>=24.04`; omitted or empty = every image). The list is read-only for admins (the stack's integrated script in `GET /scripts`) and narrows the images offered with the stack. See [Customer operating system selection](./customer-os-image-selection.md).

Addon modules may declare `configFields` (Script-style env metadata). Decabill persists that list onto the catalog addon’s `configSchema` at create/update; admins set encrypted defaults only. At order time, customer `addonConfigs` merge with defaults and random fills into `configSnapshot` for `provision` / `teardown`.

### Child addons

Addon modules (`BillingAddonModule`), script modules (`ScriptModule`) and integrated stack modules (`IntegratedStackModule`) may declare `childAddons?: DeclaredChildAddon[]` with `{ addonKey: string; mandatory?: boolean }`. Keys are catalog addon keys of the tenant and are resolved at runtime; keys without an active catalog addon are skipped with a warning, duplicate keys are merged (mandatory wins).

| Module                                              | Effect of a declaration                                                                          |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Addon module (`DYNAMIC_ADDON_MODULES`)              | Added to the children stored on the catalog addon; shown locked, admins can add further children |
| Script module (`DYNAMIC_SCRIPT_MODULES`)            | Added to the children stored on the script with the same `key`; shown locked                     |
| External stack (`DYNAMIC_INTEGRATED_STACK_MODULES`) | Replaces the children of its integrated script; read-only (`childAddonsEditable: false`)         |

First-party integrated stacks declare no children; admins configure them on the stack's integrated script. See [Addons: Child addons](./addons.md#child-addons).

### Declared meters and collection

- Metadata packages (`DYNAMIC_BILLING_PROVIDER_METADATA`) and addon modules may declare `meters` (including optional `collectionIntervalMs`) for catalog sync.
- Runtime **provider modules** (`DYNAMIC_BILLING_PROVIDER_MODULES`, plus the contributor modules of the built-in providers) implement `collectMeters(ctx)` and may also declare `meters` (runtime overrides metadata for the same key when resolving intervals). Modules with `provision` are routed through `ProvisioningDispatchService`.
- Addon modules may implement optional `collectMeters` for meters with `collectionIntervalMs`.
- See [Usage meters](./usage-meters.md) for the meter-collect BullMQ job.

### Contributor jobs and plugin migrations

Addon, integrated-stack, script, and **provider** **code** modules may declare:

- `jobs?: ContributorJobDefinition[]` — periodic worker work (`key` slug, `intervalMs` 15s–24h, optional `isEnabled`, `run({ tenantId, now, source, sourceKey })`). Duplicate `(source, sourceKey, key)` and reserved keys (`coordinator`, `unit`) are rejected at register time.
- `migrations?: Array<new () => MigrationInterface>` — extra SQL applied **after** host TypeORM migrations on `QUEUE_ROLE=api|all`. Recorded in TypeORM’s `migrations` table as `plugin__{source}__{sourceKey}__{ClassName}`. Fail closed on error; SQL is never logged.

Plugin **entity classes** are not injected into TypeORM `forRoot` (frozen before Nest `onModuleInit`). Plugins persist with SQL they migrate, or reuse first-party tables. Same trust boundary as `DYNAMIC_ADDON_MODULES` (operator-deployed packages).

### Contributor Nest modules (`nestModule`)

Addon, integrated-stack, script, and **provider** **code** packages may also export a Nest `@Module` class as **`nestModule`**, plus **`contributorKey`** (or an env alias such as `acme-ops=@pkg`). The API and worker load those classes **before** `NestFactory.create` (`AppModule.register` / `BillingModule.withContributors`) so controllers and `@WebSocketGateway()` providers register like first-party code.

First-party **provisioning providers** (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) and **integrated stacks** (Agenstra Controller, Agenstra Manager, Decabill Billing) are contributor Nest modules. Providers register metadata and runtime hooks at `onModuleInit`; stacks register `IntegratedStackModule` with **`buildUserData`**. `ProvisioningDispatchService` and `ScriptDispatchService` resolve registered modules by id/key at runtime; missing hooks fail closed. Operator `DYNAMIC_BILLING_PROVIDER_MODULES` / `DYNAMIC_INTEGRATED_STACK_MODULES` packages can ship full products the same way (`createProvider` with hooks, optional `nestModule`).

**Suspension hooks.** Provider modules may implement `suspendServer(serverId, credentials)`, which returns a JSON-serializable, secret-free `ProviderSuspensionState` (for servers `{ wasRunning, previousStatus }`), and `unsuspendServer(serverId, state, credentials)`, which restores it. Both are needed: providers without them get Decabill-only suspensions (customer actions blocked, nothing changes at the provider). `createPowerStateSuspensionHooks({ getServerInfo, stopServer, startServer })` from `@forepath/decabill/backend` builds the power-off / restore pair the modules of the built-in providers use. See [Service details](./service-details.md#suspension).

**Fail closed path allowlist** (normalized, no leading slash). Only these prefixes are accepted, with `{sourceKey}` matching the contributor key slug:

- `subscriptions/:subscriptionId/items/:itemId/{sourceKey}`
- `admin/billing/subscriptions/:subscriptionId/items/:itemId/{sourceKey}`
- `contributor/{source}/{sourceKey}` where `{source}` is `addon`, `integrated`, `script`, or `provider`
- `admin/billing/contributor/{source}/{sourceKey}`

Duplicate `(source, sourceKey)` or duplicate controller paths are rejected at register time. Plugin routes are **not** auto-merged into first-party `openapi.yaml`. They appear in the [MCP server](./mcp-server.md) automatically; export an OpenAPI document as **`openapi`** next to `nestModule` to give them names, descriptions and parameters there. `x-mcp-access: read` or `delete` on an operation overrides the access type derived from the method (`GET` reads, `DELETE` deletes, everything else writes). Global `TenantUserGuard` still applies; plugin controllers must declare `@RequireScopes` and say who may call each route: `@UsersRoles` for administrators, `@SignedIn` for every signed-in user, `@RequireInteractiveSession` for browser sessions only, or `@Public({ reason, protectedBy })`. Packages without this marking keep working (every signed-in user may call the route, as before), and the log names their routes at the start.

Angular UI cannot load unknown bundles at runtime (no Module Federation). Contributor tabs, pages (`pages`), extra routes, NgRx, and nav entries are **compile-time** (`FIRST_PARTY_CONTRIBUTOR_UI_MODULES` in the billing console). There is no `DYNAMIC_FRONTEND_*`.

See [Service details](./service-details.md) and [Containers](./container-manager.md).

Dispatcher (not one BullMQ job name per plugin):

| Variable                               | Purpose                                                                         |
| -------------------------------------- | ------------------------------------------------------------------------------- |
| `BILLING_CONTRIBUTOR_COLLECT_ENABLED`  | Default `true`; set `false` to disable the coordinator                          |
| `BILLING_CONTRIBUTOR_COLLECT_INTERVAL` | Coordinator tick ms (default `30000`); each job still uses its own `intervalMs` |

See [Service details](./service-details.md) and [Containers](./container-manager.md).

Shared tuning:

| Variable                          | Purpose                                                       |
| --------------------------------- | ------------------------------------------------------------- |
| `DYNAMIC_PROVIDERS_FAIL_FAST`     | When `true`, critical registries abort startup on load errors |
| `DYNAMIC_PROVIDER_PLUGIN_PATH`    | Absolute plugin root inside the container                     |
| `DYNAMIC_PROVIDER_PLUGIN_INSTALL` | Comma-separated `npm install` targets at startup              |

**Production:** set `DYNAMIC_PROVIDERS_FAIL_FAST=true` when `DYNAMIC_PAYMENT_PROCESSORS` is non-empty.

## Resolution Order

For each `DYNAMIC_*` entry the loader:

1. **Baked-in** resolves the package from `/app/package.json` (image build graph)
2. **Plugin path** looks up the package by `package.json` name under `DYNAMIC_PROVIDER_PLUGIN_PATH`
3. **Fail** logs and skips, or aborts startup when critical and fail-fast is enabled

Baked-in wins when the same package exists in both places.

```mermaid
flowchart TD
    env[DYNAMIC_* entry] --> parse[parseProviderPackageSpec]
    parse --> resolve[resolveProviderLoadTarget]
    resolve --> baked{Baked into /app?}
    baked -->|yes| loadBaked[loadProviderModule]
    baked -->|no| plugin{Plugin path set?}
    plugin -->|yes| index[Index by package.json name]
    index --> loadPlugin[load from filesystem]
    plugin -->|no| fail[Skip or fail-fast]
    loadBaked --> register[registerDynamicProviders]
    loadPlugin --> register
```

## Config Format

```bash
# alias=@package/specifier
DYNAMIC_PAYMENT_PROCESSORS=acme=@forepath/decabill/backend/payment-acme

# PascalCase alias selects named class export
DYNAMIC_BILLING_PROVIDER_METADATA=AcmeMeta=@forepath/decabill/backend/billing-provider-acme

# bare specifier
DYNAMIC_PAYMENT_PROCESSORS=@forepath/decabill/backend/payment-acme

# file: entry relative to plugin path
DYNAMIC_PAYMENT_PROCESSORS=acme=file:payment-acme
```

Allowed package name prefixes: `@forepath/`, `@decabill/`. Do not combine `file:` with an `@forepath/` specifier on the same entry.

## Plugin Package Contract

External packages must export one of:

1. **`createProvider`** (preferred) - `(moduleRef: ModuleRef) => T | Promise<T>`
2. **Named PascalCase class** via entry alias or `package.json`:

```json
{
  "forepath": {
    "providerExport": "AcmePaymentProcessor"
  }
}
```

Contributor packages (addons / stacks / script) may additionally export **`nestModule`** (a Nest `@Module` class) and **`contributorKey`**. `createProvider` is not required when the package only ships HTTP.

For billing UI metadata packages, export **`providerMetadata`** array compatible with the provider registry service.

Declare Nest and host dependencies as **peerDependencies** resolved from `/app/node_modules`.

## Payment Processors

Processors implement the `PaymentProcessor` interface:

- Register with `PaymentProcessorFactory` at module bootstrap
- Handle checkout session creation and webhook processing for their provider
- Expose a unique `type` string matching `BILLING_DEFAULT_PAYMENT_PROCESSOR`
- Implement `supportsAutoPayment()` (`false` unless off-session charging is supported)
- When auto-payment is supported, implement `createSetupSession` and `chargeOffSession`

Built-in: `stripe` via `StripePaymentProcessor`. See [Payment Processing](./payment-processing.md) and [Auto-Billing](./auto-billing.md).

## Postal Providers

Postal providers implement the `PostalProvider` interface (exported from `@forepath/decabill/backend`) and are registered with `PostalProviderFactory` at module bootstrap (`DYNAMIC_POSTAL_PROVIDERS`, optional: a load error never blocks startup):

- Expose a unique `getType()` (lower case, `[a-z0-9_-]`, also the webhook path segment) matching `BILLING_DEFAULT_POSTAL_PROVIDER`, and a `getDisplayName()`
- `isConfigured()` and every other call read their settings per call inside the tenant context, so each tenant can use its own provider account
- `sendLetter()` receives the print-ready PDF (cover page included) and returns the provider letter id; throw `PostalProviderError` with `retryable` to tell transient failures (retried by the spooler) from rejections
- Webhooks arrive at `POST /api/webhooks/postal/{type}`: `extractWebhookLetterId()` resolves the letter (and its tenant) from the unverified body, `verifyWebhookSignature()` checks the signature with that tenant's key, `parseWebhookEvent()` maps the verified body onto the letter lifecycle

Built-in: `pingen` via `PingenPostalProvider`. See [Postal delivery](./postal-delivery.md).

## Collection Providers

Collection providers (agencies with an API) implement the `CollectionProvider` interface (exported from `@forepath/decabill/backend`) and are registered with `CollectionProviderFactory` at module bootstrap (`DYNAMIC_COLLECTION_PROVIDERS`, optional: a load error never blocks startup):

- Expose a unique `getType()` (lower case, `[a-z0-9_-]`, also the webhook path segment) matching `BILLING_DEFAULT_COLLECTION_PROVIDER`, and a `getDisplayName()`
- `isConfigured()` and every other call read their settings per call inside the tenant context, so each tenant can use its own agency account
- `submitCase()` receives the case data, the case file (PDF and JSON export with their storage keys) and a per-case `idempotencyKey` (retries must not create a second case), and returns the provider's case id (`externalId`) and optionally the agency name; throw `CollectionProviderError` with `retryable` to tell transient failures from rejections (the case is marked `failed` with the reason and can be retried)
- Optional: `withdrawCase()` (used when an admin closes the case as `withdrawn`) and `reportDirectPayment()` (the debtor paid the creditor directly)
- Webhooks arrive at `POST /api/webhooks/collection/{type}` (public, raw body up to 256 KB): `extractWebhookCaseId()` resolves the case (and its tenant) from the unverified body, `verifyWebhookSignature()` checks the signature from the header named by `getWebhookSignatureHeader()` (default `x-signature`) with that tenant's secret, `parseWebhookEvents()` maps the verified body onto case events (`payout` with `amount` and `commission`, `status`, `closed` with `outcome`), each with a unique `eventId` for idempotency. Unknown cases are acknowledged without effect; a wrong signature is answered with 401

Built-in: `manual` via `ManualCollectionProvider` (case file for any agency, optionally emailed to `COLLECTION_AGENCY_EMAIL`; payouts and outcomes are recorded by admins). See [Dunning and collection](./dunning.md#collection-handover).

## DNS Providers

DNS providers implement the `DnsProvider` interface (exported from `@forepath/decabill/backend`) and are registered with `DnsProviderFactory` at module bootstrap (`DYNAMIC_DNS_PROVIDERS`, optional: a load error never blocks startup):

- `getType()` (unique, `[a-z0-9-]`, up to 63 characters, matching `BILLING_DEFAULT_DNS_PROVIDER` and the zones' `providerType`; a later registration of the same type replaces the earlier one) and `getDisplayName()`
- `getCapabilities()`: supported `recordTypes`, `zoneCreation` (can create and delete zones, needed for customer domains) and `proxied` (proxied `A` / `AAAA` / `CNAME`)
- `isConfigured()` and every other call read their settings per call inside the tenant context, so each tenant can use its own provider account
- `isValidZoneRef(ref)`: syntax check of a zone reference, run before any provider call
- Zones: `getZone(ref)`, optional `findZoneByName(name)`, `createZone(name)` and `deleteZone(ref)`; zones report `ref`, `name`, `status` (`pending` | `active` | `error`) and `nameservers`
- Records: `listRecords(ref, filter?)`, `getRecord(ref, id)`, `createRecord(ref, input)`, `updateRecord(ref, id, input)`, `deleteRecord(ref, id)`; names are absolute, lower case and without trailing dot, TTL `1` means automatic
- Throw `DnsProviderError` with `retryable` (and the provider's HTTP `status` when known); messages must not contain credentials
- Optional `accounts` (`DnsProviderAccounts`): customers may connect their own accounts ([own DNS accounts](./dns-manager.md#own-dns-accounts)). `fields` lists the credential fields; `bind(credentials)` returns the provider bound to one account with `verifyCredentials()` (never throws), `listZones()`, `findZoneByName()` and `createZone()`. It must use exactly these credentials, never the operator's, and treat zones outside the account as not found

Decabill validates and confines names to the zone or subdomain before calling the provider, but a provider must still never act outside the given zone reference. Built-in: `cloudflare` via `CloudflareDnsProvider`. See [DNS](./dns-manager.md).

## Provider settings

Every provider kind may declare console settings in an optional `settings` array: DNS providers, payment processors, postal providers, collection providers and provisioning provider modules (`DYNAMIC_BILLING_PROVIDER_MODULES`). They appear under **Administration → Settings → Providers** in the category of the provider kind (Provisioning, DNS, Payment, Postal, Collection), grouped under the provider's display name. Add-on modules (`DYNAMIC_ADDON_MODULES`) declare `settings` the same way; each module gets its own tab under **Administration → Settings → Add-ons → <displayName>** (category `addons_<module key>`).

| Field                                                                                           | Meaning                                                                                                  |
| ----------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `key`                                                                                           | Upper-case setting key (`[A-Z][A-Z0-9_]`, 3 to 64 characters), read from the environment or the override |
| `type`                                                                                          | Setting type (`string`, `secret`, `boolean`, `integer`, `number`, `enum`, `url`, …)                      |
| `scope`                                                                                         | `tenant` (default) or `global`                                                                           |
| `title`, `description`                                                                          | Fallback labels shown in the console                                                                     |
| `options`, `min`, `max`, `defaultValue`, `maxLength`, `pattern`, `httpsOnly`, `restartRequired` | Validation and behavior as for built-in settings                                                         |

Keys of the built-in catalog win (the plugin entry is ignored). Invalid or reserved keys are refused with a warning, for example `ENCRYPTION_KEY`, `PORT`, `NODE_ENV` and the prefixes `DB_`, `DATABASE_`, `TYPEORM_`, `DYNAMIC_`, `TENANTS`, `KEYCLOAK_`, `JWT_`, `CORS_`, `AUTH_`, `SESSION_`, `VALKEY_`, `REDIS_`, `OPENSEARCH_`, `FILE_STORAGE_`, `S3_`, `RATE_LIMIT`, `THROTTLE`. Duplicate keys of different providers keep the first. Read the values per call inside the tenant context so tenant overrides apply.

## Service metrics

Provisioning provider modules (`DYNAMIC_BILLING_PROVIDER_MODULES`) may implement `getServerMetrics(serverId, query, credentials?)` and addon modules (`DYNAMIC_ADDON_MODULES`) `getMetrics(ctx, query)`. Both return `MetricChart[]` in the common chart format; Decabill sanitises the result and shows it in the Monitoring section of the service's Details tab. Both hooks are optional. See [Service metrics](./service-metrics.md).

## Add-on module hooks

Besides `provision` / `teardown`, an add-on module (`BillingAddonModule`, `DYNAMIC_ADDON_MODULES`) can plug into the host through optional hooks, so its code stays in the module:

| Hook                     | Purpose                                                                                                                                                                                                                                                                                                         |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `serviceTabs`            | Service-detail tabs while the add-on is active                                                                                                                                                                                                                                                                  |
| `jobs`                   | Periodic worker jobs (contributor collect)                                                                                                                                                                                                                                                                      |
| `getMetrics`             | Standard metric charts for the Monitoring section                                                                                                                                                                                                                                                               |
| `settings`               | Console settings under **Administration → Settings → Add-ons → <displayName>**, one tab per module (same rules as provider settings)                                                                                                                                                                            |
| `onPlanSaved(ctx)`       | Called when a service plan is saved (e.g. to react to the plan's add-on lists); must not change the plan                                                                                                                                                                                                        |
| `getServiceSummary(ctx)` | Small JSON summary embedded in the item detail as `addonSummaries[moduleKey]`; cached values only, no remote calls                                                                                                                                                                                              |
| `requiredModules`        | Hard dependency on other modules on the same service (`[{ moduleKey }]`): added with the dependent, provisioned before it, never removed with it. See [Module dependencies and runtime guards](./addons.md#module-dependencies-and-runtime-guards)                                                              |
| `guards`                 | `canActivate(ctx)` / `canDeactivate(ctx)` returning `{ allowed: true }` or `{ allowed: false, code, message }`; run at order, config-change and execution time (5 s timeout, refusal = `ADDON_GUARD_REFUSED`). See [Module dependencies and runtime guards](./addons.md#module-dependencies-and-runtime-guards) |
| `readiness(ctx)`         | `ready`, `pending` or `failed` for one service; dependents wait for it in the background (`AddonRuntimeGuardService.whenReady`). See [Module dependencies and runtime guards](./addons.md#module-dependencies-and-runtime-guards)                                                                               |
| `navigationEntries`      | Own sidebar areas (`customer` or `admin`) with `id`, `area`, `label`, `icon`, `order` and optional `isVisible(ctx)`, resolved per user by `GET /contributor/navigation`. See [Navigation entries](./addons.md#navigation-entries)                                                                               |

Console modules (`ContributorUiModule`) bring the tab component, their NgRx store and the localized labels of their settings (`settingLabels`). For `navigationEntries` they register `pages` keyed by entry id (`{ area, routes, label?, title? }`), mounted under `/addons/<id>` (customer) or `/administration/extensions/<id>` (admin); see [Navigation entries](./addons.md#navigation-entries). The first-party Containers add-on is built this way (see [Containers](./container-manager.md)).

## Integrated stack modules

An integrated stack (`IntegratedStackModule`, first-party contributor or `DYNAMIC_INTEGRATED_STACK_MODULES`) is self-contained: the core never lists stacks, everything stack-specific is declared by the module. Decabill keeps an integrated script per stack in every tenant (see [Scripts: Integrated scripts](./scripts.md#integrated-scripts)); plans offer it as `integrated:<key>`.

| Field                         | Purpose                                                                                                                       |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `key`                         | Stack key (`^[a-z][a-z0-9-]{0,63}$`, not `custom` / `none`), stored as `service` in plans and items                           |
| `displayName`, `description`  | Defaults for the integrated script's name and description (admins may rename it)                                              |
| `legacyKeys`, `legacyDefault` | Former keys still found in old data; `legacyDefault` marks the stack legacy data without a `service` means (one stack only)   |
| `productConfigFields`         | Product config fields of the provider schema the stack reads (e.g. `authenticationMethod`, `oidc`, `smtp`); shown for it only |
| `authenticationMethods`       | Supported values of `authenticationMethod` (`users`, `api-key`, `oidc`, `saml`), offered in this order by the order form      |
| `capabilities`                | Service page features, e.g. `consoleLink` (the stack serves a console at the service hostname)                                |
| `prepareOrderConfig(config)`  | Normalizes the merged order config before it is stored (e.g. maps unsupported values); orders and backorders                  |
| `assertOrderConfig(config)`   | Order-time check with the provisioning rules; throw an `HttpException` (e.g. `BadRequestException`) to reject the order       |
| `buildUserData(ctx)`          | Cloud-init user data; stacks without it are listed but cannot be offered                                                      |
| `buildUpdateCommand()`        | Update command run on provisioned hosts (scheduled item update)                                                               |
| `serviceTabs`, `childAddons`  | Service-detail tabs and declared child addons                                                                                 |
| `compatibleOsImages`          | OS images the user data works on (read-only for admins)                                                                       |
| `jobs`, `migrations`          | Contributor jobs and plugin migrations                                                                                        |

The registry (`IntegratedStackRegistryService`), the key helpers and the first-party stack factories (`createAgenstraControllerStackModule` and the others) are exported from `@forepath/decabill/backend`. Orders, plans and dispatch only accept registered stacks: an unknown or no longer loaded stack is rejected with 400 at order time, cannot be saved on a plan and fails closed at provisioning.

## Customer cloud accounts

Provider metadata may opt into customer cloud accounts (customers run services in their own provider account):

- `supportsCustomerCloudAccounts: true` on the metadata (`ProviderDetailDto`) and a `verifyCredentials(credentials)` hook on the runtime module that checks the credentials without side effects and reports `{ valid, error }` (`credentials_rejected`, `credentials_read_only`, `credentials_missing`, `provider_unreachable`).
- The credential fields are the metadata's `envDefaultFields`; `accountScopedConfigKeys` lists config keys that refer to platform account resources (removed for customer cloud services).
- Hooks receive `ProvisioningCredentials` with `strict: true` for customer cloud services and must never fall back to their own env token then (`requireProviderApiToken` throws for strict credentials without a token). Catalog hooks receive a provider defaults map without env fallback (`resolveProviderEnvValue`).

See [Customer cloud accounts](./customer-cloud-accounts.md).

## Registrars

A provider with `kind: 'domain'` in its metadata is a registrar: it sells [domains](./domains.md) instead of servers. The runtime module then exports a `registrar` client instead of the server hooks. The client reports what a registrar and an ending can do (`capabilities`) and works on one domain per call. Paid calls must be identifiable afterwards: the host looks a domain up before it repeats a request whose answer was lost, and `transient`, `rejected` and `unclear` failures must be told apart. Registrars never set prices, invoices or subscription states.

## Billing Provider Metadata

`DYNAMIC_BILLING_PROVIDER_METADATA` adds entries to `GET /service-types/providers` for admin UI dropdowns and config schema rendering without implementing full provisioning in the same package.

Optional `providerMetadata.meters` (and the same field on `ProviderDetail`) declares required usage meters. On service-type create/update, Decabill ensures catalog rows by `key` and sideloads them onto `billing_service_type_meters` as non-removable (`source=provider`, `required=true`). Products that register via the same metadata surface declare meters the same way. See [Usage meters](./usage-meters.md).

Addon modules registered via `DYNAMIC_ADDON_MODULES` may declare `meters` the same way; they sync onto `billing_addon_meters` as `source=module`, `required=true`.

The built-in providers (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) always register; they are usable once complete credentials exist (see [Usable providers](./customer-provider-selection.md#usable-providers)). They set `supportsAddons`, `supportsServerTypeUpgrade`, and `supportsServerTypeDowngrade` to `true` (Vultr does not support downgrades).

Dynamic metadata packages that implement (or wrap) in-place `changeServerType` must export the matching upgrade/downgrade flags. If both stay unset, mid-life server-type change stays disabled in eligibility/preview/submit even when other provider APIs work.

## Baked-in Plugins

1. Add the provider package to the billing manager deploy graph
2. Set the relevant `DYNAMIC_*` variable
3. Rebuild the container image

## Post-build Plugins

1. Build the plugin to compiled JS with `package.json`
2. Mount into `./provider-plugins/` (compose maps to `/var/lib/forepath/provider-plugins`) and/or set `DYNAMIC_PROVIDER_PLUGIN_INSTALL`
3. Set `DYNAMIC_PROVIDER_PLUGIN_PATH=/var/lib/forepath/provider-plugins`
4. Set `DYNAMIC_*` to reference package name or `file:` directory
5. Restart the container

Startup runs `install-provider-plugins.js` before `main.js` when the plugin path is set. Install failures fail container start.

## Startup Error Policy

| Registry criticality | `DYNAMIC_PROVIDERS_FAIL_FAST` | On load error      |
| -------------------- | ----------------------------- | ------------------ |
| optional             | any                           | Log and skip entry |
| critical             | unset / `false`               | Log and skip entry |
| critical             | `true`                        | Abort startup      |

## Security

- Package `name` in indexed `package.json` files must use allowlisted prefixes (`@forepath/`, `@decabill/`)
- `file:` paths resolve under `DYNAMIC_PROVIDER_PLUGIN_PATH` only; traversal outside the root is rejected
- Private registry installs require operator-supplied `.npmrc` or token mounts
- Plugin HTTP runs with worker/API process privilege (same `DYNAMIC_*` trust boundary)
- Contributor controller paths are allowlisted; plugins cannot bind `/invoices` or `/admin/billing`
- Global `TenantUserGuard` still applies; plugin controllers must use `@RequireScopes` and say who may call each route

## Docker Compose Example

```yaml
environment:
  DYNAMIC_PROVIDER_PLUGIN_PATH: /var/lib/forepath/provider-plugins
  DYNAMIC_PROVIDER_PLUGIN_INSTALL: ${DYNAMIC_PROVIDER_PLUGIN_INSTALL:-}
  DYNAMIC_PROVIDERS_FAIL_FAST: 'true'
volumes:
  - ./provider-plugins:/var/lib/forepath/provider-plugins
```

See [Docker Deployment](../deployment/docker-deployment.md).

## Related documentation

- **[Payment Processing](./payment-processing.md)** Stripe built-in processor
- **[Postal delivery](./postal-delivery.md)** and **[Dunning and collection](./dunning.md)** Postal and collection providers
- **[DNS](./dns-manager.md)** DNS zones and the built-in Cloudflare provider
- **[Service Types and Plans](./service-types-and-plans.md)** Provider registry consumption
- **[Environment Configuration](../deployment/environment-configuration.md)** `DYNAMIC_*` reference
- **[Backend Billing Manager](../applications/backend-billing-manager.md)** Compose and env

---

_Implementation: `@forepath/shared/backend/util-dynamic-provider-registry`._
