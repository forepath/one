import { defineDecabillContributor, integratedStack } from '@forepath/decabill/backend/util-contributor-host';

import { DECABILL_BILLING_NAME, DECABILL_BILLING_STACK_KEY } from './constants/decabill-billing.constants';
import { decabillBillingStack } from './contributions/decabill-billing.stack';

export default defineDecabillContributor({
  key: DECABILL_BILLING_STACK_KEY,
  family: 'integrated',
  displayName: DECABILL_BILLING_NAME,
  apiVersion: 1,
  contributes: [integratedStack(decabillBillingStack)],
});
