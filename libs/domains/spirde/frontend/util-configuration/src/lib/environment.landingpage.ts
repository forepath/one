import { CLOUDFLARE_TURNSTILE_TEST_SITE_KEY } from '@forepath/shared/frontend/util-configuration';

import type { SpirdeLandingEnvironment } from './environment.interface';
import { createSpirdeShell } from './shell';

export const environment: SpirdeLandingEnvironment = {
  ...createSpirdeShell({
    production: false,
    socialPreviewImageUrl: 'http://localhost:4400/assets/images/og-preview.png',
  }),
  landing: {
    tenantId: 'spirde',
    urls: {
      portal: 'http://localhost:4401',
      restApi: 'http://localhost:3200/api',
    },
  },
  communication: {
    urls: {
      restApi: 'http://localhost:3300/api',
    },
    turnstileSiteKey: CLOUDFLARE_TURNSTILE_TEST_SITE_KEY,
  },
};
