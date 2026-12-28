<!-- nav: Scripts -->

# Scripts

Admin-managed scripts for the `custom` service kind on provisioning-enabled service plans, in one catalog with the **integrated scripts** of the integrated stacks (see [Integrated scripts](#integrated-scripts)). Scripts reach a new server through cloud-init (inline user data or remote delivery, see [Server Provisioning](./server-provisioning.md)).

> **Renamed from "Cloud-Init configs".** The admin API moved from `/cloud-init-configs` to `/scripts`, order and plan configs use `scriptId` / `scriptIds` instead of `cloudInitConfigId` / `cloudInitConfigIds`, the add-on implementation type `cloud_init_script` is now `script`, and the service tab source `cloud-init` is now `script`. Stored data is migrated on upgrade (encrypted order snapshots are upgraded when read). Legacy environment variable names and `DYNAMIC_CLOUD_INIT_MODULES` are still read (see [Environment Configuration](../deployment/environment-configuration.md#remote-script-delivery-cloud-init)), and the console redirects `/administration/cloud-init-configs` to `/administration/scripts`.

## Multi-tenancy

Scripts are tenant-scoped, following the same pattern as [service types](./service-types-and-plans.md):

- Each row stores `tenant_id` with a unique `(tenant_id, key)` constraint.
- All repository queries filter by the request tenant from the `X-Tenant` header via `getRequiredTenantId()`.
- Admin list, create, update, and delete endpoints only touch configs in the current tenant.
- `GET /service-plans/{id}/scripts/{configId}/order-fields` returns 404 when the config is not on the plan or belongs to another tenant.
- Custom service plans must reference a config id that exists and is active in the same tenant. Validation runs when admins save service plans and again at order or provisioning time.

The billing console attaches `X-Tenant` from `billing.tenantId` on every API call. See [Multi-tenancy](./multi-tenancy.md).

## Overview

Scripts let operators define reusable provisioning templates without shipping a new product bundle. Each template supports three provisioning modes, plus `module` for integrated scripts:

| Mode                 | Description                                                                            |
| -------------------- | -------------------------------------------------------------------------------------- |
| `simple`             | Single Docker image with generated compose file (default)                              |
| `compose-template`   | Custom Docker Compose YAML with placeholder interpolation                              |
| `user-data-template` | Full cloud-init user-data bash script with placeholder interpolation                   |
| `module`             | Integrated script: the user data comes from the integrated stack's code (not settable) |

Templates also define host paths, port mapping, and an ordered list of environment variables. Service plans reference a template by id when `providerConfigDefaults.service` is set to `custom`.

The billing manager merges customer input with encrypted admin defaults at order time and generates cloud-init user data based on the selected provisioning mode.

## Integrated scripts

Integrated stacks (Agenstra Controller, Agenstra Manager, Decabill Billing and stacks loaded from `DYNAMIC_INTEGRATED_STACK_MODULES`, see [Dynamic provider plugins](./dynamic-provider-plugins.md)) are self-contained contributors. Decabill keeps one **integrated script** per registered stack in every tenant, so stacks and admin scripts form one list:

- It is created on startup when missing (`script.created`) and has provisioning mode `module`, `integrated: true` and the stack key as `moduleKey`. If the stack key is taken by an admin script, the integrated script gets the key `<stack key>-integrated`.
- It is always active and cannot be deleted. Its provisioning, OS compatibility, product fields (`productConfigFields`) and declared child addons come from the stack and are read-only; changing them (or deactivating) is rejected with 400.
- **Name**, **description** and **child addons** stay editable. The name and description are what customers see for the option in the order form and on the service page.
- Plans offer it as `integrated:<moduleKey>` (not `custom:<id>`); an integrated script can never be used as a `custom` option.
- When a stack is no longer loaded (an external module was removed), its integrated script stays in the list with `moduleAvailable: false`. Plans can no longer offer it and orders with it are rejected with 400.

The child addon settings of the former `billing_integrated_stack_settings` table were moved into these rows on upgrade.

## Template Placeholders

Compose and user-data templates support allowlisted placeholders:

| Placeholder          | Value                                                         |
| -------------------- | ------------------------------------------------------------- |
| `{{HOSTNAME}}`       | Provisioned host short name                                   |
| `{{FQDN}}`           | Host FQDN                                                     |
| `{{WORK_DIR}}`       | Application work directory                                    |
| `{{SSH_PUBLIC_KEY}}` | SSH public key from order config                              |
| `{{DOCKER_IMAGE}}`   | Configured Docker image (simple/compose modes)                |
| `{{CONTAINER_PORT}}` | Container port                                                |
| `{{HOST_PORT}}`      | Host port                                                     |
| `{{env.VAR_KEY}}`    | Resolved environment variable (must be defined on the config) |

Unknown placeholders are rejected when admins save a template.

## Environment Variables

Each variable stores metadata in plain jsonb on the config row:

| Field                       | Purpose                                                                                 |
| --------------------------- | --------------------------------------------------------------------------------------- |
| `key`                       | Environment variable name injected into the container                                   |
| `label`                     | Customer-facing label in the order form                                                 |
| `description`               | Optional help text                                                                      |
| `showInOrderForm`           | When true, the variable appears in the customer order modal                             |
| `hasDefault`                | When true, an admin default exists (the value itself is not returned in list responses) |
| `useRandomDefault`          | When true, a password-like value is generated at order time instead of a static default |
| `randomDefaultLength`       | Minimum 21; used when `useRandomDefault` is true                                        |
| `randomDefaultSpecialChars` | Include special characters in generated random defaults                                 |

Default values are stored in a separate encrypted column (`env_default_values`) using the same AES-256-GCM transformer as other billing secrets. Admin GET by id and create or update responses include decrypted defaults for edit workflows. List responses expose metadata only.

When `useRandomDefault` is enabled for a variable, the static default input is omitted and a password-like value is generated at order/provisioning time (minimum length 21, optional special characters).

## Service-detail tabs

Scripts can contribute tabs on the service details page for provisioned `custom` items (same extension model as addons and integrated stacks; see [Service details](./service-details.md)):

1. **Declarative** — `serviceTabs` jsonb on the config (`id`, `label`, `order`). Validated as lowercase slugs; `details` is reserved. Returned on admin script API responses and merged into item detail `tabs` with `source: script` and `moduleKey` set to the config `key`.
2. **Code modules** — `DYNAMIC_SCRIPT_MODULES` packages implementing `ScriptModule` (`key` must match the config key) may declare `serviceTabs` with optional `isVisible` hooks, plus optional `jobs`, `migrations`, and `nestModule` HTTP (code modules only; declarative jsonb cannot carry functions). See [Dynamic provider plugins](./dynamic-provider-plugins.md).

Frontend components still register by tab id in `SERVICE_DETAIL_TAB_REGISTRY`.

## Service plan product defaults

The billing console plan editor shows **Provider default config** for base server fields (`serverType`, geography, `firewallId`). Integrated stack settings and script environment variable plan overrides appear in **Product defaults** only when the selected customer options require them.

## Admin API

| Method | Path                                    | Auth  | Purpose                                                 |
| ------ | --------------------------------------- | ----- | ------------------------------------------------------- |
| GET    | `/scripts`                              | Admin | List configs (defaults masked)                          |
| POST   | `/scripts`                              | Admin | Create config                                           |
| GET    | `/scripts/{id}`                         | Admin | Get config with decrypted defaults                      |
| POST   | `/scripts/{id}`                         | Admin | Update config                                           |
| DELETE | `/scripts/{id}`                         | Admin | Delete config (blocked when referenced by active plans) |
| GET    | `/integrated-stacks`                    | Admin | Deprecated: integrated stacks with their child addons   |
| PUT    | `/integrated-stacks/{key}/child-addons` | Admin | Deprecated: replace the child addons of a stack         |

`GET /scripts` returns admin scripts and integrated scripts. Integrated scripts accept only `name`, `description`, `childAddonIds` and `mandatoryChildAddonIds` on `POST /scripts/{id}`. The `/integrated-stacks` endpoints read and write the same data and stay for existing API clients.

Changes publish the webhooks `script.created`, `script.updated` and `script.deleted` (ids and metadata only, never templates or environment variables; see [Webhooks](./webhooks.md)).

Customer order fields are loaded via `GET /service-plans/{planId}/scripts/{configId}/order-fields` (plan-scoped; see Customer Order Flow).

Schema details are in the [API Reference](../api-reference/README.md).

## Child addons

Scripts and integrated stacks can include catalog addons as **child addons** (`childAddonIds`, `mandatoryChildAddonIds` as a subset). When a customer chooses the provisioning option, mandatory children are always added to the order (even if the plan does not list them) and optional children are preselected if the plan allows them. Children must be active catalog addons; at most 50 direct children and 5 levels of nesting are accepted.

- **Scripts:** the lists are sent on `POST /scripts` and `POST /scripts/{id}` (omitting both keeps the stored lists). A script code module (`DYNAMIC_SCRIPT_MODULES`, matched by `key`) may declare further children; they are returned as `declaredChildAddons`, added to the stored ones and cannot be removed by admins.
- **Integrated scripts:** child addons are stored on the integrated script of the stack (`POST /scripts/{id}`, or the deprecated `PUT /integrated-stacks/{key}/child-addons`; scope `catalog:admin`, admins and managers). An external stack from `DYNAMIC_INTEGRATED_STACK_MODULES` that declares `childAddons` is read-only (`childAddonsEditable: false`); its declared children are returned as `declaredChildAddons`.

`GET /service-plans/{id}/order-provisioning-options` returns each option with its effective `childAddons`. See [Addons: Child addons](./addons.md#child-addons).

## Operating system compatibility

Each script has `compatibleOsImages` (`POST /scripts`, `POST /scripts/{id}`, `ScriptResponse`): the operating system images its template works on, as exact ids (`ubuntu-26.04`), globs (`ubuntu-*`, `ubuntu-2?.04`) or version comparisons (`ubuntu>=24.04`, `debian>12`, `ubuntu<26.04`, `debian=12`). An empty list means every image. Invalid entries are rejected with 400; at most 32 entries.

- Orders with the script only offer images that match; combined with the addons of the order, no matching image means 400.
- Narrowing the list is rejected with 400 when an active plan offering the script would be left without a usable image.
- The built-in provisioning (integrated stacks and bare servers) works on `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9`. Integrated scripts report the list of their stack read-only in `GET /scripts`; `GET /service-plans/{id}/order-provisioning-options` returns `compatibleOsImages` per option.

See [Customer operating system selection](./customer-os-image-selection.md).

## Admin UI

The **Scripts** page lives under Administration in the billing console, directly below **Providers** (`/administration/scripts`). It is one list of admin scripts and integrated scripts. Operators can create, edit, and delete templates and manage environment variables with the same add, reorder, and remove interaction used for ordering highlights on service plans.

Integrated scripts show the mode **Module (integrated)**. They have no Delete action and bulk Activate, Deactivate and Delete skip them. Their edit dialog shows a hint and, like integrated add-ons, the fields the stack defines as disabled controls (compatible operating systems with the matching images, provisioning mode **Module**, module key, Active); only the name, description and child addons are editable (child addons are read-only when an external stack declares them). A stack that is no longer loaded is marked as not available.

Compose and user-data templates are edited in Monaco-based code editors (YAML and shell syntax) that follow the Decabill Bootstrap theme in light and dark mode.

Default values are edited in password-style fields so values are not shown in list views.

The script editor has a field for the compatible operating systems (one entry per id, glob or version comparison); leave it empty for scripts that run on every image.

## Plan Linkage

Service plans can expose one or more provisioning options that customers choose at order time. Options are stored in `providerConfigDefaults.provisioningOptions`:

```json
{
  "provisioningOptions": [{ "type": "integrated", "service": "agenstra-controller" }, { "type": "integrated", "service": "agenstra-manager" }, { "type": "custom", "scriptId": "<uuid-a>" }, { "type": "custom", "scriptId": "<uuid-b>" }, { "type": "none" }],
  "serverType": "cx11",
  "region": "fsn1"
}
```

When the provider schema supports provisioning products, the plan editor shows the searchable **Customer-selectable options** list (search, select-all for the shown entries, selected count) with the integrated stacks (Agenstra Controller, Agenstra Manager, Decabill Billing and loaded external stacks), **No provisioning (bare server)** and each active script. New plans preselect every available integrated stack. Provider keys such as `serverType` and `region` continue to use the existing provider schema.

The **No provisioning (bare server)** checkbox adds `{ "type": "none" }` (option key `none`). It is offered when the provider `service` enum includes `none` (all built-in providers) and is never preselected. A plan may offer only this option. Orders then create a bare server: no preinstalled software stack and no script, only the SSH access baseline (see [Server Provisioning](./server-provisioning.md#bare-servers-no-provisioning)). Customers can select `none` only on plans that offer it.

`GET /service-plans/{id}/order-provisioning-options` returns the customer-facing option list (labels, descriptions and `childAddons`) for the order modal. Ticking an option in the plan editor also ticks its child addons; optional ones can be unticked, mandatory ones stay locked and are added to the plan's allowed addons on save.

## Customer Order Flow

When a customer orders a plan with provisioning options:

1. The console loads `GET /service-plans/{id}/order-provisioning-options`.
2. When more than one option exists, the customer selects one via `requestedConfig.provisioningOptionKey` (for example `integrated:agenstra-controller`, `custom:<uuid>` or `none`).
3. For custom options, the console loads `GET /service-plans/{planId}/scripts/{configId}/order-fields` for the selected config on the current plan.
4. Only variables with `showInOrderForm` appear in the order modal.
5. Fields with admin defaults (static or random) are optional (`required: false`) and expose `hasDefault: true` in the order-fields response. Default values are resolved server-side at order time and are not returned to customers.
6. Customer values are sent in `requestedConfig.env` as a string map.
7. The backend decrypts admin defaults, merges customer input, and rejects the order when a required variable has no value after merge.

Integrated and custom fieldsets are shown based on the selected option. When only one option is configured on the plan, the backend auto-selects it without requiring `provisioningOptionKey`.

The mandatory child addons of the chosen option are added to the order server-side (locked in the addon step); optional children are preselected and can be deselected. One-time plans and providers without addon support skip child addons.

## Provisioning

Custom cloud-init is built by `custom-configuration.utils`. Integrated stacks (Agenstra Controller, Agenstra Manager, Decabill Billing) are first-party **contributor modules**: each owns its user-data builder and registers with `IntegratedStackRegistryService` at Nest init. `ScriptDispatchService` sends `custom` templates through the jsonb path and integrated keys through the registry. Any registered stack is dispatched, including stacks from `DYNAMIC_INTEGRATED_STACK_MODULES`; unknown integrated keys fail closed (no silent fallback to agenstra-controller).

On providers with `supportsRemoteUserData` (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest), the built user data reaches the server through a bootstrap stub that fetches it from the billing API, so template size is no longer bound by the provider's user data limit. User-data templates must then start with a shebang (`#!`); other formats (for example `#cloud-config`) stay inline. See [Server Provisioning](./server-provisioning.md) (remote user data delivery).

Integrated service ids are `agenstra-controller` and `agenstra-manager` (option keys `integrated:agenstra-controller` / `integrated:agenstra-manager`). Legacy `controller` / `manager` values are accepted when reading older plan defaults, service-type schemas, or client requests (declared by the stacks as `legacyKeys`); persisted data (including `billing_service_types.config_schema` enums/`productServices`) is rewritten by migration `1775500000000_RenameIntegratedProvisioningServiceIds`.

### Automated image updates

The **subscription-item-update** background job SSHes to provisioned hosts and runs the stack module’s `buildUpdateCommand` (`docker compose up -d --pull=always` for first-party stacks; agent manager hosts also refresh their container isolation runtimes first, see [Server Provisioning](./server-provisioning.md#subscription-item-update-scheduler)). **Custom service items are skipped** because their runtime layout is defined per script (single compose service, optional user-data-only mode) and is not compatible with the bundled stack update command. Operators must roll out template or image changes to custom instances manually (re-provision, SSH, or a future template-specific update path). Unknown or tab-only integrated modules are skipped.

`workDir` must match `/opt/<segment>` with alphanumeric path segments; values are validated on admin save and quoted in generated bootstrap scripts.

### Simple mode

The generated user data:

1. Installs Docker CE on the host.
2. Writes a single-service `docker-compose.yml` under the configured work directory.
3. Injects resolved environment variables into the service definition.
4. Starts the stack on first boot.

### Compose-template mode

Uses the same bootstrap script as simple mode but writes an admin-authored Docker Compose template after placeholder interpolation instead of the built-in single-service compose file.

### User-data-template mode

Runs the admin-authored cloud-init user-data script after placeholder interpolation. Operators are responsible for the full provisioning logic in this mode.

The admin UI provides a **Load example** starter script that installs Docker, configures SSH, writes a compose file under `{{WORK_DIR}}`, and starts the stack. Extend the compose `environment` block with lines such as `API_KEY: {{env.API_KEY}}` after defining matching env variables on the config.

Custom stacks do not include Nginx or Let's Encrypt in v1. TLS termination is out of scope for this service kind.

## Related documentation

- **[Server Provisioning](./server-provisioning.md)** Provider provisioning and cloud-init overview
- **[Service Types and Plans](./service-types-and-plans.md)** Plan defaults and admin catalog
- **[Subscriptions](./subscriptions.md)** Order flow and `requestedConfig`
- **[Customer operating system selection](./customer-os-image-selection.md)** OS images and compatibility lists
- **[API Reference](../api-reference/README.md)** OpenAPI schemas
