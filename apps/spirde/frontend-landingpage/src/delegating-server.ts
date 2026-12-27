import {
  CLOUDFLARE_TURNSTILE_CSP_SOURCES,
  startDelegatingServerFromImportMetaUrl,
} from '@forepath/shared/frontend/util-express-server/delegating-server';

startDelegatingServerFromImportMetaUrl(import.meta.url, {
  defaultLocale: process.env['DEFAULT_LOCALE'] || 'en',
  otelApplicationId: 'spirde-landingpage',
  // Same third parties as the locale SSR apps (server.ts): Cloudflare Turnstile.
  cspThirdPartySources: CLOUDFLARE_TURNSTILE_CSP_SOURCES,
});

export default undefined;
