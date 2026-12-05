import { startDelegatingServerFromImportMetaUrl } from '@forepath/shared/frontend/util-express-server/delegating-server';

startDelegatingServerFromImportMetaUrl(import.meta.url, {
  availableLocales: ['en', 'de'],
  defaultLocale: process.env['DEFAULT_LOCALE'] || 'en',
  otelApplicationId: 'frontend-docs',
});

export default undefined;
