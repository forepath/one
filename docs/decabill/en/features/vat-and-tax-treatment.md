<!-- nav: VAT and Tax Treatment -->

# VAT and tax treatment

Decabill determines invoice VAT using explicit **tax modes** plus per-country EU rate tables. Product **tax categories** (`standard` / `reduced`) remain the rate class on plans and lines; they are not place-of-supply logic.

## Tax modes

- `domestic_vat`
- `eu_reverse_charge`
- `eu_b2c_oss`
- `third_country_b2b_no_vat`
- `third_country_b2c_no_domestic_vat`
- `non_eu_issuer_eu_b2b`
- `non_eu_issuer_eu_b2c`

Decision order: issuer in EU → same country → customer in EU → business/consumer → VAT ID validity → mode → rates and invoice notes.

Authenticated pricing preview, subscription/backorder period totals, invoice drafts, and refunds resolve tax via the customer’s profile. Public catalogue offerings and admin catalogue estimates use issuer domestic VAT from the same treatment resolver until checkout. Admin manual-invoice and project bill-time UIs load rates from `POST /admin/billing/tax/preview` (per customer when known).

Reverse charge requires **all** of: business customer, non-empty VAT ID, `vatIdValidationStatus === valid`. A VAT ID alone never triggers reverse charge.

`non_eu_issuer_eu_b2b` is a separate mode from EU reverse charge (default no domestic VAT; optional charge via `BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT`).

## Customer tax fields

Stored on `billing_customer_profiles`:

- `customerType` (`business` | `consumer`)
- `vatId`
- `vatIdValidationStatus` (`none` | `pending` | `valid` | `invalid` | `unavailable`)
- `vatIdValidatedAt`
- `vatIdValidationSource`

## VIES validation

1. Sync VIES on profile save / revalidate when the public VIES REST API is reachable.
2. On transient failure while reachable: status `pending` and async BullMQ job.
3. If VIES is unreachable: format-only + admin `mark-validated` (`POST /admin/billing/customer-profiles/{id}/vat-id/mark-validated`).

Self-service revalidate: `POST /customer-profile/vat-id/revalidate`.

## OSS €10,000 threshold

Cross-border EU B2C (non-reverse-charge) net totals are tracked per tenant/year. Below threshold → home-country VAT; at/above → destination rates (`eu_b2c_oss`).

The threshold is a legal EUR limit (`BILLING_OSS_THRESHOLD_EUR`, default `10000`), so the total is always kept in EUR, independent of the functional currency:

- Invoices in another currency count with their net amount converted to EUR at the invoice's issue date (latest ECB / manual rate on or before that date). An older rate is still used (logged as a warning) because issuing must never fail on a missing rate.
- Voids and credit notes take the amount out again at the **original invoice's** issue date, so add and reversal cancel out.
- If no rate exists at all for the currency, the amount is kept apart per invoice (`billing_oss_threshold_pending`, original currency, error log) and added to the year's total automatically as soon as a rate exists (checked at the next threshold decision). A void or credit of such an invoice reduces the parked amount instead of the total.

`BILLING_OSS_REGISTERED=true` forces destination rates without waiting for the ledger.

## VAT currency of returns

VAT returns (with accounting) are filed in the VAT currency of the accounting country: EUR for euro countries, the national currency for CH / LI (CHF), GB (GBP), NO (NOK), IS (ISK), CZ (CZK), DK (DKK), HU (HUF), PL (PLN), RO (RON) and SE (SEK), otherwise the functional currency. The same mapping declares the VAT accounting currency on e-invoices. When the ledger (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`) is kept in another currency, every journal amount is converted into the VAT currency at its posting date (payment basis: at the payment date) before it enters the return; documents issued in the VAT currency keep their exact amounts, and a missing exchange rate stops the computation with the dates it lacks. See [Accounting: VAT returns](./accounting.md#vat-returns).

## Country rates

EU rates live in `eu-vat-rates.constants.ts` (Your Europe snapshot; see file header). Non-EU countries have no rate rows. Issuer env `BILLING_TAX_RATE_*` only overrides the issuer country / legacy bridge.

## Invoice snapshot

Issued invoices store `taxMode`, `taxCountryCode`, `taxNote`, `einvoiceTaxCategoryCode`, `resolvedTaxRate`, and buyer/issuer tax fields so PDF, eInvoice, and DATEV stay stable if rate tables change later.

## Related documentation

- [Customer Profiles](./customer-profiles.md) VAT ID and tax residency fields
- [Invoices](./invoices.md) Tax lines on issued documents
- [Webhooks](./webhooks.md) Tax-related billing notifications
- [Environment configuration](../deployment/environment-configuration.md) Issuer and tax-related variables
