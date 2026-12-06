import { isExternalLink, originOf } from './ipc-sender';

/**
 * Where the console window may navigate (see the "Navigation" section of the desktop app docs).
 *
 * `allow`: the window follows the navigation. `external`: the window stays and the URL opens in the system browser.
 * `block`: nothing happens (non-web schemes such as `file:` or `javascript:`).
 */
export type NavigationDecision = 'allow' | 'external' | 'block';

/** Top-level sections of the runtime config that hold links for people, not servers of the console. */
const NON_BACKEND_SECTIONS = new Set(['application', 'cookieConsent', 'socialPreview']);
const MAX_URL_DEPTH = 3;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Origin of an http(s) / ws(s) URL, or undefined for anything else. */
function serverOrigin(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;

  try {
    const url = new URL(value.trim());

    return ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol) ? url.origin : undefined;
  } catch {
    return undefined;
  }
}

function isHttpOrigin(origin: string): boolean {
  return origin.startsWith('https://') || origin.startsWith('http://');
}

function collectUrls(value: unknown, depth: number, into: Set<string>): void {
  const origin = serverOrigin(value);

  if (origin) {
    into.add(origin);

    return;
  }

  if (!isRecord(value) || depth >= MAX_URL_DEPTH) return;

  for (const nested of Object.values(value)) collectUrls(nested, depth + 1, into);
}

/**
 * Server origins named by the console's runtime config (`CONFIG`): every URL under a section's `urls` (REST APIs,
 * websockets, the console's public frontend URL) and the OIDC issuer / post-logout target of
 * `authentication.config`. Cookie-consent and social-preview links are left out (they are pages for people).
 */
export function runtimeConfigOrigins(config: unknown): string[] {
  const origins = new Set<string>();

  if (!isRecord(config)) return [];

  for (const [section, value] of Object.entries(config)) {
    if (NON_BACKEND_SECTIONS.has(section) || !isRecord(value)) continue;

    if (isRecord(value['urls'])) collectUrls(value['urls'], 0, origins);
  }

  const authentication = isRecord(config['authentication']) ? config['authentication'] : undefined;
  const authConfig = authentication && isRecord(authentication['config']) ? authentication['config'] : undefined;

  for (const key of ['issuer', 'postLogoutRedirectUri']) {
    const origin = serverOrigin(authConfig?.[key]);

    if (origin && isHttpOrigin(origin)) origins.add(origin);
  }

  return [...origins];
}

/**
 * http(s) origins from a list in `config.json` (array of strings) or an environment variable (comma- or
 * space-separated). Paths, queries and invalid entries are dropped.
 */
export function parseOriginList(value: unknown): string[] {
  const entries = Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : typeof value === 'string'
      ? value.split(/[\s,]+/g)
      : [];
  const origins = new Set<string>();

  for (const entry of entries) {
    const origin = serverOrigin(entry);

    if (origin && isHttpOrigin(origin)) origins.add(origin);
  }

  return [...origins];
}

/**
 * Origins for the console server's `CSP_CONNECT_SRC_EXTRA`: the configured servers, each http(s) origin also as its
 * websocket origin. The packaged server runs with `NODE_ENV=production`, whose CSP allows only `https:` / `wss:`
 * besides `'self'`; this keeps self-hosted backends on plain http (which the settings allow) reachable.
 */
export function connectSrcOrigins(origins: readonly string[]): string[] {
  const result = new Set<string>();

  for (const origin of origins) {
    result.add(origin);
    if (origin.startsWith('http://')) result.add(`ws://${origin.slice('http://'.length)}`);
    else if (origin.startsWith('https://')) result.add(`wss://${origin.slice('https://'.length)}`);
  }

  return [...result];
}

/**
 * Navigation guard of one console view.
 *
 * - Renderer-initiated navigations (`will-navigate`): the app origin, the trusted origins (runtime config servers,
 *   the product's built-in origins, the `navigationAllowlist` of `config.json`, `DESKTOP_NAVIGATION_ALLOWLIST`) and the
 *   origins of a running sign-in / checkout flow stay in the window; any other web URL opens in the system browser.
 * - Server redirects (`will-redirect`): the same origins are followed. A redirect issued by a trusted (non-app) origin
 *   or by a page of a running flow may also go to another https origin (an identity provider behind the API's SAML
 *   endpoint, a bank behind a checkout); that origin then belongs to the flow until the window is back on the app
 *   origin. Redirects of the app origin itself never leave the allowlist.
 * - Pages outside the app origin never get the desktop bridge (the main process checks the sender origin).
 */
export class ConsoleNavigationGuard {
  private readonly trusted: ReadonlySet<string>;
  private readonly flowOrigins = new Set<string>();
  private inFlightUrl: string | undefined;

  constructor(
    private readonly appOrigin: string,
    trustedOrigins: Iterable<string>,
  ) {
    this.trusted = new Set([...trustedOrigins].filter(isHttpOrigin));
  }

  /** `will-navigate` of the main frame. */
  navigate(url: string): NavigationDecision {
    if (this.permitted(url)) return 'allow';

    return isExternalLink(url) ? 'external' : 'block';
  }

  /** `will-redirect` of the main frame; `from` defaults to the URL of the navigation in flight. */
  redirect(url: string, from: string | undefined = this.inFlightUrl): NavigationDecision {
    const target = originOf(url);

    if (!target || !isHttpOrigin(target)) return 'block';

    if (this.permitted(url)) {
      this.inFlightUrl = url;

      return 'allow';
    }

    const source = originOf(from);
    const sourceTrusted =
      !!source && source !== this.appOrigin && (this.trusted.has(source) || this.flowOrigins.has(source));

    if (sourceTrusted && target.startsWith('https://')) {
      this.flowOrigins.add(target);
      this.inFlightUrl = url;

      return 'allow';
    }

    return 'external';
  }

  /** `did-start-navigation` of the main frame (not same-document). */
  started(url: string): void {
    this.inFlightUrl = url;
  }

  /** `did-navigate` of the main frame: back on the app origin ends a sign-in / checkout flow. */
  committed(url: string): void {
    this.inFlightUrl = undefined;
    if (originOf(url) === this.appOrigin) this.flowOrigins.clear();
  }

  private permitted(url: string): boolean {
    const origin = originOf(url);

    if (!origin || !isHttpOrigin(origin)) return false;

    return origin === this.appOrigin || this.trusted.has(origin) || this.flowOrigins.has(origin);
  }
}
