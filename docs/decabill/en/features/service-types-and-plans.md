<!-- nav: Service Types and Plans -->

# Service Types and Plans

Admin-managed catalog of provisioning providers, service types, and priced service plans exposed to customers and public marketing endpoints.

## Overview

Service types define which provisioning provider (if any) backs a product. Service plans attach pricing, billing intervals, margins, and provider default configuration. The billing console admin UI and public catalog consume the same backend registry.

## Service Types

A service type links a product name to one or more interchangeable provider ids (for example `hetzner`, `digital-ocean`) that share a registry `compatibilityGroup`, or to **None** (no cloud provider) for non-infrastructure types. See [Customer provider selection](./customer-provider-selection.md).

### Admin Endpoints

| Method | Path                  | Purpose                     |
| ------ | --------------------- | --------------------------- |
| GET    | `/service-types`      | List service types          |
| POST   | `/service-types`      | Create service type (admin) |
| GET    | `/service-types/{id}` | Get service type            |
| POST   | `/service-types/{id}` | Update service type (admin) |
| DELETE | `/service-types/{id}` | Delete service type (admin) |

### Provider Registry

`GET /service-types/providers` returns registered provisioning providers with:

- Provider id and display name
- Optional `compatibilityGroup` for interchangeable multi-provider service types
- Optional `configSchema` for admin UI and subscription validation
- Dynamic metadata from `DYNAMIC_BILLING_PROVIDER_METADATA` plugins

The built-in providers Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure and dataforest register as **contributor Nest modules** at startup (metadata + provisioning hooks) with `compatibilityGroup: host-cloud-init`. Additional providers can be registered via [Dynamic Provider Plugins](./dynamic-provider-plugins.md) (`DYNAMIC_BILLING_PROVIDER_METADATA` or full `DYNAMIC_BILLING_PROVIDER_MODULES` with optional `nestModule`).

Providers have a kind: `server` (default) or `domain` (registrars). `GET /service-types/providers?kind=` filters by it. A service type holds providers of one kind only; domain plans bill one year in advance and always include the Domain and DNS add-ons, see [Domains](./domains.md). The public offerings leave domain plans out unless their service type is requested (`serviceTypeId`), so they never appear as the cheapest plan.

### Config Schema

The optional `configSchema` is a JSON-schema-like object:

- **`properties`** Field definitions with `type`, `description`, and optional `enum`
- **`basePriceFromField`** When set (for example `serverType`), the console loads options from `GET /service-types/providers/{providerId}/server-types` and uses selected `priceMonthly` as plan base price

Enum fields render as select inputs in the billing console.

### Statutory withdrawal opt-out

Service types may set **`disallowStatutoryWithdrawal`** (admin checkbox in the billing console). When true:

- Post-provisioning statutory withdrawal is blocked for subscriptions of that type.
- Unprovisioned orders remain withdrawable.
- Public and admin plan responses include `withdrawalPolicy.allowedAfterProvisioning: false` for checkout copy.

### Provider defaults (platform credentials)

Each service type can override **platform** environment variables used by the billing manager when calling the provider APIs (create/delete/start/stop servers, availability checks, admin server-type listing). This is separate from **Product defaults** on service plans (`providerConfigDefaults`), which configure values baked into customer VM script (including nested `hetznerApiToken` / `digitaloceanApiToken` for agent nested provisioning).

| Layer             | Where configured                        | Examples                                              | Purpose                                                |
| ----------------- | --------------------------------------- | ----------------------------------------------------- | ------------------------------------------------------ |
| Provider defaults | Service type (`POST /service-types`)    | `HETZNER_API_TOKEN`, `AWS_PROVISIONING_ACCESS_KEY_ID` | Decabill's own API calls to provision/manage servers   |
| Product defaults  | Service plan (`providerConfigDefaults`) | `region`, `serverType`, nested VM tokens              | Config injected into customer instances via cloud-init |

Admin UI: collapsed **Provider defaults** section on `/administration/service-types` (mirrors **Product defaults** on service plans). Leave fields blank to use global environment variables.

API behavior:

- `GET /service-types/providers` includes `envDefaultFields` per provider (field metadata for the admin UI).
- Write-only `providerDefaults` on create/update; responses expose `providerDefaultsConfigured` flags only (never raw secrets).
- Overrides are stored encrypted at rest (AES-256-GCM via `ENCRYPTION_KEY`, same as other billing secrets).
- Resolution: a complete stored set wins, otherwise the tenant settings and environment variables apply. Values of both levels are never mixed (relevant for AWS, Azure and dataforest, which need several values). A provider without a complete set is not usable, see [Usable providers](./customer-provider-selection.md#usable-providers).

`GET /service-types/providers/{providerId}/server-types?serviceTypeId={uuid}` uses that service type's credentials when validating server types against a custom token.

### Server Types

`GET /service-types/providers/{providerId}/server-types` returns server types with id, name, specs (cores, memory, disk), `priceMonthly`, and `priceHourly`. Requires the credentials of the provider. Vultr, Akamai (Linode), AWS, Azure and dataforest offer different types and prices per region: pass `region` (also on `os-images`).

### Provider catalog currency

Each provider module declares the currency of its catalog prices (`catalogCurrency`; Hetzner, Azure and dataforest `EUR`; DigitalOcean, Vultr, Akamai (Linode) and AWS `USD`; missing means EUR). Plans, subscriptions and every price derived from a catalog are EUR, so catalog prices in another currency are converted into EUR at **today's** exchange rate (latest ECB or manual rate of at most 14 days, see [Accounting](./accounting.md)) before anything uses them: plan base prices, customer prices per server type, orders, configuration changes, invoices of subscriptions without a stored base price and the [nightly recalculation](./automatic-price-recalculation.md). The server-type response then carries `currency: EUR`, and admins also see `providerCurrency`, `providerPriceMonthly` and `providerPriceHourly` (the original catalog prices).

Without a rate a foreign catalog price is never used as EUR:

- The server-type list leaves `priceMonthly`, `priceHourly` and `customerPrice` out and sets `priceUnavailable: true`; public "from" prices skip those server types.
- Orders and configuration changes that need such a price fail with 400 ("no exchange rate ... try again later").
- The nightly recalculation skips the plan with a warning and keeps the last known EUR base price.
- Subscriptions with a stored base price (`billingBasePrice`, all orders since base prices are snapshotted) keep billing from it; only legacy items without one need the live price.

The ECB rates job runs as soon as an active service type uses a provider whose catalog is not in EUR.

### Geography Labels

`GET /service-types/providers/{providerId}/locations` returns geography options with technical `id` (slug) and human-readable `name`. The billing console uses this for `location`/`region` enum dropdowns. Labels come from the provider API with static fallbacks; schema enums and stored config values remain technical slugs.

### OS Images

`GET /service-types/providers/{providerId}/os-images` returns the operating system images of providers that support OS image selection (`supportsOsImageSelection`; all built-in providers): canonical `id` (for example `ubuntu-26.04`), provider image reference, `label`, `architectures` and optional `regions`. Other providers return an empty list. Server types carry `architecture` (`x86`, `arm`) so only matching images are offered. See [Customer operating system selection](./customer-os-image-selection.md).

## Service Plans

Service plans define customer-facing pricing and billing rules. They usually belong to a service type (provider-backed or manual). They may also use **`serviceTypeId: null`** for billing-only plans that deploy nothing.

### Plans without a service type (`null`)

- API and admin UI use **`null`** (or omit the field on create) for no deployment — not a sentinel string.
- Persistence stores `NULL` in `billing_service_plans.service_type_id` (and on subscription items when ordered); responses expose `null`.
- Admin create form defaults the service type select to **None (no deployment)**; there is no “Choose a service type” placeholder.
- Ordering creates an immediately active subscription item with no cloud provisioning, availability check, addons, or backorders.
- Location/server-type customer selection and `autoRecalculatePriceDaily` are rejected for null-`serviceTypeId` plans.
- Plans carry their own `tenant_id` so tenant isolation works when the service-type join is absent.

No dedicated webhook events are emitted for plan CRUD or for “non-provision fulfilled” items (same as other non-cloud providers). Customer orders still emit `subscription.created` and related billing events.

### Admin Endpoints

| Method | Path                                             | Purpose                                                         |
| ------ | ------------------------------------------------ | --------------------------------------------------------------- |
| GET    | `/service-plans`                                 | List service plans                                              |
| POST   | `/service-plans`                                 | Create plan (admin)                                             |
| GET    | `/service-plans/{id}`                            | Get plan                                                        |
| GET    | `/service-plans/{id}/order-provisioning-options` | List customer-selectable provisioning options with child addons |
| POST   | `/service-plans/{id}`                            | Update plan (admin)                                             |
| DELETE | `/service-plans/{id}`                            | Delete plan (admin); 400 if subscriptions still reference it    |

### Plan Fields (Conceptual)

- **`serviceTypeId`** UUID of a catalog service type, or **`null`** for no deployment
- Title, description, and active flag
- Billing interval (hourly, daily, monthly, **yearly**, **one time**). One-time plans (`once`) are charged once at activation and run until cancelled; the recurring settings (interval value, billing day, cancel at period end, bill in advance, commitment, notice, daily recalculation) are reset and add-ons are refused. A plan with subscriptions cannot switch between one time and a recurring interval (create a new plan instead). See [Shop and orders](./shop-and-orders.md#one-time-plans).
- **`orderHandling`** `instant` (default) or `confirmation`: orders wait in `pending_confirmation` until an admin confirms them (`POST /admin/billing/subscriptions/{id}/confirm|decline`)
- **`inventoryArticles`** articles handed out with the plan, each with a `mode`: `per_period` (withdrawal request per period invoice), `once` (one withdrawal request on activation) or `lending` (one lending request on activation). Plans with articles need a delivery address to be ordered and are orderable only while every article stays at or above its minimum stock; customers see the articles via `GET /shop/plan-articles/{planId}` (`ServicePlanResponse.requiresDeliveryAddress`).
- **`billInAdvance`** when true, charge at period start (prepaid); default false (arrear). Incompatible with usage-based metering. See [Advance billing and yearly interval](./advance-billing-and-yearly-interval.md) and [Usage meters](./usage-meters.md).
- **Plan meters** attach via `GET/POST /service-plans/{id}/meters` (optional unit-price and included-usage overrides). Embedded on `ServicePlanResponse.meters` as the effective set: explicit plan attachments plus meters inherited from the plan’s service type (`inherited=true`). Inherited meters are fixed in the plan UI.
- **Service-type meters** attach via `GET/POST /service-types/{id}/meters`. Provider-declared meters sync as required (`source=provider`); admins may attach extra manual meters. See [Usage meters](./usage-meters.md).
- **`autoRecalculatePriceDaily`** when true, nightly job refreshes catalog base price from the provider and migrates eligible subscriptions (default false, opt-in; not allowed for null-`serviceTypeId` plans). See [Automatic daily price recalculation](./automatic-price-recalculation.md).
- **Admin commercial migrate** on plan update, optional request field `migrateExistingSubscriptions` (not stored). When true **and** `basePrice`, `marginPercent`, `marginFixed`, or `taxCategory` actually change, a `plan-price-migrate.unit` job migrates eligible subscriptions with the same settlement, withdrawal restart, and consolidated price-change email as nightly recalc. Unchecked updates affect new orders only.
- Base price, margin, and computed customer total
- `providerConfigDefaults` merged with customer `requestedConfig` on order (empty for null-`serviceTypeId` plans)
- For provisioning plans, customers choose from `provisioningOptions` (integrated `agenstra-controller`/`agenstra-manager`/`decabill-billing`, custom scripts, and/or `none` for a bare server without a provisioning process). The three stages—**providers** (contributor modules), **integrated stacks** (controller/manager/billing contributor modules), and **addons** (Containers + catalog)—share the same contributor registration pattern; custom scripts remain admin jsonb templates. Admins configure these exclusively in the searchable **Customer-selectable options** list of the plan editor. **No provisioning (bare server)** creates the server without a preinstalled software stack and without a script; it only gets the SSH access baseline (see [Server Provisioning](./server-provisioning.md#bare-servers-no-provisioning)). **Product defaults** fields are scoped to the checked options only. New plans default to every available integrated stack present in the provider `service` enum (Agenstra Controller, Agenstra Manager, Decabill Billing and stacks from `DYNAMIC_INTEGRATED_STACK_MODULES`); the editor lists the integrated scripts of the stacks. Existing legacy plans are reconciled by migration `1772000000000_CloudInitAndPlanProvisioningConsolidated`. Integrated service ids were renamed from `controller`/`manager` to `agenstra-controller`/`agenstra-manager` by migration `1775500000000_RenameIntegratedProvisioningServiceIds` (runtime parsers still accept the legacy aliases).
- **Addons** are offered via `allowedAddonIds` / `mandatoryAddonIds` (see [Addons: Plan linkage](./addons.md#plan-linkage)). Ticking an addon or provisioning option in the plan editor also ticks its [child addons](./addons.md#child-addons); optional children can be unticked, mandatory ones stay locked. On save, mandatory children of allowed addons and of every provisioning option are added to `allowedAddonIds`. No addon is forced onto plans with integrated stacks anymore (Containers included); existing plans keep their stored lists. At order time, mandatory children are always added and implicitly allowed, even when the plan was saved before the child link existed.
- `billing_day_of_month` for subscription period alignment
- **Payment and delivery terms** (`paymentDueDays`, `deliveryTermsCode` / `deliveryTermsPlace` / `deliveryTermsText`): optional per-plan overrides of the `BILLING_DEFAULT_*` terms, applied to the plan's subscription invoices and frozen on issue. `ServicePlanResponse.effectiveDocumentTerms` and the public offering expose the resolved terms. See [Payment and delivery terms](./document-terms.md).
- `allowCustomerLocationSelection` when geography override is supported (not for null `serviceTypeId`)
- `allowCustomerServerTypeSelection` and `allowedServerTypes` when server-type override is supported (provider schema `basePriceFromField: 'serverType'`; not for null `serviceTypeId`)
- `allowCustomerOsImageSelection` and `allowedOsImages` (canonical image ids; empty = every image) when a plan provider has an OS image catalog; `providerConfigDefaults.osImage` (and `osImageByProvider` for plans with several providers) is the default image, `ubuntu-26.04` when unset (not for null `serviceTypeId`; see [Customer operating system selection](./customer-os-image-selection.md))
- `allowCustomerProviderSelection` and `allowedProviders` when the service type has multiple interchangeable providers; plan allowlist must be a subset of the type’s `allowedProviders` (see [Customer provider selection](./customer-provider-selection.md))
- Provider `configSchema.properties` may set `scope: "server"` or `scope: "product"` to control the plan editor. Server fields stay under **Provider default config**; product fields appear under **Product defaults** when a selected integrated stack declares them (`productConfigFields`, see [Scripts: Integrated scripts](./scripts.md#integrated-scripts)). A stored `productServices` list is ignored. The `service` property's `enum` is served live from the registered stacks (`GET /service-types/providers`).

### Deactivated plans

`isActive: false` takes a plan out of the customer catalog: `GET /service-plans` lists only active plans for customers (admins, managers and the static API key see all) and `GET /service-plans/{id}` answers `404` to customers for a deactivated plan. Self-service orders (`POST /subscriptions`) and customer backorder retries reject a deactivated plan (`400`). Offers may still use deactivated plans on purpose (the offer editor lists every plan, e.g. retired or private plans for one customer), so accepting such an offer creates the subscription. Existing subscriptions are not affected.

Customers receive only the preselection keys of `providerConfigDefaults` (`serverType`, `serverTypeByProvider`, `geographyByProvider`, `region`, `location`, `osImage`, `osImageByProvider`); provisioning options, script ids, addon lists and other provider settings are admin-only.

### Prices in other currencies

EUR is the canonical catalog currency: the customer price per period (base price plus margins) stays on the plan. For customers billed in another currency the price is either **explicit** (set by hand per currency) or **derived** from the EUR customer price at the ECB rate of the day, rounded to the currency's minor units. EUR-only tenants are unaffected.

- `POST /service-plans` and `POST /service-plans/{id}` accept `prices: [{ currency, amount }]` (known ISO 4217 codes other than the base currency and EUR, each once, amount at least 0 with the currency's decimals). Sending the list replaces all explicit prices of the plan; omitting it keeps them. Invalid prices fail with 400 before the plan is stored. With `migrateExistingSubscriptions`, a change of these prices migrates subscriptions like an EUR price change.
- Admin responses carry `prices` (explicit) and `currencyPrices`: the effective price per relevant currency (explicit currencies plus the tenant's currencies in use, i.e. its default customer currency and its customers' billing currencies) with `source` `explicit` or `derived` (`rate`, `rateDate`), or `amount: null` when no rate exists. Customers do not get these fields.
- Meter overrides of plans and service types take their own `prices` (see [Usage meters](./usage-meters.md)).
- `GET /admin/billing/catalog-prices/preview?targetType=&eurAmount=&currencies=` returns what an EUR amount costs in those currencies (used by the console editors before saving).
- Deleting a plan removes its explicit prices and those of its meter overrides.

**Base currency.** A plan can be priced in another currency than EUR (`baseCurrency` on create / update): `basePrice` and `marginFixed` are then entered in that currency (stored as `baseCurrencyBasePrice` / `baseCurrencyMarginFixed`). On save the canonical EUR columns are derived at the ECB rate of that day, and the customer price in the base currency is kept as a managed explicit price, so customers billing in it pay exactly the entered price; every other currency follows the rules above (explicit price, else derived from EUR). The base currency cannot be listed in `prices`. Provider-priced plans (customer server-type selection, daily price recalculation) stay in EUR (400 otherwise).

The console plan editor has a price currency select next to the base price and a **Prices in other currencies** section: currency and amount per row, and a read-only hint with the derived price (today's ECB rate) for rows without an amount and for the currencies in use.

### Setup fee and first price

Every recurring plan and add-on can have two more prices, in both price sets (standard and [customer cloud](./customer-cloud-accounts.md#pricing)) and in every currency. They are sent as `startRates` on create and update:

| Field            | Meaning                                                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `setupFee`       | Charged once with the first invoice. Refunded in full on a withdrawal                                                    |
| `firstBasePrice` | Base price of the first billing period; margins apply as usual. Empty: the regular price from the start. `0` is possible |

- Fields that are not sent stay as they are, `null` removes a price. `setupFeePrices` and `firstPrices` hold amounts in other currencies, otherwise the ECB rate is used. The `customerCloud…` fields hold the customer cloud price set.
- The later price is always shown next to a different first price: plan list, cart, order confirmation, emails and websites.
- The prices are frozen on the subscription when it is ordered. Changing a plan never charges a setup fee again; an add-on added later charges its own.
- **Offers** can negotiate all three prices per line. The offer total is the regular price of one period; setup fee and first price are listed below the line on the offer page and in the PDF. **Promotions** reduce the first price while it applies.
- One-time plans and usage meters have neither. Plans without the fields bill exactly as before.
- Public offerings carry `setupGross` and `firstPriceGross`.

### Customer Geography Selection

When `allowCustomerLocationSelection` is true **and** the merged provider schema defines `region` or `location` as a string with a non-empty enum, customers may pass geography in `POST /subscriptions` `requestedConfig`. Setting the flag without a supported schema returns 400.

`region` and `location` are treated as aliases during merge and provisioning.

### Customer Server Type Selection

When `allowCustomerServerTypeSelection` is true **and** the effective provider schema has `basePriceFromField: 'serverType'`, admins configure `allowedServerTypes` and customers may pass `serverType` in `POST /subscriptions` `requestedConfig`. The value must be in `allowedServerTypes`; otherwise the request is rejected. An **empty list allows every server type** of the plan's providers: the type must then exist in the provider's catalog for the region and, when the plan charges for the server, have a price there. This includes very large servers, which the provider bills to you on platform infrastructure. When the flag is false, `serverType` is stripped from `requestedConfig` before merge.

When customer server type selection is enabled, the resolved server type’s `priceMonthly` is snapshotted as `billingBasePrice` on subscription items for recurring billing and withdrawal refunds. Pricing preview follows the same rule: live catalog prices override `basePrice` only when selection is enabled. When selection is disabled, commercial pricing uses the plan’s stored `basePrice` even if `providerConfigDefaults` still contains a provisioning `serverType`.

Plans with `autoRecalculatePriceDaily` price the exact provider, region and server type instead, as stored by the nightly run. See [Prices per provider, region and server type](./automatic-price-recalculation.md#prices-per-provider-region-and-server-type).

### Provider settings of a plan

Besides region and server type, plans on AWS and Azure can set `diskSizeGb` (system disk in GB, default 32, part of the price), AWS also `subnetId` and `securityGroupId`, Azure `networkSecurityGroupId`. The IDs refer to the platform account and are dropped for orders in a customer cloud account. See [Server provisioning](./server-provisioning.md#supported-providers).

### Customer Operating System Selection

Every provisioned server is created from an operating system image resolved at order time. `providerConfigDefaults.osImage` (or `osImageByProvider[provider]` when the plan offers several providers) is the plan default; without one, `ubuntu-26.04` is used. When `allowCustomerOsImageSelection` is true, customers may pass `osImage` (canonical id) in `POST /subscriptions` `requestedConfig`; when the flag is false, `osImage` is stripped before merge and the server preselects the image.

The selectable images are the provider catalog (matching server type architecture and region) ∩ `allowedOsImages` (empty = all) ∩ the `compatibleOsImages` of the provisioning option and of every selected addon. Plans are validated on save: every provisioning option must leave at least one image, and the default image must fit at least one option (400 otherwise; options it does not fit preselect their newest compatible image). Webhook: `service_plan.allowed_os_images_changed`. See [Customer operating system selection](./customer-os-image-selection.md).

### Scripts Admin Route

Operators manage templates at `/administration/scripts` in the billing console (sidebar label **Configs**, below **Providers**). See **[Scripts](./scripts.md)**.

## Public Catalog

Unauthenticated endpoints for external pricing pages:

| Method | Path                                               | Purpose                                                                  |
| ------ | -------------------------------------------------- | ------------------------------------------------------------------------ |
| GET    | `/public/service-plan-offerings`                   | Paginated active plans (marketing fields only)                           |
| GET    | `/public/service-plan-offerings/cheapest`          | Lowest-priced active plan                                                |
| GET    | `/public/service-plan-offerings/{planId}/options`  | Providers, regions, server types and add-ons of a plan with final prices |
| POST   | `/public/service-plan-offerings/{planId}/estimate` | Price of a selection                                                     |
| GET    | `/public/domain-endings`                           | Domain endings with first price, transfer, renewal and setup fee         |

The two plan routes with `options` and `estimate` power price calculators on websites (60 requests per minute and client). They use the pricing of real orders with the issuer's domestic tax and never return provider prices, margins or credentials. A selection the plan does not offer is refused; plans that are inactive or cannot be ordered answer `404`. With `customerCloud`, plans that allow [customer cloud accounts](./customer-cloud-accounts.md) answer with those prices.

`GET /public/domain-endings` lists every ending of the active [domain plans](./domains.md) once, at the cheapest plan, in the currency of `?currency=` (30 requests per minute and client). Prices are calculated like an order, with the add-ons every order of the plan contains (Domain and DNS) and the issuer's domestic tax. Registrars, their prices and margins are not part of the answer. Plans that need the customer's own registrar account and endings without a price are left out. Whether a name is free is only checked for signed-in customers.

Each add-on of the options carries `preselected` (switched on by default), `feature` (the module key of an integrated add-on, otherwise `null`) and `fields` (its order form fields with a fixed choice, for example the automatic updates of the Updates add-on).

For plans with [operating system selection](./customer-os-image-selection.md), `osImages` lists the images to choose from in the region (plan allow-list, provisioning options and mandatory add-ons applied) and `osImage` the preselected one. `incompatibleOsImages` of an add-on names the offered images it does not run on. The list is empty when the platform has no credentials for the provider (customer cloud accounts); the order asks for the operating system then.

**Link into the order wizard.** A calculator can hand its selection to the console: `/subscriptions?order=true&plan=<planId>` opens the wizard for the plan, further parameters preselect the rest. Unknown or unavailable values are ignored, and the API checks every order again. Without a plan, `/orders/subscriptions?order=true&serviceType=<serviceTypeId>` opens the plan catalog filtered to a service type (`serviceType=domain`: all domain plans).

| Parameter                                     | Content                                                                     |
| --------------------------------------------- | --------------------------------------------------------------------------- |
| `provider`, `region`, `serverType`, `osImage` | Ids from the options                                                        |
| `addons`                                      | Add-on ids, comma-separated                                                 |
| `addonConfigs`                                | Choices for order form fields, `<addonId>.<FIELD>.<value>`, comma-separated |

Tenant is selected via `X-Tenant` (defaults to `default`). No provider secrets or internal margins are exposed.

When a plan has `allowCustomerServerTypeSelection` and multiple `allowedServerTypes` (or an empty list), each offering includes optional **`totalPriceFrom`** (lowest customer total across allowed types). **`totalPrice`** remains the total for the plan’s default server type. Cheapest-plan comparison uses `totalPriceFrom ?? totalPrice`.

Both endpoints accept **`?currency=`** (known ISO 4217 code, case-insensitive; unknown codes: 400). Without it the prices are in the tenant default customer currency (`BILLING_DEFAULT_CURRENCY`, EUR when unset), so EUR tenants get exactly the former response plus `currency: "EUR"`. Prices are the explicit plan prices in that currency, otherwise the EUR price at the ECB rate; offerings without either have `totalPrice` / `totalGross` `null` and `priceUnavailable: true` (the cheapest endpoint prefers offerings with a price).

The Decabill landing pages (home, pricing, cloud) show a **currency switch** next to the prices: the visitor's choice is stored in the browser (`localStorage`), a `?currency=` in the page URL wins (and is remembered), and without a choice the prices come in the tenant default. Prices without a rate show "Not available in this currency".

### Portal prices in the customer currency

Customers see catalog prices in their **billing currency** (see [Customer profiles: billing currency](./customer-profiles.md#billing-currency)): `GET /service-plans` (`customerPrice`, meter unit prices), `GET /service-plans/{id}/addons` (`basePrice`, `periodPrice`, meters), `GET /service-plans/{id}/meters`, server types with `planId` (`customerPrice`) and `POST /pricing/preview` carry `currency` and are priced like orders: explicit price in the currency, else derived from EUR (a live server-type price is always derived). Items without a price in the currency are flagged (`priceUnavailable`, preview addon lines `unavailable`, amounts `null`); the console shows "Not available in your currency" and does not let the customer order them. Subscriptions carry their own `currency` (`periodTotalPrice` in it). Admins, managers and the API key keep the canonical EUR prices on the catalog endpoints; the pricing preview always uses the ordering user's billing currency. EUR customers see exactly the former prices (no rate lookup).

## Availability and Pricing

Before order:

- `POST /availability/check` - Validate config against provider capacity
- `POST /availability/alternatives` - Suggest alternatives when unavailable
- `POST /pricing/preview` - Estimated customer total for plan and config

### Internal pricing

Base prices, margins, provider (purchase) prices of server types and a plan's per-period inventory articles are internal: only admins (and the static API key) receive them. Customers get final net prices computed by the server instead:

- `GET /service-plans` and `GET /service-plans/{id}`: `customerPrice` (base price plus margins); `basePrice`, `marginPercent`, `marginFixed` and `inventoryArticles` are omitted.
- `GET /service-types/providers/{providerId}/server-types?planId=`: `customerPrice` per server type; `priceMonthly` / `priceHourly` are omitted.
- `POST /pricing/preview`: totals only, without `basePrice` and margins.
- Customer offer details: plan lines' `pricingSnapshot` without base price and margins, article lines without the article id.

## Admin UI

The billing console provides administration routes for service types and service plans. Provider dropdown and dynamic config fields are driven by `GET /service-types/providers` and server type endpoints.

The **Providers** page has two tabs:

| Tab   | Route                           | Content                                                                                       |
| ----- | ------------------------------- | --------------------------------------------------------------------------------------------- |
| Plans | `/administration/service-types` | Service types with their providers and provider defaults (as before)                          |
| DNS   | `/administration/dns-zones`     | DNS zones (platform and customer), the service hostname zone and the plans offering each zone |

### DNS zones in plans

A platform zone that allows customer subdomains can be offered in plans from the DNS tab (per plan with label mode `generated`, `custom` or `custom_or_generated`). Services of such a plan get subdomains of the zone once the [DNS](./dns-manager.md) add-on is active on them; offer the add-on in the plan's addon lists as usual. Platform-wide provider credentials (cloud and DNS providers) are set under **Administration → Settings → Providers**; service types can still override the cloud provider credentials (see [Provider defaults](#provider-defaults-platform-credentials)).

The card **Customer DNS accounts** (`customerDnsAccountMode`: `prohibited`, `optional`, `required`) decides whether own domains of the plan's services may or must be in the customer's own account at a DNS provider, see [DNS: Own DNS accounts](./dns-manager.md#own-dns-accounts).

## Architecture

```mermaid
flowchart LR
    Admin[Admin Console] --> API[Billing Manager]
    Public[Public Site] --> API
    API --> Registry[ProviderRegistryService]
    Registry --> Hetzner[Hetzner API]
    Registry --> DO[DigitalOcean API]
    Registry --> Clouds["Vultr, Linode, AWS, Azure and dataforest APIs"]
    Registry --> Plugins[Dynamic Metadata Plugins]
    API --> DB[(PostgreSQL)]
    DB --> ST[Service Types]
    DB --> SP[Service Plans]
```

## Related documentation

- **[Subscriptions](./subscriptions.md)** Ordering against plans
- **[Server Provisioning](./server-provisioning.md)** Provider provisioning behavior
- **[Dynamic Provider Plugins](./dynamic-provider-plugins.md)** Extra providers and UI metadata
- **[Scripts](./scripts.md)** Custom service templates
- **[Customer operating system selection](./customer-os-image-selection.md)** OS images, compatibility lists and plan rules
- **[DNS](./dns-manager.md)** DNS zones and plan offers
- **[Multi-tenancy](./multi-tenancy.md)** Tenant-scoped catalog

---

_See [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml) for DTO schemas._
