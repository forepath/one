<!-- nav: Cart and Checkout -->

# Cart and checkout

Customers collect everything they want to order in one **shopping cart** and order it with one **checkout**:

- **Shop articles** (physical goods from the inventory) and **service plans** (subscriptions) share the cart.
- The cart belongs to the customer account and is stored in the database: it survives reloads, logouts and other devices, so customers can keep shopping and order later.
- Products are still configured where they are today: the article detail view and the plan order wizard end in **Add to cart** instead of ordering right away.
- The terms and the privacy policy are accepted **once** per checkout, for everything in it.
- After the checkout every component is set up exactly as a single order would be: one article order for all articles and one subscription per plan line, each with its own confirmation, backorder, invoice and provisioning handling.

Flow: select an article or a plan, then configure it, then review the cart, then accept the terms once on the checkout page, then order.

## Concepts

| Concept         | Where                               | Notes                                                                                                                                                                  |
| --------------- | ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cart            | `billing_carts`                     | One per customer and tenant. Holds the shared checkout details (delivery address, customer note) and a `revision` that grows with every change                         |
| Cart line       | `billing_cart_items`                | `article` (article id, quantity; one line per article) or `plan` (plan id, add-ons, add-on configurations, requested configuration; one subscription per line)         |
| Plan settings   | `billing_cart_items.*_config`       | Encrypted at rest (AES-256-GCM) like subscription items and backorders. API responses replace secret values (secrets, passwords, tokens, keys, custom env values)      |
| No stored price | computed                            | Lines are priced live on every read: articles at the shop price, plans with the plan order preview (server type, add-ons), all in the customer's billing currency      |
| No reservation  | computed                            | The cart reserves no stock. Stock is checked when lines are shown and again when the order is placed                                                                   |
| Promotion code  | `billing_cart_items.promotion_code` | At most one code per line (see [Promotions](./promotions.md))                                                                                                          |
| Checkout record | `billing_checkouts`                 | The legal acceptance (time, links of the terms and the privacy policy as shown), the cart revision, the article order, the subscriptions and the outcome per component |

Limits: 50 lines per cart, at most 10 of them plans; the article quantity rules of the shop apply to each line.

## Prices in the cart

Every line shows what is **due with the order**, and plans also show their **recurring** price:

- Articles: the line total.
- One-time plans: the plan price.
- Plans billed in advance: the first period (by the day when it is shorter than a full one, see [First period](./advance-billing-and-yearly-interval.md#first-period)). For all plans the line shows what a shorter first period costs.
- Plans billed in arrears: nothing is due now, only the recurring price per interval.

The totals at the bottom of the cart and on the checkout page (subtotal, discount, taxes per rate, total) cover what is due with the order, per currency. Discounts are estimates of the line's promotion code; the invoices apply the actual discount.

Line states:

- `ok`: orderable.
- `backorder`: short on stock (or the plan's articles are), and the product allows backorders. The line is ordered as a backorder.
- `unavailable`: cannot be ordered (no longer sold, plan deactivated, out of stock without backorders, invalid configuration, no price in the customer's currency). The checkout is blocked until the line is changed or removed.

Shipping is quoted per checkout component (one for all goods lines, one per plan that ships goods) to the chosen delivery address and shown in the totals; lines whose goods cannot be shipped there are unavailable. See [Shipping costs](./shipping-costs.md).

## Backorders

There is no backorder option for customers any more: one fixed rule applies.

- A product that is short and allows backorders is ordered as a backorder: article orders become `backordered`, plans become a regular plan backorder. This also applies to stock that runs out between the pre-checks and the order (another customer was faster).
- A product that is short and does not allow backorders cannot be ordered: the line is marked in the cart.
- Plans waiting for confirmation and plans without a service type cannot become a backorder (as before).

The `autoBackorder` field of `POST /subscriptions` and `POST /article-orders` stays for API clients.

## Checkout

`POST /cart/checkout` with `{ revision, acceptLegal: true, termsUrl?, privacyUrl? }`:

1. **One checkout at a time** per customer: the cart is claimed for the checkout (no database session is held). A second checkout (a double click, a second tab) gets 409 right away, and changes to the cart get 409 until the checkout ends, so nothing is ordered with outdated lines. A claim left behind by a crashed process expires after 10 minutes.
2. **Unchanged cart**: the revision the customer saw must still be the cart's revision, else 409 ("review it and order again").
3. **Pre-checks before anything is written**:
   - the dunning gate (customers blocked by dunning cannot order);
   - a complete billing profile;
   - every line orderable (live preview);
   - a delivery address when a line ships goods (articles, plans with articles);
   - the cap of 5 orders waiting for confirmation, counting every new component that will wait.
4. **Components** are placed by the regular order services:
   - one article order for every article line (shared delivery address, customer note, the lines' promotion codes);
   - one subscription per plan line (same delivery address for plans that ship articles).
5. **Partial success**: placed and backordered components leave the cart right after they were placed (a failure later never orders them twice); components that fail anyway stay in the cart with the error (for example a plan that waits for confirmation and whose articles ran out in the meantime).
6. A promotion code that can no longer be redeemed (its limit was used up in the meantime) does not fail the component: it is placed without the discount, and the result says so (`promotionLost`).
7. The checkout record is written and `checkout.completed` is sent.

The result lists every component with its status (`placed`, `awaiting_confirmation`, `backordered`, `failed`), the order or subscription number and the error if any.

Plan lines keep their `requestedConfig`, including the chosen operating system (`osImage`, see [Customer operating system selection](./customer-os-image-selection.md)). The image is resolved and validated when the subscription is placed at checkout, with the same rules as `POST /subscriptions`: an image that is not (or no longer) selectable for the plan and the line's addons makes that component fail, and it stays in the cart with the error.

Plans that buy a [domain](./domains.md) need `confirmDomainOrder: true` in the checkout, because a registration cannot be returned (400 `DOMAIN_ORDER_CONFIRMATION_REQUIRED` otherwise). The checkout page asks for it with an extra checkbox. Transfer codes in the cart are stored encrypted and never returned.

### Customer references

`PUT /cart` accepts `customerReferences` (purchase order number, order date, contract, project, buyer reference). The checkout carries them to the article order and every subscription it creates and clears them once the cart is empty. Customers with `orderReferenceRequired` in their profile cannot check out without an order reference (400; a standing order reference satisfies it). See [Customer references](./customer-references.md).

## Promotion codes

The checkout page has one code field:

- The code is applied to every cart line it is eligible for (plan scope, article scope, subscription eligibility of new subscriptions).
- A line carries at most one code. If the new code would replace another code on some lines, the customer chooses: **keep the current codes** (the new code goes to the other lines only) or **use the new code** everywhere it applies.
- The promotion's usage limits cap how many components get it: every plan line counts as one redemption, all article lines together as one (they become one article order). Lines beyond the limit keep no code and are listed in `limitedItemIds`.
- Codes for existing subscriptions only never apply to cart lines (the cart only holds new orders); such promotions cannot be scoped to articles.
- Unknown, expired or not applicable codes get the generic "invalid or expired promotion code" answer. Attempts are throttled.

## API

| Method and path                          | Scope        | Purpose                                                                                         |
| ---------------------------------------- | ------------ | ----------------------------------------------------------------------------------------------- |
| `GET /cart`                              | `cart:read`  | The cart with live prices, states and totals                                                    |
| `GET /cart/summary`                      | `cart:read`  | Revision and number of lines (top bar counter)                                                  |
| `PUT /cart`                              | `cart:write` | Delivery address and customer note                                                              |
| `DELETE /cart`                           | `cart:write` | Empty the cart                                                                                  |
| `POST /cart/items`                       | `cart:write` | Add an article (quantity) or a configured plan                                                  |
| `PATCH /cart/items/{id}`                 | `cart:write` | Change an article quantity or a plan configuration                                              |
| `DELETE /cart/items/{id}`                | `cart:write` | Remove a line                                                                                   |
| `POST /cart/promotion-code`              | `cart:write` | Apply a code (conflicts, usage limits)                                                          |
| `DELETE /cart/items/{id}/promotion-code` | `cart:write` | Remove a line's code                                                                            |
| `POST /cart/checkout`                    | `cart:write` | Order the cart; tokens also need `orders:write` / `subscriptions:write` for what the cart holds |

The cart is always the caller's own: no route accepts a customer or cart id, and lines of other customers are reported as not found.

Secret configuration values of plan lines are returned as `__decabill_secret_unchanged__`. Sending the placeholder back on `PATCH` keeps the stored value at the same place; a placeholder without a stored value is dropped, so it never reaches an order.

## Live updates

Billing socket (`/socket/billing`): `subscribeCart` (no payload) joins the caller's cart room; `cartUpdated` `{ revision, count }` arrives after every change of the cart, from any tab or device. Tokens need `websocket:billing:read` and `cart:read`. See [Real-time status](./real-time-status.md).

## Webhooks

- `checkout.completed`: checkout id, customer id, the article order id, the subscription ids and per component the kind, status, order or subscription id and `promotionLost`. Not deliverable via GET webhooks.
- The components fire their own events as before (`article_order.*`, `subscription.created`, `subscription.confirmation_pending`, `promotion.redemption.created`, ...).

## Console

- **Top bar**: a cart button with the number of lines, left of the To-dos button, for every signed-in customer. It opens the cart sidebar; the cart and the To-dos sidebar never show at the same time.
- **Cart sidebar**: the lines (pictures, configuration summary, quantity, due now and recurring prices, discounts, state), editing (plans reopen the plan order wizard with the stored configuration) and removing lines, and a fixed footer with subtotal, taxes, total and **Checkout**.
- **Checkout page** (`/orders/checkout`): the lines (each plan line with its own payment and delivery terms, price adjustment and withdrawal policy under **Terms and withdrawal**, collapsed until opened), the delivery address, the customer note, the promotion code, the totals (a **Now** card and one card per billing interval of the recurring plan prices, each with net, taxes and gross), the one legal checkbox and **Place order**, then the result per component.
- **Plan order wizard** and **article detail view**: end in **Add to cart**. The legal checkbox, the delivery address, the promotion code and the backorder option moved to the checkout page or are gone.
