import { defineDecabillContributor, dnsProvider } from '@forepath/decabill/backend/util-contributor-host';

import { CLOUDFLARE_NAME, CLOUDFLARE_PROVIDER_ID } from './constants/cloudflare.constants';
import { CLOUDFLARE_SETTINGS } from './constants/cloudflare.settings';
import { CloudflareDns } from './contributions/cloudflare.dns';

export default defineDecabillContributor({
  key: CLOUDFLARE_PROVIDER_ID,
  family: 'provider',
  displayName: CLOUDFLARE_NAME,
  apiVersion: 1,
  settings: CLOUDFLARE_SETTINGS,
  contributes: [dnsProvider(new CloudflareDns())],
});
