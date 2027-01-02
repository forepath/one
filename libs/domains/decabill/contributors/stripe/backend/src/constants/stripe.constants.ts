export const STRIPE_PROCESSOR_TYPE = 'stripe';
export const STRIPE_NAME = 'Stripe';

/**
 * Stripe API version every request is sent with. Pinned explicitly so the API generation only changes
 * with a deliberate SDK bump, not with the account default. The SDK types the option as its own pin, so
 * typecheck and spec fail when an SDK bump moves it; update this value then. Webhook payloads use the
 * version configured on the webhook endpoint in the Stripe Dashboard, so update that one alongside.
 */
export const STRIPE_API_VERSION = '2026-11-18.endive' as const;
