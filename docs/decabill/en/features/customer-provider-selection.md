<!-- nav: Customer Provider Selection -->

# Customer provider selection

## Purpose

Service types can expose one or more **interchangeable cloud providers** that share a registry `compatibilityGroup`. Service plans may further restrict that set and opt customers into choosing a provider at checkout (same pattern as [customer server type selection](../../../libs/domains/decabill/backend/feature-billing-manager/docs/customer-server-type-selection.md)).

## Provider compatibility

`GET /service-types/providers` returns `compatibilityGroup` on each `ProviderDetail`:

- All built-in providers (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) use `host-cloud-init`, so one service type can offer them side by side.
- Missing or empty group means the provider is only compatible with itself (fail closed).
- Dynamic metadata plugins should set `compatibilityGroup` when they are interchangeable with another provider.

## Usable providers

A provider can only be used while a **complete** credential set exists on one level of the chain:

1. the customer's own [cloud account](./customer-cloud-accounts.md) (when the plan allows it)
2. the provider defaults of the service type
3. the tenant settings or environment variables (see [Environment configuration](../deployment/environment-configuration.md#provisioning-and-dns))

The first level with a complete set wins; values of different levels are never mixed. This applies to every built-in provider, including Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure and dataforest:

- On platform infrastructure, customers do not see providers without credentials, and orders for them are rejected. With their **own cloud account** customers can use every provider of the plan, whether or not the platform has credentials for it (see [Providers without platform credentials](./customer-cloud-accounts.md#providers-without-platform-credentials)). Plans without a usable provider are left out of the order catalog and the public offerings. Plans that require the customer's own cloud account stay visible.
- Plan responses list `orderableProviders` and `isOrderable`.
- Admins see such providers with the note **(no credentials)** in the service type editor; `GET /service-types/providers` returns `credentialsConfigured` to admins and managers.
- Checkout offers only the regions the provider account offers. Some AWS regions, for example, must be enabled in the account first. For the customer's own cloud account, checkout lists every region of the plan; the order is rejected when that account does not offer it.

## Service type fields

| Field              | Meaning                                                                 |
| ------------------ | ----------------------------------------------------------------------- |
| `provider`         | Primary provider id (first of `allowedProviders`); `null` when **None** |
| `allowedProviders` | Ordered interchangeable provider ids; empty = None (no cloud provider)  |

Admin UI rules:

- Multi-select with a persistent **None** option.
- Selecting None clears all providers and clears compatibility filtering.
- Selecting a real provider unselects None and disables incompatible options (same `compatibilityGroup`).
- Unselecting the last real provider auto-selects None.
- `configSchema` is refreshed from the primary provider’s registry metadata when the primary changes.
- Platform `providerDefaults` accept env keys for **all** selected providers.

Webhook (catalog, no email template): `service_type.allowed_providers_changed`.

## Service plan fields

| Field                            | Meaning                                                                                                                                                                                      |
| -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `allowCustomerProviderSelection` | When true, checkout may send `requestedConfig.provider`                                                                                                                                      |
| `allowedProviders`               | Subset of the service type allowlist. With customer selection on: ≥2. With it off and multiple type providers: exactly 1 (admin pin). With a single type provider: that provider is assumed. |

Rules:

- Not allowed when `serviceTypeId` is null or the service type has no providers.
- When the flag is true, the plan allowlist is a customer-facing subset (all type providers selected by default in admin UI). The first entry is the checkout default if the customer omits `provider`.
- When the flag is false and the service type has multiple providers, admin must pin exactly one provider on the plan; orders always use that provider.
- When the flag is false and the service type has a single provider, that provider is used automatically (no admin pick needed).
- Legacy rows with customer selection off and an empty plan allowlist still fall back to the service type primary until edited.
- With customer provider selection and server-type pricing, set `providerConfigDefaults.serverTypeByProvider` so each allowed provider has its own default server type.
- With customer provider selection and geography fields, set `providerConfigDefaults.geographyByProvider` the same way (location/region ids per provider).
- The chosen provider, region and server type only change the price on plans with daily price recalculation (see [Prices per provider, region and server type](./automatic-price-recalculation.md#prices-per-provider-region-and-server-type)).

Webhook: `service_plan.allowed_providers_changed`.

## Order API (`POST /subscriptions`)

1. If `allowCustomerProviderSelection` is false, `provider` is stripped from `requestedConfig`.
2. If true, client-supplied `provider` is kept (or the plan default is used) and must be in `plan.allowedProviders`.
3. The resolved provider is written to `configSnapshot.provider` and drives availability, geography, server-type catalogs, pricing snapshots, and provisioning.
4. Config schema validation uses the **resolved** provider’s registered schema (Hetzner `location`, all others `region`).
5. Selected addons incompatible with the resolved provider are marked invalid in pricing preview and omitted from the created subscription.

## Availability (`POST /availability/check`)

Resolves the provider from the service type allowlist and optional `requestedConfig.provider`. There is no hard-coded Hetzner fallback; unresolved provider returns 400.

## Public catalog

`PublicServicePlanOffering` includes `allowCustomerProviderSelection` and `allowedProviders` for checkout UIs.

## Customer cloud accounts

With customer cloud accounts (plan mode `optional` / `required`) the chosen account decides the provider: it must be in the plan's `allowedProviders`. See [Customer cloud accounts](./customer-cloud-accounts.md).

## Related code

- `src/lib/utils/provider-selection.utils.ts`
- Service type / plan controllers, `subscription.service.ts`, `backorder.service.ts`, `availability.controller.ts`
- Migration `1776900000000_AddMultiProviderSelection`
