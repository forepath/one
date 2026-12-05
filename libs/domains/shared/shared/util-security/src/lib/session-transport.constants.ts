/**
 * Wire contract of the console session transport, shared by every backend and frontend.
 *
 * Interactive console sessions use a short-lived access JWT that the browser keeps in memory only, and a rotating
 * refresh token in an `HttpOnly` cookie on the API host. Because that cookie is an ambient credential, every request
 * that the cookie authenticates must also carry the CSRF token in {@link CSRF_HEADER_NAME}; the token is returned in
 * the body of the login / refresh response (the console runs on another origin and cannot read API cookies).
 */

/** Refresh-token cookie. `__Host-` pins it to the API host: `Secure`, `Path=/`, no `Domain` attribute. */
export const REFRESH_COOKIE_NAME = '__Host-fp_session';

/**
 * Cookie name used instead of {@link REFRESH_COOKIE_NAME} on plain-HTTP origins other than localhost, where browsers
 * refuse `Secure` cookies (local docker stacks reached through a LAN address). Never used when the request is HTTPS.
 */
export const REFRESH_COOKIE_NAME_INSECURE = 'fp_session';

/** Request header carrying the CSRF token for cookie-authenticated requests. */
export const CSRF_HEADER_NAME = 'X-CSRF-Token';

/**
 * Request header with which a client asks for the refresh token in the response body instead of a cookie.
 * Only honoured for clients that cannot keep cookies across sites (the desktop consoles); the token is then stored
 * by the client in OS-protected storage.
 */
export const SESSION_TRANSPORT_HEADER_NAME = 'X-Session-Transport';

/** Value of {@link SESSION_TRANSPORT_HEADER_NAME} requesting the body transport. */
export const SESSION_TRANSPORT_BODY = 'body';

/** Lifetime of interactive access JWTs, in seconds. */
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/** Error code returned (401) when the refresh token is missing, expired, revoked or reused. */
export const SESSION_REFRESH_INVALID_CODE = 'SESSION_REFRESH_INVALID';

/** Error code returned (403) when a cookie-authenticated request fails the CSRF check. */
export const CSRF_INVALID_CODE = 'CSRF_INVALID';

/** Error code returned (401) when a sensitive action needs a fresh password / second factor confirmation. */
export const STEP_UP_REQUIRED_CODE = 'STEP_UP_REQUIRED';

/** Error code returned (401) when a step-up needs the second factor; for email 2FA the code has just been sent. */
export const STEP_UP_2FA_REQUIRED_CODE = 'STEP_UP_2FA_REQUIRED';

/** Error code returned (401) when the step-up second-factor code is wrong or expired. */
export const STEP_UP_2FA_INVALID_CODE = 'STEP_UP_2FA_INVALID';
