# Customer OS image selection

Library-level notes for Decabill billing manager. Product docs: [customer-os-image-selection.md](../../../../../../docs/decabill/en/features/customer-os-image-selection.md).

## Purpose

Provisioned servers (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) used to be created from a fixed Ubuntu image. Each order now resolves an **operating system image** server-side: plan defaults preselect it, admins may opt in to **customer-selectable** images, and scripts, addons and integrated stacks declare which images they work on. The image is chosen once at order time and cannot be changed afterwards.

## Canonical image ids

Images are identified by a provider-neutral canonical id `<distribution>-<version>` (e.g. `ubuntu-26.04`, `debian-12`; lower-case, version digits separated by dots). Each provider maps it to its own image reference (Hetzner `ubuntu-26.04`, DigitalOcean `ubuntu-26-04-x64`). Plans, scripts, addons and subscription snapshots store canonical ids only; the provider reference is stored server-side in the item `configSnapshot` and never accepted from clients.

Default image when nothing else applies: **`ubuntu-26.04`** (`DEFAULT_OS_IMAGE_ID`).

## Compatibility patterns

Scripts, addons and integrated stacks carry `compatibleOsImages: string[]`. Each entry is one of:

| Form               | Examples                                                                   | Matches                                                                    |
| ------------------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Exact id           | `ubuntu-26.04`, `debian-12`                                                | That image only                                                            |
| Glob               | `ubuntu-*`, `ubuntu-2?.04`                                                 | Canonical ids (`*` any run of characters, `?` one character)               |
| Version comparison | `ubuntu>=24.04`, `debian>12`, `ubuntu<26.04`, `ubuntu<=26.04`, `debian=12` | Images of that distribution, versions compared numerically per dot segment |

- An image is compatible when it matches **at least one** entry. An **empty list means every image**.
- Grammar: `^[a-z0-9.*?-]+$` (id or glob) or `<distribution>(>=|<=|>|<|=)<version>`.
- Entries are trimmed, lower-cased and deduplicated; at most **32** entries of **64** characters. Invalid entries return 400 on create/update.
- Built-in provisioning (option `none` = bare server, and the integrated stacks `agenstra-controller`, `agenstra-manager`, `decabill-billing`) is compatible with `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (`BUILTIN_PROVISIONING_COMPATIBLE_OS_IMAGES`, code-declared and read-only). External integrated stack modules may declare `compatibleOsImages`; omitted means every image.

## Service plan fields

- **`allowCustomerOsImageSelection`** (boolean, default `false`) on `billing_service_plans`.
- **`allowedOsImages`** (`string[]`, default `[]`) — canonical ids customers may choose when the flag is true; **empty = every catalog image**. Cleared when the flag is false.
- **`providerConfigDefaults.osImage`** — plan default image (canonical id).
- **`providerConfigDefaults.osImageByProvider`** (`{ [providerId]: imageId }`) — default per provider when the plan offers several providers (customer provider selection). Falls back to `osImage`.
- `osImage` and `osImageByProvider` are customer-visible preselection keys of `providerConfigDefaults`; `osImageProviderRef` is always removed from plan defaults.
- Exposed on `ServicePlanResponse`, `CreateServicePlanDto`, `UpdateServicePlanDto`; public offerings (`PublicServicePlanOffering`) expose `allowCustomerOsImageSelection` only.

## Admin rules

- Not allowed for plans without a service type (`serviceTypeId: null`): 400.
- `allowCustomerOsImageSelection: true` requires at least one plan provider with OS image support (`supportsOsImageSelection` and a `getOsImages` hook): 400 otherwise.
- `allowedOsImages` entries and the defaults must be canonical ids (400). `osImageByProvider` may only name plan providers with OS image support.
- On plan save (`PlanOsImageValidationService.assertPlan`), for every provider with OS image support: the default image must be in the provider catalog, must be in `allowedOsImages` when the flag is on and the list is non-empty, and **every provisioning option** (with the plan's mandatory addons and the option's mandatory child addons) must leave at least one image; the default must fit at least one option (options it does not fit preselect their newest compatible image). Otherwise 400 (e.g. `No OS image on hetzner is compatible with provisioning option "<script name>" and its mandatory add-ons (...)`, `Default OS image "x" is not compatible with any provisioning option of this plan`). When a provider catalog cannot be read, the catalog checks for that provider are skipped (logged) instead of blocking the edit.
- Changing a script's or addon's `compatibleOsImages` re-validates the active plans that use it (`assertActivePlansStillValid`); narrowing it so that a plan would be left without a usable image returns 400 `Service plan "<name>" would become unorderable: ...`.

## Selectable set and preselection

For an order (`OsImageSelectionService.resolveOrderOsImage`) the selectable images are:

provider catalog (non-deprecated, matching the server type's `architecture` and the region) ∩ plan `allowedOsImages` (only when the flag is on; empty = all) ∩ compatibility of the provisioning option ∩ compatibility of **every** selected addon (requested, plan-mandatory and implied children).

The list is sorted newest first (Ubuntu first, then other distributions alphabetically). Preselection (`pickPreferredOsImage`): the plan default for the effective provider (`osImageByProvider[provider]`, else `osImage`, else `ubuntu-26.04`) when selectable; else the newest image of that default's distribution; else the newest Ubuntu image; else the newest image overall.

## Order API (`POST /subscriptions`, cart checkout, offers)

1. If **`allowCustomerOsImageSelection` is false**, `osImage` is removed from `requestedConfig`; the server preselects the image.
2. If **true**, client-supplied `requestedConfig.osImage` (canonical id) is kept and must be selectable.
3. `osImageProviderRef` from clients is always stripped; plan-level `osImageByProvider` is never merged into the item config.
4. The resolved `osImage` and its provider reference `osImageProviderRef` are stored in the item `configSnapshot` (encrypted, not exposed to customers).
5. Errors (400):
   - `No operating system image is compatible with the selected add-ons: <names>`
   - `The selected add-ons are not compatible with <label>: <names>` (requested image excluded by addons)
   - `osImage "<id>" is not available for this plan`
   - `No operating system image is available for the selected provisioning option on this plan`

Providers without OS image support skip the resolution entirely and provision their own default image. `POST /pricing/preview` is not affected (images do not change prices).

## Backorder retry

The stored `requestedConfigSnapshot` keeps the customer's sanitized `requestedConfig` (including `osImage` when the plan flag was on). `POST /backorders/:id/retry` strips `osImage` again when the plan's **current** flag is off, removes any stored image keys from the merged config and re-resolves the image against the plan's current rules. Backorders carry no addons, so only the provisioning option, the plan allow-list and the catalog restrict the image.

## Provisioning

`provision()` receives `osImage` (canonical id) and `osImageProviderRef` (catalog `providerImage`) in its config (`resolveProvisioningOsImageConfig`). Items ordered before this feature (or without a resolved image) get `ubuntu-26.04` and the snapshot records it. Hetzner and DigitalOcean use the stored reference when it is well-formed, else map the canonical id (`hetznerImageRefForCanonicalId`, `digitalOceanImageRefForCanonicalId`), else fall back to the default image (`resolveProvisioningImageRef`); free-form strings are never forwarded to the provider API.

Server info (`ServerInfoResponse.metadata`) now carries `osImage` (canonical id) and `osImageName` (display name) for Hetzner and DigitalOcean.

The migration `1799100000000_AddOsImageSelection` adds the columns and backfills `osImage: ubuntu-22.04` plus the provider reference (Hetzner `ubuntu-22.04`, DigitalOcean `ubuntu-22-04-x64`) on already provisioned items.

## Config change

The image cannot be changed after the order. `GET /subscriptions/:id/config-change/eligibility` returns `currentOsImage` (from the item `configSnapshot.osImage`) and `availableAddonIds` excludes addons whose `compatibleOsImages` do not match it. Adding such an addon returns 400 `CONFIG_CHANGE_ADDON_INVALID`. Subscriptions without a recorded image are not filtered.

## Catalog, caching and fallback

- `GET /service-types/providers/:providerId/os-images?serviceTypeId=` (scope `catalog:read`) returns `OsImageDto[]` (`id`, `providerImage`, `distribution`, `version`, `label`, `architectures`, optional `regions`, `deprecated`). Deprecated images are filtered out; providers without OS image support return `[]`. `serviceTypeId` resolves the provider credentials of that service type.
- `GET /service-types/providers` exposes `supportsOsImageSelection` (true for all built-in providers); `ServerTypeDto.architecture` (`x86` | `arm`) is used to filter images per server type.
- Hetzner reads `GET /v1/images?type=system`, DigitalOcean `GET /v2/images?type=distribution`, Vultr its `/os` list and Akamai (Linode) its public images. AWS and Azure offer a fixed list of Ubuntu and Debian versions whose image reference is resolved per region when the server is created. Catalogs are cached in Valkey per provider (`<prefix>:provider-os-images:<provider>`), TTL **`PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS`** (default 86400). The key carries no credential scope: only public system / distribution images are listed, which are the same for every account (no token or token derivative is stored or hashed). A fallback caused by rejected credentials (401/403) is never cached, so one service type's bad token cannot affect others.
- When the provider API fails, a static catalog of Ubuntu 22.04 / 24.04 / 26.04 is used and cached for only 5 minutes.
- Dynamic providers opt in with the metadata flag `supportsOsImageSelection: true` and the optional module hook `getOsImages(providerDefaults)`; without both, the provider offers no OS selection (fail closed).

## Webhooks

- `service_plan.allowed_os_images_changed` (catalog, webhook only, no email template): payload `{ servicePlanId, servicePlanName, tenantId, serviceTypeId, previousAllowCustomerOsImageSelection, previousAllowedOsImages, nextAllowCustomerOsImageSelection, nextAllowedOsImages }`. Emitted on create when the flag is on or the list is non-empty, and on update when the flag or the list (order-insensitive) changed.
- `subscription.provisioned` payload gains `osImage` (canonical id, `null` for providers without OS image support).

## Related code

- `src/lib/utils/os-image.utils.ts` — canonical ids, pattern grammar and matcher, preselection, config helpers (source of truth).
- `src/lib/services/os-image-selection.service.ts` — catalog access, selectable set, order resolution, plan checks.
- `src/lib/services/plan-os-image-validation.service.ts` — plan save and script/addon compatibility re-validation.
- `src/lib/utils/provider-os-images-cache.utils.ts` — Valkey cache and fallback TTL.
- `src/lib/contributors/hetzner/hetzner-os-images.utils.ts`, `src/lib/contributors/digital-ocean/digital-ocean-os-images.utils.ts` — provider catalogs and reference mapping.
- `src/lib/offers/services/subscription-order-preparation.service.ts` — order resolution; `src/lib/services/backorder.service.ts` — `retry`.
- `src/lib/services/subscription-config-change.service.ts` — eligibility and addon checks.
- `src/lib/controllers/service-types.controller.ts` — `getProviderOsImages`.
- Migration `apps/decabill/backend-billing-manager/src/migrations/1799100000000_AddOsImageSelection.ts`.
