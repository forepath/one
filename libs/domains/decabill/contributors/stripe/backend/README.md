# @decabill/stripe

Payments with Stripe.

## Terms

| Term        | Meaning                                                            |
| ----------- | ------------------------------------------------------------------ |
| Checkout    | Page of Stripe on which a customer pays or stores a payment method |
| Off session | Payment with the stored payment method, without the customer       |

## Special rules

- The keys are read once at the start, so changes need a restart.
- Amounts are sent in the smallest unit that Stripe uses for the currency, which differs from ISO 4217 for some.
- The addresses that customers return to are settings of the host.
