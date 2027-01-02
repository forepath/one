import { defineDecabillContributor, integratedStack } from '@forepath/decabill/backend/util-contributor-host';

import { AGENSTRA_MANAGER_NAME, AGENSTRA_MANAGER_STACK_KEY } from './constants/agenstra-manager.constants';
import { agenstraManagerStack } from './contributions/agenstra-manager.stack';

export default defineDecabillContributor({
  key: AGENSTRA_MANAGER_STACK_KEY,
  family: 'integrated',
  displayName: AGENSTRA_MANAGER_NAME,
  apiVersion: 1,
  contributes: [integratedStack(agenstraManagerStack)],
});
