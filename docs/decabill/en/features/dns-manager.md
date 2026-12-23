<!-- nav: DNS Manager -->

# DNS Manager

DNS zones of the operator and of customers, managed through a DNS provider. Decabill uses them for the host names of provisioned services and, with the **DNS Manager** add-on, lets customers manage records of their service in a **DNS Manager** tab.

## Overview

- **DNS providers** are pluggable. The built-in provider is `cloudflare`; further providers are loaded from `DYNAMIC_DNS_PROVIDERS` (see [Dynamic Provider Plugins](./dynamic-provider-plugins.md#dns-providers)). `BILLING_DEFAULT_DNS_PROVIDER` selects the provider per tenant (default `cloudflare`).
- **DNS zones** are managed under **Administration → Providers → DNS** (route `/administration/dns-zones`). The Providers page has two tabs: **Plans** (service types) and **DNS**.
- One platform zone per tenant can be the **service hostname zone**: generated host names of provisioned services (`<hostname>.<zone>`) are created there. See [Server provisioning](./server-provisioning.md#tls-and-dns).
- The **DNS Manager** add-on (module key `dns-manager`) adds a **DNS Manager** tab to the [service details](./service-details.md). Customers manage records of subdomains under platform zones and of their own domains.
- Provider credentials are read per call inside the tenant context, so tenant overrides apply without a restart and each tenant can use its own provider account.

## DNS providers

`GET /admin/billing/dns/providers` lists the registered providers with `type`, `displayName`, `configured`, `isDefault` and `capabilities` (`recordTypes`, `zoneCreation`, `proxied`).

### Cloudflare

| Setting                 | Purpose                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | API token. Needs **Zone → DNS → Edit** on the zones Decabill manages; for customer zones also **Zone → Zone → Edit** on the account (create and delete zones) |
| `CLOUDFLARE_ACCOUNT_ID` | Account (32 hex characters) new customer zones are created in. Required only for creating zones at Cloudflare                                                 |

Both are tenant settings under **Administration → Settings → Providers → DNS** (group **Cloudflare**) and apply without a restart. The provider reference of a Cloudflare zone is its zone ID (32 hex characters). Cloudflare supports all record types listed below, zone creation and proxied records.

## DNS zones

| Field                     | Meaning                                                                                                                    |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `name`                    | Zone apex (lower case; internationalized names as punycode). Unique per tenant                                             |
| `kind`                    | `platform` (zone of the operator, may be shared by services) or `customer` (a customer's own domain). Shown as type marker |
| `providerType`            | DNS provider of the zone (default: `BILLING_DEFAULT_DNS_PROVIDER`)                                                         |
| `providerZoneRef`         | Reference of the zone at the provider (Cloudflare: zone ID)                                                                |
| `status`                  | `pending` (nameservers not delegated yet), `active` or `error`                                                             |
| `nameservers`             | Nameservers the domain must be delegated to (reported by the provider)                                                     |
| `isServiceHostnameZone`   | Service host names are created in this zone. At most one zone per tenant; setting it on a zone clears it on the others     |
| `allowCustomerSubdomains` | Plans may offer subdomains of this zone to the DNS Manager add-on                                                          |
| `ownerUserId`             | Customer zones: the customer the domain belongs to (optional)                                                              |
| `createdAtProvider`       | The zone was created at the provider by Decabill (only such zones can be deleted at the provider)                          |
| `description`             | Free text for admins                                                                                                       |

Customer zones can be neither the hostname zone nor offer customer subdomains.

### Adding a zone

The **Add zone** dialog (`POST /admin/billing/dns/zones`) supports three modes:

1. **Adopt by reference**: with `providerZoneRef`, the zone is read from the provider; its name must match `name`, so a name can never be bound to a different zone of the provider account.
2. **Look up by name**: without a reference, Decabill searches the provider account for a zone with that name.
3. **Create at the provider**: with `createAtProvider: true` and no existing zone, the provider creates it (requires `zoneCreation`). The zone stays `pending` until the domain is delegated to the shown nameservers.

The provider must be configured for the tenant. **Check at provider** (`POST …/zones/{id}/verify`) refreshes status and nameservers.

### Deleting a zone

`DELETE /admin/billing/dns/zones/{id}` is refused while services hold grants in the zone or service host names live in it. With `?deleteAtProvider=true` the zone is also deleted at the provider; this is only allowed for zones Decabill created there.

### Plan offers

A platform zone with `allowCustomerSubdomains` can be offered in plans (`GET` / `PUT /admin/billing/dns/zones/{id}/plans`, body `{ offers: [{ planId, labelMode }] }`). Each plan is listed once with a label mode:

| Label mode            | Console label       | Behavior                                                           |
| --------------------- | ------------------- | ------------------------------------------------------------------ |
| `generated`           | Generated           | A random label is created when the DNS Manager add-on is activated |
| `custom`              | Chosen by customer  | The customer claims a label of their choice in the DNS tab         |
| `custom_or_generated` | Chosen or generated | The customer chooses a label or lets Decabill generate one         |

Only services of an offering plan with an active DNS Manager add-on get subdomains of the zone.

## Service host names

Provisioning (immediate orders and [backorders](./backorders.md)) creates the A record `<hostname>.<zone>` in the tenant's service hostname zone. The item stores the zone (`dns_zone_id`) and the record ID (`dns_record_ref`), so teardown deletes the record from the zone it was created in, even after the hostname zone changed.

**Legacy configuration:** without a hostname zone, `CLOUDFLARE_ZONE_ID` and `DNS_BASE_DOMAIN` keep working as before. At startup, a tenant without any DNS zone adopts them once as a platform zone marked as hostname zone (idempotent; provider `cloudflare`). After that, manage the zone on the DNS page; the two settings are no longer needed.

## DNS Manager add-on

| Aspect       | Detail                                                                                          |
| ------------ | ----------------------------------------------------------------------------------------------- |
| Module key   | `dns-manager`                                                                                   |
| Type         | `module` (first-party contributor; also loadable via `DYNAMIC_ADDON_MODULES`)                   |
| Service tab  | `id: dns-manager`, label `DNS Manager`, `order: 110`                                            |
| Activation   | Creates one generated subdomain per plan offer in `generated` mode (within the subdomain limit) |
| Deactivation | Releases subdomains (all records under them are deleted) and detaches customer zones            |

The DNS Manager is an **integrated add-on**: Decabill keeps its catalog add-on in every tenant (registered on startup with price `0`; an existing catalog add-on of the module is adopted with its configuration). Integrated add-ons are always active and cannot be deleted; key, implementation type and module key are fixed. Name, description, prices, config defaults, compatibility, child add-ons and meters stay configurable. Being in the catalog does not offer it anywhere: attach it like any other add-on (see [Addons: Integrated add-ons](./addons.md#integrated-add-ons)), the same way as the [Container Manager](./container-manager.md).

The add-on is a **self-contained first-party contributor**, packaged like the Container Manager:

- **Backend** (`contributors/dns-manager`): `DnsManagerContributorModule` with the customer and admin DNS Manager controllers, the DNS Manager service, label holds and the add-on module definition. Platform DNS stays in the core (`dns/`): providers, zones, plan zone offers, zone grants and service host names. The DNS provider registry is a host singleton shared by both.
- **Console** (`contributors/dns-manager`): the `dnsManagerContributorUi` module with the service tab, its HTTP service, types and constants.

### Configuration

The limits come from the admin defaults of the catalog add-on. The fields are not shown in the order form, and order-time values are never used for limits. Values above the maximum are capped; invalid values fall back to the default. Admins are not bound by the subdomain limit.

| Field                      | Values            | Default | Meaning                                                     |
| -------------------------- | ----------------- | ------- | ----------------------------------------------------------- |
| `DNS_DEFAULT_ACCESS`       | `read` \| `write` | `write` | Access of new grants                                        |
| `DNS_RECORD_QUOTA`         | 0 to 1000         | `50`    | Maximum records per zone or subdomain                       |
| `DNS_SUBDOMAIN_LIMIT`      | 0 to 50           | `3`     | Maximum subdomains per service                              |
| `DNS_ALLOW_CUSTOMER_ZONES` | `true` \| `false` | `false` | Customers may add their own domains (at most 5 per service) |

### Grants and access

A service reaches DNS only through **grants**:

| Scope       | Zone kind | Covers                                               |
| ----------- | --------- | ---------------------------------------------------- |
| `zone`      | customer  | The whole customer zone                              |
| `subdomain` | platform  | One label of a platform zone and every name below it |

Each grant has its own access, `read` (**Read-only**) or `write` (**Writable**). In admin mode the tab is always writable, and admins can grant zones and subdomains, switch a grant's access and remove any grant. Customers can remove grants they created themselves (claimed and generated subdomains, own domains), not grants assigned by an admin.

### Customer actions

- **Copy domain**: the copy button (first in the button group next to the domain selection) copies the selected zone or subdomain; each record's menu offers **Copy name** (full domain of the record) and **Copy content**, also on read-only grants.
- **Add subdomain**: claim a label in a zone offered by the plan, following the label mode. Custom labels need at least 3 characters (letters, digits, single hyphens). Reserved labels are refused, for example `www`, `mail`, `api`, `admin`, `ns1`, `mx1` and other infrastructure names, as are labels already taken in the zone (including service host names in the hostname zone).
- **Generate** (label modes `generated` and `custom_or_generated`): runs automatically when the add dialog opens on a subdomain zone with an empty name (and when the zone changes); the button fills in a new free label and holds it for the service for 15 minutes; labels held by other services count as taken. Nothing is created until **Add subdomain** is clicked. Generating again replaces the hold.
- **Add own domain** (when `DNS_ALLOW_CUSTOMER_ZONES` is `true`): the zone is created at the tenant's default DNS provider and stays pending until the customer delegates the domain to the shown nameservers. Refused when the domain overlaps a zone Decabill already manages (same name, parent or child) or already exists in the provider account. Removing it deletes the zone at the provider as well.
- **Records**: list, add, edit and delete records of a grant (write access needed for changes).

### Records

| Rule       | Detail                                                                                         |
| ---------- | ---------------------------------------------------------------------------------------------- |
| Types      | `A`, `AAAA`, `CNAME`, `TXT`, `MX`, `SRV`, `CAA`, `NS` (limited to what the provider supports)  |
| Subdomains | `NS` is not allowed (no delegation inside a shared zone); names must stay within the subdomain |
| Protected  | `NS` and `SOA` of the zone apex are managed by the platform and cannot be changed              |
| TTL        | `1` (automatic) or 60 to 86400 seconds                                                         |
| Proxied    | `A`, `AAAA` and `CNAME` only, when the provider supports it                                    |
| Quota      | `DNS_RECORD_QUOTA` records per grant                                                           |

Record names are entered relative to the grant (`@` for its root). Before an update or delete, the record is read again from the provider and checked against the grant.

### Owned records

Records another add-on creates through the DNS Manager's internal module API (`DnsManagerModuleApi.ensureOwnedRecord`, `removeOwnedRecords`), for example the hostnames of [Application Store](./application-store.md) installations, are marked in `billing_dns_owned_records` (grant, provider record id, owner module and reference; no record contents). The tab shows them with a lock and the owner's name and without edit or delete; the API refuses changes with `403` and `code: DNS_RECORD_OWNED_BY_MODULE`, through every grant that covers the zone. The owner acts for the customer: records go only into grants the customer can write, the record quota applies, and an existing record of the same name is never taken over. Releasing a grant removes its rows with its records.

### Security

- Customer routes require ownership of the subscription (otherwise 404) and a live subscription status. Without an active DNS Manager add-on they answer 404.
- Suspended services: customer routes return 403; admins keep access (see [Service details: Suspension](./service-details.md#suspension)).
- Creating, changing and deleting records, claiming subdomains, adding domains and removing grants are limited to 30 requests per minute and client.
- Releasing a subdomain deletes its records first, so a later owner never inherits them.
- Provider errors are returned as generic messages; credentials never leave the server.

## API

| Audience | Method       | Path                                                                                            | Scope       |
| -------- | ------------ | ----------------------------------------------------------------------------------------------- | ----------- |
| Customer | GET          | `/subscriptions/{subscriptionId}/items/{itemId}/dns-manager` (overview: grants, offers, limits) | `dns:read`  |
| Customer | POST         | `…/dns-manager/subdomains` (`{ zoneId, label?, generate? }`)                                    | `dns:write` |
| Customer | POST         | `…/dns-manager/subdomains/suggest` (`{ zoneId }`: free label, held 15 minutes, nothing created) | `dns:write` |
| Customer | POST         | `…/dns-manager/zones` (`{ name }`)                                                              | `dns:write` |
| Customer | DELETE       | `…/dns-manager/grants/{grantId}`                                                                | `dns:write` |
| Customer | GET          | `…/dns-manager/grants/{grantId}/records`                                                        | `dns:read`  |
| Customer | POST         | `…/dns-manager/grants/{grantId}/records`                                                        | `dns:write` |
| Customer | PUT / DELETE | `…/dns-manager/grants/{grantId}/records/{recordId}`                                             | `dns:write` |
| Admin    | GET          | `/admin/billing/subscriptions/{subscriptionId}/items/{itemId}/dns-manager`                      | `dns:admin` |
| Admin    | POST         | `…/dns-manager/grants` (`{ zoneId, label?, access? }`), `…/dns-manager/zones`                   | `dns:admin` |
| Admin    | POST         | `…/dns-manager/grants/{grantId}` (`{ access }`)                                                 | `dns:admin` |
| Admin    | DELETE       | `…/dns-manager/grants/{grantId}`                                                                | `dns:admin` |
| Admin    | GET / POST   | `…/dns-manager/grants/{grantId}/records`                                                        | `dns:admin` |
| Admin    | PUT / DELETE | `…/dns-manager/grants/{grantId}/records/{recordId}`                                             | `dns:admin` |
| Admin    | GET          | `/admin/billing/dns/providers`                                                                  | `dns:admin` |
| Admin    | GET / POST   | `/admin/billing/dns/zones` (`?kind=`, `?search=`)                                               | `dns:admin` |
| Admin    | GET / POST   | `/admin/billing/dns/zones/{id}` (POST updates)                                                  | `dns:admin` |
| Admin    | DELETE       | `/admin/billing/dns/zones/{id}` (`?deleteAtProvider=true`)                                      | `dns:admin` |
| Admin    | POST         | `/admin/billing/dns/zones/{id}/verify`                                                          | `dns:admin` |
| Admin    | GET / PUT    | `/admin/billing/dns/zones/{id}/plans`                                                           | `dns:admin` |

Admin routes require the admin or manager role. Record bodies: `{ type, name?, content, ttl?, priority?, proxied? }` (`priority` for `MX` and `SRV`). See the OpenAPI spec for the response schemas.

### Personal access token scopes

| Scope       | Grants                                                                                 |
| ----------- | -------------------------------------------------------------------------------------- |
| `dns:read`  | Zones and records of the caller's services (DNS Manager tab)                           |
| `dns:write` | Records of the caller's services, claiming subdomains, adding and removing own domains |
| `dns:admin` | Zone administration, plan offers and every service's DNS (admins and managers only)    |

## Webhooks

| Event                                                                           | Payload                                                                                                  |
| ------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `dns_zone.created`, `dns_zone.updated`, `dns_zone.deleted`, `dns_zone.verified` | `id`, `name`, `kind`, `providerType`, `status`, `isServiceHostnameZone`                                  |
| `dns_zone.grant.created`, `dns_zone.grant.updated`, `dns_zone.grant.deleted`    | `id`, `subscriptionId`, `zoneId`, `scope`, `label` (subdomains only), `access`, `origin`                 |
| `dns_zone.record.created`, `dns_zone.record.updated`, `dns_zone.record.deleted` | `subscriptionId`, `grantId`, `zoneId`, `recordId`, `recordType`, `name`, `actor` (`admin` \| `customer`) |

Record content is never included (it may hold verification tokens). The events name customer domains and cannot be delivered to `GET` webhook endpoints. See [Webhooks](./webhooks.md#dns).

## Settings

Under **Administration → Settings → Providers → DNS** (tenant settings, no restart):

| Setting                        | Default      | Purpose                                                          |
| ------------------------------ | ------------ | ---------------------------------------------------------------- |
| `BILLING_DEFAULT_DNS_PROVIDER` | `cloudflare` | Provider for new zones and customer domains                      |
| `CLOUDFLARE_API_TOKEN`         | empty        | Cloudflare API token (secret)                                    |
| `CLOUDFLARE_ACCOUNT_ID`        | empty        | Cloudflare account for new zones                                 |
| `CLOUDFLARE_ZONE_ID`           | empty        | Legacy: zone of the service host names (group **Legacy**)        |
| `DNS_BASE_DOMAIN`              | empty        | Legacy: base domain of the service host names (group **Legacy**) |

Plugin providers add their own settings to this category. See [Environment configuration](../deployment/environment-configuration.md#provisioning-and-dns).

## Related documentation

- **[Server provisioning](./server-provisioning.md)** Service host names and TLS
- **[Addons](./addons.md)** Catalog add-ons and module keys
- **[Service details](./service-details.md)** DNS tab
- **[Service types and plans](./service-types-and-plans.md)** Providers page and plans
- **[Dynamic provider plugins](./dynamic-provider-plugins.md#dns-providers)** Custom DNS providers
- **[Webhooks](./webhooks.md)** Event delivery
