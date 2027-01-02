<!-- nav: Domains -->

# Domains

Customers order, transfer, connect and renew domains like servers: through service plans, with an own subscription per domain. The **Domain** add-on holds all domain logic and works with every registrar; the DNS zone of a domain is kept by the [DNS](./dns-manager.md) add-on.

## Overview

- A service type is either for **servers** or for **domains**. Its provider decides: registrars are providers of the kind `domain`. Server and registrar providers cannot be mixed in one service type or plan.
- **One subscription per domain**: number, renewal, cancellation and invoice lines of its own. Domains can share a cart with servers.
- The **Domain** add-on (module key `domain-manager`) requires the **DNS** add-on. Both are part of every domain plan and cannot be removed; the Domain add-on is not offered on server plans.
- Customers can work with **their own registrar account** instead of the operator's, with a lower price if the plan has one.
- The **Domains** and **Domain contacts** pages do not need a service: they are available as soon as a plan offers domains.

### Architecture

- **Backend** (`libs/domains/decabill/contributors/domain-manager/backend`): a library of its own with controllers, services, entities, settings, background jobs and one root file (`domain-manager.contributor.ts`) that declares everything it adds.
- **Console** (`libs/domains/decabill/contributors/domain-manager/console`): a library of its own with the root file `domain-manager.contributor-ui.ts`, the service tab, the pages, the fields for orders and offers, their NgRx store, HTTP services, types and texts.
- **Registrars** are contributors of their own and register with `domainRegistrar` ([Building packages](./building-packages.md)). Customer registrar accounts, prices of plans and the public list of endings belong to the core.

## Registrars

| Registrar            | Provider ID            | Credentials                                                         |
| -------------------- | ---------------------- | ------------------------------------------------------------------- |
| OpenSRS              | `opensrs`              | `OPENSRS_USERNAME`, `OPENSRS_API_KEY`                               |
| Dynadot              | `dynadot`              | `DYNADOT_API_KEY`, `DYNADOT_API_SECRET`                             |
| ResellerInterface    | `resellerinterface`    | `RESELLERINTERFACE_USERNAME`, `RESELLERINTERFACE_PASSWORD`          |
| Cloudflare Registrar | `cloudflare-registrar` | `CLOUDFLARE_REGISTRAR_API_TOKEN`, `CLOUDFLARE_REGISTRAR_ACCOUNT_ID` |

OpenSRS, Dynadot and ResellerInterface also have a test system: `OPENSRS_SANDBOX`, `DYNADOT_SANDBOX`, `RESELLERINTERFACE_SANDBOX` (`true` or `false`).

Credentials are looked up in this order: the customer's own registrar account (never falls back when one was chosen), the defaults of the service type, the settings of the tenant or environment.

What a registrar or an ending cannot do is not offered in the console:

| Registrar            | Limits                                                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| OpenSRS              | No `.de`. No transfer lock and no WHOIS privacy for endings whose registries do not have them (for example `.eu`, `.nl`, `.at`, `.ch`, `.uk`)                                                                              |
| Dynadot              | DNS records can be managed only after the domain uses the Dynadot nameservers; no `SRV` records                                                                                                                            |
| ResellerInterface    | Privacy and lock depend on the ending                                                                                                                                                                                      |
| Cloudflare Registrar | Always uses the Cloudflare nameservers, so nameservers, transfer lock and transfer code are managed at Cloudflare. A domain must use the nameservers of its Cloudflare zone **before** it can be transferred to Cloudflare |

Endings whose registries need data the add-on does not ask for (company numbers, local presence) are left out at every registrar.

**Before selling:** check the resale terms of the registrar. Selling domains through an operator-owned Cloudflare account needs the written permission of Cloudflare. Customers using their own account are not affected.

## Setting up domain plans

1. Enter the credentials of the registrar under **Administration → Settings → Providers**, or on the service type.
2. Create a **service type** with the registrar as provider.
3. Create a **plan**. Domain plans bill **one year in advance**; other intervals are refused.
4. Enter **setup fee**, **first price** and **price** ([Setup fee and first price](./service-types-and-plans.md#setup-fee-and-first-price)). The purchase prices of an ending are read from the registrar once a day and are the base for margins.
5. Limit the **endings** (`domainTlds` in the provider defaults, separated by commas). Empty: every ending of the registrar.
6. Optional: allow **several registrars**. The customer picks one, or the registrar with the lowest renewal price is used.
7. Optional: allow or require **own registrar accounts** ([Customer cloud accounts](./customer-cloud-accounts.md)).

Endings and prices of a new plan are ready a few minutes after saving. Websites can show them without a sign-in ([public catalog](./service-types-and-plans.md#public-catalog)).

**Withdrawal:** consumers can normally withdraw from an order. Registrations cannot be returned to the registry, so consider **Disallow statutory withdrawal** on the service type and have the wording checked by a lawyer. If a withdrawal is accepted, setup fee and price are refunded in full.

## Ordering

Domains are ordered in the normal [plan order wizard](./cart-and-checkout.md). For a domain plan it has a **Domain** step with the name check, contacts and nameservers instead of the server steps. **Order domain** on the Domains page opens the plan catalog filtered to domains.

The name check covers up to 10 names at once. Once a domain is chosen, the price next to the form is the one of its ending; a different first price and a setup fee are named below it.

| Order type           | What happens                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| **Register**         | The domain is registered and uses a new DNS zone                                                                |
| **Transfer**         | The domain moves from another registrar. Needs its transfer code; usually takes up to a week                    |
| **Connect existing** | A domain that is already in the customer's own registrar account. Nothing is bought; its nameservers stay as is |

- An **owner contact** is required, further contacts are optional.
- **Premium domains** cannot be ordered.
- Orders that buy a domain need an explicit confirmation (`confirmDomainOrder: true`, otherwise 400 `DOMAIN_ORDER_CONFIRMATION_REQUIRED`), also at checkout and when accepting an offer.
- Offers can contain domains with a negotiated setup fee, first price and price.

**No double purchases.** Every paid request is recorded before it is sent. If the answer of the registrar is lost, the domain is looked up there first and the request is never sent again blindly. The order stays "in progress" until the result is known. Temporary problems of the operator's account (balance, credentials, blocked address) are shown to staff as to-dos; the customer only sees that the order is delayed.

## Domain settings

The **Domain** tab of the service and the page of the domain show status, expiry, registrar and contacts. Depending on registrar and ending customers can:

- switch the **transfer lock** and **WHOIS privacy**
- switch **DNSSEC** on or off, for the zone here or with own DS records for external nameservers
- use the **DNS zone here** or **other nameservers** (2 to 8)
- change the **contacts**; the registry may ask the new owner to confirm by email
- **renew early**
- show the **transfer code** to move the domain away. It is shown only in a signed-in session, never stored readable and never logged

## Contacts

Contacts (owner, administrative, technical, billing) are managed under **Domains → Contacts**, up to 100 per customer. They are stored encrypted. A contact used by a domain cannot be deleted; changing it also changes it at the registrar.

## DNS zone

Each registered or transferred domain gets a DNS zone in the DNS add-on, by default at the operator's DNS provider or at the DNS of the registrar. Records are managed like for any own domain, and the domain can be assigned to services. If the zone cannot be created, the domain is safe: staff get a to-do and it is tried again. Connected domains keep their nameservers until the customer switches them.

## Renewal and end

- Domains are renewed at the registrar `BILLING_DOMAIN_RENEWAL_LEAD_DAYS` days (default 14) before they expire. Automatic renewal at the registrar is switched off, except at Cloudflare, which has no other way to renew.
- **Cancelled**: the domain is not renewed and runs until it expires. Decabill never deletes a domain.
- **Suspended**: the domain keeps working, but cannot be changed and is not renewed until the suspension is lifted.
- **Transfer away**: the subscription ends without a refund.
- **Own registrar account**: when the contract ends the domain stays in the account of the customer.

## Settings

**Administration → Settings → Add-ons → Domain**:

| Setting                            | Default | Range          | Meaning                                                                                                         |
| ---------------------------------- | ------- | -------------- | --------------------------------------------------------------------------------------------------------------- |
| `BILLING_DOMAIN_RENEWAL_LEAD_DAYS` | `14`    | 2 to 60        | Days before the expiry a domain is renewed. A later cancellation takes effect one period later                  |
| `BILLING_DOMAIN_MIN_BALANCE`       | `0`     | 0 to 1,000,000 | Staff get a to-do when the prepaid balance of a registrar falls below this amount; `0`: never                   |
| `BILLING_OUTBOUND_ADDRESSES`       | empty   |                | Addresses the requests of this installation come from (comma-separated), shown to customers who must allow them |

## Notifications

Events: `domain.activated`, `domain.failed`, `domain.renewed`, `domain.renewal_failed`, `domain.expiring`, `domain.expired`, `domain.verification_required`, `domain.transfer_out`, `domain.ended`. All are [webhooks](./webhooks.md) and [notices](./notifications.md); all except `domain.renewed` also send an email (routing group **Service**). They contain names, dates and codes, never contact data or transfer codes. Staff find failed orders and renewals, blocked zones, unconfirmed owners, and registrar problems in the [action center](./action-center.md).

## API

Scopes: `domains:read|write|admin` and `domain_contacts:read|write|admin`.

| Audience | Method           | Path                                                                                | Scope                   |
| -------- | ---------------- | ----------------------------------------------------------------------------------- | ----------------------- |
| Customer | GET              | `/contributor/addon/domain-manager/plans`, `…/plans/{planId}/tlds`                  | `domains:read`          |
| Customer | POST             | `/contributor/addon/domain-manager/check`                                           | `domains:read`          |
| Customer | GET              | `/contributor/addon/domain-manager/accounts/{accountId}/domains`                    | `domains:read`          |
| Customer | GET              | `/contributor/addon/domain-manager/domains`, `…/domains/{id}`, `…/{id}/operations`  | `domains:read`          |
| Customer | PUT              | `…/domains/{id}/nameservers`, `/lock`, `/privacy`, `/dnssec`, `/contacts`           | `domains:write`         |
| Customer | POST             | `…/domains/{id}/renew`, `/retry`, `/refresh`, `/verification-email`                 | `domains:write`         |
| Customer | POST             | `…/domains/{id}/auth-code`                                                          | Signed-in session only  |
| Customer | GET, POST        | `/contributor/addon/domain-manager/contacts`                                        | `domain_contacts:*`     |
| Customer | GET, PUT, DELETE | `/contributor/addon/domain-manager/contacts/{id}`                                   | `domain_contacts:*`     |
| Admin    | GET, PUT, POST   | `/admin/billing/contributor/addon/domain-manager/…` (same routes, no transfer code) | `domains:admin`         |
| Admin    | GET              | `/admin/billing/contributor/addon/domain-manager/contacts`                          | `domain_contacts:admin` |

Domains are ordered through the normal order, cart and offer endpoints with `domain`, `domainAction` and `domainOwnerContactId` in the requested configuration.

**MCP server:** buying, renewing, retrying, DNSSEC and contact changes cannot be undone, so assistants need [`run_delete_operation`](./mcp-server.md) for them. The transfer code is not available to assistants.
