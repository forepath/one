# Marketing promotions

Decabill marketing promotions let tenants define discount codes that customers redeem against subscriptions. Benefits are applied automatically during invoice creation.

## Tenant isolation

- Every promotion belongs to a tenant (`tenant_id` on `billing_promotions`).
- Codes are unique per tenant: `(tenant_id, code)`.
- All admin and customer APIs resolve promotions within the `X-Tenant` header context.

## Advantage types

| Type                   | Behavior                                                 |
| ---------------------- | -------------------------------------------------------- |
| `fixed_amount_net`     | Monetary credit applied across invoices until exhausted  |
| `free_days`            | Waives charges overlapping the benefit window (prorated) |
| `free_billing_periods` | Waives full subscription charge for N billing runs       |

## Currencies

`advantageConfig.amountNet` of a fixed-amount promotion is EUR. For other currencies the admin may set explicit amounts (`prices: [{ currency, amount }]` on create / update; fixed amounts only, 400 for other types; switching to another type removes them); otherwise the amount is derived from EUR at the ECB rate of the day. Admin responses carry `prices` and `currencyPrices`. Free days and free billing periods have no currency.

- **Validation** answers in the currency the code would be redeemed in (the subscription's currency, else the customer's billing currency; EUR by default): `amountNet`, `currency` and `advantageSummary` use that amount. Without an explicit amount and without a rate the code is answered invalid with a clear message.
- **Redemption** binds the credit to that currency: `currency` and `remaining_amount_net` of the redemption are in the subscription's currency. `POST /promotions/redeem` accepts the validated `currency`; a different subscription currency is rejected with 400.
- **Application** never converts credit: a fixed-amount redemption is only applied to charges in its own currency.

## Product scoping

- Optional `applicable_plan_ids` restricts a promotion to specific service plans.
- Empty/null means all plans in the tenant catalog.

## Subscription eligibility

| Value      | Redemption surfaces      |
| ---------- | ------------------------ |
| `new`      | Subscription order only  |
| `existing` | `/promotions` page only  |
| `both`     | Either surface (default) |

## Customer flow

1. **Validate** `POST /promotions/validate` simulates redemption (no writes).
2. **Redeem** `POST /promotions/redeem` persists an active redemption linked to a subscription.
3. **Checkout** optional `promotionCode` on `POST /subscriptions` redeems with context `new` after the subscription is created.

## Billing integration

- `PromotionApplicationService` runs during invoice creation before totals finalize.
- Invoices are issued when raw charges ≥ €0.01 even if promotions reduce the balance to zero.
- Zero-balance promotional invoices are marked **paid** immediately. They are regular invoices (e-invoice type code **380**) with the full total stated as prepaid (`TotalPrepaidAmount`) and nothing due.

## Webhooks

`promotion.created`, `promotion.updated` and `promotion.deactivated` (the admin delete route deactivates) carry the promotion metadata without description or advantage configuration. `promotion.redemption.created` fires after a redemption is committed (`promotionId`, `redemptionId`, `subscriptionId`, `code`, `userId`, `currency`; the customer is the client). See [Webhooks](./webhooks.md).

## Related documentation

- [Invoices](./invoices.md) zero-balance promotional invoices
- [Subscriptions](./subscriptions.md) promo code at order time
- [Multi-tenancy](./multi-tenancy.md) tenant-scoped catalogs
