import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { STRIPE_NAME } from './stripe.constants';

const PAGE = { category: 'providers_payment', group: STRIPE_NAME } as const;

/** The addresses that customers return to (`STRIPE_CHECKOUT_*_URL`) belong to Decabill, which builds them. */
export const STRIPE_SETTINGS = defineSettings('stripe', {
  secretKey: {
    ...PAGE,
    env: 'STRIPE_SECRET_KEY',
    type: 'secret',
    restartRequired: true,
    description: 'Secret key of the Stripe account.',
  },
  webhookSecret: {
    ...PAGE,
    env: 'STRIPE_WEBHOOK_SECRET',
    type: 'secret',
    restartRequired: true,
    description: 'Signing secret of the webhook endpoint.',
  },
  fraudProtectionEnabled: {
    ...PAGE,
    env: 'STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED',
    type: 'boolean',
    default: 'true',
    description: 'Lets Stripe ask for 3-D Secure when a payment looks risky.',
    parse: (raw): boolean => !['false', '0'].includes(raw?.toLowerCase() ?? ''),
  },
});
