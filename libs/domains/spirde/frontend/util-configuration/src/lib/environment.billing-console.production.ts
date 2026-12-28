import type { SpirdeBillingConsoleEnvironment } from './environment.interface';
import { createSpirdeShell } from './shell';

export const environment: SpirdeBillingConsoleEnvironment = {
  ...createSpirdeShell({
    production: true,
    socialPreviewImageUrl: 'https://spirde.com/assets/images/og-preview.png',
  }),
  billing: {
    tenantId: 'spirde',
    urls: {
      restApi: 'http://host.docker.internal:3200/api',
      frontend: 'http://host.docker.internal:4401',
      websocket: 'http://host.docker.internal:3200/socket/billing',
    },
  },
};
