import {
  CSRF_HEADER_NAME,
  CSRF_INVALID_CODE,
  SESSION_REFRESH_INVALID_CODE,
  SESSION_TRANSPORT_BODY,
  SESSION_TRANSPORT_HEADER_NAME,
} from '@forepath/shared/shared/util-security';
import { Observable, Subject } from 'rxjs';

import type { IdentityAuthEnvironment } from './auth-environment';
import { usesAppSessionJwt } from './auth-environment';
import { LEGACY_PENDING_LOGIN_PASSWORD_STORAGE_KEY, USERS_JWT_STORAGE_KEY } from './auth-storage';
import { parseJwtPayload } from './jwt-payload.utils';

/**
 * localStorage key of the CSRF token of the console session (cookie transport).
 *
 * The CSRF token is deliberately kept in localStorage: it is not a credential on its own (it only works together
 * with the `HttpOnly` refresh cookie, which scripts can never read, and it is bound to that session), and every new
 * tab or reload needs it to refresh the session from the cookie. The access token and the refresh token never
 * touch web storage.
 */
export const SESSION_CSRF_STORAGE_KEY = 'fp-session-csrf';

/**
 * sessionStorage key of the refresh token when the API is cross-site from the console ({@link isCrossSiteApi}).
 * Browsers never send the API's refresh cookie cross-site, so those deployments use the body transport and keep the
 * refresh token per tab in sessionStorage (it survives reloads of that tab). This is weaker than the `HttpOnly`
 * cookie (scripts of the page can read it); same-site deployments therefore keep the cookie.
 */
export const SESSION_REFRESH_TOKEN_STORAGE_KEY = 'fp-session-refresh';

/** BroadcastChannel shared by the console tabs of one origin (new access tokens and logouts). */
export const SESSION_BROADCAST_CHANNEL_NAME = 'fp-session';

/** Web Lock that serializes session refreshes across the tabs of one origin. */
export const SESSION_REFRESH_LOCK_NAME = 'fp-session-refresh';

/** Access tokens are refreshed when fewer than this many milliseconds are left. */
export const ACCESS_TOKEN_REFRESH_MARGIN_MS = 30_000;

/** Fallback access-token lifetime when the response carries neither `expires_in` nor a JWT `exp` (seconds). */
const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 900;

/**
 * Session API of the desktop consoles, exposed by the Electron preload (`contextBridge`) as
 * `globalThis.forepathDesktopSession`. Desktop consoles cannot keep the API's cross-site refresh cookie, so they ask
 * for the refresh token in the response body (`X-Session-Transport: body`) and keep it in OS-protected storage.
 */
export interface DesktopSessionBridge {
  getRefreshToken(): Promise<string | null>;
  setRefreshToken(token: string | null): Promise<void>;
}

/** Session part of the login / SAML exchange / refresh / change-password / TOTP responses. */
export interface AppSessionTokenResponse {
  access_token?: string;
  /** Access-token lifetime in seconds (900). */
  expires_in?: number;
  /** CSRF token for cookie-authenticated requests (refresh, logout). */
  csrf_token?: string;
  /** Only with the body transport (desktop consoles). */
  refresh_token?: string;
}

/** Where the console's app session is refreshed. */
export interface AppSessionConfig {
  apiUrl: string;
  /** Multi-tenant APIs: sent as `X-Tenant` on refresh requests (the tenant interceptor does not see `fetch`). */
  tenantId?: string;
}

/** HttpClient options for requests that create, rotate or end the session (login, logout, SAML exchange, …). */
export interface AppSessionRequestOptions {
  withCredentials: boolean;
  headers: Record<string, string>;
}

type SessionState = 'unknown' | 'active' | 'none';

type SessionBroadcast =
  | { type: 'session'; accessToken: string; expiresAt: number }
  | { type: 'logout' }
  // Cross-site fallback: a duplicated tab starts with the same sessionStorage refresh token; tabs holding `previous`
  // switch to `next`, otherwise their next refresh would present a rotated-away token (reuse → session revoked).
  | { type: 'refresh-rotated'; previous: string; next: string };

interface WebLocks {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

function isBrowser(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function localStorageOrNull(): Storage | null {
  try {
    return isBrowser() && typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function sessionStorageOrNull(): Storage | null {
  try {
    return isBrowser() && typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

function webLocks(): WebLocks | null {
  if (!isBrowser() || typeof navigator === 'undefined') {
    return null;
  }

  const locks = (navigator as Navigator & { locks?: WebLocks }).locks;

  return locks && typeof locks.request === 'function' ? locks : null;
}

/** The desktop session bridge when the console runs in a desktop app, otherwise null. */
export function getDesktopSessionBridge(): DesktopSessionBridge | null {
  const candidate = (globalThis as { forepathDesktopSession?: unknown }).forepathDesktopSession as
    | Partial<DesktopSessionBridge>
    | null
    | undefined;

  if (
    candidate &&
    typeof candidate === 'object' &&
    typeof candidate.getRefreshToken === 'function' &&
    typeof candidate.setRefreshToken === 'function'
  ) {
    return candidate as DesktopSessionBridge;
  }

  return null;
}

/** Second-level labels under two-letter country TLDs that act as public suffixes (co.uk, com.au, …). */
const COUNTRY_SECOND_LEVEL_SUFFIXES = new Set([
  'ac',
  'co',
  'com',
  'edu',
  'gov',
  'ltd',
  'ne',
  'net',
  'or',
  'org',
  'plc',
]);

/**
 * Registrable domain (eTLD+1) of a hostname, approximated without the full public suffix list: the last two labels,
 * or three under common country second levels (`example.co.uk`). Single-label hosts and IP addresses are their own
 * site.
 */
function registrableDomain(hostname: string): string {
  const host = hostname.toLowerCase().replace(/\.$/, '');

  if (!host.includes('.') || host.includes(':') || host.startsWith('[') || /^[\d.]+$/.test(host)) {
    return host;
  }

  const labels = host.split('.');
  const tld = labels[labels.length - 1];
  const second = labels[labels.length - 2];

  if (labels.length >= 3 && tld.length === 2 && COUNTRY_SECOND_LEVEL_SUFFIXES.has(second)) {
    return labels.slice(-3).join('.');
  }

  return labels.slice(-2).join('.');
}

/**
 * True when the API is cross-site from the page (schemeful same-site: scheme and registrable domain must match).
 * Cross-site APIs never receive the `SameSite` refresh cookie from the console, so the session falls back to the
 * body transport ({@link SESSION_REFRESH_TOKEN_STORAGE_KEY}). Relative API URLs are same-site.
 */
export function isCrossSiteApi(apiUrl: string, pageOrigin: string): boolean {
  try {
    const page = new URL(pageOrigin);
    const api = new URL(apiUrl, page);

    if (api.protocol !== page.protocol) {
      return true;
    }

    return registrableDomain(api.hostname) !== registrableDomain(page.hostname);
  } catch {
    return false;
  }
}

/** Refresh-token store of the cross-site fallback (same interface as the desktop bridge). */
const sessionStorageRefreshStore: DesktopSessionBridge = {
  async getRefreshToken() {
    return sessionStorageOrNull()?.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY) ?? null;
  },
  async setRefreshToken(token: string | null) {
    const storage = sessionStorageOrNull();

    if (!storage) {
      return;
    }

    if (token) {
      storage.setItem(SESSION_REFRESH_TOKEN_STORAGE_KEY, token);
    } else {
      storage.removeItem(SESSION_REFRESH_TOKEN_STORAGE_KEY);
    }
  },
};

function readErrorCode(body: unknown): string | null {
  if (!body || typeof body !== 'object') {
    return null;
  }

  const code = (body as { code?: unknown }).code;

  return typeof code === 'string' ? code : null;
}

function computeExpiresAt(response: AppSessionTokenResponse, accessToken: string, now: number): number {
  if (typeof response.expires_in === 'number' && Number.isFinite(response.expires_in) && response.expires_in > 0) {
    return now + response.expires_in * 1000;
  }

  const exp = parseJwtPayload(accessToken)?.['exp'];

  if (typeof exp === 'number' && Number.isFinite(exp)) {
    return exp * 1000;
  }

  return now + DEFAULT_ACCESS_TOKEN_TTL_SECONDS * 1000;
}

/**
 * Console session of the `users` and `saml` modes.
 *
 * - The short-lived access JWT lives in memory only (never in web storage); requests and socket handshakes read it
 *   through {@link getAccessToken}, which refreshes it shortly before it expires.
 * - The refresh token is an `HttpOnly` cookie on the API host (browsers) or a body token kept by the desktop app
 *   ({@link DesktopSessionBridge}); refreshes are single-flight per tab and serialized across tabs with the Web Lock
 *   {@link SESSION_REFRESH_LOCK_NAME}. New access tokens and logouts are shared over the BroadcastChannel
 *   {@link SESSION_BROADCAST_CHANNEL_NAME}, so tabs do not all refresh at once.
 * - On a fresh page load the session is unknown: one refresh is attempted (only when a CSRF token or a desktop
 *   refresh token hints at an existing session), never a refresh per request.
 *
 * SSR-safe: on the server there is never a session and nothing touches window, navigator or storage.
 */
export class AppSessionStore {
  private accessToken: string | null = null;
  private expiresAt = 0;
  private state: SessionState = 'unknown';
  private config: AppSessionConfig | null = null;
  private initialized = false;
  private channel: BroadcastChannel | null = null;
  private refreshInFlight: Promise<string | null> | null = null;
  private pendingBridgeWrite: Promise<void> = Promise.resolve();
  private readonly endedSubject = new Subject<void>();

  /**
   * Emits when a session this tab was using ended without this tab logging out: logged out in another tab, or the
   * refresh token was rejected (expired, revoked, reused).
   */
  readonly ended$: Observable<void> = this.endedSubject.asObservable();

  /** Sets where the session is refreshed (idempotent; later calls update the values). */
  configure(config: AppSessionConfig): void {
    this.config = { apiUrl: config.apiUrl, tenantId: config.tenantId };
    this.initialize();
  }

  /** Configures the store from the identity environment when the console uses an app session (users / saml). */
  configureFromEnvironment(environment: Pick<IdentityAuthEnvironment, 'apiUrl' | 'authentication' | 'tenantId'>): void {
    if (usesAppSessionJwt(environment.authentication.type)) {
      this.configure({ apiUrl: environment.apiUrl, tenantId: environment.tenantId });
    }
  }

  /** Current access token if it is still valid for more than {@link ACCESS_TOKEN_REFRESH_MARGIN_MS} (no refresh). */
  peekAccessToken(): string | null {
    return this.isFresh() ? this.accessToken : null;
  }

  /**
   * A valid access token: the in-memory one while it has more than {@link ACCESS_TOKEN_REFRESH_MARGIN_MS} left,
   * otherwise a refreshed one. Null when there is no session (no network request when none is known to exist).
   */
  async getAccessToken(): Promise<string | null> {
    if (!isBrowser()) {
      return this.peekAccessToken();
    }

    this.initialize();

    if (this.isFresh()) {
      return this.accessToken;
    }

    if (!this.mayRefresh()) {
      return null;
    }

    return this.refresh(this.accessToken);
  }

  /**
   * The API rejected `rejectedAccessToken` (401): returns a newer token when another refresh already replaced it,
   * otherwise refreshes once. Null when the session cannot be refreshed (the caller then ends the session).
   */
  async refreshAfterRejection(rejectedAccessToken: string | null): Promise<string | null> {
    if (!isBrowser() || !rejectedAccessToken || !this.config) {
      return null;
    }

    this.initialize();

    if (this.isFresh() && this.accessToken !== rejectedAccessToken) {
      return this.accessToken;
    }

    if (this.state === 'none') {
      return null;
    }

    return this.refresh(rejectedAccessToken);
  }

  /**
   * Adopts the session of a login / SAML exchange / refresh / change-password / TOTP response and shares the new
   * access token with the other tabs. Returns false when the response carries no access token.
   */
  establish(response: AppSessionTokenResponse | null | undefined): boolean {
    const accessToken = response?.access_token;

    if (!accessToken) {
      return false;
    }

    this.initialize();
    this.accessToken = accessToken;
    this.expiresAt = computeExpiresAt(response, accessToken, Date.now());
    this.state = 'active';

    if (response.csrf_token) {
      localStorageOrNull()?.setItem(SESSION_CSRF_STORAGE_KEY, response.csrf_token);
    }

    const bridge = this.bodyTransportStore();

    if (bridge && response.refresh_token) {
      if (bridge === sessionStorageRefreshStore) {
        const previous = sessionStorageOrNull()?.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY);

        if (previous && previous !== response.refresh_token) {
          this.broadcast({ type: 'refresh-rotated', previous, next: response.refresh_token });
        }
      }

      this.writeBridgeToken(bridge, response.refresh_token);
    }

    this.broadcast({ type: 'session', accessToken, expiresAt: this.expiresAt });

    return true;
  }

  /**
   * Ends the session in this browser: drops the access token, the CSRF token and the desktop refresh token, and tells
   * the other tabs. Call after `/auth/logout` (or when the API rejected the session).
   */
  end(): void {
    this.clearMemory();
    localStorageOrNull()?.removeItem(SESSION_CSRF_STORAGE_KEY);
    sessionStorageOrNull()?.removeItem(SESSION_REFRESH_TOKEN_STORAGE_KEY);

    const bridge = getDesktopSessionBridge();

    if (bridge) {
      this.writeBridgeToken(bridge, null);
    }

    this.broadcast({ type: 'logout' });
  }

  /**
   * HttpClient options for requests that create, rotate or end the session: browsers send them with credentials so
   * the API can set / clear the refresh cookie (plus the CSRF token where one is known); desktop consoles ask for the
   * body transport instead.
   */
  sessionRequestOptions(options: { includeCsrf?: boolean } = {}): AppSessionRequestOptions {
    if (this.bodyTransportStore()) {
      return { withCredentials: false, headers: { [SESSION_TRANSPORT_HEADER_NAME]: SESSION_TRANSPORT_BODY } };
    }

    const csrf = options.includeCsrf ? localStorageOrNull()?.getItem(SESSION_CSRF_STORAGE_KEY) : null;

    return { withCredentials: true, headers: csrf ? { [CSRF_HEADER_NAME]: csrf } : {} };
  }

  /** Forgets all state (tests only). */
  resetForTests(): void {
    this.channel?.close();
    this.channel = null;
    this.accessToken = null;
    this.expiresAt = 0;
    this.state = 'unknown';
    this.config = null;
    this.initialized = false;
    this.refreshInFlight = null;
    this.pendingBridgeWrite = Promise.resolve();
  }

  private isFresh(): boolean {
    return !!this.accessToken && this.expiresAt - Date.now() > ACCESS_TOKEN_REFRESH_MARGIN_MS;
  }

  private mayRefresh(): boolean {
    if (!this.config) {
      return false;
    }

    if (this.state === 'active') {
      return true;
    }

    if (this.state === 'unknown') {
      // Bootstrap: one attempt, and only when something hints at an existing session.
      if (this.hasBodyTransportToken() || localStorageOrNull()?.getItem(SESSION_CSRF_STORAGE_KEY)) {
        return true;
      }

      this.state = 'none';
    }

    return false;
  }

  /**
   * Refresh-token store of the body transport: the desktop bridge, or sessionStorage when the API is cross-site from
   * the page; null means the `HttpOnly` cookie transport.
   */
  private bodyTransportStore(): DesktopSessionBridge | null {
    const bridge = getDesktopSessionBridge();

    if (bridge) {
      return bridge;
    }

    return this.usesCrossSiteFallback() ? sessionStorageRefreshStore : null;
  }

  private usesCrossSiteFallback(): boolean {
    if (!this.config || !isBrowser() || typeof location === 'undefined') {
      return false;
    }

    return isCrossSiteApi(this.config.apiUrl, location.origin);
  }

  /** Bootstrap hint: a desktop app, or a cross-site refresh token kept in this tab. */
  private hasBodyTransportToken(): boolean {
    if (getDesktopSessionBridge()) {
      return true;
    }

    return this.usesCrossSiteFallback() && !!sessionStorageOrNull()?.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY);
  }

  private clearMemory(): void {
    this.accessToken = null;
    this.expiresAt = 0;
    this.state = 'none';
  }

  private initialize(): void {
    if (this.initialized || !isBrowser()) {
      return;
    }

    this.initialized = true;

    // One-time cleanup of credentials earlier versions kept in web storage.
    localStorageOrNull()?.removeItem(USERS_JWT_STORAGE_KEY);
    sessionStorageOrNull()?.removeItem(LEGACY_PENDING_LOGIN_PASSWORD_STORAGE_KEY);

    if (typeof BroadcastChannel === 'function') {
      try {
        this.channel = new BroadcastChannel(SESSION_BROADCAST_CHANNEL_NAME);
        this.channel.onmessage = (event: MessageEvent<SessionBroadcast>) => this.onBroadcast(event.data);
        // Node test runtimes: never keep the process alive for the channel (no-op in browsers).
        (this.channel as BroadcastChannel & { unref?: () => void }).unref?.();
      } catch {
        this.channel = null;
      }
    }
  }

  private onBroadcast(message: SessionBroadcast | null | undefined): void {
    if (!message || typeof message !== 'object') {
      return;
    }

    if (message.type === 'session' && typeof message.accessToken === 'string' && message.accessToken) {
      this.accessToken = message.accessToken;
      this.expiresAt = typeof message.expiresAt === 'number' ? message.expiresAt : 0;
      this.state = 'active';

      return;
    }

    if (
      message.type === 'refresh-rotated' &&
      typeof message.previous === 'string' &&
      typeof message.next === 'string' &&
      message.next
    ) {
      const storage = sessionStorageOrNull();

      if (storage?.getItem(SESSION_REFRESH_TOKEN_STORAGE_KEY) === message.previous) {
        storage.setItem(SESSION_REFRESH_TOKEN_STORAGE_KEY, message.next);
      }

      return;
    }

    if (message.type === 'logout') {
      const hadSession = this.state === 'active';

      this.clearMemory();

      if (hadSession) {
        this.endedSubject.next();
      }
    }
  }

  private broadcast(message: SessionBroadcast): void {
    try {
      this.channel?.postMessage(message);
    } catch {
      /* channel closed: other tabs refresh on their own */
    }
  }

  private writeBridgeToken(bridge: DesktopSessionBridge, token: string | null): void {
    this.pendingBridgeWrite = this.pendingBridgeWrite.then(() => bridge.setRefreshToken(token)).catch(() => undefined);
  }

  /** Single-flight per tab: concurrent callers share one refresh. */
  private refresh(staleAccessToken: string | null): Promise<string | null> {
    if (!this.refreshInFlight) {
      this.refreshInFlight = this.refreshWithLock(staleAccessToken).finally(() => {
        this.refreshInFlight = null;
      });
    }

    return this.refreshInFlight;
  }

  private refreshWithLock(staleAccessToken: string | null): Promise<string | null> {
    const locks = webLocks();

    if (!locks) {
      return this.refreshUnderLock(staleAccessToken);
    }

    return locks.request(SESSION_REFRESH_LOCK_NAME, () => this.refreshUnderLock(staleAccessToken));
  }

  private async refreshUnderLock(staleAccessToken: string | null): Promise<string | null> {
    // Another tab may have refreshed while this one waited for the lock and shared its token.
    if (this.isFresh() && this.accessToken !== staleAccessToken) {
      return this.accessToken;
    }

    try {
      return await this.requestRefresh();
    } catch {
      this.onTransientFailure();

      return null;
    }
  }

  private async requestRefresh(): Promise<string | null> {
    const config = this.config;

    if (!config || typeof fetch !== 'function') {
      return null;
    }

    const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };

    if (config.tenantId?.trim()) {
      headers['X-Tenant'] = config.tenantId.trim();
    }

    const bridge = this.bodyTransportStore();
    let body: string;

    if (bridge) {
      await this.pendingBridgeWrite;

      const refreshToken = await bridge.getRefreshToken().catch(() => null);

      if (!refreshToken) {
        this.sessionInvalid();

        return null;
      }

      headers[SESSION_TRANSPORT_HEADER_NAME] = SESSION_TRANSPORT_BODY;
      body = JSON.stringify({ refresh_token: refreshToken });
    } else {
      const csrf = localStorageOrNull()?.getItem(SESSION_CSRF_STORAGE_KEY);

      if (!csrf) {
        this.sessionInvalid();

        return null;
      }

      headers[CSRF_HEADER_NAME] = csrf;
      body = '{}';
    }

    const response = await fetch(`${config.apiUrl.replace(/\/+$/, '')}/auth/refresh`, {
      method: 'POST',
      headers,
      body,
      credentials: bridge ? 'omit' : 'include',
    });
    const payload: unknown = await response.json().catch(() => null);

    if (response.ok) {
      if (this.establish(payload as AppSessionTokenResponse)) {
        return this.accessToken;
      }

      this.onTransientFailure();

      return null;
    }

    const code = readErrorCode(payload);

    // Session gone (expired, revoked, reused refresh token) or a CSRF token this session no longer accepts: both
    // need a new sign-in.
    if (response.status === 401 || code === SESSION_REFRESH_INVALID_CODE || code === CSRF_INVALID_CODE) {
      this.sessionInvalid();

      return null;
    }

    this.onTransientFailure();

    return null;
  }

  private sessionInvalid(): void {
    const hadSession = this.state === 'active';

    this.end();

    if (hadSession) {
      this.endedSubject.next();
    }
  }

  /** Network / server errors: keep an active session for the next attempt; a bootstrap attempt is not repeated. */
  private onTransientFailure(): void {
    if (this.state === 'unknown') {
      this.state = 'none';
    }
  }
}

/** The console's app session (one per page). */
export const appSession = new AppSessionStore();
