import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { RESELLERINTERFACE_NAME } from './resellerinterface.constants';

export const RESELLERINTERFACE_SETTINGS = defineSettings('resellerinterface', {
  sandbox: {
    env: 'RESELLERINTERFACE_SANDBOX',
    type: 'boolean',
    default: false,
    category: 'providers_provisioning',
    group: RESELLERINTERFACE_NAME,
    description:
      'Sends requests to the test system of ResellerInterface. Accounts of customers always use the live system.',
  },
});
