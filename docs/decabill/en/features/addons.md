<!-- nav: Addons -->

# Addons

Tenant-scoped modular extensions that can be attached to service plans whose provisioning provider supports addons (`supportsAddons: true`).

## Overview

Addons are administered similarly to [scripts](./scripts.md): a shared catalog with CRUD, then selected on plans under **Customer-selectable options**. Customers can pick allowed addons in the Order Plan wizard (Step 1). Addon configuration fields appear on the Configuration step. Pricing, invoices, provisioning, and teardown all account for selected addons.

## Provider gate (`supportsAddons`)

Some future providers may lack hook points (module lifecycle or script append). Capability is declared on provider metadata:

| Provider                                            | Default                                |
| --------------------------------------------------- | -------------------------------------- |
| All built-in cloud providers                        | `supportsAddons: true`                 |
| Dynamic `DYNAMIC_BILLING_PROVIDER_METADATA` plugins | **`false` when omitted** (fail closed) |

When `supportsAddons` is false for a plan's service-type provider:

- Plan create/update rejects non-empty `allowedAddonIds`
- `GET /service-plans/{id}/addons` returns `[]`
- Order create and pricing preview reject `addonIds`
- Admin plan editor and Order Plan Step 1 hide addon UI

## Operating system gate (`compatibleOsImages`)

Addon scripts run on the customer's server, so each catalog addon declares the operating system images it works on in `compatibleOsImages` (exact ids such as `ubuntu-26.04`, globs such as `ubuntu-*`, or version comparisons such as `ubuntu>=24.04`; empty = every image). The list is sent on `POST /addons` and `POST /addons/{id}` and returned on addon responses and on `GET /service-plans/{id}/addons` (`PlanAddonOption.compatibleOsImages`).

- At order time the selectable images are narrowed to those compatible with **every** addon of the order (requested, plan-mandatory and implied children). Unlike the provider gate, an incompatible addon/image combination is **not** silently dropped: the order is rejected with 400 (`No operating system image is compatible with the selected add-ons: <names>` or `The selected add-ons are not compatible with <image>: <names>`). Pricing preview is not affected.
- On plan save, the plan's mandatory addons must leave at least one image for every provisioning option (400 otherwise); narrowing an addon's list is rejected with 400 when an active plan would be left without a usable image.
- In a [config change](./subscription-config-change.md#addons), only addons compatible with the server's image are offered; adding another one fails with `CONFIG_CHANGE_ADDON_INVALID`.

See [Customer operating system selection](./customer-os-image-selection.md).

## Implementation types

| Type     | Behavior                                                                                                                                                                      |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module` | Node submodule loaded via `DYNAMIC_ADDON_MODULES`; must implement `provision` / `teardown` and may declare `configFields` and optional `nestModule` HTTP                      |
| `script` | Script template interpolated then appended after the primary cloud-init user-data at provision time; an optional metrics script feeds [Service metrics](./service-metrics.md) |

## Configuration

Addon config mirrors [script environment variables](./scripts.md) (script addons) and provider-declared fields (module addons). Secrets use the same AES-256-GCM JSON column transformer as script defaults and service-type provider defaults.

### Schema (`configSchema.environmentVariables`)

Each field may define:

- `key` / `label` / optional `description`
- `showInOrderForm`, customer-visible on Order Plan Configuration step (selection happens in Step 1). Customers can only set fields that are shown; the API refuses any other key
- `options` (built-in modules only): fixed choices, shown as a select; any other value is refused
- `useRandomDefault` (+ length ≥ 21, optional special chars), server generates when still empty after merge
- `hasDefault`, computed from static default or random flag (never expose values to customers)

| Type     | Who owns the field list                                                                                                                                        |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `script` | Admin edits env-var rows in the Add-ons page                                                                                                                   |
| `module` | Registered module’s `configFields`; snapped into `configSchema` on create/update (admin does not free-edit the list). Missing module at write time is rejected |

Encrypted `configDefaultValues` store admin static defaults (partial update merges / empty clears). List responses omit decrypted defaults; GET by id returns them for editing.

### Resolve order (order create)

1. Admin defaults
2. Customer `addonConfigs[addonId]` (allowlisted keys only)
3. Random fill for `useRandomDefault`
4. Fail if any declared key is still empty

Resolved map is stored encrypted on `billing_subscription_addons.configSnapshot`.

### Injection

- **Scripts:** `scriptTemplate` is interpolated with `{{env.KEY}}` (same helper as custom script), then appended.
- **Modules:** `configSnapshot` is passed on `AddonLifecycleContext` to `provision` / `teardown`.

## Pricing

Optional `basePrice` (non-negative) with `priceIntervalType` / `priceIntervalValue`. Rates are converted to the plan billing period (hour/day/month/year) and appear as separate invoice line items. Zero is valid (free addon). Config values do not affect price.

`basePrice` is the EUR price. Other currencies use an explicit base price (`prices: [{ currency, amount }]` on create / update; replaces all when sent) or are derived from `basePrice` at the ECB rate of the day. Admin responses carry `prices` and `currencyPrices` (effective price per relevant currency, `amount: null` without a rate); addon meter overrides take their own `prices`. Deleting an addon removes its explicit prices. See [Service types and plans](./service-types-and-plans.md#prices-in-other-currencies).

Like plans, an addon can be priced in a **base currency** other than EUR (`baseCurrency`): `basePrice` is then entered in that currency (`baseCurrencyBasePrice` in admin responses), the EUR `basePrice` is derived at the ECB rate of the save day and the entered price is kept as the explicit price of the base currency.

## Plan linkage

Stored in `providerConfigDefaults`:

| Key                 | Meaning                                                                   |
| ------------------- | ------------------------------------------------------------------------- |
| `allowedAddonIds`   | UUID array of customer-selectable catalog addons                          |
| `mandatoryAddonIds` | UUID subset of `allowedAddonIds`; always activated (cannot be deselected) |

Delete/deactivate of a catalog addon is blocked while active plans reference it, while any subscription addon rows still reference it (including inactive history), or while it is a child addon of another addon, a script or an integrated stack (see [Child addons](#child-addons)).

`GET /service-plans/{id}/addons` returns each option with `mandatory: true|false` so the Order Plan UI can lock required addons, plus its effective `childAddons` (`{ addonId, mandatory }`). Mandatory children of allowed addons and of the plan's provisioning options are listed as well; entries the plan does not allow itself carry `onlyAsChild: true` and can only be ordered together with their parent.

On plan save, mandatory child addons (transitively) of every allowed addon and of every provisioning option are added to `allowedAddonIds`, so the usual plan checks (provider support, provider compatibility, one-time plans) cover them too.

### Order merge

On order create and pricing preview, the server expands the client `addonIds` server-authoritatively: the mandatory child addons of the chosen provisioning option, the plan `mandatoryAddonIds` and the requested addons are the roots, and every root is followed by its child addons (parent before child). Mandatory IDs are always included regardless of the client payload; clients cannot omit a mandatory addon or a mandatory child addon. Mid-life addon add follows the same rules (see [Subscription Config Change](./subscription-config-change.md#addons)).

When the effective provider (from customer selection or plan pin) is incompatible with a selected addon, pricing preview marks the line with `invalid: true`, excludes it from totals, and order create silently omits that addon. Mandatory addons incompatible with the chosen provider are omitted as well — operators should avoid configuring plans where a mandatory addon only supports a subset of allowed providers.

### Integrated stacks and Containers

The first-party **Containers** module (`moduleKey`: `container-manager`) is an [integrated add-on](#integrated-add-ons): its catalog addon always exists, but nothing attaches it to plans. Admins decide whether to offer it, either in the plan's addon lists or as a child addon of the integrated stack (see [Child addons](#child-addons)). Existing plans keep their stored addon lists, so plans saved while the old automatic rule applied still list Containers as allowed and mandatory until an admin changes them. See [Containers](./container-manager.md).

## Integrated add-ons

First-party add-on modules (Containers, DNS, Domain, Antivirus, Updates, Network, Interconnect, Application Store, Backups, Alerts) are **integrated add-ons**. A module declares it through `integratedCatalogAddon` (`key`, `name`, `description`); on startup (in the process that runs migrations, after them) Decabill makes sure every tenant has exactly one catalog addon for it:

- missing: it is created (`implementationType: module`, the module key, price `0` monthly, config defaults from the module) and `addon.created` is sent;
- present: the existing catalog addon of the module is adopted (the one with the declared key first, else the oldest) with its configuration, and re-activated if needed (`addon.updated`). Further catalog addons of the same module stay regular addons;
- the declared key is used by an unrelated addon: `<key>-integrated` is used instead.

Integrated addons (`integrated: true` in the API) are always active and cannot be deleted; their key, implementation type and module key cannot be changed (400). Everything else (name, description, prices, config defaults, compatibility, child addons, meters) is configurable. Being in the catalog does not offer them: plans only offer them when admins add them to the plan's addon lists or as child addons. In the console they show as "Module (integrated)", without a delete action; bulk deactivate and delete skip them.

## Child addons

Catalog addons, scripts and integrated stacks can include further catalog addons as **child addons**. Selecting the parent also selects its children:

| Kind      | Behavior                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------- |
| Optional  | Preselected with the parent; can be deselected. Ordered only when the plan allows the addon        |
| Mandatory | Always selected with the parent and locked; implicitly allowed even when the plan does not list it |

### Where children are configured

| Parent           | Stored in                                                                   | Edited via                                                                     |
| ---------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Catalog addon    | `childAddonIds` / `mandatoryChildAddonIds` on the addon                     | `POST /addons`, `POST /addons/{id}`                                            |
| Script           | `childAddonIds` / `mandatoryChildAddonIds` on the config                    | `POST /scripts`, `POST /scripts/{id}`                                          |
| Integrated stack | `childAddonIds` / `mandatoryChildAddonIds` on the stack's integrated script | `POST /scripts/{id}` (deprecated: `PUT /integrated-stacks/{key}/child-addons`) |

`mandatoryChildAddonIds` must be a subset of `childAddonIds`. Children must be active catalog addons of the tenant. Validation rejects (400) self references, cycles, nesting deeper than **5** levels and more than **50** direct children. Omitting both lists on update keeps the stored children.

Code modules can declare children by catalog addon key (`childAddons: [{ addonKey, mandatory }]`, see [Dynamic provider plugins](./dynamic-provider-plugins.md#child-addons)):

- **Addon modules** (`DYNAMIC_ADDON_MODULES`) and **Script modules** (`DYNAMIC_SCRIPT_MODULES`): declared children are added to the stored ones and shown locked (`declaredChildAddons` in the admin responses). Admins can add further children.
- **External integrated stacks** (`DYNAMIC_INTEGRATED_STACK_MODULES`): a declaration replaces the children of the stack's integrated script and makes them read-only (`childAddonsEditable: false`). First-party stacks and external stacks without a declaration stay editable.

Declared keys are resolved per tenant at runtime; keys without an active catalog addon are skipped with a warning. When the same child appears in several lists, mandatory wins.

### Plan settings

In the plan editor, ticking a parent addon or provisioning option also ticks its children. Optional children can be unticked again; mandatory children stay locked. On save, mandatory children are added to `allowedAddonIds` (see [Plan linkage](#plan-linkage)).

### Ordering

- Mandatory children of every selected addon and of the chosen provisioning option are always added, even when the plan was saved before the child link existed.
- Optional children are added only when the customer keeps them selected and the plan allows them.
- One-time plans and providers without addon support (`supportsAddons: false`) skip child addons, so such orders behave as before.
- Provisioning runs parent first: the scripts and module hooks of child addons run after their parent addon.

Customers see child addons in the Order Plan wizard right below their parent; mandatory children are locked while the parent is selected.

### Deleting and deactivating

An addon cannot be deleted or deactivated while it is a child of another addon, a script or an integrated stack (400 naming the parents). Remove the link first.

### Webhooks and permissions

There are no new webhook events; the `addon.updated` payload is unchanged. Editing child addons needs `catalog:admin` (admins and managers), the order endpoints need `catalog:read`. No new scope.

## First-party module: Containers

Builtin first-party contributor module (`@decabill/container-manager`, with its console part `@decabill/container-manager-console`). Registered with the addon module registry (alongside `DYNAMIC_ADDON_MODULES`). Provision/teardown are readiness no-ops; diagnostics run over SSH when the subscription addon is `active`. Declares a service-details tab (`id: container-manager`, order `100`). Code modules may also export `nestModule` to ship HTTP. Details: [Containers](./container-manager.md).

## First-party module: DNS

Included contributor (`@decabill/dns-manager`, with its console part `@decabill/dns-manager-console`); module key `dns-manager`; an [integrated add-on](#integrated-add-ons) (catalog addon registered automatically, always active, not deletable). Declares the service-details tab `DNS` (`id: dns-manager`, order `110`) where customers manage records of subdomains and own domains. `provision` creates the generated subdomains of the plan's DNS zone offers; `teardown` releases subdomains (records deleted) and detaches customer zones. Its config fields (`DNS_DEFAULT_ACCESS`, `DNS_RECORD_QUOTA`, `DNS_SUBDOMAIN_LIMIT`, `DNS_ALLOW_CUSTOMER_ZONES`) are admin defaults only and hidden from the order form; order-time values are never used for limits. Details: [DNS](./dns-manager.md).

## First-party module: Domain

Included contributor (`@decabill/domain-manager`, with its console part `@decabill/domain-manager-console`) that delivers services whose provider is a registrar. Module key `domain-manager`, tab `domain` (order `10`), scopes `domains:read|write|admin` and `domain_contacts:read|write|admin`, navigation entries `registered-domains` and `domain-contacts` for customers and admins; an [integrated add-on](#integrated-add-ons). It requires the DNS add-on (`requiredModules`) and declares `serviceKinds: ['domain']`, so it is part of every domain plan and never offered on server plans. The registrars are providers of the kind `domain`, registered like server providers. Details: [Domains](./domains.md).

## First-party modules: Antivirus, Updates, Network

Three host management modules, built and registered like the Containers add-on (own contributor modules, [integrated add-ons](#integrated-add-ons), compatible with the built-in provisioning images `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9`):

| Module             | Module key        | Tab (order)               | Scopes                              | Details                         |
| ------------------ | ----------------- | ------------------------- | ----------------------------------- | ------------------------------- |
| Antivirus (ClamAV) | `antivirus`       | `antivirus` (`120`)       | `antivirus:read\|write\|admin`      | [Antivirus](./antivirus.md)     |
| Updates            | `update-manager`  | `update-manager` (`130`)  | `system_updates:read\|write\|admin` | [Updates](./update-manager.md)  |
| Network            | `network-manager` | `network-manager` (`140`) | `network:read\|write\|admin`        | [Network](./network-manager.md) |

- **Install:** activation installs the module's tooling in the background, after cloud-init, through the node agent or SSH, holding the host package lock that all add-on installs share (`/run/decabill-pkg.lock`). The tab also offers the install when the tooling is missing.
- **Removal:** like the Containers add-on, deactivation leaves the tooling on the server and only the tab and API disappear; Decabill only stops its own timers. There is no uninstall action while the add-on is active; each module has a config field (`ANTIVIRUS_UNINSTALL_ON_DEACTIVATION`, `UPDATES_UNINSTALL_ON_DEACTIVATION`, `NETWORK_UNINSTALL_ON_DEACTIVATION`, default `false`) that runs the uninstall on a mid-life deactivation. It never runs when the whole subscription ends (the server is deleted). Firewall rules and routes in effect are never removed.
- **Long runs** (scans, package upgrades) run as transient systemd units on the server, so they survive dropped connections; Decabill polls their state.

## First-party module: Interconnect

Private networks across a customer's servers and external devices (WireGuard mesh, hub and spoke, GRE, gretap or VXLAN links, dynamic routing with FRR, peering between customers), built and registered like the host management modules (own contributor module, [integrated add-on](#integrated-add-ons), same built-in provisioning images). Module key `interconnect`, tab `interconnect` (order `150`), scopes `interconnect:read|write|admin`. It is the first module that uses the generic contract fields below: `requiredModules: [{ moduleKey: 'network-manager' }]` (the Network add-on is ordered with it and cannot be removed while it stays), `readiness` of the Network add-on (non-blocking join) and the `navigationEntries` `networks` for the customer and admin **Networks** areas. Config fields `INTERCONNECT_CUSTOMER_ACCESS` (`write`) and `INTERCONNECT_UNINSTALL_ON_DEACTIVATION` (`false`). Details: [Interconnect](./interconnect.md). Other modules can claim ports between the members of a network through `INTERCONNECT_API`; Containers uses it for swarms and adds the navigation entry `swarms` for customers and admins.

## First-party module: Backups

Encrypted backups of a service to storage of the customer (S3, SFTP, FTPS, FTP, WebDAV) and their restore, built and registered like the host management modules (own contributor module, [integrated add-on](#integrated-add-ons), same built-in provisioning images). Module key `backup-manager`, tab `backups` (order `115`), scopes `backups:read|write|admin`, `navigationEntries` `backups` and `backup-targets` for customers and admins. `optionalModules` are the Containers add-on and the Application Store: when active, their projects, volumes and applications can be selected. `canDeactivate` refuses the removal while a restore runs; existing backups stay restorable afterwards. Config field `BACKUPS_UNINSTALL_ON_DEACTIVATION` (`false`). Details: [Backups](./backups.md).

## First-party module: Alerts

Alerts on the values, usage and conditions of a service with channels and presets, built and registered like the host management modules (own contributor module, [integrated add-on](#integrated-add-ons), same built-in provisioning images). Module key `alert-manager`, tab `alert-manager` (order `90`), scopes `alerts:read|write|admin`, `navigationEntries` `alert-channels` and `alert-presets` for customers and admins. It needs no other add-on. Providers and modules can declare predefined alerts with `alertRules` and add their own values with a dataset provider. Details: [Alerts](./alerts.md).

## Module dependencies and runtime guards

Code modules (`BillingAddonModule`) can declare generic runtime rules. Any module can use them; the host evaluates them, no module needs to know another module's internals.

| Contract field                                          | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `requiredModules: [{ moduleKey }]`                      | Hard dependency on another module on the same service. The tenant's active catalog add-on of that module (the integrated one first) becomes a locked **dependency** child (`dependency: true` on child links, `requiredModules` in `GET /addons/modules`). It is selected together with the dependent at order and config-change time (implicitly allowed like a mandatory child, also on plan save), provisioned **before** the dependent and torn down **after** it. Removing the dependent never removes the required module; removing the required module while the dependent stays is rejected with `CONFIG_CHANGE_ADDON_REQUIRED` naming the dependent. |
| `optionalModules: [{ moduleKey }]`                      | Soft dependency: modules the module integrates with when they are active on the same service. They are never selected, required or ordered automatically (`optionalModules` in `GET /addons/modules`); the module checks at runtime whether they are active (e.g. the [Application Store](./application-store.md) publishes hostnames through the DNS add-on when it is there).                                                                                                                                                                                                                                                                               |
| `guards.canActivate(ctx)` / `guards.canDeactivate(ctx)` | Module checks returning `{ allowed: true }` or `{ allowed: false, code, message }`. They run at order time (`phase: 'order'`, after the provider and OS compatibility filter), in config changes (`'config-change'`) and again in the worker right before provisioning or teardown (`'execution'`). `ctx.activeModuleKeys` is the state after the change. A refusal, an error or a guard slower than 5 s rejects the change with `ADDON_GUARD_REFUSED` and the module's message. Subscription teardown never runs removal guards.                                                                                                                             |
| `readiness(ctx)`                                        | `ready`, `pending` or `failed` for one service (e.g. the module's tooling is installed). Dependents wait for it in the background through `AddonRuntimeGuardService.whenReady(subscriptionId, itemId, moduleKey, { timeoutMs, intervalMs })` instead of blocking provisioning (config-change jobs are reclaimed after 15 minutes). Omitted = always ready.                                                                                                                                                                                                                                                                                                    |

A module add-on whose required module is not part of the selection (no active catalog add-on of the module, or it is incompatible with the provider or operating system) is refused with `ADDON_GUARD_REFUSED`. The config change eligibility (`GET /subscriptions/{id}/config-change/eligibility`) lists active add-ons that cannot be removed on their own in `lockedAddons` (`addonId`, `code`, `reason`); the console shows them locked with the reason, and the admin child add-on picker shows required modules locked as "Required by the module".

## Navigation entries

A code module can contribute its own sidebar areas (e.g. a customer page that spans several services) with `navigationEntries`, without touching the host:

| Field            | Meaning                                                                                                                                                                            |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`             | Lowercase slug (`^[a-z][a-z0-9-]{0,63}$`); route segment and console page key                                                                                                      |
| `area`           | `customer` (listed in the dashboard's **Modules** tab, searchable cards with the title and description of the page; a card opens it) or `admin` (shown in the **Extensions** area) |
| `label`          | Fallback label (max. 100 characters); the console prefers the localized label of its page                                                                                          |
| `icon`           | Bootstrap icon name without `bi-` (e.g. `diagram-3`)                                                                                                                               |
| `order`          | Sort key (ties by id)                                                                                                                                                              |
| `isVisible(ctx)` | Optional own rule (`ctx: { userId, isAdmin }`), replaces the default below                                                                                                         |

**Visibility.** By default a customer entry is shown while at least one active, orderable plan offers an add-on of the module (listed in the plan, or added by a provisioning option or another add-on), even before a service uses it, so customers can prepare the basics first (e.g. backup targets); it also stays while one of their services has a pending or active add-on of the module. Contributors that let customers prepare something without a service check the same rule with `AddonOfferingService.assertAvailable(userId, moduleKey)` (`403`, `code: ADDON_NOT_OFFERED`). An admin entry is shown to admins and managers while an active catalog add-on of the module exists and at least one service uses it. Admin entries are never resolved for customers, whatever a module rule returns. A module rule that throws, returns anything but `true` or takes longer than 2 seconds hides its entry. Invalid entries are skipped; when two modules use the same `area` and `id`, the first registered module wins.

**API.** `GET /contributor/navigation` (scope `subscriptions:read`, every role) returns the entries of the signed-in user: `{ customer: [{ id, label, icon, order, moduleKey }], admin: [...] }`, sorted by `order`, then `id`. No counts or other data are included.

**Console.** The add-on's console contributor registers a page per entry id (`pages: { <id>: { area, routes, label?, title? } }`). The host mounts it under `/addons/<id>` (customer) or `/administration/extensions/<id>` (admin, behind the admin guard) and lists a customer area in the dashboard's **Modules** tab (admin areas in the sidebar's **Extensions**) only when the backend lists the entry **and** the console has a page for it; customer pages carry a **Back to dashboard** link to that tab. Opening a page whose entry is not listed for the user redirects to the dashboard (customer) or the administration. The entries load after sign-in and reload after add-on and service events (activation, deactivation, catalog changes, provisioning, config changes, cancellation). The static contributor `routes` and `navItems` still work but are deprecated.

## Order and lifecycle

1. Customer selects addons → `addonIds` + optional `addonConfigs`; the server adds mandatory and kept optional child addons
2. Rows created as `pending` with price/name snapshots and resolved `configSnapshot`, parents before their children
3. After successful server provision → interpolated scripts already in user-data (parent first); module `provision` → `active` + `addon.activated`
4. On subscription teardown → module `teardown` → `inactive` + `addon.deactivated`
5. Failures emit `addon.provision_failed` / `addon.teardown_failed` (webhook + email)

### Mid-life changes

Addons can also be added to or removed from a running subscription:

- **Add:** mandatory child addons of the added addons come along. A `pending` row is created for every addon that is not already pending or active, then the module `provision` runs, or the interpolated `scriptTemplate` is executed over SSH (`root`, port 22, item SSH key). Exit code `0` activates the row; anything else fails it and aborts the batch.
- **Remove:** mandatory child addons of the removed addon are removed too, unless something else still requires them. Removing an addon that is still required (plan-mandatory, mandatory child of the provisioning option or of another active addon) is rejected with `CONFIG_CHANGE_ADDON_REQUIRED`. The row goes to `tearing_down`, then module `teardown` runs, or the interpolated `deprovisionScriptTemplate` is executed over SSH. **Empty / null `deprovisionScriptTemplate` = status-only** (no SSH undo): the row still becomes `inactive` and `configSnapshot` is cleared. Operators who need remote cleanup must supply a reverse script.
- **Subscription teardown:** a configured `deprovisionScriptTemplate` also runs before the server is deleted, and is skipped when the item has no SSH key or no reachable public IP.

Customer-facing notifications carry generic messages; script output, config values, and keys are never logged or published.

| Variable                               | Default  | Purpose                                  |
| -------------------------------------- | -------- | ---------------------------------------- |
| `BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS` | `120000` | Hard stop for a remote addon script (ms) |

Ops checklist for mid-life addon remove and related env knobs: [Subscription Config Change → Operations](./subscription-config-change.md#operations).

## Admin API

| Method          | Path                                    | Purpose                                               |
| --------------- | --------------------------------------- | ----------------------------------------------------- |
| GET/POST        | `/addons`                               | List / create                                         |
| GET/POST/DELETE | `/addons/{id}`                          | Get / update / delete                                 |
| GET/POST        | `/addons/{id}/meters`                   | List / attach usage meters                            |
| POST/DELETE     | `/addons/{id}/meters/{meterId}`         | Update override / detach                              |
| GET             | `/addons/modules`                       | Registered modules + declared meters and child addons |
| GET             | `/integrated-stacks`                    | Deprecated: integrated stacks with their child addons |
| PUT             | `/integrated-stacks/{key}/child-addons` | Deprecated: use `POST /scripts/{id}` instead          |

Addon responses embed attached meters (optional unit-price and included-usage overrides). Module addons sync declared meters as required (`source=module`) on create/update; required meters cannot be detached. See [Usage meters](./usage-meters.md).

## Customer API

| Method | Path                         | Purpose                                                                                                                                       |
| ------ | ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| GET    | `/service-plans/{id}/addons` | Orderable addons (`orderFields`, `childAddons` and `onlyAsChild` included; no secret values). Optional `?provider=` filters by compatibility. |
| POST   | `/pricing/preview`           | Include `addonIds` for live totals; incompatible addons return `addonLines[].invalid` and are excluded from totals                            |
| POST   | `/subscriptions`             | Include `addonIds` + optional `addonConfigs`; incompatible addons are omitted server-side                                                     |

## Notifications

See [Webhooks](./webhooks.md) and [Email notifications](./email-notifications.md) for `addon.*` events, including `addon.collection_failed` (webhook-only).

## Related documentation

- [Containers](./container-manager.md) Docker host diagnostics addon and service tab
- [DNS](./dns-manager.md) DNS zones addon and service tab
- [Domains](./domains.md) Domain addon and registrars
- [Service details](./service-details.md) Tabs and extension registry
- [Dynamic provider plugins](./dynamic-provider-plugins.md) `DYNAMIC_ADDON_MODULES` and `configFields`
- [scripts](./scripts.md) Env var and random default pattern
- [Customer operating system selection](./customer-os-image-selection.md) OS images and compatibility lists
- [Service types and plans](./service-types-and-plans.md) Catalog attachment of addons to plans
- [Subscriptions](./subscriptions.md) Addon lifecycle on subscription orders
- [Usage meters](./usage-meters.md) Meter attachments on addons and scoped usage billing
