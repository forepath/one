import { CSRF_HEADER_NAME, SESSION_TRANSPORT_HEADER_NAME } from '@forepath/shared/shared/util-security';

import { ENTRY_VERSION_HEADER } from './constants/entry-version.constants';
import { isDevelopmentLikeEnvironment } from './environment';

/** Local dev server ports of the consoles, landing pages, docs and portal (see docs/port-allocation.md). */
export const DEFAULT_DEVELOPMENT_CORS_PORTS = [4100, 4101, 4102, 4103, 4200, 4201, 4202, 4300, 4301, 4400, 4401, 4500];

/**
 * Origins allowed when `CORS_ORIGIN` is unset in a development / test run. Production never falls back to this list:
 * an unset `CORS_ORIGIN` there disables CORS.
 */
export const DEFAULT_DEVELOPMENT_CORS_ORIGINS: readonly string[] = DEFAULT_DEVELOPMENT_CORS_PORTS.flatMap((port) => [
  `http://localhost:${port}`,
  `http://127.0.0.1:${port}`,
]);

/** Request headers of the cookie session transport that every API must accept in CORS preflights. */
export const SESSION_CORS_ALLOWED_HEADERS: readonly string[] = [CSRF_HEADER_NAME, SESSION_TRANSPORT_HEADER_NAME];

/**
 * `value` without trailing `/` characters. A loop instead of `/\/+$/`, which backtracks quadratically on untrusted input
 * with many slashes (Origin headers, request paths).
 */
export function stripTrailingSlashes(value: string): string {
  let end = value.length;

  while (end > 0 && value.charCodeAt(end - 1) === 0x2f) {
    end--;
  }

  return value.slice(0, end);
}

const LOOPBACK_ORIGIN_PATTERN = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

/** `true` for `http(s)://localhost`, `127.0.0.1` and `[::1]` origins on any port. */
export function isLoopbackOrigin(origin: string | undefined): boolean {
  return typeof origin === 'string' && LOOPBACK_ORIGIN_PATTERN.test(origin.trim());
}

export type CorsOriginCallback = (error: Error | null, allow?: boolean) => void;

export type CorsOriginMode = 'explicit' | 'wildcard' | 'development-default' | 'disabled';

export interface ResolvedCorsOrigins {
  mode: CorsOriginMode;
  /** Value for Nest's `enableCors({ origin })`. */
  origin: string | string[] | ((origin: string | undefined, callback: CorsOriginCallback) => void);
  /** `Access-Control-Allow-Credentials`; always `true` for an explicit origin list (refresh cookie transport). */
  credentials: boolean;
  /** Human-readable summary for the startup log. */
  description: string;
}

/**
 * Resolves the CORS origin configuration of an API:
 *
 * - `CORS_ORIGIN` set: exactly that list, with credentials (a literal `*` keeps the legacy wildcard, without
 *   credentials).
 * - unset in development / test: {@link DEFAULT_DEVELOPMENT_CORS_ORIGINS} plus any loopback origin (the desktop
 *   consoles pick a random local port), with credentials so the refresh cookie works locally.
 * - unset in production-like runs (including an unset `NODE_ENV`): CORS disabled.
 */
export function resolveCorsOrigins(env: NodeJS.ProcessEnv = process.env): ResolvedCorsOrigins {
  const configured = (env.CORS_ORIGIN ?? '')
    .split(',')
    .map((value) => stripTrailingSlashes(value.trim()))
    .filter((value) => value.length > 0);

  if (configured.includes('*')) {
    return {
      mode: 'wildcard',
      origin: '*',
      credentials: false,
      description: 'CORS enabled with origin: * (all origins, no credentials)',
    };
  }

  if (configured.length > 0) {
    return {
      mode: 'explicit',
      origin: configured,
      credentials: true,
      description: `CORS enabled with restricted origins: ${configured.join(', ')}`,
    };
  }

  if (isDevelopmentLikeEnvironment(env)) {
    const defaults = new Set(DEFAULT_DEVELOPMENT_CORS_ORIGINS);

    return {
      mode: 'development-default',
      origin: (origin, callback) => {
        callback(null, !origin || defaults.has(origin.toLowerCase()) || isLoopbackOrigin(origin));
      },
      credentials: true,
      description: 'CORS_ORIGIN not set - allowing local development origins (localhost / 127.0.0.1 on any port)',
    };
  }

  return {
    mode: 'disabled',
    origin: [],
    credentials: false,
    description: 'CORS_ORIGIN not set in a production-like environment - CORS is disabled. Set CORS_ORIGIN.',
  };
}

export interface ApiCorsOptionsInput {
  methods: string[];
  /** App-specific request headers; the session transport headers ({@link SESSION_CORS_ALLOWED_HEADERS}) are added. */
  allowedHeaders: string[];
  exposedHeaders: string[];
}

export interface ApiCorsOptions {
  origin: ResolvedCorsOrigins['origin'];
  credentials: boolean;
  methods: string[];
  allowedHeaders: string[];
  exposedHeaders: string[];
}

/**
 * Builds the `enableCors` options of an API from {@link resolveCorsOrigins} plus the app's methods and headers.
 * Returns the resolution as well, so the bootstrap can log which mode is active.
 */
export function buildApiCorsOptions(
  input: ApiCorsOptionsInput,
  env: NodeJS.ProcessEnv = process.env,
): { options: ApiCorsOptions; resolved: ResolvedCorsOrigins } {
  const resolved = resolveCorsOrigins(env);
  const allowedHeaders = [...new Set([...input.allowedHeaders, ...SESSION_CORS_ALLOWED_HEADERS, ENTRY_VERSION_HEADER])];

  return {
    resolved,
    options: {
      origin: resolved.origin,
      credentials: resolved.credentials,
      methods: [...input.methods],
      allowedHeaders,
      exposedHeaders: [...input.exposedHeaders],
    },
  };
}
