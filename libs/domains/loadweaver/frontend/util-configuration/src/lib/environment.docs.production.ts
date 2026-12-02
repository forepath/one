import type { LoadweaverDocsEnvironment } from './environment.interface';
import { createLoadweaverShell } from './shell';

export const environment: LoadweaverDocsEnvironment = {
  ...createLoadweaverShell({
    production: true,
    socialPreviewImageUrl: 'https://loadweaver.com/assets/images/og-preview.png',
  }),
  docs: {
    contentRoot: 'loadweaver',
  },
};
