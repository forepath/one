import {
  CLOUDFLARE_TURNSTILE_CSP_SOURCES,
  GOOGLE_TAG_MANAGER_CSP_SOURCES,
  mergeCspThirdPartySources,
  startDelegatingServerFromImportMetaUrl,
} from '@forepath/shared/frontend/util-express-server/delegating-server';

startDelegatingServerFromImportMetaUrl(import.meta.url, {
  availableLocales: ['en', 'de'],
  defaultLocale: process.env['DEFAULT_LOCALE'] || 'en',
  otelApplicationId: 'decabill-landingpage',
  // Same third parties as the locale SSR apps (server.ts): Google Tag Manager and Cloudflare Turnstile.
  cspThirdPartySources: mergeCspThirdPartySources(GOOGLE_TAG_MANAGER_CSP_SOURCES, CLOUDFLARE_TURNSTILE_CSP_SOURCES),
});

export default undefined;
