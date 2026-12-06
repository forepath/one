import {
  CLOUDFLARE_TURNSTILE_CSP_SOURCES,
  GOOGLE_TAG_MANAGER_CSP_SOURCES,
  mergeCspThirdPartySources,
  WEB_ASSEMBLY_CSP_SOURCES,
  startDelegatingServerFromImportMetaUrl,
} from '@forepath/shared/frontend/util-express-server/delegating-server';

startDelegatingServerFromImportMetaUrl(import.meta.url, {
  availableLocales: ['en', 'de'],
  defaultLocale: process.env['DEFAULT_LOCALE'] || 'en',
  otelApplicationId: 'forepath-landingpage',
  // Same third parties as the locale SSR apps (server.ts): Google Tag Manager and Cloudflare Turnstile.
  // The project estimator compiles WebAssembly (local LLM worker).
  cspThirdPartySources: mergeCspThirdPartySources(
    GOOGLE_TAG_MANAGER_CSP_SOURCES,
    CLOUDFLARE_TURNSTILE_CSP_SOURCES,
    WEB_ASSEMBLY_CSP_SOURCES,
  ),
});

export default undefined;
