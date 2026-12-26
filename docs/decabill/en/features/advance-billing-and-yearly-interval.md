<!-- nav: Advance Billing and Yearly Interval -->

# Advance billing and yearly interval

Prepaid (advance) billing and the `year` billing interval for Decabill service plans.

## Overview

Service plans support:

| Field                 | Meaning                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `billingIntervalType` | `hour`, `day`, `month`, or **`year`**                                                                                     |
| `billInAdvance`       | `false` (default): arrear, debt at period **end**. `true`: advance, debt at period **start** covering the upcoming period |

Existing plans migrate to `billInAdvance = false` and keep prior behaviour.

Liability still flows **subscription → open position → billing-day accumulated invoice**. Only the **timing** of open-position creation changes.

## Interval length

`billingIntervalValue` is the number of hours, days, months or years between two charges, and the plan price is the price of that whole interval: a plan with `month` and `3` charges its price every three months. Optional `billingDayOfMonth` sets the billing day of monthly and yearly plans and is clamped to the length of the month.

Charges that become due while the job did not run are made up, one period after the other from boundary to boundary. A late run does not move the billing date.

## Advance vs arrear

|                        | Arrear (`billInAdvance: false`)         | Advance (`billInAdvance: true`)                                                                                                 |
| ---------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| First charge           | When first `nextBillingAt` is due       | Immediately on subscribe / backorder fulfillment                                                                                |
| Recurring              | Open position when period ends          | Open position at period boundary for the **next** period                                                                        |
| Cancel                 | Per `cancelAtPeriodEnd` + notice window | Always deferred to `currentPeriodEnd` (already paid); may be requested any time after commitment (notice window does not apply) |
| Teardown open position | Final proration OP as today             | Skipped (period already charged)                                                                                                |

## First period

Monthly plans bill on a fixed day (the 1st, or the plan's `billingDayOfMonth`), so the first period is usually shorter than a full one. It is charged **by the day**: price × days until the first billing date ÷ days of the full period. An order on 25 December pays 7 of 31 days for the time until 1 January, then the full price for January. This applies to arrear and advance plans, to add-ons, and to yearly plans with a `billingDayOfMonth`. Hourly, daily and one-time plans always pay the full price.

- Orders that need a confirmation start with the confirmation, not with the order.
- A first period that is longer than a full one (billing day later in the next month) costs one full period price.
- Periods that are not invoiced yet when the next one is due (e.g. the amount is below `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`) are charged together with it.
- `POST /pricing/preview` and the cart return the amount as `firstPeriod`; it is missing (cart: `null`) when the first period costs the full price.

Advance plans always charge the coming period up to its end, whatever day the invoice is issued on. `POST /invoices/{subscriptionId}` is refused for them (400): their open position already covers the period, use **Bill now** to invoice it early. For arrear plans a manual invoice charges the time since the last charge, including positions that are still waiting, and the next charge continues from there.

## Usage-based billing

**Not available** when `billInAdvance` is true. `POST /admin/usage/record` returns 400 for advance-billed subscriptions; invoice creation skips meter lines and legacy usage costs for those plans. See [Usage meters](./usage-meters.md).

## Withdrawal (advance)

Same eligibility as arrear. Accounting:

1. **Current prepaid period invoiced**: partial credit note + eInvoice for the unused `withdrawnAt → currentPeriodEnd`, including add-ons and less the promotions of that invoice; no extra open position.
2. **Current prepaid period not invoiced yet**: its open position ends at `withdrawnAt`; no credit note (even if older invoices exist); no extra open position.
3. **Neither**: teardown open position with `billUntil = withdrawnAt`, as for arrear plans.
4. **Service never delivered**: nothing is charged, and a price that was invoiced already is given back in full.

A credit never exceeds what is left of an invoice. When the price was raised after the period was invoiced, the rest is credited on the invoices that charged the increase, and then taken off corrections that are still waiting for their invoice.

Charges of one customer are processed one after the other: invoice runs, **Bill now**, manual invoices, price corrections and the end of a subscription wait for each other. Two runs at the same time therefore never charge a period twice.

## Admin instant cancel (advance)

Admin `POST /admin/billing/subscriptions/{id}/instant-cancel` uses the **same prepaid settlement branches** as withdrawal above (cutoff = `instantCanceledAt`), then tears down with the canceled email/webhook path (`withdrawn: false`). Arrear instant cancel bills used time via teardown OP only (no unused-period credit). See [Subscriptions — Admin instant cancel](./subscriptions.md#admin-instant-cancel).

Mid-life [config change](./subscription-config-change.md) and [automatic price recalculation](./automatic-price-recalculation.md) use the same prepaid notion of an **period charge that is not invoiced yet** when choosing between an open-position correction and a partial credit document. Unrelated adjustment open positions do not flip that branch.

## Notifications

| Event                           | When                                                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------- |
| `subscription.created`          | Order confirmation on subscribe, webhook + email                                            |
| `subscription.cancel_scheduled` | Cancel request (`pending_cancel`), webhook + email                                          |
| `subscription.canceled`         | Final cancel teardown, webhook + email (not used for withdrawal emails)                     |
| `subscription.resumed`          | Resume from pending cancel, webhook + email                                                 |
| `subscription.withdrawn`        | Statutory withdrawal teardown complete, email (webhook still emits `subscription.canceled`) |
| `subscription.period_charged`   | Open position created (initial advance or due tick), webhook only                           |

All subscription webhook payloads include `billInAdvance` and `billingIntervalType`. For advance plans, `nextBillingAt` is the next charge / period boundary.

**Breaking note:** cancel requests no longer emit `subscription.canceled`; they emit `subscription.cancel_scheduled`. Integrators should subscribe to both or migrate.

## Related documentation

- [Service Types and Plans](./service-types-and-plans.md) Interval and advance-billing plan fields
- [Subscriptions](./subscriptions.md) Order and lifecycle behavior
- [Invoices](./invoices.md) Billing documents produced for intervals
- [Webhooks](./webhooks.md) Related billing event notifications
- [Email notifications](./email-notifications.md) Customer-facing billing emails
- [Public Statutory Withdrawal](./public-withdrawal.md) Withdrawal flows that interact with prepaid periods
