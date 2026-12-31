<!-- nav: Shop and Orders -->

# Shop and orders

Customers order two kinds of products in the billing console:

- **Service plans** become subscriptions. They are billed per interval or once, and can deploy a service.
- **Shop articles** are physical goods from the inventory. They are bought as **article orders**.

Both are handled on one **Orders** page (`/orders`) with the tabs **Subscriptions**, **Goods** (article orders), **Backorders** and **Shipments**. The page keeps the previous plan order flow and adds a webshop-style order flow for articles. Stock is reserved by open withdrawal and lending requests, so products whose articles would drop below their minimum stock can no longer be ordered. They go to backorder instead, if the article allows that.

## Concepts

| Concept                  | Where                                                   | Notes                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| One-time interval        | `billing_service_plans.billing_interval_type = 'once'`  | Charged once in advance at activation, never billed again; runs until cancelled                                                                                 |
| Order handling           | `order_handling` on plans and articles                  | `instant` (default) or `confirmation` (an administrator confirms or declines each order)                                                                        |
| Plan article mode        | `billing_service_plans.inventory_articles[].mode`       | `per_period` (default, every period invoice), `once` (one withdrawal at activation), `lending` (one lending at activation)                                      |
| Request kind             | `billing_inventory_withdrawal_requests.kind`            | `withdrawal` or `lending`; accepting a lending request opens an inventory lending for the customer                                                              |
| Reservation              | computed                                                | Pending requests and lines of orders that wait for confirmation reserve stock                                                                                   |
| Minimum stock            | `billing_inventory_articles.minimum_stock`              | Stop-selling level: `available = on hand − reserved`; a product is orderable while `available − requested ≥ minimum stock`                                      |
| Backorders for articles  | `billing_inventory_articles.allow_backorders`           | Short articles that allow backorders turn the order into a backorder instead of rejecting it                                                                    |
| Shop article             | `billing_inventory_articles.shop_*`                     | `shop_enabled` switch, title, description, highlights, specifications, maximum quantity per order, pictures (`billing_inventory_article_images`)                |
| Plan pictures            | `billing_service_plan_images`                           | Pictures of a plan for the plan order catalog (same rules as article pictures); a plan without pictures shows those of its first included article with pictures |
| Delivery address         | `billing_customer_delivery_addresses`                   | Saved addresses per customer, one is the default. A complete default delivery address is required to order articles and plans that ship articles                |
| Article order            | `billing_article_orders`, `billing_article_order_lines` | Numbered `ORD-{year}-{nnnnn}`; delivery address snapshot; invoice on confirmation; one withdrawal request per line                                              |
| Article order backorders | `billing_article_orders.status = 'backordered'`         | Placed again oldest first by the `article-order-backorder` job once in stock; listed next to plan backorders                                                    |

## One-time plans

`once` is a fifth billing interval next to `hour`, `day`, `month` and `year`. A one-time plan:

- is charged exactly once, at activation (always billed in advance), and has no next billing date;
- runs until the customer cancels; cancellation takes effect immediately and refunds nothing (the statutory withdrawal right stays untouched);
- resets and hides the interval value (`1`), billing day, cancel at period end (`false`), bill in advance (`true`), minimum commitment and notice period (`0`) and the daily price recalculation (`false`). The API normalises these values too;
- offers no add-ons and no usage meters (add-ons always have a recurring interval).

## Plan articles

The plan editor lists _articles per plan_ with one of three modes:

| Mode       | Raised                                     | Accepted as                                           |
| ---------- | ------------------------------------------ | ----------------------------------------------------- |
| Per period | every issued period invoice (as before)    | withdrawal                                            |
| One time   | once, when the subscription becomes active | withdrawal                                            |
| Lending    | once, when the subscription becomes active | lending to the customer (open until the item returns) |

Requests of a subscription carry the delivery address snapshot taken at order time. When a subscription ends, its pending lending requests are cancelled, while pending withdrawals still ship (they are paid: period invoices, one-time charges). Everything pending is cancelled, which releases the reservation, when nothing was kept or paid: a statutory withdrawal (all pending withdrawals of the subscription, including those of earlier periods), a cancelled or declined order that waited for confirmation, or a backorder whose provisioning failed. The due date of its open lendings is set to the end date, so the return shows up as due in the action center.

## Availability

`reserved(article)` is the sum of:

- pending withdrawal and lending requests (all sources), and
- the lines of article orders and the one-time/lending/first-period articles of subscriptions that wait for confirmation.

When an order needs `q` units of an article, it passes if `on hand − reserved − q ≥ minimum stock` (minimum stock defaults to 0). The check runs under a per-tenant advisory lock, so two parallel orders cannot both take the last unit.

Customers see a stock status (`in_stock`, `backorder`, `out_of_stock`) and the quantity they can buy from stock right now: `availableQuantity = max(0, on hand − reserved − minimum stock)` (catalog articles and cart lines, shown as "12 pcs available"), plus `allowsBackorder`. The minimum stock itself, the reservations and the on-hand quantity stay internal.

Quantity inputs (article detail, cart sidebar, checkout page) check against it before anything is sent: articles without backorders reject a larger quantity right at the input ("Only 3 pcs available.", counting what is in the cart already); articles with backorders accept it and say that the order becomes a backorder. The server applies the same rule when a cart line is added or raised (lowering is always possible).

## Currencies

Plans and articles follow one rule: an item has a base currency; customers billing in another currency pay an explicit price for their currency if one is set, otherwise the base price converted at today's ECB rate.

- Plans: `baseCurrency` (default EUR); see [Service types and plans](./service-types-and-plans.md#prices-in-other-currencies).
- Articles: `currency` is the base of `salesPriceNet`; `prices` holds explicit prices in other currencies (EUR included). The shop lists every shop article in the customer's billing currency; article orders and their invoices are in that currency. An article without a price in the customer's currency (no exchange rate) is not purchasable until a rate exists.

## Article orders

1. The customer opens **Orders → Goods → Order articles**: the catalog (pictures, description, highlights, specifications, price, stock status, available quantity; the search stays on top while the catalog scrolls) with a detail view per article. **Add to cart** puts the quantity into the [cart](./cart-and-checkout.md), where articles and plans are ordered together: one checkout with the delivery address, the promotion codes and one acceptance of the terms (needs a complete billing profile and a delivery address).
2. The order is placed as follows:
   - All lines are available and no article needs confirmation: the order is **confirmed**. The invoice is issued right away, and every line raises a withdrawal request (source `order`) with the delivery address.
   - One article needs confirmation: the order **awaits confirmation**, and its lines reserve stock. An administrator confirms it (which runs the step above) or declines it (which releases the reservation).
   - A line is short and every short article allows backorders: the order is **backordered** (the cart checkout always applies this rule; API clients of `POST /article-orders` opt in with `autoBackorder`). The `article-order-backorder` job (every 5 minutes, `ARTICLE_ORDER_BACKORDER_INTERVAL_MS`) places it again, oldest first, once every line is in stock and the customer is below the cap of unconfirmed orders. The customer can cancel it. The cart shows each line's stock status for the requested quantity (`backorder` lines are ordered as backorders).
   - Otherwise the order is rejected (409).
3. Accepted requests are withdrawn goods; the warehouse puts them into [shipments](./shipments.md). When every line is in a dispatched shipment, the order becomes **shipped**, and the customer follows the parcel (carrier, tracking number) under **Orders → Shipments**. A rejected request marks the order **partially rejected**, which leaves crediting to the administrator.

A customer has at most 5 orders waiting for confirmation (article and plan orders together); the limit is checked under the reservation lock, so parallel orders cannot exceed it. If a confirmation fails after the invoice was issued, the order stays pending with that invoice: the customer can no longer cancel it, confirming it again reuses the invoice, and declining it voids the invoice.

Statuses: `pending_confirmation`, `backordered`, `confirmed`, `shipped`, `partially_rejected`, `declined`, `cancelled`, `withdrawn`.

The `article-order-backorder` job also repairs the status of confirmed orders whose update was missed (the update runs when a request is decided and when a shipment ships; a failure there is only logged). Voiding an order's invoice by hand (Invoices) does not touch the inventory: its withdrawal requests stay; decline the order instead to void the invoice and cancel its pending requests together.

## Shipping costs

Goods orders and plans that ship goods pay shipping by destination zone and weight once shipping zones are configured (VAT follows the goods; free from a threshold). See [Shipping costs](./shipping-costs.md).

## Statutory withdrawal

Customers may withdraw an article order (statutory withdrawal) **until its fulfilment started**, like a plan before provisioning:

- possible while the order waits for confirmation, is backordered, or is confirmed while every line is still in stock (no withdrawal request accepted yet);
- refused once an article was taken from stock (a request accepted), for shipped and partially rejected orders and for closed ones (declined, cancelled, withdrawn); returns after that are handled by an administrator.

Paths: the customer's **Orders → Goods** row menu (`POST /article-orders/{id}/withdraw`, `orders:write`), the public withdrawal form with the type **Goods** (order number, name, e-mail, order date and the e-mailed code; see [Public withdrawal](./public-withdrawal.md)), and administrators on the customer's behalf (`POST /admin/billing/article-orders/{id}/withdraw`, `orders:admin`, optional note). It is not blocked by dunning (a contract right).

Effects (`withdrawn`, `withdrawn_at`):

- pending withdrawal requests are cancelled (reserved stock is released);
- the invoice: a draft is discarded; an unpaid invoice is voided (void document); a (partly) paid invoice is credited in full, one credit note per tax rate mirroring its lines incl. discounts, and the paid amount is refunded through the payment processor like a plan withdrawal (a failed refund stays visible under payment refunds);
- promotion redemptions of the order are cancelled;
- `article_order.withdrawn` is sent; the response reports the invoice outcome, the credit note numbers and the refund status.

If the invoice cannot be voided or credited (e.g. after manual changes), the withdrawal stands and an audit warning asks an administrator to resolve the invoice.

## Plans with articles

A plan with articles requires a default delivery address (or a chosen saved address) and is orderable only while every article stays at or above its minimum stock. This also applies to plans that had articles before this release (mode `per_period`): new orders of them need a delivery address and enough stock; existing subscriptions are not affected. A plan order that becomes a backorder keeps the chosen delivery address for its fulfilment. When an article is short:

- plans with a service type become a regular backorder if every short article allows backorders (the cart checkout always applies this rule; `POST /subscriptions` needs `autoBackorder`; the retry checks the stock again);
- plans without a service type and plans with confirmation handling are rejected (409).

The articles' one-time and lending requests are raised when the subscription becomes active (instantly, after confirmation, or when the backorder is fulfilled).

## Plans with confirmation

A plan with `order_handling = confirmation` creates the subscription in status `pending_confirmation`. Nothing is provisioned, billed or withdrawn until an administrator confirms it. Confirming activates the subscription: the schedule starts, the advance charge runs, provisioning is queued and the one-time/lending requests are raised. Declining cancels the subscription and its promotion redemption. The customer may cancel while it waits.

## API

| Method and path                                                                   | Scope                 | Purpose                                                                                    |
| --------------------------------------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------ |
| `GET /shop/articles`, `GET /shop/articles/{id}`                                   | `catalog:read`        | Shop catalog with stock status and the quantity available from stock                       |
| `GET /shop/articles/{id}/images/{imageId}`                                        | `catalog:read`        | Article picture                                                                            |
| `GET /shop/plan-articles/{planId}`                                                | `catalog:read`        | Article presentation of a plan's articles                                                  |
| `GET /service-plans/{planId}/images/{imageId}/content`                            | `catalog:read`        | Plan picture (customers: active plans only)                                                |
| `GET/POST /article-orders`, `GET /article-orders/{id}`                            | `orders:read`/`write` | Customer article orders                                                                    |
| `POST /article-orders/preview`                                                    | `catalog:read`        | Price breakdown of article lines (net, taxes, gross)                                       |
| `/cart`, `/cart/items`, `/cart/checkout`, ...                                     | `cart:read`/`write`   | Cart of articles and plans, one checkout (see [Cart and checkout](./cart-and-checkout.md)) |
| `POST /article-orders/{id}/cancel`                                                | `orders:write`        | Cancel while pending confirmation / backordered                                            |
| `GET/POST/PUT/DELETE /customer-profile/delivery-addresses[/{id}]`                 | `customer_profile:*`  | Delivery addresses                                                                         |
| `GET /admin/billing/article-orders[/{id}]`                                        | `orders:admin`        | All article orders (optional `userId` filter: one customer's orders)                       |
| `POST /admin/billing/article-orders/{id}/confirm`, `…/decline`                    | `orders:admin`        | Decide orders that wait for confirmation                                                   |
| `POST /admin/billing/subscriptions/{id}/confirm`, `…/decline`                     | `subscriptions:admin` | Decide plan orders that wait for confirmation                                              |
| `GET/POST/PATCH/DELETE /admin/billing/inventory/articles/{id}/images[/{imageId}]` | `inventory:admin`     | Manage shop pictures                                                                       |
| `GET/POST/PATCH/DELETE /service-plans/{planId}/images[/{imageId}]`                | `catalog:admin`       | Manage plan pictures (admins, managers)                                                    |

## Webhooks

The new events are listed below.

- `article_order.created`, `article_order.confirmed`, `article_order.declined`, `article_order.cancelled`, `article_order.backordered`, `article_order.shipped`, `article_order.withdrawn`
- `shipment.shipped`, `shipment.delivered` (see [Shipments](./shipments.md))
- `subscription.confirmation_pending`, `subscription.confirmed`, `subscription.declined`
- `withdrawal_request.cancelled`
- `checkout.completed` (see [Cart and checkout](./cart-and-checkout.md))

Payloads stay thin: ids, numbers, statuses and amounts. They contain no delivery address.

## Console

- Customer: **Orders** (`/orders/subscriptions`, `/orders/articles`, `/orders/backorders`; `/subscriptions` redirects) with a summary bar including the billing profile and the delivery address. The plan order modal opens on a plan catalog like the article catalog (cards with the cover picture, badges, description and price; client-side search over name, description, highlights and service type plus a service type filter, both stay on top; a pager that stays at the bottom); clicking a plan opens the wizard (add-ons, server, configuration, summary; [domain plans](./domains.md) have a domain step instead of the server steps), and **Back** on its first step returns to the catalog. A preselected plan (link, cart line) skips the catalog; editing a cart line keeps the plan fixed. The wizard shows the plan's articles with the same article view as the shop. Plan pictures are managed in the plan's edit modal (**Pictures**); the cart and checkout lines show the plan's cover. Both the plan wizard and the article catalog end in **Add to cart**; the cart sidebar (top bar) and the checkout page (`/orders/checkout`) complete the order. The **Dashboard** shows the delivery address status too.
- Admin: **Goods** (`/administration/article-orders`, all article orders), confirm / decline on **Subscriptions**, the article editor's shop section and pictures, lending requests on **Inventory → Requests**.

## Action center

- `decabill.orders.confirmation_pending`: article orders and subscriptions that wait for confirmation.
- Pending lending requests appear in the existing withdrawal request item.
