import {
  appendSetCookie,
  isProductionLikeEnvironment,
  parseCookieHeader,
  serializeCookie,
} from '@forepath/shared/backend/util-security';
import {
  CSRF_HEADER_NAME,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_NAME_INSECURE,
  SESSION_TRANSPORT_BODY,
  SESSION_TRANSPORT_HEADER_NAME,
} from '@forepath/shared/shared/util-security';

import { getSessionCookieSameSite } from './session-config.util';

/** Request shape used by the session transport (Express `Request` satisfies it). */
export interface SessionTransportRequest {
  headers: Record<string, string | string[] | undefined>;
  secure?: boolean;
  protocol?: string;
  hostname?: string;
}

/** Response shape used by the session transport (Express `Response` satisfies it). */
export interface SessionTransportResponse {
  getHeader(name: string): unknown;
  setHeader(name: string, value: string | string[]): unknown;
}

/** Tokens of a started or refreshed interactive session (see `UserSessionService`). */
export interface IssuedSessionTokens {
  accessToken: string;
  /** Access token lifetime in seconds. */
  expiresIn: number;
  csrfToken: string;
  sessionId: string;
  /** New refresh token; absent when a rotated-away token was presented within the grace window. */
  refreshToken?: string;
  /** Seconds until the session's absolute expiry (cookie `Max-Age`). */
  refreshExpiresIn?: number;
}

/** Session fields added to the body of login, SAML code exchange, refresh and re-issue responses. */
export interface SessionTokenResponseBody {
  access_token: string;
  expires_in: number;
  csrf_token: string;
  /** Only with `X-Session-Transport: body` (desktop apps); browsers get the `HttpOnly` cookie instead. */
  refresh_token?: string;
  /** Seconds until the refresh token / session expires at the latest (body transport only). */
  refresh_expires_in?: number;
}

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function header(req: SessionTransportRequest, name: string): string | undefined {
  const value = req.headers[name.toLowerCase()];

  return Array.isArray(value) ? value[0] : value;
}

/** The client asked for the refresh token in the response body (`X-Session-Transport: body`). */
export function wantsBodySessionTransport(req: SessionTransportRequest): boolean {
  return header(req, SESSION_TRANSPORT_HEADER_NAME)?.trim().toLowerCase() === SESSION_TRANSPORT_BODY;
}

/** HTTPS as seen by Express (honours `X-Forwarded-Proto` when `trust proxy` is configured). */
export function isSecureSessionRequest(req: SessionTransportRequest): boolean {
  return req.secure === true || req.protocol === 'https';
}

function hostnameOf(req: SessionTransportRequest): string {
  const fromExpress = req.hostname?.trim().toLowerCase();

  if (fromExpress) {
    return fromExpress;
  }

  const host = header(req, 'host')?.trim().toLowerCase() ?? '';

  if (host.startsWith('[')) {
    return host.slice(0, host.indexOf(']') + 1);
  }

  return host.split(':')[0];
}

/**
 * Plain-HTTP requests to a non-local host (docker stacks reached through a LAN address) cannot keep `Secure` cookies:
 * they get {@link REFRESH_COOKIE_NAME_INSECURE} without `Secure`. HTTPS and `localhost` always use the `__Host-` cookie,
 * and so does every production-like run (`NODE_ENV` unset or `production`): an API behind a TLS-terminating proxy
 * without `TRUST_PROXY` sees plain HTTP and must still never hand out a non-`Secure` session cookie.
 */
export function usesInsecureRefreshCookie(req: SessionTransportRequest): boolean {
  return !isProductionLikeEnvironment() && !isSecureSessionRequest(req) && !LOCAL_HOSTNAMES.has(hostnameOf(req));
}

/** Refresh token from the request cookies (the insecure cookie is ignored on HTTPS requests). */
export function readRefreshTokenCookie(req: SessionTransportRequest): string | undefined {
  const cookies = parseCookieHeader(req.headers['cookie']);
  const secureCookie = cookies[REFRESH_COOKIE_NAME];

  if (secureCookie) {
    return secureCookie;
  }

  return usesInsecureRefreshCookie(req) ? cookies[REFRESH_COOKIE_NAME_INSECURE] || undefined : undefined;
}

/** CSRF token from the request header. */
export function readCsrfHeader(req: SessionTransportRequest): string | undefined {
  return header(req, CSRF_HEADER_NAME);
}

function buildRefreshCookie(req: SessionTransportRequest, value: string, maxAgeSeconds: number): string {
  const sameSite = getSessionCookieSameSite();

  if (usesInsecureRefreshCookie(req)) {
    // SameSite=None requires Secure; the development-only insecure cookie falls back to Lax.
    return serializeCookie(REFRESH_COOKIE_NAME_INSECURE, value, {
      httpOnly: true,
      secure: false,
      sameSite: sameSite === 'None' ? 'Lax' : sameSite,
      path: '/',
      maxAgeSeconds,
    });
  }

  return serializeCookie(REFRESH_COOKIE_NAME, value, {
    httpOnly: true,
    secure: true,
    sameSite,
    path: '/',
    maxAgeSeconds,
  });
}

/**
 * Adds the session tokens to a response body and delivers the refresh token: as `HttpOnly` cookie by default, or in
 * the body (`refresh_token`) when the client asked for the body transport. Without a new refresh token (grace-window
 * refresh) nothing is set and the current cookie stays.
 */
export function applySessionTransport<T extends object>(
  req: SessionTransportRequest,
  res: SessionTransportResponse,
  tokens: IssuedSessionTokens,
  body: T,
): T & SessionTokenResponseBody {
  const response: T & SessionTokenResponseBody = {
    ...body,
    access_token: tokens.accessToken,
    expires_in: tokens.expiresIn,
    csrf_token: tokens.csrfToken,
  };

  res.setHeader('Cache-Control', 'no-store');

  if (!tokens.refreshToken) {
    return response;
  }

  if (wantsBodySessionTransport(req)) {
    response.refresh_token = tokens.refreshToken;

    if (tokens.refreshExpiresIn !== undefined) {
      response.refresh_expires_in = tokens.refreshExpiresIn;
    }

    return response;
  }

  appendSetCookie(res, buildRefreshCookie(req, tokens.refreshToken, tokens.refreshExpiresIn ?? 0));

  return response;
}

/** Expires the refresh cookie (both variants) on logout or when a presented refresh token is invalid. */
export function clearRefreshCookie(req: SessionTransportRequest, res: SessionTransportResponse): void {
  if (wantsBodySessionTransport(req)) {
    return;
  }

  appendSetCookie(
    res,
    serializeCookie(REFRESH_COOKIE_NAME, '', {
      httpOnly: true,
      secure: true,
      sameSite: getSessionCookieSameSite(),
      path: '/',
      maxAgeSeconds: 0,
    }),
  );

  if (usesInsecureRefreshCookie(req)) {
    appendSetCookie(
      res,
      serializeCookie(REFRESH_COOKIE_NAME_INSECURE, '', { httpOnly: true, secure: false, path: '/', maxAgeSeconds: 0 }),
    );
  }
}
