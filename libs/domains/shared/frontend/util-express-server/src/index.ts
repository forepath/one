// Docs SSR factory: `@forepath/shared/frontend/util-express-server/docs-server`
// SSR app factory: `@forepath/shared/frontend/util-express-server/ssr`
// Delegating i18n front: `@forepath/shared/frontend/util-express-server/delegating-server`
// Pages of installed packages: `@forepath/shared/frontend/util-express-server/console-parts`
// (separate entries so esbuild console bundles do not pull in `@angular/ssr/node`).
export {
  registerRuntimeConfigEndpoint,
  type RuntimeConfigRouteEnv,
  type RuntimeConfigRouteLogger,
} from './lib/runtime-config-route';
export {
  RUNTIME_CONFIG_ELEMENT_ID,
  escapeJsonForHtmlScript,
  injectRuntimeConfigIntoHtml,
  resolveRuntimeConfigJsonForHtml,
  buildHtmlCachedFileWithRuntimeConfig,
  transformCachedFileWithRuntimeConfig,
  sendIndexHtmlWithRuntimeConfig,
  sendHtmlStringWithRuntimeConfig,
  writeHtmlFileWithRuntimeConfigToNodeResponse,
  warmRuntimeConfigCache,
  type RuntimeConfigHtmlLogger,
} from './lib/runtime-config-html';
export {
  ANGULAR_CRITICAL_CSS_ONLOAD_HASH,
  CLOUDFLARE_TURNSTILE_CSP_SOURCES,
  createSecurityHeadersMiddleware,
  GOOGLE_TAG_MANAGER_CSP_SOURCES,
  isCspEnforced,
  mergeCspThirdPartySources,
  parseCspConnectSrcExtra,
  parseCspExtraOrigins,
  resolveCspFrameAncestorsSources,
  type CspThirdPartySources,
  type SecurityHeadersEnv,
  type SecurityHeadersOptions,
  WEB_ASSEMBLY_CSP_SOURCES,
} from './lib/security-headers';
export {
  applyCspNonceToHtml,
  CSP_HEADER_NAMES,
  generateCspNonce,
  getCspNonce,
  NG_CSP_NONCE_ROOT_ELEMENT,
  setCspNonce,
} from './lib/csp-nonce';
export {
  clearRuntimeConfigCspOrigins,
  collectCspOriginsFromConfig,
  getRuntimeConfigCspOrigins,
  setRuntimeConfigCspOrigins,
  toCspSafeOrigin,
  withWebSocketCounterparts,
} from './lib/csp-runtime-origins';
export { resolveRequestPathWithinRoot } from './lib/request-path';
export { createPlainTextErrorHandler, isValidHostHeader } from './lib/plain-error-handler';
export { buildSsrAllowedHosts } from './lib/ssr-allowed-hosts';
export {
  createFrontendOtelRequestHandler,
  FRONTEND_HTTP_DURATION_HISTOGRAM,
  FRONTEND_HTTP_REQUESTS_COUNTER,
  FRONTEND_METER_NAME,
  normalizeOtelHttpMethod,
  registerOtelMetrics,
  type FrontendOtelOptions,
  type FrontendOtelRequestHandler,
  type OtelMetricsRegistration,
} from './lib/otel-metrics';
export {
  FRONTEND_ROUTE_GROUPS,
  getMarkedOtelRouteGroup,
  markOtelRouteGroup,
  resolveOtelRouteGroup,
  type FrontendRouteGroup,
} from './lib/otel-route-group';
export { resolveLocalizedBrowserDistFolder, stripLocalePrefixFromPath } from './lib/localized-browser-dist';
export {
  discoverLocalesFromDirectory,
  matchAcceptLanguage,
  resolveLocaleFromRequest,
  type DiscoverLocalesOptions,
} from './lib/locales';
export {
  buildStaticCacheHeaders,
  buildStaticCacheHeadersFor304,
  clearStaticMemoryCache,
  computeStrongContentEtag,
  createCachedStaticFile,
  createMemoryStaticMiddleware,
  formatHttpDate,
  getCachedStaticFile,
  getContentTypeForStaticPath,
  getStaticCacheControlHeader,
  HTML_CONTENT_TYPE,
  isHtmlStaticPath,
  isFingerprintedAssetPath,
  isNotModified,
  isSourceMapPath,
  isStaticMemoryCacheEnabled,
  NONCED_HTML_CACHE_CONTROL,
  resolveNoncedHtmlBody,
  resolveStaticPathAgainstRoot,
  sendCachedStaticFile,
  warmStaticMemoryCache,
  writeCachedStaticFileToNodeResponse,
  type CachedStaticFile,
  type MemoryStaticMiddlewareOptions,
  type StaticCacheHeaderMap,
  type StaticCacheHeaderOptions,
  type StaticCacheRequestHeaders,
  type StaticMemoryCacheIndex,
  type StaticMemoryCacheStats,
} from './lib/static-memory-cache';
