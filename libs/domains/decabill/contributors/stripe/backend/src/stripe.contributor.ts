import { defineDecabillContributor, paymentProcessor } from '@forepath/decabill/backend/util-contributor-host';

import { STRIPE_NAME, STRIPE_PROCESSOR_TYPE } from './constants/stripe.constants';
import { STRIPE_SETTINGS } from './constants/stripe.settings';
import { StripePayment } from './contributions/stripe.payment';

export default defineDecabillContributor({
  key: STRIPE_PROCESSOR_TYPE,
  family: 'provider',
  displayName: STRIPE_NAME,
  apiVersion: 1,
  settings: STRIPE_SETTINGS,
  // The class and not an object: it reads its keys when it is created, and overrides are not loaded before that
  contributes: [paymentProcessor(StripePayment)],
});
