// Delegating server entry — import from
// `@forepath/shared/frontend/util-express-server/delegating-server` (no Angular SSR).
export {
  createDelegatingServer,
  resolveLocalizedStaticFilePath,
  startDelegatingServerFromImportMetaUrl,
  type CreateDelegatingServerOptions,
  type DelegatingServerHandle,
  type LocaleExpressHandler,
} from './lib/create-delegating-server';
export { resolveLocalizedBrowserDistFolder, stripLocalePrefixFromPath } from './lib/localized-browser-dist';
export {
  discoverLocalesFromDirectory,
  matchAcceptLanguage,
  resolveLocaleFromRequest,
  type DiscoverLocalesOptions,
} from './lib/locales';
export {
  CLOUDFLARE_TURNSTILE_CSP_SOURCES,
  GOOGLE_TAG_MANAGER_CSP_SOURCES,
  mergeCspThirdPartySources,
  type CspThirdPartySources,
  WEB_ASSEMBLY_CSP_SOURCES,
} from './lib/security-headers';
