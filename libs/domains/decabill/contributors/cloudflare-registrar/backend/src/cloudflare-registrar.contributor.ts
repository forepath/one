import { defineDecabillContributor, domainRegistrar } from '@forepath/decabill/backend/util-contributor-host';

import { CloudflareRegistrarClient } from './clients/cloudflare-registrar.client';
import {
  CLOUDFLARE_REGISTRAR_CREDENTIALS,
  CLOUDFLARE_REGISTRAR_NAME,
  CLOUDFLARE_REGISTRAR_PROVIDER_ID,
} from './constants/cloudflare-registrar.constants';

export default defineDecabillContributor({
  key: CLOUDFLARE_REGISTRAR_PROVIDER_ID,
  family: 'provider',
  displayName: CLOUDFLARE_REGISTRAR_NAME,
  apiVersion: 1,
  contributes: [
    domainRegistrar({
      api: new CloudflareRegistrarClient(),
      credentials: CLOUDFLARE_REGISTRAR_CREDENTIALS,
      currency: 'USD',
    }),
  ],
});
