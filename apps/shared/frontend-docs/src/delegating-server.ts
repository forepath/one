import {
  GOOGLE_TAG_MANAGER_CSP_SOURCES,
  startDelegatingServerFromImportMetaUrl,
} from '@forepath/shared/frontend/util-express-server/delegating-server';

startDelegatingServerFromImportMetaUrl(import.meta.url, {
  availableLocales: ['en', 'de'],
  defaultLocale: process.env['DEFAULT_LOCALE'] || 'en',
  otelApplicationId: 'frontend-docs',
  // index.html embeds Google Tag Manager.
  cspThirdPartySources: GOOGLE_TAG_MANAGER_CSP_SOURCES,
});

export default undefined;
