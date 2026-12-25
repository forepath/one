<!-- nav: Multi-Currency -->

# Multi-currency

Decabill sells, bills and reports in several currencies. **EUR is the default wherever no currency is set**, so installations that only use EUR behave exactly as before: same prices, invoices, documents and figures, and no exchange-rate requests.

This page is the overview; the linked feature pages hold the details.

## Known currencies

Only **known currencies** can be chosen: the active ISO 4217 codes (no funds, precious metals, SDR or test codes) with their minor units (JPY without decimals, KWD with three). Backend validation (trimmed and upper-cased, so `usd` works) and every console currency picker (typeahead by code or name) use the same list. Documents stored earlier keep whatever code they have. Amounts are shown and rounded with the currency's own decimals. See [Invoices: currencies](./invoices.md#currencies).

## Customer billing currency

Every [customer billing profile](./customer-profiles.md) has a **billing currency**. A new profile gets the tenant default `BILLING_DEFAULT_CURRENCY` (EUR when unset); existing profiles were set to EUR. Changing the tenant default later only affects new profiles.

- Customers change it with `PUT /customer-profile/currency`, admins with `PUT /admin/billing/customer-profiles/{id}/currency`; the generic profile update cannot change it.
- It can only be changed **while nothing is open**: no subscription that has not ended, no unbilled open position, no issued invoice with a balance, no pending or unfulfilled accepted offer, no promotion credit left. Otherwise the change answers `409` with the open items (`blockers`), and the console shows them next to the disabled field.

## Prices per currency

Plans, addons, meters (and their plan / service type / addon overrides) and fixed-amount promotions keep their **EUR price** as the canonical price. Plans, addons and inventory articles can be priced in a **base currency** other than EUR: a plan's or addon's EUR price is then derived from it on save (customers in the base currency pay the entered price); an article's sales price stays in its own currency and other currencies (EUR included) get an explicit price or the price converted at today's ECB cross rate. Shop articles are shown to every customer in their billing currency. For other currencies an admin can set an **explicit price** per currency in the catalog editors; without one, the price is **derived from the EUR price at today's ECB rate** and rounded to the currency's minor units. See [Service types and plans](./service-types-and-plans.md), [Addons](./addons.md), [Usage meters](./usage-meters.md) and [Promotions](./promotions.md).

- **Project rates** (hourly rate, travel prices) are priced in the project currency as the base; other currencies (EUR included) can get an explicit rate. **Employee internal hourly cost rates** work the same way with the rate currency as the base. Both are stored like catalog prices but are no catalog items (no preview, no price changes). See [Projects](./projects.md#rates-per-currency) and [Employee profiles](./employee-profiles.md#internal-hourly-cost-rate).
- Customers see the catalog, pricing previews and promotions in their billing currency; items without a price in that currency (no explicit price and no rate) are shown as unavailable and cannot be ordered.
- Admins keep seeing the EUR catalog price plus the per-currency prices (explicit or derived) in the editors.

## Subscriptions and invoices

- A subscription takes the customer's currency at order time and **freezes its price** (explicit price, or the EUR price at the order day's rate). Later bills use that frozen basis, so daily exchange-rate moves never change what is billed; addons added later use the same frozen rate. See [Subscriptions](./subscriptions.md#subscription-currency).
- Derived prices only move through the regular price-change flow with customer notices, when the rate has moved by at least 2 %; explicit prices follow admin edits. See [Automatic price recalculation](./automatic-price-recalculation.md).
- **Projects bill in the customer's billing currency.** The first bill freezes it and its exchange rate on the project (like a subscription); later bills reuse both. Rates: the explicit rate in that currency, else the base rate at the frozen cross rate; the price limit is converted at the same rate. Without a rate, billing answers `400`. See [Projects: billing currency](./projects.md#billing-currency).
- Open positions carry their currency; **accumulated invoices are created per currency**. Manual invoices and offers use their own currency, project invoices the project's billing currency. Offers may use plan templates or bill to open positions when the offer currency equals the customer's currency. See [Invoices](./invoices.md) and [Offers](./offers.md).
- Payments run in the invoice currency (Stripe minor units, per-currency Stripe minimum charges, the EUR minimum payment amount converted at today's rate). See [Payment processing](./payment-processing.md).
- E-invoices in another currency than the issuer's VAT currency carry the VAT total in that currency (BT-6 / BT-111). See [E-invoice formats](./e-invoice-formats.md).

## Reports and accounting

- Statistics, dashboards, the admin overview, the customer summary, cost accounting and metrics **convert into the tenant's functional currency** (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`): flows at their document or event date, open amounts at today's rate. Amounts without a rate are **left out and named** per currency, never estimated. All-tenant views use the viewer's functional currency.
- **Internal costs** (employee cost rates) are valued per time entry and business trip in the tenant's functional currency at the rate of their day and frozen; a functional currency change values them again. They appear in the project, overview, fleet and cost center statistics (admins only) and are never posted.
- [Accounting](./accounting.md#foreign-currency) posts in the functional currency and keeps the original amounts; exchange differences go to FX gain / loss. All tenants sharing the books must use the **same functional currency**, which every relevant settings change enforces. VAT returns are converted into the VAT currency of the country (see [VAT and tax treatment](./vat-and-tax-treatment.md)).
- The OSS threshold, the dunning minimum and the statutory flat fee are EUR amounts and are converted for other currencies (see [VAT and tax treatment](./vat-and-tax-treatment.md) and [Dunning](./dunning.md)).

## Exchange rates

ECB reference rates are fetched on weekdays whenever a currency other than EUR is in use, employee cost rate currencies included (first fetch backfills 90 days); manual rates override them. Rates are used up to 14 days after their date. The console page **Administration → Finance → Exchange rates** works with or without accounting. See [Accounting: exchange rates without accounting](./accounting.md#exchange-rates-without-accounting).

PAT scopes: reading rates needs `billing:admin` (`GET /admin/billing/exchange-rates*`) or `accounting_audit:admin` (`GET /admin/billing/accounting/fx-rates`); setting a manual rate or fetching ECB rates needs `exchange_rates:admin` on both route families, because rates apply to every tenant. The currency settings (`BILLING_DEFAULT_CURRENCY`, `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`) need `settings:admin`. See [Authentication](./authentication.md#scope-model).

## Landing pages

The Decabill, Agenstra and ForePath landing pages share one currency concept (`@forepath/shared/frontend/feature-landingpage`):

- **Footer switch** next to the language switch; both chips show their current value (globe + `English`, currency icon + `EUR`) and are named "Language" / "Currency" for assistive technology. The currency menu lists EUR and every currency with a current exchange rate (scrolls when long).
- **Choice**: a `?currency=` in the URL wins and is remembered in the browser (`landing-currency`); otherwise the tenant default (`BILLING_DEFAULT_CURRENCY`, EUR when unset) applies. Server-side rendering always renders EUR; the browser switches after loading the rates.
- **Live catalog prices** come from the public offerings API in the chosen currency (`?currency=`, explicit or ECB-derived catalog prices).
- **Fixed prices in the copy** (license prices, revenue tiers, rate tables, estimator results, illustration amounts) are EUR amounts converted with the current rates from `GET /public/exchange-rates` (unauthenticated, 15 minutes cache; EUR plus every known currency with a rate of at most 14 days) and shown in the currency's own decimals. Without a rate the EUR amount is shown. Legal pages keep their contractual EUR text.

With EUR selected the pages show exactly the EUR prices as before. See [Service types and plans](./service-types-and-plans.md).

## Customer cloud prices

The customer cloud price set (services in the customer's own cloud account) has its own explicit prices per currency on the `*_customer_cloud` catalog targets and follows the same rules (explicit price, else EUR at the ECB rate, frozen on the subscription). See [Customer cloud accounts](./customer-cloud-accounts.md).

## Related documentation

- [Customer profiles](./customer-profiles.md) - billing currency and its change rule
- [Subscriptions](./subscriptions.md) - frozen price basis
- [Projects](./projects.md) - project rates per currency and frozen billing currency
- [Invoices](./invoices.md) - currencies and known currencies
- [Accounting](./accounting.md) - foreign currency, exchange rates, one currency per set of books
- [Cost accounting](./cost-accounting.md) - currencies in the cost center ledger
- [Environment configuration](../deployment/environment-configuration.md) - `BILLING_DEFAULT_CURRENCY`, `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`, `BILLING_ACCOUNTING_FX_*`
