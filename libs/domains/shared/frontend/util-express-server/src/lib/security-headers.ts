import { generateCspNonce, getCspNonce, setCspNonce } from './csp-nonce';
import { getRuntimeConfigCspOrigins, toCspSafeOrigin, withWebSocketCounterparts } from './csp-runtime-origins';

export interface SecurityHeadersEnv {
  /** Enforcing CSP unless `false` (then `Content-Security-Policy-Report-Only`). Default: enforce. */
  CSP_ENFORCE?: string;
  /** `true` adds `'unsafe-eval'` to `script-src` (escape hatch for third-party tags that need eval). Default: off. */
  CSP_ALLOW_UNSAFE_EVAL?: string;
  CSP_DEFAULT_SRC_EXTRA?: string;
  CSP_BASE_URI_EXTRA?: string;
  CSP_CONNECT_SRC_EXTRA?: string;
  CSP_SCRIPT_SRC_EXTRA?: string;
  CSP_WORKER_SRC_EXTRA?: string;
  CSP_STYLE_SRC_EXTRA?: string;
  CSP_IMG_SRC_EXTRA?: string;
  CSP_FONT_SRC_EXTRA?: string;
  CSP_FRAME_SRC_EXTRA?: string;
  CSP_FRAME_ANCESTORS?: string;
  NODE_ENV?: string;
}

/**
 * Parses comma- or space-separated URLs into CSP-safe origins (http, https, ws, wss).
 * Used for optional CSP directive extensions.
 */
export function parseCspExtraOrigins(raw: string | undefined): string[] {
  if (!raw?.trim()) {
    return [];
  }

  const tokens = raw
    .split(/[\s,]+/g)
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
  const origins: string[] = [];

  for (const token of tokens) {
    // Ignores invalid entries, other schemes and anything that is not a plain origin after normalization.
    const origin = toCspSafeOrigin(token);

    if (origin) {
      origins.push(origin);
    }
  }

  return origins;
}

export function parseCspConnectSrcExtra(raw: string | undefined): string[] {
  return parseCspExtraOrigins(raw);
}

export function resolveCspFrameAncestorsSources(raw: string | undefined): string {
  const trimmed = raw?.trim() ?? '';

  if (!trimmed) {
    return "'none'";
  }

  if (/[;\n\r]/.test(trimmed)) {
    return "'none'";
  }

  return trimmed.replace(/\s+/g, ' ');
}

/**
 * Third-party sources a frontend actually uses (see the presets below). They are appended to the matching directive;
 * `scriptSrc` origins are also allowed in `connect-src` (a host trusted to run script can already send requests).
 */
export interface CspThirdPartySources {
  scriptSrc?: readonly string[];
  connectSrc?: readonly string[];
  imgSrc?: readonly string[];
  styleSrc?: readonly string[];
  fontSrc?: readonly string[];
  frameSrc?: readonly string[];
}

/** Cloudflare Turnstile widget (landing contact / report forms): script + challenge iframe. */
export const CLOUDFLARE_TURNSTILE_CSP_SOURCES: CspThirdPartySources = {
  scriptSrc: ['https://challenges.cloudflare.com'],
  frameSrc: ['https://challenges.cloudflare.com'],
};

/** Google Tag Manager of the landing / docs `index.html`: gtm.js, its pixel and the analytics host it loads. */
export const GOOGLE_TAG_MANAGER_CSP_SOURCES: CspThirdPartySources = {
  scriptSrc: ['https://www.googletagmanager.com', 'https://analytics.forepath.io'],
  connectSrc: ['https://www.googletagmanager.com', 'https://analytics.forepath.io'],
  imgSrc: ['https://www.googletagmanager.com'],
};

/**
 * Apps that compile WebAssembly (the forepath landing's in-browser project estimator, WebLLM in a worker).
 * Workers served by these servers inherit the policy, so the keyword covers them too.
 */
export const WEB_ASSEMBLY_CSP_SOURCES: CspThirdPartySources = {
  scriptSrc: ["'wasm-unsafe-eval'"],
};

export function mergeCspThirdPartySources(
  ...sources: readonly (CspThirdPartySources | undefined)[]
): CspThirdPartySources {
  const merged: Required<CspThirdPartySources> = {
    scriptSrc: [],
    connectSrc: [],
    imgSrc: [],
    styleSrc: [],
    fontSrc: [],
    frameSrc: [],
  };

  for (const source of sources) {
    if (!source) {
      continue;
    }

    for (const key of Object.keys(merged) as (keyof CspThirdPartySources)[]) {
      merged[key] = [...new Set([...merged[key], ...(source[key] ?? [])])];
    }
  }

  return merged;
}

export interface SecurityHeadersOptions {
  /** Third parties the app embeds (Turnstile, Google Tag Manager, …). */
  thirdPartySources?: CspThirdPartySources;
  /**
   * Origins for `connect-src`, resolved on every request. Default: origins of every URL in the last resolved
   * runtime CONFIG (API / WebSocket / OIDC issuer URLs).
   */
  getRuntimeConnectSrcOrigins?: () => readonly string[];
}

/**
 * CSP hash of Angular's critical-CSS loader `onload="this.media='all'"` (prerender / SSR output with inline critical
 * CSS); `'unsafe-hashes'` limits inline event handlers to exactly this one.
 */
export const ANGULAR_CRITICAL_CSS_ONLOAD_HASH = "'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='";

function uniqueSources(sources: readonly string[]): string {
  return [...new Set(sources)].join(' ');
}

/** CSP keywords a preset may add to `script-src` (everything else must be a plain origin). */
const ALLOWED_SCRIPT_SRC_KEYWORDS = new Set(["'wasm-unsafe-eval'"]);

function sanitizeThirdPartyOrigins(origins: readonly string[] | undefined): string[] {
  return (origins ?? []).map((origin) => toCspSafeOrigin(origin)).filter((origin): origin is string => !!origin);
}

function sanitizeThirdPartyScriptSources(sources: readonly string[] | undefined): string[] {
  const keywords = (sources ?? []).filter((source) => ALLOWED_SCRIPT_SRC_KEYWORDS.has(source));

  return [...keywords, ...sanitizeThirdPartyOrigins(sources)];
}

/** Development / test servers keep scheme-wide connect sources (dev APIs on arbitrary localhost ports). */
function isDevelopmentLikeEnv(env: SecurityHeadersEnv): boolean {
  const nodeEnv = env.NODE_ENV?.trim().toLowerCase();

  return nodeEnv === 'development' || nodeEnv === 'test';
}

/** Enforce by default; only an explicit `CSP_ENFORCE=false` (or 0 / off / no) falls back to report-only. */
export function isCspEnforced(env: SecurityHeadersEnv): boolean {
  const raw = env.CSP_ENFORCE?.trim().toLowerCase();

  return !(raw === 'false' || raw === '0' || raw === 'off' || raw === 'no');
}

interface StaticCspParts {
  defaultSrc: string;
  scriptSrcBase: string[];
  scriptSrcTail: string[];
  workerSrc: string;
  styleSrc: string;
  imgSrc: string;
  fontSrc: string;
  frameSrc: string;
  connectSrcStatic: string[];
  frameAncestors: string;
  baseUri: string;
}

function buildStaticCspParts(env: SecurityHeadersEnv, thirdParty: CspThirdPartySources): StaticCspParts {
  const scriptSrcExtra = parseCspExtraOrigins(env.CSP_SCRIPT_SRC_EXTRA);
  const thirdPartyScript = sanitizeThirdPartyScriptSources(thirdParty.scriptSrc);
  const thirdPartyScriptOrigins = sanitizeThirdPartyOrigins(thirdParty.scriptSrc);
  const allowUnsafeEval = env.CSP_ALLOW_UNSAFE_EVAL?.trim().toLowerCase() === 'true';
  const connectSrcStatic = withWebSocketCounterparts([
    ...sanitizeThirdPartyOrigins(thirdParty.connectSrc),
    ...thirdPartyScriptOrigins,
    ...scriptSrcExtra,
    ...parseCspExtraOrigins(env.CSP_CONNECT_SRC_EXTRA),
  ]);

  return {
    defaultSrc: uniqueSources(["'self'", ...parseCspExtraOrigins(env.CSP_DEFAULT_SRC_EXTRA)]),
    scriptSrcBase: ["'self'"],
    scriptSrcTail: [
      "'unsafe-hashes'",
      ANGULAR_CRITICAL_CSS_ONLOAD_HASH,
      ...(allowUnsafeEval ? ["'unsafe-eval'"] : []),
      ...thirdPartyScript,
      ...scriptSrcExtra,
    ],
    workerSrc: uniqueSources(["'self'", 'blob:', ...parseCspExtraOrigins(env.CSP_WORKER_SRC_EXTRA)]),
    // Angular component styles and Bootstrap rely on inline styles; a nonce here would disable 'unsafe-inline'.
    styleSrc: uniqueSources([
      "'self'",
      "'unsafe-inline'",
      ...sanitizeThirdPartyOrigins(thirdParty.styleSrc),
      ...parseCspExtraOrigins(env.CSP_STYLE_SRC_EXTRA),
    ]),
    imgSrc: uniqueSources([
      "'self'",
      'data:',
      'blob:',
      ...sanitizeThirdPartyOrigins(thirdParty.imgSrc),
      ...parseCspExtraOrigins(env.CSP_IMG_SRC_EXTRA),
    ]),
    fontSrc: uniqueSources([
      "'self'",
      'data:',
      ...sanitizeThirdPartyOrigins(thirdParty.fontSrc),
      ...parseCspExtraOrigins(env.CSP_FONT_SRC_EXTRA),
    ]),
    frameSrc: uniqueSources([
      "'self'",
      'blob:',
      ...sanitizeThirdPartyOrigins(thirdParty.frameSrc),
      ...parseCspExtraOrigins(env.CSP_FRAME_SRC_EXTRA),
    ]),
    connectSrcStatic: isDevelopmentLikeEnv(env)
      ? ['http:', 'https:', 'ws:', 'wss:', ...connectSrcStatic]
      : connectSrcStatic,
    frameAncestors: resolveCspFrameAncestorsSources(env.CSP_FRAME_ANCESTORS),
    baseUri: uniqueSources(["'self'", ...parseCspExtraOrigins(env.CSP_BASE_URI_EXTRA)]),
  };
}

function buildCspHeaderValue(parts: StaticCspParts, nonce: string, runtimeOrigins: readonly string[]): string {
  const scriptSrc = uniqueSources([...parts.scriptSrcBase, `'nonce-${nonce}'`, ...parts.scriptSrcTail]);
  const connectSrc = uniqueSources([
    "'self'",
    ...withWebSocketCounterparts(
      runtimeOrigins.map((origin) => toCspSafeOrigin(origin)).filter((origin): origin is string => !!origin),
    ),
    ...parts.connectSrcStatic,
  ]);

  return [
    `default-src ${parts.defaultSrc}`,
    `script-src ${scriptSrc}`,
    `worker-src ${parts.workerSrc}`,
    `style-src ${parts.styleSrc}`,
    `img-src ${parts.imgSrc}`,
    `font-src ${parts.fontSrc}`,
    `connect-src ${connectSrc}`,
    `frame-src ${parts.frameSrc}`,
    "object-src 'none'",
    `frame-ancestors ${parts.frameAncestors}`,
    `base-uri ${parts.baseUri}`,
  ].join('; ');
}

export type ExpressLikeResponse = {
  setHeader(name: string, value: string): void;
};

export type ExpressLikeNext = () => void;

export type ExpressLikeMiddleware = (req: unknown, res: ExpressLikeResponse, next: ExpressLikeNext) => void;

/**
 * Creates a security headers middleware shared across frontend servers (Express apps and the Node delegating front).
 * CSP is enforced by default (`CSP_ENFORCE=false` falls back to report-only). Every response gets a fresh nonce
 * (reused when an outer server already assigned one to the same response); HTML senders inject it via
 * {@link getCspNonce}. `script-src` allows no inline script except nonce-tagged ones.
 */
export function createSecurityHeadersMiddleware(
  env?: SecurityHeadersEnv,
  options: SecurityHeadersOptions = {},
): ExpressLikeMiddleware {
  const safeEnv = (env ?? (process.env as unknown as SecurityHeadersEnv)) as SecurityHeadersEnv;
  const cspHeader = isCspEnforced(safeEnv) ? 'Content-Security-Policy' : 'Content-Security-Policy-Report-Only';
  const staticParts = buildStaticCspParts(safeEnv, options.thirdPartySources ?? {});
  const getRuntimeOrigins = options.getRuntimeConnectSrcOrigins ?? getRuntimeConfigCspOrigins;
  const isProduction = safeEnv.NODE_ENV === 'production';
  const frameAncestorsSources = staticParts.frameAncestors;

  return (_req, res, next) => {
    const existingNonce = getCspNonce(res);
    const nonce = existingNonce ?? generateCspNonce();

    if (!existingNonce) {
      setCspNonce(res, nonce);
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');

    if (frameAncestorsSources === "'none'") {
      res.setHeader('X-Frame-Options', 'DENY');
    } else if (frameAncestorsSources === "'self'") {
      res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    }

    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    res.setHeader(cspHeader, buildCspHeaderValue(staticParts, nonce, getRuntimeOrigins()));

    if (isProduction) {
      res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
    }

    next();
  };
}
