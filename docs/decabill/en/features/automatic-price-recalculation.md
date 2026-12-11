<!-- nav: Automatic Price Recalculation -->

# Automatic daily price recalculation

Opt-in nightly refresh of service-plan package prices from the cloud provider catalog, with prorated subscription settlement, statutory withdrawal restart, and consolidated customer email.

## Overview

When a service plan has **`autoRecalculatePriceDaily`** enabled, Decabill recalculates the commercial base price from the provider’s live `priceMonthly` for the plan’s pricing server type (plus stored margins). Eligible subscriptions on that plan are migrated to the new price with the same billing settlement rules as [subscription config change](./subscription-config-change.md).

**Default off** on every plan. Price adjustments are strongly regulated in the EU; operators must explicitly accept the risk per product. Deployments can also disable the job entirely via env.

## Feature switches

| Layer              | Key / field                                                                            | Default   | Purpose                                                           |
| ------------------ | -------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------- |
| Ops kill switch    | `BILLING_PRICE_RECALC_ENABLED`                                                         | `true`    | When `false`, the repeatable BullMQ coordinator is not registered |
| Per-product opt-in | `billing_service_plans.auto_recalculate_price_daily` / API `autoRecalculatePriceDaily` | `false`   | Explicit admin acceptance on create/edit                          |
| Admin UI           | Service plans page checkbox                                                            | unchecked | Only place operators enable the feature per package               |

Schedule (when enabled): cron `BILLING_PRICE_RECALC_CRON` (default `0 0 * * *`) in timezone `BILLING_PRICE_RECALC_TIMEZONE` (default `Europe/Berlin`).

## What is recalculated

- Plan `basePrice` from live provider catalog for the plan’s default / configured server type
- Each eligible subscription’s effective infra base (`configSnapshot.billingBasePrice`) for its server type
- Package total remains `base + base×(marginPercent/100) + marginFixed` via `PricingService`
- **Addons are out of scope** (unit price snapshots unchanged)
- Plans without a resolvable catalog price are skipped (logged)
- Catalogs in another currency (DigitalOcean: USD) are converted into EUR at today's rate (see [Provider catalog currency](./service-types-and-plans.md#provider-catalog-currency)). Without a rate the plan is skipped with a warning and keeps its last EUR base price. Because the converted price moves with the exchange rate every day, such plans only change when the converted base price differs by **2 %** or more from the current one (`FX_CONVERTED_PRICE_RECALC_TOLERANCE`); EUR catalogs follow every change as before.

## Subscriptions in other currencies

Subscriptions in a currency other than EUR (see [Subscription currency](./subscriptions.md#subscription-currency)) are recalculated in their own currency:

- Provider base changes and admin commercial plan updates are converted at the subscription's **frozen** rate (old and new period price in the subscription currency). A plan price migration (also enqueued for an edit of the plan's explicit currency prices, with the unchanged EUR pricing as previous pricing) applies an added, edited or removed explicit price to subscriptions in that currency.
- The daily job also refreshes their currency basis (every tenant while `BILLING_PRICE_RECALC_ENABLED` is on, independent of `autoRecalculatePriceDaily`; EUR-only tenants do one query and nothing else). **Derived** prices move to today's ECB rate once it differs by **2 %** or more from the frozen rate (`FX_CONVERTED_PRICE_RECALC_TOLERANCE`; smaller moves are FX noise). **Explicit** prices follow an admin edit (or removal) of the plan's price in the currency. Negotiated offer prices are never refreshed. Without a rate nothing changes. A subscription without a frozen basis gets today's basis silently (no price change).
- A refresh that changes the period price is settled, restarts the withdrawal period and is notified like any other price change (source refs `price_recalc:currency:{runDate}:{subscriptionId}`); smaller-than-one-minor-unit differences only update the basis.

## Subscription eligibility

| Status                  | Migrated?                      |
| ----------------------- | ------------------------------ |
| `active`                | Yes                            |
| `pending_cancel`        | Yes (still in current period)  |
| `pending_config_change` | No (avoid racing tech changes) |
| `pending_backorder`     | No                             |
| `pending_withdrawal`    | No                             |
| `canceled`              | No                             |

If the computed period net is unchanged, no billing, email, or withdrawal restart runs for that subscription.

## Billing settlement

Reuses the shared period-price-change settlement path used by config changes:

1. Branch on `plan.billInAdvance`
2. Prepaid: `OpenPositionsRepository.hasUnbilledPeriodChargeForSubscription` (`invoice_ref_id IS NULL` **and** `adjustment_net IS NULL`) decides unbilled period charge vs already-invoiced. Leftover adjustment OPs alone do not count as an unbilled period.
3. Arrear: elapsed share of old period net as OP; move `currentPeriodStart` to change time
4. Prepaid + unbilled period charge: signed OP correction (`-delta × elapsed`) so pending period reprice + correction equals `old×elapsed + new×remaining`
5. Prepaid + already billed + negative delta: partial credit document (PDF + eInvoice) against the invoice that covers the subscription’s billed period charge (`invoice_ref_id`), not only invoices stamped with that `subscription_id`; DATEV picks credits up on export

Idempotency source refs: `price_recalc:{runDate}:{subscriptionId}` (+ `:carry`). Adjustment kinds: `price_recalc_arrear` / `price_recalc_charge` / `price_recalc_credit`. Credit reason: `price_recalc`.

## DATEV

No new mapper. Partial credit documents are included by `findWithdrawnInPeriod` (no reason filter). Charge/credit open positions enter DATEV when later invoiced through the normal invoice export path.

## Statutory withdrawal

- Period length: global env `BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS` (default `14`) via `getStatutoryWithdrawalPeriodDays()`
- On a real price migration, `subscriptions.statutory_withdrawal_restarted_at` is set; `WithdrawalPolicyService` uses that as the window start when present
- Service types with `disallowStatutoryWithdrawal` still block post-provisioning withdrawal (no invented right)

## Notifications

| Event                             | Webhook                | Email                                                                                 |
| --------------------------------- | ---------------------- | ------------------------------------------------------------------------------------- |
| `service_plan.price_recalculated` | Yes                    | No                                                                                    |
| `subscription.price_changed`      | Yes (per subscription) | Yes (**one consolidated email per `userId`** per tenant run, `price-change` template) |

Email `correlationId` / event dedupe key: `price-recalc:{tenantId}:{userId}:{runDate}` (hashed to a UUID for `email_deliveries.event_id`).

Emails list subscription number, product name, old/new net, tax, and total (VAT from customer profile tax treatment) in the subscription currency with its decimals, plus a disclaimer with the configured withdrawal day count. The `subscription.price_changed` webhook carries the subscription `currency` (EUR by default).

## Admin commercial plan updates

Manual edits to `basePrice`, `marginPercent`, `marginFixed`, or `taxCategory` do **not** migrate existing subscriptions by default (catalog-only). On `POST /service-plans/{id}`, when request field **`migrateExistingSubscriptions: true`** and one of those commercial fields actually changed vs the stored plan, the API enqueues `plan-price-migrate.unit` with a snapshot of the previous pricing. The worker migrates eligible subscriptions (`active` / `pending_cancel`) using the same settlement / withdrawal restart / consolidated `price-change` email path as the nightly job (distinct source refs `plan_price_migrate:{changeId}:…`).

## Job failure and retries

- Unit jobs: 3 attempts, exponential backoff 5s (shared queue defaults); failed jobs retained for Bull Board
- Within a tenant unit, each subscription is processed independently; one failure does not block others
- Ops: watch worker logs and Bull Board failed jobs (no separate DLQ/alerting product)

## Customer disclosure

Public and authenticated plan responses expose `autoRecalculatePriceDaily`. The billing console order modal and config-change modal show a disclaimer when the flag is true (email on change; then `withdrawalPolicy.periodDays` to withdraw without negative impact).

## Related documentation

- **[Subscription config change](./subscription-config-change.md)** Settlement rules reused by daily price migration
- **[Service types and plans](./service-types-and-plans.md)** `autoRecalculatePriceDaily` and commercial plan fields
- **[Background jobs](../deployment/background-jobs.md)** BullMQ coordinator and unit jobs (`price-recalc.coordinator` / `price-recalc.unit`)
