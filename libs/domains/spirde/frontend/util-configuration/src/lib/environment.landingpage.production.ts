import { CLOUDFLARE_TURNSTILE_TEST_SITE_KEY } from '@forepath/shared/frontend/util-configuration';

import type { SpirdeLandingEnvironment } from './environment.interface';
import { createSpirdeShell } from './shell';

export const environment: SpirdeLandingEnvironment = {
  ...createSpirdeShell({
    production: true,
    socialPreviewImageUrl: 'https://spirde.com/assets/images/og-preview.png',
  }),
  landing: {
    tenantId: 'spirde',
    urls: {
      portal: 'http://host.docker.internal:4401',
      restApi: 'http://host.docker.internal:3200/api',
    },
  },
  communication: {
    urls: {
      restApi: 'http://host.docker.internal:3300/api',
    },
    turnstileSiteKey: CLOUDFLARE_TURNSTILE_TEST_SITE_KEY,
  },
};
