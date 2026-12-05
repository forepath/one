/**
 * Fixed route groups for frontend HTTP server metrics. Never use raw paths as metric labels.
 *
 * - `static`: files served from the static memory cache or disk (incl. prerendered HTML)
 * - `runtime_config`: `GET /config`
 * - `ssr`: Angular CommonEngine render output
 * - `index`: SPA `index.html` fallback (consoles)
 * - `other`: redirects, 404s, errors and anything else
 */
export const FRONTEND_ROUTE_GROUPS = ['static', 'runtime_config', 'ssr', 'index', 'other'] as const;

export type FrontendRouteGroup = (typeof FRONTEND_ROUTE_GROUPS)[number];

// Symbol.for so marks survive across bundle copies (delegating front + locale SSR bundles share requests).
const ROUTE_GROUP_KEY = Symbol.for('forepath.frontend.otel.routeGroup');

type MarkableResponse = object;

/** Tags the response with the handler that produced it (read by the OTEL request metrics). */
export function markOtelRouteGroup(res: MarkableResponse, group: FrontendRouteGroup): void {
  (res as Record<symbol, FrontendRouteGroup | undefined>)[ROUTE_GROUP_KEY] = group;
}

export function getMarkedOtelRouteGroup(res: MarkableResponse): FrontendRouteGroup | undefined {
  return (res as Record<symbol, FrontendRouteGroup | undefined>)[ROUTE_GROUP_KEY];
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/**
 * Route group for a finished response: the explicit mark wins; otherwise `/config` is `runtime_config`,
 * successful/not-modified responses are `static` (express.static / memory cache) and the rest is `other`.
 */
export function resolveOtelRouteGroup(res: MarkableResponse, pathname: string, statusCode: number): FrontendRouteGroup {
  const marked = getMarkedOtelRouteGroup(res);

  if (marked) {
    return marked;
  }

  if (pathname === '/config') {
    return 'runtime_config';
  }

  if (statusCode >= 200 && statusCode < 400 && !REDIRECT_STATUSES.has(statusCode)) {
    return 'static';
  }

  return 'other';
}
