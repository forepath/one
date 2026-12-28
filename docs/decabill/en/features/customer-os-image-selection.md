<!-- nav: Customer OS Image Selection -->

# Customer operating system selection

## Purpose

Provisioned servers (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) are created from an **operating system image** that is resolved per order. Plans preselect an image, admins may let customers choose from a list of images at checkout, and scripts, addons and integrated stacks declare which images they work on, so a customer can only order combinations that work. The image is fixed once the server is ordered (same pattern as [customer provider selection](./customer-provider-selection.md) and [customer server type selection](../../../../libs/domains/decabill/backend/feature-billing-manager/docs/customer-server-type-selection.md)).

## Image ids

Images use a provider-neutral **canonical id** `<distribution>-<version>`, for example `ubuntu-26.04` or `debian-12`. Each provider maps it to its own image reference (Hetzner `ubuntu-26.04`, DigitalOcean `ubuntu-26-04-x64`; AWS and Azure resolve it per region when the server is created); plans, scripts and addons only ever store canonical ids.

When nothing else is configured, servers get **`ubuntu-26.04`**.

## Provider catalogs

`GET /service-types/providers/{providerId}/os-images?serviceTypeId=` (scope `catalog:read`) lists the images a provider offers: `id`, `providerImage`, `distribution`, `version`, `label` (e.g. "Ubuntu 26.04"), `architectures` (`x86`, `arm`) and optional `regions`.

- `GET /service-types/providers` marks providers with an image catalog with `supportsOsImageSelection: true` (all built-in providers). Other providers return an empty list and provision their own default image.
- AWS offers Ubuntu 22.04, 24.04 and 26.04 and Debian 12 and 13, Azure the same without Debian 12. The Enterprise Linux images are available at the other built-in providers; at dataforest, the images are those its live catalog lists.
- Deprecated images are never offered. Server types carry `architecture`, so only images available for the chosen server type (and region) are selectable.
- Catalogs are cached for `PROVIDER_OS_IMAGES_CACHE_TTL_SECONDS` (default 86400); the cache key carries a format version, so a changed id mapping applies right after an upgrade. When the provider API is unreachable, a static catalog with Ubuntu 22.04, 24.04 and 26.04 is used and cached for 5 minutes only.

## Compatibility lists

Scripts, addons and integrated stacks have `compatibleOsImages`. Each entry is one of:

| Form               | Examples                                                                   |
| ------------------ | -------------------------------------------------------------------------- |
| Exact id           | `ubuntu-26.04`, `debian-12`                                                |
| Glob               | `ubuntu-*`, `ubuntu-2?.04` (`*` any characters, `?` one character)         |
| Version comparison | `ubuntu>=24.04`, `debian>12`, `ubuntu<26.04`, `ubuntu<=26.04`, `debian=12` |

- An image is compatible when it matches at least one entry; an **empty list means every image**.
- Versions are compared numerically per segment (`22.04` < `24.04` < `26.04`) and only within the named distribution.
- At most 32 entries of 64 characters; entries are stored lower-case. Invalid entries are rejected with 400.
- The built-in provisioning (bare server and the integrated stacks Agenstra Controller, Agenstra Manager and Decabill Billing) works on `ubuntu>=22.04`, `debian>=12`, `rocky>=9`, `alma>=9`, `centos-stream>=9` (Ubuntu, Debian, Rocky Linux, AlmaLinux, CentOS Stream; see [Server Provisioning](./server-provisioning.md)). This is declared in code and shown read-only. The integrated Container Manager add-on is created with the same list. DigitalOcean's images map to the same ids as Hetzner's (`rockylinux-9-x64` is `rocky-9`, `almalinux-9-x64` is `alma-9`, `centos-stream-9-x64` is `centos-stream-9`), so one pattern covers all providers.

## Service plan fields

| Field                                      | Meaning                                                                                                       |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------- |
| `allowCustomerOsImageSelection`            | When true, checkout may send `requestedConfig.osImage`                                                        |
| `allowedOsImages`                          | Canonical ids customers may choose; empty = every image of the provider catalog. Cleared when the flag is off |
| `providerConfigDefaults.osImage`           | Plan default image (preselected at checkout, used when customers cannot choose)                               |
| `providerConfigDefaults.osImageByProvider` | Default image per provider (`{ [providerId]: imageId }`) when the plan offers several providers               |

Rules:

- Not allowed for plans without a service type; the flag needs a plan provider with an image catalog (400 otherwise).
- On save, every provisioning option of the plan (with the plan's mandatory addons and the option's mandatory child addons) must leave at least one image per provider, and the default image must be offered by the provider, be allowed and fit at least one option. Otherwise the plan is rejected with 400 naming the option. The default is a preference: options it does not fit preselect their newest compatible image.
- Narrowing the compatibility list of a script or addon is rejected with 400 when an active plan would be left without a usable image.
- `osImage` and `osImageByProvider` are visible to customers for preselection; the provider image reference never is.

Webhook (catalog, no email template): `service_plan.allowed_os_images_changed`.

## Order API (`POST /subscriptions`)

1. If `allowCustomerOsImageSelection` is false, `osImage` is stripped from `requestedConfig` and the server chooses the image.
2. The selectable images are: provider catalog (matching server type architecture and region) ∩ plan `allowedOsImages` (when the flag is on; empty = all) ∩ compatibility of the provisioning option ∩ compatibility of **every** selected addon (including mandatory addons and their children).
3. A requested image must be in that set. Without one, the plan default for the provider is preselected; if it is not selectable, the newest image of the same distribution, then the newest Ubuntu image.
4. Rejected orders (400): `No operating system image is compatible with the selected add-ons: <names>`, `The selected add-ons are not compatible with Ubuntu 24.04: <names>`, `osImage "<id>" is not available for this plan`.
5. The resolved image and its provider reference are stored in the subscription item's configuration snapshot (not visible to customers); clients cannot send a provider reference.

Cart checkout and accepted offers use the same rules. Prices do not depend on the image.

## After the order

- **Provisioning** creates the server from the stored image. Servers provisioned before this feature are recorded as `ubuntu-22.04`.
- **Server info** shows the image (`metadata.osImage`, `metadata.osImageName`).
- **Config change**: the image cannot be changed. The eligibility response carries `currentOsImage`, and only addons compatible with it are offered.
- **Backorders** re-resolve the image with the plan's current rules when they are retried.

## Billing console

Admins set the default image, the customer selection flag and the allowed images in the plan editor, and the compatibility lists on scripts and addons. When the plan allows it, the order wizard offers the selectable images (newest first) for the chosen provider, server type, provisioning option and addons.

## Related documentation

- [Service Types and Plans](./service-types-and-plans.md#customer-operating-system-selection)
- [Scripts](./scripts.md), [Addons](./addons.md)
- [Server Provisioning](./server-provisioning.md), [Subscription Config Change](./subscription-config-change.md)
- [Backend notes](../../../../libs/domains/decabill/backend/feature-billing-manager/docs/customer-os-image-selection.md)
