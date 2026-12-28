import type { SpirdeBillingConsoleEnvironment } from './environment.interface';
import { createSpirdeShell } from './shell';

export const environment: SpirdeBillingConsoleEnvironment = {
  ...createSpirdeShell({
    production: false,
    socialPreviewImageUrl: 'http://localhost:4401/assets/images/og-preview.png',
  }),
  billing: {
    tenantId: 'spirde',
    urls: {
      restApi: 'http://localhost:3200/api',
      frontend: 'http://localhost:4401',
      websocket: 'http://localhost:3200/socket/billing',
    },
  },
};
