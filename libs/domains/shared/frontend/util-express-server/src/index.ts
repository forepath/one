// Docs SSR factory: `@forepath/shared/frontend/util-express-server/docs-server`
// SSR app factory: `@forepath/shared/frontend/util-express-server/ssr`
// Delegating i18n front: `@forepath/shared/frontend/util-express-server/delegating-server`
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
  createSecurityHeadersMiddleware,
  parseCspConnectSrcExtra,
  parseCspExtraOrigins,
  resolveCspFrameAncestorsSources,
  type SecurityHeadersEnv,
} from './lib/security-headers';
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
