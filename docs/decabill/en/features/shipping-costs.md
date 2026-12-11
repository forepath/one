<!-- nav: Shipping Costs -->

# Shipping Costs

Shipping charges for goods: destination zones with weight brackets, charged on goods orders and on plans that ship goods, taxed like the goods, booked to their own revenue account and refunded on statutory withdrawal. Administrators can record what a shipment actually cost (carrier cost) for cost accounting.

## Configuration

Administrators and managers manage the zones under **Administration → Shipments → Shipping zones** (`/administration/shipments/zones`, scope `inventory:admin`).

| Field                    | Meaning                                                                                                                                 |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Name                     | Shown on the cart and in the audit log                                                                                                  |
| Countries                | ISO 3166-1 alpha-2 codes; each country belongs to at most one zone                                                                      |
| Currency                 | Base currency of the rates and of the free-shipping threshold                                                                           |
| Free shipping from (net) | Net goods value from which shipping is free; empty: never free                                                                          |
| Active                   | Inactive zones are ignored                                                                                                              |
| Rates (weight brackets)  | Up to a total weight (kg; empty: any weight) and a net price; at most 50 per zone, unique weights, at most one bracket without a weight |

Rates and the free-shipping threshold can carry fixed amounts in other currencies (`billing_catalog_prices`, targets `shipping_rate` and `shipping_zone`; EUR allowed when the zone uses another currency), edited right below the rate and the threshold like other catalog prices. Every other currency is converted at the ECB rate of the day, like article prices.

**Without any active zone no shipping is charged** (tenants that do not use shipping costs keep working as before). Once a zone exists, goods ship only to the countries the active zones cover.

## Quote

A quote takes the destination country (the delivery address), the total weight of the goods (article `weightKg` × quantity; articles without a weight count as 0) and their net value:

1. No active zone: no charge.
2. No zone for the country: the goods cannot be ordered there ("We do not ship goods to this country").
3. Goods value at or above the zone's free-from threshold in the order currency (the fixed amount for that currency, else converted at the ECB rate): free.
4. Otherwise the smallest bracket whose maximum weight covers the weight applies (the open bracket last); heavier goods than every bracket cannot be ordered.
5. The price in the order currency: the zone currency, an explicit currency price, else the ECB rate (no rate: cannot be ordered right now).

## Where it is charged

| Component             | Charge                                                                                                                                                                                                                         |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Goods (article) order | Quoted when the order is placed and frozen on the order (`shippingNet`); billed as invoice line(s) `Shipping` when the order is invoiced (also when a backorder is fulfilled later). Promotions never discount shipping.       |
| Plan that ships goods | Quoted from the plan's articles (weight; goods value at their shop prices); charged once per subscription on its next invoice when it becomes active (ordered, confirmed or fulfilled from a backorder), as a one-time charge  |
| Cart and checkout     | One charge for all goods lines (one goods order) plus one per plan that ships goods, to the chosen delivery address (else the default one). The totals show it between the discount and the subtotal ("Free" at the threshold) |

The order flow shows shipping before anything is in the cart (`GET /shop/shipping-preview`, scope `catalog:read`, the caller's own cart and addresses): the article catalog names the zone terms ("Shipping to Germany from 4.95 (net), free from 50.00 (net)"), the article detail the charge for the chosen quantity together with the goods already in the cart and what is missing for free shipping (adding is blocked when the goods cannot be shipped), and the plan order wizard the shipping of the plan under its totals on every step. Without a delivery address it says that shipping is calculated with it.

Lines whose goods cannot be shipped to the address are marked unavailable in the cart with the reason; the order endpoints reject them the same way.

## Tax, bookkeeping and controlling

- **VAT follows the goods.** Goods orders: the charge is split over the tax categories of the goods, proportionally to their net value (rounding differences on the largest share), one invoice line per category. Plans: the plan's tax category (the plan is the main service).
- Invoice lines carry `line_kind = shipping`.
- **Revenue account:** with domestic VAT, shipping lines are booked to the tenant setting `BILLING_SHIPPING_REVENUE_ACCOUNT` (journal and DATEV export) when set to an active account; otherwise like the goods (revenue account of their tax code). Reverse charge, OSS and third-country invoices keep their special accounts.
- **Cost centers:** shipping lines follow the goods: the cost center of the plan (subscriptions) or of the article of the largest goods line (goods orders), else the tenant default.
- **Statutory withdrawal:** goods orders credit or void the whole invoice, shipping included. Plans: a shipping charge not billed yet is dropped; a billed one is credited (credit note per rate, payment refunded like goods orders).

## Carrier cost per shipment

On **Administration → Shipments**, the row action **Carrier cost** records what the delivery service charged (net, currency, optional cost center), in any status. It is controlling only: the cost center ledger books it as an expense (source `shipment_carrier_cost`) on the explicit cost center, else the plan or article of the shipment's first goods, else the tenant default. Each change reverses the previous booking. The carrier's invoice itself is still entered as a supplier invoice (bookkeeping).

## API

| Endpoint                                            | Scope             | Purpose                                                   |
| --------------------------------------------------- | ----------------- | --------------------------------------------------------- |
| `GET/POST /admin/billing/shipping-zones`            | `inventory:admin` | List and create zones                                     |
| `GET/PUT/DELETE /admin/billing/shipping-zones/{id}` | `inventory:admin` | Read, replace (with rates) and delete zones               |
| `POST /admin/billing/shipments/{id}/carrier-cost`   | `inventory:admin` | Set or clear the carrier cost                             |
| `GET /shop/shipping-preview`                        | `catalog:read`    | Shipping before ordering (article with the cart, or plan) |

Responses: article orders carry `shippingNet`; cart totals `shippingNet` and `shippingFree`; admin shipments `carrierCostNet`, `carrierCostCurrency`, `carrierCostCenterId`.
