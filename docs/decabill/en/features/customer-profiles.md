<!-- nav: Customer Profiles -->

# Customer Profiles

Billing metadata for invoice issuance and subscription ordering. One profile per user per tenant.

## Overview

Customer profiles store legal and contact information required for compliant invoices and Stripe customer records. Subscription creation rejects incomplete profiles with 400 Bad Request.

On **first create** (self-service upsert or admin create), the billing manager allocates a read-only **customer number** (`CUS-######`) from the same `TENANTS_SHARED_NUMBERS` pool as subscriptions. Updates never reallocate. See [Numbering](./numbering.md).

Profiles are managed through self-service endpoints for customers and admin CRUD for operators.

## Required Fields for Ordering

Before `POST /subscriptions`, the backend validates:

- First name
- Last name
- Email
- Address line
- City
- Country

Ordering is also refused (403) while the tenant's dunning order block applies to the customer (`DUNNING_ORDER_BLOCK_THRESHOLD`, see [Dunning and collection](./dunning.md#order-block-and-service-suspension)).

Optional fields may include company name, customer type (business/consumer), VAT ID (with VIES validation status), postal code, and phone depending on deployment configuration and invoice issuer rules.

See [VAT and tax treatment](./vat-and-tax-treatment.md) for reverse-charge eligibility and cross-border rules.

## Delivery addresses

Goods (shop article orders and plans that ship articles) go to a saved **delivery address**, separate from the billing address: `GET|POST /customer-profile/delivery-addresses`, `PUT|DELETE /customer-profile/delivery-addresses/{id}`, `POST /customer-profile/delivery-addresses/{id}/default` (`customer_profile:read` / `customer_profile:write`). At most 20 addresses per customer; the first saved address and every address saved with `isDefault` becomes the default, deleting the default promotes the oldest remaining one. Ordering goods without a default delivery address returns 400. Orders, subscriptions and withdrawal requests keep a snapshot of the address they ship to. See [Shop and orders](./shop-and-orders.md).

## Preferred delivery

`preferredDeliveryChannel` chooses how documents reach the customer: `email` (default) or `letter`, which additionally posts every emailed invoice, credit note, offer and dunning notice through the tenant's postal provider (the email is still sent). Customers and admins can set it; it is offered only while a postal provider is configured and needs a complete postal address. See [Postal delivery](./postal-delivery.md#customer-preference).

## Language

`language` is the customer's preferred output language (`en`, `de`, or empty / `null` for the tenant default `BILLING_DEFAULT_LANGUAGE`). Invoices, credit notes, offers, order confirmations, dunning notices, signable documents and all customer emails are produced in it; the language is frozen on each issued record, so a change only affects documents produced afterwards. Customers set it in their profile form, admins and managers in the customer administration; the console prefills it with the console language when the profile is created. `customer_profile.*` webhooks include it. See [Document languages](./document-languages.md).

## Custom notification routing

`notificationRouting` sends the emails of a notification group (`invoicing`, `payments`, `sales`, `contracts`, `service`, `documents`) to another recipient, with up to 20 carbon copies: `{ "invoicing": { "email": "ap@example.com", "cc": ["controller@example.com"] } }`. Sending it replaces the stored routing as a whole (`null` or `{}` removes it, an empty `email` clears a group); groups without a route keep going to the profile email (else the account email). Customers and admins / managers can set it (`customer_profile:write` / `customer_profile:admin`); the console shows it in the collapsed "Custom notification routing" section of the profile form. Every routing change sends a security notice to the previous profile email (copy to the account email). See [Email notifications](./email-notifications.md#recipients-and-custom-notification-routing) for the groups and the resolution order, and [Customer references](./customer-references.md#invoice-email-route) for per-reference routes.

## Billing currency

Every customer is billed and priced in one **billing currency**: `billingCurrency` on the profile (`effectiveCurrency` in the responses). Every profile stores it: profiles that existed before multi-currency were set to EUR, new profiles get the tenant default `BILLING_DEFAULT_CURRENCY` (EUR when unset) at creation. Changing the tenant default therefore only affects new profiles (and the landing page default), never existing customers. Catalog prices in the portal, new subscriptions and their invoices use it (see [Portal prices in the customer currency](./service-types-and-plans.md#portal-prices-in-the-customer-currency)).

It can only change while **nothing is open**: no subscription that has not ended, no unbilled open position, no issued invoice with a balance (or credit), no offer awaiting an answer or with unfulfilled accepted lines, no promotion credit left. Responses carry `currencyChangeable` and `currencyBlockers` (`[{ reason, count }]`, reasons `subscriptions`, `open_positions`, `invoices`, `offers`, `promotions`).

- Customers: `PUT /customer-profile/currency` `{ "currency": "USD" }` (`null` stores the current tenant default).
- Admins: `PUT /admin/billing/customer-profiles/{id}/currency`, same body and rule.
- Unknown codes: 400; something open: 409 with `blockers`. The generic profile update never changes the currency (the field is rejected).

The console profile forms (customer billing profile, admin customer edit) show a currency picker with the effective currency (EUR by default); while something is open it is disabled and lists what is still open. The admin customer list has an optional _Currency_ column.

## Self-Service

| Method | Path                                     | Purpose                                                         |
| ------ | ---------------------------------------- | --------------------------------------------------------------- |
| GET    | `/customer-profile`                      | Retrieve current user's profile (includes pending offer counts) |
| POST   | `/customer-profile`                      | Create or update profile                                        |
| PUT    | `/customer-profile/currency`             | Change the billing currency (only while nothing is open)        |
| POST   | `/customer-profile/auto-billing/setup`   | Start payment-method setup                                      |
| POST   | `/customer-profile/auto-billing/enable`  | Enable auto-billing                                             |
| POST   | `/customer-profile/auto-billing/disable` | Disable auto-billing                                            |

The billing console exposes a customer profile page for authenticated users to complete or update billing details before ordering. Auto-billing controls live in the profile modal; see [Auto-Billing](./auto-billing.md).

### Stripe Integration

When the user initiates payment, the billing manager creates or updates a Stripe Customer and stores the Stripe customer id on the profile for subsequent checkout sessions. Setup sessions and successful Checkout payments can also store a default payment method for auto-billing.

## Admin Management

Admins manage profiles under `/admin/billing/customer-profiles`. See [Billing Administration](./billing-administration.md).
The same admin surface also exposes the [Profile Trust Score](./customer-trust-score.md) for operator review.

Admin profile **detail** also returns:

- `numberScope` — the pool key used when the customer number was allocated
- `datevDebtorNumber` — nullable DATEV debtor account number when one already exists for the user (lazy allocation on DATEV export; not created from this UI)

Neither field is writable. Customer self-service APIs never expose `datevDebtorNumber` or `numberScope`.

**Dunning exclusion.** `dunningBlocked` on the profile excludes the customer from dunning: no new dunning cases, no notices or steps for open ones, no collection handover. It is set with `PUT /admin/billing/dunning/customers/{userId}/block` `{ "blocked": true|false }` (`dunning:admin`) from the invoice dunning dialog and is shown there (`customerDunningBlocked`); it is not part of the profile payloads. The customer type (`business` / `consumer`) also decides the statutory default interest rate and whether the flat fee for business debtors applies. See [Dunning and collection](./dunning.md#pause-and-exclusion).

Rules:

- One profile per user
- Delete is blocked when the user has existing invoices or subscriptions
- Admin create is used when onboarding customers who cannot self-register
- **Custom data** (encrypted key/value map) is admin-only for external-system linkage. It is returned on `GET /admin/billing/customer-profiles/{id}` and managed via nested `/data` endpoints. It is **never** exposed on customer self-service `GET/POST /customer-profile`.

**Frontend route:** `/administration/customer-profiles`

## Detail page

Clicking a row in **Administration → Customer profiles** opens the profile's detail page at `/administration/customer-profiles/{profileId}/{tab}` (the tab is part of the URL, so links and reloads keep it). **Edit** stays in the row menu of the list and is also a header action of the page.

- **Header.** Back link to the list, customer number badge, trust badge (see [Profile Trust Score](./customer-trust-score.md)) and account badges (_Account locked_, _No account_). Quick actions: **Copy ID**, **Custom data**, **Edit** and **Delete**. They open the same dialogs as the list, with the same confirmations; deleting is still refused while the customer has invoices or subscriptions.
- **Overview tab.** Summary cards (active subscriptions, open invoices, open balance, overdue, pending offers, dunning level), the profile details, the trust score panel (score, traffic light, factor breakdown with localized labels, **Recompute**), the account panel (see [Account actions](#account-actions)) and a chart of the customer's revenue in the last 12 months.
- **Tabs.** Subscriptions, Invoices, Offers, Orders, Shipments, Projects, Dunning, Documents and References show the customer's records with the same actions as the matching admin page, limited to this customer. Subscriptions, Invoices, Offers, Orders, Shipments and Projects embed the admin list itself (without its page header and statistics): create (invoices, offers, projects), edit, delete and all row and bulk actions work as on the global page, and the customer is preset in create dialogs (no customer picker). Dunning offers the dunning page actions (notices and details, issue, pause, resume, waive charges, hand over to collection, collection case). References can be created, opened and deleted, Documents can be created. Orders, subscriptions and shipments start on the customer side (shop, checkout, withdrawal requests), so these tabs have no create button.

The page loads its context from `GET /admin/billing/customer-profiles/{id}/overview` (`customer_profile:admin`, admins and managers): `profileId`, `userId`, `trust` (`score`, `level`, `updatedAt`; a stale snapshot is refreshed first), `account` (security state of the account, `null` when it no longer exists, omitted for personal access tokens without `users:admin`) and `counts` (the summary card figures). The tab lists use the existing admin list routes with their customer filters (`userId`, see [Shop and orders](./shop-and-orders.md#api), [Shipments](./shipments.md), [Backorders](./backorders.md) and [Dunning and collection](./dunning.md)).

## Account actions

The account panel on the Overview tab shows the account behind the profile: login email, role, state (active, sign-in paused after failed attempts, locked), email confirmed, two-factor methods, active sessions, last activity, failed sign-ins and registration date. No secrets, tokens or session identifiers are returned.

In `users` authentication mode the panel offers the user management actions for the account. Every action asks for confirmation first:

| Action               | API                                 | Effect                                                                                                                                                  |
| -------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lock / Unlock        | `POST /users/{id}/lock`, `…/unlock` | Locking ends all sessions, app sessions and personal access tokens; the trust level stays red while locked                                              |
| Sign out everywhere  | `POST /users/{id}/sessions/revoke`  | Ends all interactive sessions and app sessions; personal access tokens stay valid                                                                       |
| Reset authenticator  | `DELETE /users/{id}/2fa/totp`       | Removes the authenticator app and ends the sessions                                                                                                     |
| Remove security keys | `DELETE /users/{id}/2fa/webauthn`   | Removes all security keys and passkeys and ends the sessions                                                                                            |
| Confirm email        | `POST /users/{id}/confirm-email`    | Marks the email as confirmed without a code                                                                                                             |
| Change role          | `POST /users/{id}`                  | Admins only; sessions are ended so the new role applies at the next sign-in                                                                             |
| Delete account       | `DELETE /users/{id}`                | Refused with `409` (`blockers`: `invoices`, `subscriptions`, `domains`) while billing records or DNS domains reference the account; the profile is kept |

Changing the role of a customer account to manager or admin shows an extra warning: the account then sees the administration, and from then on only admins can manage it.

The actions use the identity user management API and its rules (`users:admin`; managers only for regular users; no actions on the own account). See [Authentication](./authentication.md#user-management-endpoints-admin-only).

## Changes at the same time

Pages with customers show changes of other people by themselves. Open dialogs keep what was typed. If somebody else has saved the customer in the meantime, the console shows both versions before anything is saved, and you decide which one to go on with. This also applies to customers who edit their own profile.

API clients send the `version` of the profile in the header `X-Entry-Version` and get **409** with the saved profile. Custom data has its own `customDataVersion`, so a change of custom data does not disturb anyone who edits the profile. Without the header the last change wins.

## Custom Data (Admin Only)

Operators can attach arbitrary string key/value pairs to a billing profile for integrations (ERP ids, CRM references, and similar).

| Method | Path                                               | Purpose                                 |
| ------ | -------------------------------------------------- | --------------------------------------- |
| POST   | `/admin/billing/customer-profiles/{id}/data`       | Add a key (409 if it already exists)    |
| POST   | `/admin/billing/customer-profiles/{id}/data/{key}` | Update an existing key (404 if missing) |
| DELETE | `/admin/billing/customer-profiles/{id}/data/{key}` | Delete an existing key (404 if missing) |

Storage: `custom_data` column on `billing_customer_profiles`, encrypted at rest with AES-256-GCM (`ENCRYPTION_KEY`) via `createJsonAes256GcmTransformer` (ciphertext stored as `text`, not PostgreSQL `jsonb`).

Webhook events (values never included): `customer_profile.custom_data_added`, `customer_profile.custom_data_updated`, `customer_profile.custom_data_deleted`. See [Webhooks](./webhooks.md).

## Order references

- `standingOrderReference`: the customer's standing order reference (e.g. a framework purchase order), used as "your reference" (BT-13) on documents without an order reference of their own.
- `orderReferenceRequired`: every order needs an order reference; offer acceptance, checkout and direct orders refuse without one (a standing order reference satisfies it).

Both are part of the customer and admin profile routes. Profile responses also return the e-invoice settings `einvoiceFormat`, `buyerReference` (BT-10, e.g. Leitweg-ID) and `einvoiceEndpoint`. See [Customer references](./customer-references.md).

## Validation Flow

```mermaid
flowchart TD
    Order[POST /subscriptions] --> Check{Profile complete?}
    Check -->|No| Reject[400 Bad Request]
    Check -->|Yes| Avail[Availability check]
    Avail --> Create[Create subscription]
    Issue[POST .../issue manual invoice] --> CheckIssue{Profile complete?}
    CheckIssue -->|No| RejectIssue[400 Bad Request]
    CheckIssue -->|Yes| Issued[Issue invoice]
```

Manual invoice issuance uses the same completeness rules for the target user.

Project bill-time (`POST /admin/billing/projects/{projectId}/bill-time`) also requires a complete profile for the project's assigned customer. See **[Projects](./projects.md)**.

## Data Storage

Profiles are stored in `billing_customer_profiles` in PostgreSQL, scoped by tenant through the user's `tenant_id`. Each profile has a unique `(number_scope, customer_number)` within the numbering pool.

Sensitive fields follow standard application encryption and access controls. Stripe customer ids are stored for payment orchestration only. Admin custom data is encrypted at rest with AES-256-GCM and omitted from customer-facing profile responses.

## User Billing Day

The user's registration date (day of month, capped at 28) defaults as their **billing day** for open position accumulation. This is stored on the user record and is independent of the service plan's `billing_day_of_month`. See [Invoices](./invoices.md).

## Related documentation

- **[Numbering](./numbering.md)** Customer numbers (`CUS-######`) and shared vs tenant pools
- **[Subscriptions](./subscriptions.md)** Profile required at order time
- **[Invoices](./invoices.md)** Issuer and customer data on PDFs
- **[Projects](./projects.md)** Profile required for project bill-time
- **[Billing Administration](./billing-administration.md)** Admin profile CRUD
- **[Profile Trust Score](./customer-trust-score.md)** Admin-only trust ranking and factor breakdown
- **[Dunning and collection](./dunning.md)** Dunning exclusion and order block
- **[Payment Processing](./payment-processing.md)** Stripe customer linkage
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Profile DTO schemas

---

_Complete your profile in the billing console before placing your first subscription order._
