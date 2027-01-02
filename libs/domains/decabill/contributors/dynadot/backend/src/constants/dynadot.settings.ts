import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { DYNADOT_NAME } from './dynadot.constants';

export const DYNADOT_SETTINGS = defineSettings('dynadot', {
  sandbox: {
    env: 'DYNADOT_SANDBOX',
    type: 'boolean',
    default: false,
    category: 'providers_provisioning',
    group: DYNADOT_NAME,
    description: 'Sends requests to the sandbox of Dynadot. Accounts of customers always use the live system.',
  },
});
