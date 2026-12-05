import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { isMainModule } from '@angular/ssr/node';
import {
  CLOUDFLARE_TURNSTILE_CSP_SOURCES,
  createSsrExpressApp,
  GOOGLE_TAG_MANAGER_CSP_SOURCES,
  mergeCspThirdPartySources,
} from '@forepath/shared/frontend/util-express-server/ssr';

import bootstrap from './main.server';

const serverDistFolder = dirname(fileURLToPath(import.meta.url));
const { app, warmStaticCache } = createSsrExpressApp({
  apexDomains: ['agenstra.com'],
  bootstrap,
  serverDistFolder,
  otelApplicationId: 'agenstra-landingpage',
  // index.html embeds Google Tag Manager; the contact / report forms use Cloudflare Turnstile.
  cspThirdPartySources: mergeCspThirdPartySources(GOOGLE_TAG_MANAGER_CSP_SOURCES, CLOUDFLARE_TURNSTILE_CSP_SOURCES),
});

/**
 * Start the server if this module is the main entry point.
 * The server listens on the port defined by the `PORT` environment variable, or defaults to 4101.
 */
if (isMainModule(import.meta.url)) {
  const port = parseInt(process.env['PORT'] || '4101', 10);

  warmStaticCache()
    .then(() => {
      app.listen(port, '0.0.0.0', () => {
        console.log(`Node Express server listening on http://localhost:${port}`);
      });
    })
    .catch((error: unknown) => {
      console.error('Failed to warm static memory cache:', error);
      process.exit(1);
    });
}

export default app;
