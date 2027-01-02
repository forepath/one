<!-- nav: Customer Cloud Accounts -->

# Customer cloud accounts

Customers can run services in **their own cloud provider account** (for example their own Hetzner project) instead of the platform account. They store the credentials of each account once in the customer portal (**Account → Cloud accounts**) and pick the account when they order a plan that allows it. Decabill then provisions, operates, monitors and removes the server with these credentials. A customer cloud account is a further level above the service type's platform provider defaults, and a customer may have several accounts per service type (one per project, for example).

Accounts at **DNS providers** for the customer's own domains are on the same page (tab **DNS**), see [DNS: Own DNS accounts](./dns-manager.md#own-dns-accounts).

Accounts at **domain registrars** are on the tab **Domains**. They work like the other accounts; a plan can allow or require them, with an own price. Some registrars only accept requests from allowed addresses: the form then shows the addresses of `BILLING_OUTBOUND_ADDRESSES`. When the contract ends, the domain stays in the customer's account. See [Domains](./domains.md).

## Plans

The **Customer choices** card of a service plan decides whether customers may use their own account:

| Mode         | Meaning                                                                                      |
| ------------ | -------------------------------------------------------------------------------------------- |
| `prohibited` | Platform infrastructure only (default; every existing plan). Requested accounts are ignored. |
| `optional`   | Customers choose platform infrastructure or one of their cloud accounts.                     |
| `required`   | Customers must run the service in one of their cloud accounts.                               |

The option needs a service type whose provider supports customer cloud accounts (`supportsCustomerCloudAccounts` on `GET /service-types/providers`; all built-in providers do). The chosen account decides the provider: with provider selection on the plan, the provider follows the account; a plan pinned to one provider only accepts accounts of that provider.

## Providers without platform credentials

Customers can use every provider the plan allows (`allowedProviders`) with their own account. The platform needs no credentials for it: server types, regions, OS images, availability and prices are read with the credentials of the chosen account. To offer your own infrastructure on fewer providers than customer accounts, allow all providers on the plan and configure platform credentials only for yours.

The public price calculator knows no account. It offers providers without platform credentials for own accounts, but cannot list their server types: it shows the default type of the plan (if one is set for the provider) and refers to the order, which offers every allowed type (`serverTypesAtOrder`). When the price depends on the server type, the price follows in the order as well (`priceAtOrder`). With `customerCloudPricingMode: custom`, or a fixed price (no daily recalculation and no server type selection), the calculator shows a price for every provider.

## Pricing

Services in a customer cloud account bill with the **customer cloud price set**, frozen on the subscription (`priceVariant: customer_cloud`):

- **Plan**: `customerCloudPricingMode` is `standard` (same prices as on platform infrastructure, the default) or `custom` (own base price, margin percent and fixed margin in the plan's base currency). Custom prices never add the server type price (the customer pays the provider directly) and are not recalculated daily.
- **Add-ons** (and the children of cloud-init configs): `standard` by default, `custom` with an own base price on the add-on.
- **Usage meters**: every plan, service type and add-on meter link has an optional customer cloud unit price and included usage. Without them a meter keeps its standard price, except **provider-sourced meters** (for example traffic reported by the provider), which are not charged on customer cloud services.
- **Currencies**: like the standard prices: an explicit price per currency on the `*_customer_cloud` catalog targets (`service_plan_customer_cloud`, `addon_customer_cloud`, `service_plan_meter_customer_cloud`, `service_type_meter_customer_cloud`, `addon_meter_customer_cloud`) wins, otherwise the EUR price is converted at the ECB rate. A non-EUR base currency keeps the entered amount as managed explicit price.

Plan responses carry `customerCloudCustomerPrice` (the price in the customer's currency), the order preview (`POST /pricing/preview`) and the subscription carry `priceVariant`. Price changes of the customer cloud set migrate customer cloud subscriptions only (and standard price changes standard subscriptions only).

## Accounts

| Endpoint                                      | Scope                  | Purpose                                                               |
| --------------------------------------------- | ---------------------- | --------------------------------------------------------------------- |
| `GET /customer-cloud-accounts/options`        | `cloud_accounts:read`  | Providers with their credential fields and the eligible service types |
| `GET /customer-cloud-accounts`                | `cloud_accounts:read`  | Own accounts                                                          |
| `POST /customer-cloud-accounts`               | `cloud_accounts:write` | Add an account (credentials verified)                                 |
| `PATCH /customer-cloud-accounts/:id`          | `cloud_accounts:write` | Rename, assign service types, (de)activate, rotate credentials        |
| `POST /customer-cloud-accounts/:id/verify`    | `cloud_accounts:write` | Verify the stored credentials again                                   |
| `DELETE /customer-cloud-accounts/:id`         | `cloud_accounts:write` | Delete an account without running services                            |
| `GET /customer-cloud-accounts/:id/services`   | `cloud_accounts:read`  | Services in the account                                               |
| `GET /customer-cloud-accounts/choices`        | `cloud_accounts:read`  | Valid, active accounts for an order (`serviceTypeId`, names only)     |
| `/admin/billing/customer-cloud-accounts(...)` | `cloud_accounts:admin` | Admins and managers: list per customer, verify, lock, choices         |

- **Fields per provider**: Hetzner, DigitalOcean, Vultr and Akamai (Linode) need one token or key; AWS needs an access key ID and secret; Azure needs tenant, client and subscription ID and a client secret; dataforest needs an API token and a project ID. Required permissions: see [Server provisioning](./server-provisioning.md#supported-providers).
- **Credentials are write-only**: stored encrypted (AES-256-GCM), never returned; responses only say which fields are configured (`credentialsConfigured`). Admins never see or change them.
- **Verification** on create, on rotation and on demand: the credentials must be accepted and allowed to create servers. Rejected, read-only or incomplete credentials are refused (400 with `code`); an unreachable provider stores the account as `unverified`. Only `valid` and active accounts can be chosen for orders.
- **Rotation** keeps running services working: the new credentials must see every running server of the account (same project), otherwise the change is refused (`project_mismatch`).
- **Setting up first**: an account can be added before a plan allows it, without service types; they are assigned later by editing. Orders need the plan's service type assigned.
- **Deletion** is refused while services run in the account (409); ended services lose the link. Deactivated accounts cannot be chosen for new orders.
- **Lock**: staff can lock an account (`PATCH` with `isActive: false`) and unlock it again (`isActive: true`). A locked account cannot be chosen for new orders, and the customer can neither activate nor delete it (403 `customer_account_locked`); renaming, rotating the credentials and running services are not affected. The customer is notified of both. A lock covers this account entry only: it does not stop the customer from adding another account.
- At most 50 accounts per customer; writes and verifications are rate limited.

## Orders, offers and provisioning

- **Orders and carts** send the chosen account as `requestedConfig.customerCloudAccountId`. The server checks it (owner, tenant, valid, active, assigned to the plan's service type, provider of the plan) and stores it on the subscription item. Plan defaults that refer to platform account resources (Hetzner `firewallId`, AWS `subnetId` and `securityGroupId`, Azure `networkSecurityGroupId`) are removed. Customer cloud orders are never backordered: an unavailable configuration is rejected.
- **Offers**: plan lines can be marked as customer cloud (`customerCloud`, forced by required plans) and carry an optional `recommendedCloudAccountId`. The customer picks the account when accepting (`cloudAccountSelections` on `POST /offers/:id/accept`; admins recording the acceptance use the same field); without a choice the recommendation applies.
- **Strict credentials**: every provider call of the service (provisioning, power actions, suspension, metrics, updates, server type changes, add-ons, teardown) uses the account's credentials and never falls back to the platform token.
- **Teardown** with rejected credentials is retried three times; then the subscription ends anyway and the server is left in the customer's cloud (`leftInCustomerCloudAt` on the item, event `subscription.service.left_in_customer_cloud`, email to the customer, staff to-do for 30 days).
- **Suspension**: admins cannot suspend customer cloud services manually (400 `customer_cloud_manual_suspension`); automatic suspensions (dunning) and every other action stay.

## Notifications and webhooks

| Event                                                    | Webhook | In-app                                      | Email (routing group Service) |
| -------------------------------------------------------- | ------- | ------------------------------------------- | ----------------------------- |
| `customer_cloud_account.created` / `updated` / `deleted` | yes     | no                                          | no                            |
| `customer_cloud_account.verified`                        | yes     | resolves the rejected notice                | no                            |
| `customer_cloud_account.verification_failed`             | yes     | customer, danger                            | yes (once per transition)     |
| `customer_cloud_account.locked`                          | yes     | customer, warning                           | yes                           |
| `customer_cloud_account.unlocked`                        | yes     | customer, success; resolves the lock notice | yes                           |
| `subscription.service.left_in_customer_cloud`            | yes     | customer, warning                           | yes                           |

Payloads carry ids, names, provider and status codes only, never credentials. The action center shows **Customer cloud accounts invalid** (running services in rejected accounts) and **Servers left in customer clouds** to staff.

## Related

- [Customer provider selection](./customer-provider-selection.md)
- [Service types and plans](./service-types-and-plans.md)
- [Multi-currency](./multi-currency.md)
- [Usage meters](./usage-meters.md)
- [Offers](./offers.md)
- [Dunning](./dunning.md)
