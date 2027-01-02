import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { OPENSRS_NAME } from './opensrs.constants';

export const OPENSRS_SETTINGS = defineSettings('opensrs', {
  sandbox: {
    env: 'OPENSRS_SANDBOX',
    type: 'boolean',
    default: false,
    category: 'providers_provisioning',
    group: OPENSRS_NAME,
    description: 'Sends requests to the test system of OpenSRS. Accounts of customers always use the live system.',
  },
});
