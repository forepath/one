<!-- nav: Payment Processing -->

# Payment Processing

Stripe Checkout integration and webhook-driven payment reconciliation for Decabill invoices.

## Overview

Decabill uses a payment processor abstraction with **Stripe** as the built-in implementation. Customers initiate payment from the billing console; the backend creates a Stripe Checkout Session and records the attempt. Stripe webhooks mark invoices paid idempotently.

Additional processors can be registered via [Dynamic Provider Plugins](./dynamic-provider-plugins.md).

## Default Processor

Set the active processor type:

```bash
BILLING_DEFAULT_PAYMENT_PROCESSOR=stripe
```

The `PaymentProcessorFactory` resolves processors by type string at runtime.

## Stripe Configuration

| Variable                              | Purpose                                                                                          |
| ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `STRIPE_SECRET_KEY`                   | Stripe API secret key                                                                            |
| `STRIPE_WEBHOOK_SECRET`               | Webhook signing secret                                                                           |
| `STRIPE_CHECKOUT_SUCCESS_URL`         | Legacy full URL or path used with tenant frontend base                                           |
| `STRIPE_CHECKOUT_CANCEL_URL`          | Cancel redirect path                                                                             |
| `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` | Minimum balance for Checkout / PM charges in EUR (default `1`; other currencies at today's rate) |

Per-tenant redirect bases come from [Multi-tenancy](./multi-tenancy.md):

- `BILLING_FRONTEND_URL` for `default`
- `TENANT_FRONTEND_URLS` for other tenants

Checkout success and cancel URLs are built from the tenant frontend base plus configured path segments.

## Customer Payment Flow

```mermaid
sequenceDiagram
    participant User
    participant API as Billing Manager
    participant Stripe
    participant DB as PostgreSQL

    User->>API: POST /invoices/ref/{invoiceRefId}/pay
    API->>DB: Load invoice + customer profile
    API->>Stripe: Create Checkout Session
    Stripe-->>API: checkoutUrl
    API->>DB: Record payment attempt
    API-->>User: InitiatePaymentResponse with URL

    User->>Stripe: Complete checkout
    Stripe->>API: POST /webhooks/payments/stripe
    API->>DB: Idempotent event + mark paid
    API-->>Stripe: 200
```

### Initiate Payment

`POST /invoices/ref/{invoiceRefId}/pay` (and subscription-scoped variant) returns a checkout URL. The user is redirected to Stripe Hosted Checkout.

Session metadata includes tenant id so webhooks apply payment to the correct tenant's invoice.

### Webhook Handling

`POST /webhooks/payments/stripe` is a public endpoint secured by Stripe signature verification.

Behavior:

- Verify webhook signature with `STRIPE_WEBHOOK_SECRET`
- Process events idempotently (duplicate deliveries safe)
- Update invoice payment status to `paid` on successful checkout
- Store Stripe customer id on [Customer Profile](./customer-profiles.md) when created
- Apply a payment only when its currency (checkout session / payment intent `currency`) equals the invoice currency; a mismatching payment is logged with a warning (audit log) and not applied, for manual review

### Amounts and currencies

Stripe amounts are integers in the smallest currency unit. Decabill converts with the currency's ISO 4217 decimals: ×100 for two-decimal currencies (EUR, USD, …), ×1 for zero-decimal ones (JPY, KRW, …), ×1000 for three-decimal ones (BHD, KWD, JOD, OMR, TND, IQD, LYD). Stripe requires the last digit of three-decimal amounts to be 0, so they are rounded to the nearest 10 minor units (5.124 KWD is charged as 5.120). ISK and UGX are sent as two-decimal whole units (Stripe's backward-compatible representation). Incoming amounts (checkout sessions, payment intents, balance transactions in their own currency) are divided accordingly. Checkout, off-session charges and refunds use the invoice currency. Auto-billing payment method setup sessions use the customer's billing currency (`BILLING_DEFAULT_CURRENCY` for customers without their own, EUR when unset).

### Minimum charge amounts

Besides the EUR rule `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` (other currencies compared at today's rate), Stripe checkouts and off-session charges must reach Stripe's minimum charge of the invoice currency (`STRIPE_MINIMUM_CHARGE_AMOUNTS`: e.g. EUR / USD 0.50, GBP 0.30, CHF 0.50, JPY 50, HUF 175). A checkout below it is rejected with the minimum in the invoice currency and its decimals ("Payment is only available for amounts of 50 JPY or more"); auto-billing does not schedule (or cancels) such charges. Currencies without a listed minimum are only checked against the EUR rule. Bank transfer (and the EPC / GiroCode QR code, EUR only) is not affected.

## Admin Manual Payment Status

Admins can override payment state without Stripe:

- `POST /admin/billing/invoices/{invoiceRefId}/mark-paid`
- `POST /admin/billing/invoices/{invoiceRefId}/mark-unpaid`

Use for offline payments or reconciliation corrections. Audit logs record admin actions.

## Payment Processor Interface

Built-in and dynamic processors implement:

- Checkout session creation with amount, currency, and metadata
- Webhook route registration (Stripe uses fixed path)
- Customer create or update helpers
- **Auto-payment capability:** `supportsAutoPayment()`, `createSetupSession`, `chargeOffSession`

Stripe implementation: `StripePaymentProcessor` in the billing manager feature module.

See [Auto-Billing](./auto-billing.md) for off-session charging, retries, and manual-pay blocking.

## Security

- Never expose `STRIPE_SECRET_KEY` or `STRIPE_WEBHOOK_SECRET` to the frontend
- Webhook endpoint validates Stripe signatures before state changes
- Checkout sessions include tenant and invoice references for scoped updates
- Use HTTPS for production webhook URLs

## Related documentation

- **[Invoices](./invoices.md)** Invoice statuses and pay endpoints
- **[Multi-tenancy](./multi-tenancy.md)** Tenant-aware redirect URLs
- **[Dynamic Provider Plugins](./dynamic-provider-plugins.md)** `DYNAMIC_PAYMENT_PROCESSORS`
- **[Customer Profiles](./customer-profiles.md)** Stripe customer id storage
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Pay and webhook paths

## External resources

- **[Stripe Documentation](https://stripe.com/docs)** External Stripe reference

_Configure Stripe keys in the billing manager environment before enabling customer checkout._
