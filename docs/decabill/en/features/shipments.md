<!-- nav: Shipments -->

# Shipments

Simple shipment tracking for goods that left the warehouse: administrators group withdrawn articles into shipments, record the delivery service and the tracking number, and customers follow their parcels in the console. There is no parcel-service integration; carriers only provide a tracking link.

## Concept

| Concept           | Where                                               | Notes                                                                                                   |
| ----------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Shipment          | `billing_shipments`                                 | Number `SHP-YYYY-NNNNN`, one recipient (customer) and one destination address, carrier, tracking number |
| Shipment contents | `billing_inventory_withdrawal_requests.shipment_id` | Accepted withdrawal requests (lending hand-outs included); a request belongs to at most one shipment    |
| Carrier           | `billing_shipments.carrier`                         | `dhl`, `dpd`, `gls`, `ups`, `hermes`, `fedex`, `deutsche_post` or `other` (with a free name)            |
| Tracking link     | computed (`trackingUrl`)                            | Built from the tracking number for known carriers; `other` may store an explicit tracking URL           |

### Which requests can be shipped

A withdrawal request can join a shipment when it is **accepted** (the goods were taken out of stock), has a **delivery address** (article orders and plans with articles) and a **customer**, and is not in another shipment yet. All requests of one shipment share the same customer and the same delivery address (compared field by field, ignoring case and surrounding spaces); the first request sets them.

### Lifecycle

1. **Open**: created from the context menu of an accepted request (**Add to shipment** → an open shipment of the same customer and address, or a new one). While open, requests can be added (only matching ones are offered) and removed, the carrier and tracking data can be edited, and the shipment can be deleted (its requests become shippable again).
2. **Shipped**: **Mark as shipped** needs a carrier (and a carrier name for `other`) and a tracking number (optional for `other`, e.g. own delivery). The shipment is then locked. The customer receives an e-mail with the tracking link, `shipment.shipped` is sent, and article orders whose lines are all in dispatched shipments become `shipped`.
3. **Delivered**: set manually by an administrator; `shipment.delivered` is sent.

Customers only see shipped and delivered shipments.

### Goods without a shipment

Orders picked up or handed over in person are closed with **Close without shipment** (Administration, Goods, row menu; `POST /admin/billing/article-orders/{id}/close`, optional internal note). This needs a confirmed order whose articles are all withdrawn, with none waiting in an open shipment. The order becomes `shipped` and `article_order.shipped` is sent.

The action center lists **Goods waiting for shipment**: withdrawn articles with a delivery address that are in no shipment, or only in an open one, unless their order was closed without a shipment.

### Effect on article orders

An article order is `confirmed` while its lines are being picked. Each line shows its fulfilment: `pending` (waiting for the warehouse), `accepted` (withdrawn, not shipped yet), `shipped` (in a dispatched shipment), `rejected` or `cancelled`. The order becomes `shipped` once every line is in a dispatched shipment, and `partially_rejected` when a line was rejected (once no line is pending any more).

Each shipment can carry the **carrier cost** (net, any status), booked as an expense in cost accounting. See [Shipping costs](./shipping-costs.md#carrier-cost-per-shipment).

## Console

- **Administration → Inventory → Requests**: the context menu of an accepted request with a delivery address offers **Add to shipment**. A dialog lists the open shipments of the same customer and address and offers a new shipment. The request detail shows its shipment.
- **Administration → Shipments**: summary bar (open, shipped, delivered), list with search and status filter. The row detail lists the contents; the context menu edits carrier and tracking, adds matching accepted requests, removes contents, marks the shipment shipped or delivered, deletes an open shipment, and copies the number.
- **Orders → Shipments** (customers): list of shipped and delivered shipments (number, status, carrier, tracking number with link, dates, number of articles); **Details** opens a modal with the delivery address, the tracking link and the articles (name, article number, quantity, order or source).

## API

| Method and path                                                  | Scope             | Purpose                                                               |
| ---------------------------------------------------------------- | ----------------- | --------------------------------------------------------------------- |
| `GET /shipments`                                                 | `orders:read`     | Own shipped / delivered shipments (`limit`, `offset`)                 |
| `GET /shipments/summary`                                         | `orders:read`     | Counts of own shipped / delivered shipments                           |
| `GET /shipments/{id}`                                            | `orders:read`     | One own shipment with its contents                                    |
| `GET /admin/billing/shipments`                                   | `inventory:admin` | List (`status`, `search`, `limit`, `offset`)                          |
| `GET /admin/billing/shipments/summary`                           | `inventory:admin` | Counts per status                                                     |
| `GET /admin/billing/shipments/{id}`                              | `inventory:admin` | One shipment                                                          |
| `GET /admin/billing/shipments/for-request/{requestId}`           | `inventory:admin` | Open shipments a request may join                                     |
| `GET /admin/billing/shipments/{id}/candidates`                   | `inventory:admin` | Accepted, unshipped requests matching the shipment                    |
| `POST /admin/billing/shipments`                                  | `inventory:admin` | Create an open shipment from `requestIds` (and optional carrier data) |
| `POST /admin/billing/shipments/{id}`                             | `inventory:admin` | Update carrier, carrier name, tracking number, tracking URL, note     |
| `POST /admin/billing/shipments/{id}/requests`                    | `inventory:admin` | Add `requestIds`                                                      |
| `POST /admin/billing/shipments/{id}/requests/{requestId}/remove` | `inventory:admin` | Remove one request                                                    |
| `POST /admin/billing/shipments/{id}/ship`                        | `inventory:admin` | Mark shipped (locks it, e-mail, webhook, order status)                |
| `POST /admin/billing/shipments/{id}/deliver`                     | `inventory:admin` | Mark delivered                                                        |
| `DELETE /admin/billing/shipments/{id}`                           | `inventory:admin` | Delete an open shipment                                               |

Administrators and managers (role check) with a session or a token carrying the scope. Withdrawal request responses carry `shipmentId`, `shipmentNumber` and `shipmentStatus`.

## Webhooks

`shipment.shipped` and `shipment.delivered` (thin payload: id, number, status, customer id, carrier, tracking number, dates, contents as request ids, article ids and quantities; no address). Like the other order events they are only delivered to webhooks, never through `GET`.
