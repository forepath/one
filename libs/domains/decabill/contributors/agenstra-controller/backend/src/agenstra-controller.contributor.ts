import { defineDecabillContributor, integratedStack } from '@forepath/decabill/backend/util-contributor-host';

import { AGENSTRA_CONTROLLER_NAME, AGENSTRA_CONTROLLER_STACK_KEY } from './constants/agenstra-controller.constants';
import { agenstraControllerStack } from './contributions/agenstra-controller.stack';

export default defineDecabillContributor({
  key: AGENSTRA_CONTROLLER_STACK_KEY,
  family: 'integrated',
  displayName: AGENSTRA_CONTROLLER_NAME,
  apiVersion: 1,
  contributes: [integratedStack(agenstraControllerStack)],
});
