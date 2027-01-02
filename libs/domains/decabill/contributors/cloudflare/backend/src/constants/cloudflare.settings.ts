import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { CLOUDFLARE_NAME, CLOUDFLARE_PROVIDER_ID } from './cloudflare.constants';

const PAGE = { category: 'providers_dns', group: CLOUDFLARE_NAME, scope: 'tenant' } as const;

export const CLOUDFLARE_SETTINGS = defineSettings(CLOUDFLARE_PROVIDER_ID, {
  apiToken: {
    ...PAGE,
    env: 'CLOUDFLARE_API_TOKEN',
    type: 'secret',
    description: 'API token that may edit DNS, and for zones of customers create and read zones.',
  },
  accountId: {
    ...PAGE,
    env: 'CLOUDFLARE_ACCOUNT_ID',
    type: 'string',
    maxLength: 32,
    pattern: '^[0-9a-fA-F]{32}$',
    description: 'Account in which zones of customers are created.',
  },
});
