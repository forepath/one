<!-- nav: Promotions -->

# Marketing promotions

Decabill marketing promotions let tenants define discount codes that customers redeem against subscriptions and shop article orders. Benefits are applied automatically during invoice creation.

## Tenant isolation

- Every promotion belongs to a tenant (`tenant_id` on `billing_promotions`).
- Codes are unique per tenant: `(tenant_id, code)`.
- All admin and customer APIs resolve promotions within the `X-Tenant` header context.

## Advantage types

| Type                   | Behavior                                                                                                                                              | Plans | Articles |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----- | -------- |
| `fixed_amount_net`     | Monetary credit applied across invoices until exhausted (article orders: once, on the order's invoice)                                                | yes   | yes      |
| `free_days`            | Waives charges overlapping the benefit window (prorated)                                                                                              | yes   | no       |
| `free_billing_periods` | Waives full subscription charge for N billing periods (an invoice over several periods uses up several; a period charged on two invoices counts once) | yes   | no       |
| `percentage`           | Percent off: per billing period for N periods or the whole lifetime (article orders: once on the lines)                                               | yes   | yes      |

### Percentage

`advantageConfig` of a percentage promotion is `{ percent, billingPeriods, maxDiscountNet }`:

- `percent`: greater than 0 and at most 100.
- `billingPeriods`: subscriptions only; the number of billing periods the discount applies to (counted down in `remaining_billing_periods`, exhausted at 0). Empty (`null`) = the whole subscription lifetime.
- `maxDiscountNet`: optional cap of the discount per invoice (net, EUR). Other currencies use the cap converted at the ECB rate of the redemption day; without a rate the discount is skipped for that invoice and the period is not used up.

On subscriptions the percent applies to the period charge (plan price per billing period, the same base free billing periods waive) including its booked add-ons, capped per invoice and never more than the charge. This holds for every invoice of the subscription, whether the billing run or an admin creates it. Discounts are whole minor units of the invoice currency (cents, or whole yen). On article orders it is X % off the covered lines, once.

## Currencies

`advantageConfig.amountNet` of a fixed-amount promotion is EUR. For other currencies the admin may set explicit amounts (`prices: [{ currency, amount }]` on create / update; fixed amounts only, 400 for other types; switching to another type removes them); otherwise the amount is derived from EUR at the ECB rate of the day. Admin responses carry `prices` and `currencyPrices`. Free days and free billing periods have no currency; percentages only convert their optional cap.

- **Validation** answers in the currency the code would be redeemed in (the subscription's currency, else the customer's billing currency; EUR by default): `amountNet`, `currency` and `advantageSummary` use that amount. Without an explicit amount and without a rate the code is answered invalid with a clear message.
- **Redemption** binds the credit to that currency: `currency` and `remaining_amount_net` of the redemption are in the subscription's currency. `POST /promotions/redeem` accepts the validated `currency`; a different subscription currency is rejected with 400.
- **Application** never converts credit: a fixed-amount redemption is only applied to charges in its own currency.

## Product scoping

A promotion has a plan scope and an article scope, each `all`, `selected` or `none`:

| Field                                   | Values and default                                                                                                                                                |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `planScope` + `applicablePlanIds`       | `all` (default), `selected` (the listed plans, at least one) or `none`. Requests without `planScope` infer it from `applicablePlanIds`: empty or missing = `all`. |
| `articleScope` + `applicableArticleIds` | `none` (default), `all` (every shop article) or `selected` (the listed inventory articles, at least one; unknown ids are rejected).                               |

- Existing promotions keep their behaviour: a plan list became `selected`, no list `all`, and the article scope is `none`, so existing codes do not start to apply to articles.
- Only `fixed_amount_net` and `percentage` can apply to articles; free days and free billing periods are plan-only (400 when the article scope is not `none`).
- Plan and article scope cannot both be `none`.

## Subscription eligibility

| Value      | Redemption surfaces      |
| ---------- | ------------------------ |
| `new`      | Subscription order only  |
| `existing` | `/promotions` page only  |
| `both`     | Either surface (default) |

## Customer flow

1. **Validate** `POST /promotions/validate` simulates redemption (no writes). Percentage codes answer `percent`, `periods` (limited discounts) and `maxDiscountNet` in the customer currency (capped codes).
2. **Redeem** `POST /promotions/redeem` persists an active redemption linked to a subscription.
3. **Order** optional `promotionCode` on `POST /subscriptions` redeems with context `new` after the subscription is created.
4. **Cart checkout** the customer enters one code on the checkout page; the server assigns it to every cart line it is eligible for (cart lines are new orders, so `existing`-only codes apply to none of them and cannot be scoped to articles; article lines need the article scope). Each line carries at most one code. The checkout redeems the code per created subscription and once for the article order. See [Cart and checkout](./cart-and-checkout.md).

## Article orders

- A code redeemed for an article order is one redemption on the order (`article_order_id`, with the covered `article_ids`); an order can carry several redemptions, one per distinct code, each discounting only its own lines.
- Codes are redeemed right after the order is stored and before the instant confirmation; backordered orders keep their codes until the backorder is fulfilled and invoiced. A code that can no longer be redeemed (limit reached in the meantime) does not fail the order: it is placed without that discount and the checkout result says so.
- The discount is applied once, on the order's invoice: fixed amounts are split proportionally across the covered lines (capped at their net amount), percentages take the percent of each covered line (the total capped by the maximum per invoice). Discounts are grouped per tax category into negative invoice lines. The redemption is used up afterwards (leftover credit included).
- The order's `totalNet` stays the undiscounted net of its lines; the invoice carries the discount.
- Voiding the invoice or discarding a draft that could not be issued gives the discount back; cancelling or declining the order cancels its redemptions.

## Billing integration

- `PromotionApplicationService` runs during invoice creation before totals finalize.
- Invoices are issued when raw charges ≥ €0.01 even if promotions reduce the balance to zero.
- Zero-balance promotional invoices are marked **paid** immediately. They are regular invoices (e-invoice type code **380**) with the full total stated as prepaid (`TotalPrepaidAmount`) and nothing due.

## Webhooks

`promotion.created`, `promotion.updated` and `promotion.deactivated` (the admin delete route deactivates) carry the promotion metadata (including `planScope`, `applicablePlanIds`, `articleScope` and `applicableArticleIds`) without description or advantage configuration. `promotion.redemption.created` fires after a redemption is committed (`promotionId`, `redemptionId`, `subscriptionId` or `articleOrderId` (the other one is `null`), `code`, `userId`, `currency`; the customer is the client). See [Webhooks](./webhooks.md).

## Related documentation

- [Invoices](./invoices.md) zero-balance promotional invoices
- [Subscriptions](./subscriptions.md) promo code at order time
- [Cart and checkout](./cart-and-checkout.md) one code per cart line, applied at checkout
- [Shop and orders](./shop-and-orders.md) article orders
- [Multi-tenancy](./multi-tenancy.md) tenant-scoped catalogs
