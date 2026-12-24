# Customer cloud accounts

Library-level notes for the Decabill billing manager. Product docs: [customer-cloud-accounts.md](../../../../../../docs/decabill/en/features/customer-cloud-accounts.md).

## Layout

`src/lib/cloud-accounts/`:

- `constants/customer-cloud.constants.ts`: plan modes, pricing modes, price variants, account status, verification error codes, `CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY`, `STRICT_PROVIDER_CREDENTIALS_KEY`, limits.
- `entities/customer-cloud-account.entity.ts`: `billing_customer_cloud_accounts` (encrypted `credentials`) and `billing_customer_cloud_account_service_types`.
- `services/customer-cloud-credentials.service.ts`: the credential resolver of subscription items (`credentialsFor`, `providerDefaultsFor`, `resolveItemCredentials`, `resolveItemProviderDefaults`). Every provider call of an item goes through it; customer cloud items fail closed without it.
- `services/customer-cloud-accounts.service.ts`: CRUD, verification, rotation project check, deletion guard, order resolution (`resolveForOrder`, `choicesFor`), re-verification after operational failures.
- `services/customer-cloud-catalog-settings.service.ts`: plan / addon customer cloud columns (base currency conversion, managed explicit prices).
- `services/customer-cloud-account-notices.service.ts`: customer emails (rejected credentials, server left in the customer's cloud).
- `utils/customer-cloud-pricing.utils.ts`: pricing views (`planPricingViewFor`, `addonPricingViewFor`, `planCatalogTarget`, `addonCatalogTarget`, `ignoresInfrastructureBase`).

## Strict credentials

`buildStrictProviderDefaults` marks a provider defaults map with `STRICT_PROVIDER_CREDENTIALS_KEY`; `resolveProviderEnvValue` then never reads `process.env`, `getProvisioningCredentials` returns `{ apiToken, strict: true }` or throws `CustomerCloudCredentialsMissingError`, and provider modules use `requireProviderApiToken` (throws for strict credentials without a token) instead of their env fallback.

## Pricing views

A pricing view is a copy of the plan / addon with the customer cloud amounts and `pricingVariant: 'customer_cloud'`; `PricingService.calculate` ignores the server type base for it and the currency services read explicit prices from the `*_customer_cloud` catalog targets. Views are never persisted. The subscription's `price_variant` decides the view at every billing consumer (invoices, withdrawal refunds, config changes, add-on snapshots, price recalculation and migration, displays); meter billing applies the link's customer cloud override, else the standard price, except provider meters (0).

## Persistence

Migration `apps/decabill/backend-billing-manager/src/migrations/1799901700000_AddCustomerCloudAccounts.ts`: accounts + service type links, plan / addon / meter link columns, `billing_subscriptions.price_variant`, `billing_subscription_items.customer_cloud_account_id` (FK `RESTRICT`), `left_in_customer_cloud_at`, `customer_cloud_teardown_attempts`, offer line `customer_cloud` / `recommended_cloud_account_id`, catalog price target types.
