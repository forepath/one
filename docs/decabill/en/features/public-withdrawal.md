<!-- nav: Public Withdrawal -->

# Public Statutory Withdrawal

Exercise statutory withdrawal (Widerruf) without logging in, for a subscription or an article order. Customers verify identity by email, acknowledge the withdrawal, and the billing manager runs the same pipeline as `POST /subscriptions/{id}/withdraw` (subscriptions) or `POST /article-orders/{id}/withdraw` (article orders, until fulfilment started).

## Overview

The public flow is available at **`/withdrawal`** in the billing console (no authentication required). It matches the subscription against the **billing profile** (not the login email), validates order/receipt dates, sends a 6-character confirmation code to the profile email, and executes withdrawal after OTP verification and legal acknowledgment.

Logged-in customers use the **Withdraw** action of the subscription or article order in the console. See [Subscriptions. Statutory Withdrawal](./subscriptions.md#statutory-withdrawal-widerruf) for eligibility rules and refund behavior.

## Flow

```mermaid
sequenceDiagram
    participant User
    participant FE as Billing Console /withdrawal
    participant API as Public Withdrawal API
    participant DB as billing_public_withdrawal_requests
    participant Mail as EmailService
    participant Sub as SubscriptionService

    User->>FE: Submit subscription + profile + dates
    FE->>API: POST /public/withdrawal/request
    API->>API: Match profile + orderedOn + receivedOn
    alt Active pending session
        API-->>FE: requestId, resumed=true, resumeStep
    else New or expired session
        API->>DB: Store GCM-encrypted code + expires_at
        API->>Mail: Send code to profile.email
        API-->>FE: requestId, resumed=false, resumeStep=code
    end
    User->>FE: Enter 6-char OTP
    FE->>API: POST /public/withdrawal/verify-code
    API->>DB: Set code_verified_at + hash of new confirmation token
    API-->>FE: confirmationToken
    User->>FE: Legal acknowledgment checkbox
    FE->>API: POST /public/withdrawal/confirm (requestId + confirmationToken)
    API->>Sub: executeWithdrawal(subscriptionId)
    API->>DB: Set confirmed_at
```

## Session resume

Re-submitting the **same** subscription number, customer name, email, optional company, ordered on, and received on (when applicable) resumes a non-expired pending request:

| Existing session                        | Behavior                                                                        |
| --------------------------------------- | ------------------------------------------------------------------------------- |
| None                                    | Create request, send email, advance to `code`                                   |
| Pending, not expired, code not verified | Resume to `code`, no new email                                                  |
| Pending, not expired, code verified     | Resume to `code`: the code is needed again (it issues a new confirmation token) |
| Expired or already confirmed            | Invalidate old row, create new request, send new email                          |

Default confirmation TTL: **`PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS`** (48 hours).

## Matching rules

### Billing profile

- Subscription number must exist (`SUB-######`)
- Customer name, email, and optional company must match the linked [Customer Profile](./customer-profiles.md) (normalized comparison)
- Match failures return a generic message: _"We could not find a subscription matching the details provided."_

### Article orders

The form has an explicit type selector: **Subscription** or **Goods** (`targetType: article_order`).

- Order number must exist (`ORD-YYYY-NNNNN`); customer name, email and optional company must match the customer profile of the order's owner
- **`orderedOn`** (required): the order's `createdAt` calendar date (UTC); `receivedOn` is not used (goods are not received before fulfilment)
- Match failures return a generic message: _"We could not find an order matching the details provided."_
- The withdrawal is possible until fulfilment started (see [Shop and orders](./shop-and-orders.md#statutory-withdrawal)); confirming a request of an order whose fulfilment started in the meantime answers _"Withdrawal is not possible for this order anymore: its fulfilment has started or it is closed."_

### Dates

- **`orderedOn`** (required): must match the subscription `createdAt` calendar date (UTC)
- **`receivedOn`** (optional): required only when at least one active item has been provisioned; must match the earliest active item `provisionedAt` calendar date (UTC)

## Public API

All endpoints are `@Public()` and rate-limited by the global throttler.

| Method | Path                             | Description                                             |
| ------ | -------------------------------- | ------------------------------------------------------- |
| GET    | `/public/withdrawal/addressee`   | Seller legal entity from `BILLING_ISSUER_*` for display |
| POST   | `/public/withdrawal/request`     | Match details, create or resume session                 |
| POST   | `/public/withdrawal/verify-code` | Validate OTP and set `code_verified_at`                 |
| POST   | `/public/withdrawal/confirm`     | Require acknowledgment; call `executeWithdrawal`        |

OpenAPI operation IDs: `getPublicWithdrawalAddressee`, `requestPublicWithdrawal`, `verifyPublicWithdrawalCode`, `confirmPublicWithdrawal`.

## Security

- Server-side validation only (class-validator DTOs)
- Confirmation codes stored with GCM encryption (`ENCRYPTION_KEY`); never returned in API responses or logs
- At most 5 wrong codes per request: the fifth invalidates the request (a new request sends a new code)
- A successful code check returns a random one-time `confirmationToken` (only its SHA-256 hash is stored, a new check rotates it); `confirm` requires it, so a request id alone (e.g. from resuming) can never confirm a withdrawal
- Resuming never skips the code step
- Dedicated rate limit on `/public/withdrawal/*`: 10 requests per minute and client (stricter than the app default)
- Email sent only to billing profile email
- Tenant scoping on all database lookups
- Generic messages for profile/date match failures; specific but safe messages for invalid/expired codes and withdrawal policy blocks

## Configuration

| Variable                                   | Description                                                                               | Default  |
| ------------------------------------------ | ----------------------------------------------------------------------------------------- | -------- |
| `PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS` | Hours until a pending request expires                                                     | `48`     |
| `BILLING_ISSUER_*`                         | Legal entity shown as withdrawal addressee and on invoices                                | -        |
| `ENCRYPTION_KEY`                           | Encrypts confirmation codes at rest                                                       | required |
| `SMTP_*` / `EMAIL_FROM`                    | Outbound confirmation email (queued; see [Email notifications](./email-notifications.md)) | -        |
| `EMAIL_COMPANY_*` / `BILLING_ISSUER_*`     | Optional brand header/footer on the confirmation email                                    | -        |

See [Environment Configuration](../deployment/environment-configuration.md).

## Frontend

- Route: `/withdrawal` with `loginGuard` (anonymous allowed; authenticated users redirected like login)
- NgRx slice: `publicWithdrawal` in `data-access-billing-console`
- UI mirrors identity auth layout (two-column, Bootstrap alerts, `IdentityOtpInputComponent`)
- Addressee card: _"Your withdrawal is addressed to"_ from `GET /public/withdrawal/addressee`

## Related documentation

- [Subscriptions (Statutory Withdrawal)](./subscriptions.md#statutory-withdrawal-widerruf) Authenticated withdrawal path and policy
- [Shop and orders (Statutory withdrawal)](./shop-and-orders.md#statutory-withdrawal) Article orders, cut-off and refunds
- [Customer Profiles](./customer-profiles.md) Profile data used on withdrawal notices
- [Authentication](./authentication.md) Public and authenticated access modes
