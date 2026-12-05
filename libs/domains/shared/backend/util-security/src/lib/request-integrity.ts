import { DEFAULT_DEVELOPMENT_CORS_ORIGINS, stripTrailingSlashes } from './cors';
import { isDevelopmentLikeEnvironment } from './environment';

/** Minimal request shape used by the integrity checks (Express `Request` and Socket.IO handshakes satisfy it). */
export interface IntegrityRequestLike {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
}

/** Comma-separated origin allowlist (`CORS_ORIGIN` format): trimmed, lowercased, empties dropped. */
export function parseOriginAllowlist(raw: string | undefined = process.env.CORS_ORIGIN): string[] {
  if (!raw?.trim()) {
    return [];
  }

  return raw
    .split(',')
    .map((value) => stripTrailingSlashes(value.trim().toLowerCase()))
    .filter((value) => value.length > 0);
}

/**
 * Origin allowlist the request-integrity checks use by default: `CORS_ORIGIN` when set, otherwise the local dev
 * origins ({@link DEFAULT_DEVELOPMENT_CORS_ORIGINS}) in development / test runs and nothing (deny) in
 * production-like runs.
 */
export function resolveEffectiveOriginAllowlist(env: NodeJS.ProcessEnv = process.env): string[] {
  const configured = parseOriginAllowlist(env.CORS_ORIGIN);

  if (configured.length > 0) {
    return configured;
  }

  return isDevelopmentLikeEnvironment(env) ? [...DEFAULT_DEVELOPMENT_CORS_ORIGINS] : [];
}

export function isUnsafeHttpMethod(method: string | undefined): boolean {
  const m = String(method || '').toUpperCase();

  return m !== 'GET' && m !== 'HEAD' && m !== 'OPTIONS';
}

function header(req: IntegrityRequestLike, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];

  return Array.isArray(value) ? value[0] : value;
}

export type BrowserRequestRejection =
  | 'origin-missing'
  | 'origin-not-allowed'
  | 'cross-site-fetch'
  | 'allowlist-not-configured';

export interface TrustedBrowserRequestOptions {
  /**
   * Allowed origins; defaults to {@link resolveEffectiveOriginAllowlist}. A literal `*` disables the origin match
   * (development only).
   */
  allowlist?: string[];
  /** Require an `Origin` (or same-origin `Sec-Fetch-Site`) header. Cookie-authenticated routes must set this. */
  requireOrigin?: boolean;
}

/**
 * Request-integrity check for browser requests that carry an ambient credential (cookies). It combines the two
 * server-side CSRF defences that do not need client cooperation:
 *
 * - **Fetch Metadata**: `Sec-Fetch-Site: cross-site` is rejected unless the `Origin` is explicitly allowlisted
 *   (the consoles are cross-site to the API in some deployments, e.g. the desktop apps on localhost).
 * - **Origin allowlist**: the `Origin` header must be present (when `requireOrigin`) and listed in `CORS_ORIGIN`.
 *
 * Returns `null` when the request is acceptable, otherwise the rejection reason. Pair it with a CSRF token check
 * ({@link verifyCsrfToken}) on every state-changing cookie-authenticated route.
 */
export function checkTrustedBrowserRequest(
  req: IntegrityRequestLike,
  options: TrustedBrowserRequestOptions = {},
): BrowserRequestRejection | null {
  const allowlist = options.allowlist ?? resolveEffectiveOriginAllowlist();
  const rawOrigin = header(req, 'origin');
  const origin = rawOrigin === undefined ? undefined : stripTrailingSlashes(rawOrigin.trim().toLowerCase());
  const fetchSite = header(req, 'sec-fetch-site')?.trim().toLowerCase();

  if (!origin || origin === 'null') {
    if (options.requireOrigin) {
      return 'origin-missing';
    }

    return fetchSite === 'cross-site' ? 'cross-site-fetch' : null;
  }

  if (allowlist.includes('*')) {
    return null;
  }

  if (allowlist.length === 0) {
    return 'allowlist-not-configured';
  }

  if (!allowlist.includes(origin)) {
    return fetchSite === 'cross-site' ? 'cross-site-fetch' : 'origin-not-allowed';
  }

  return null;
}
