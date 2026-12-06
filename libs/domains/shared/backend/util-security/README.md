# shared-backend-util-security

Node-side security helpers shared by every backend (`@forepath/shared/backend/util-security`). Isomorphic constants and
helpers live in [`@forepath/shared/shared/util-security`](../../shared/util-security/README.md).

## Exports

| Area              | Helpers                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Environment       | `isDevelopmentLikeEnvironment()` / `isProductionLikeEnvironment()`: relaxations only for explicit `NODE_ENV=development` / `test`; unset counts as production |
| Cookies           | `parseCookieHeader()`, `serializeCookie()` (enforces `__Host-` and `SameSite=None` rules), `appendSetCookie()`                                                |
| CSRF              | `issueCsrfToken(secret, binding)` / `verifyCsrfToken(secret, binding, token)`: stateless HMAC tokens bound to a session id                                    |
| Request integrity | `checkTrustedBrowserRequest()` (Origin allowlist + Fetch Metadata), `parseOriginAllowlist()`, `resolveEffectiveOriginAllowlist()`, `isUnsafeHttpMethod()`     |
| CORS              | `resolveCorsOrigins()`, `buildApiCorsOptions()`, `DEFAULT_DEVELOPMENT_CORS_ORIGINS`, `SESSION_CORS_ALLOWED_HEADERS`, `isLoopbackOrigin()`                     |
| Security headers  | `createApiSecurityHeadersMiddleware({ htmlPathPrefixes, htmlPathPatterns })`, `disableExpressFingerprinting()`                                                |
| Limits            | `clampPageLimit()`, `clampOffset()`, `buildUploadLimits()` (multer limits)                                                                                    |
| Paths             | `resolvePathWithin(root, relative)`: lexical containment (rejects `..` escapes, backslashes, NUL; absolute paths are re-rooted)                               |
| Bounded reads     | `readResponseTextWithLimit(response, maxBytes)`: reads at most `maxBytes` of a fetch body and cancels the rest                                                |
| Secrets           | `assertStrongSigningSecret(name, value)`: at least 32 characters                                                                                              |

## CORS in the bootstraps

```ts
const cors = buildApiCorsOptions({ methods, allowedHeaders, exposedHeaders });

app.enableCors(cors.options);
```

- `CORS_ORIGIN` set: exactly that list, always with credentials (the refresh-token cookie needs them). A literal `*` keeps the legacy wildcard without credentials.
- `CORS_ORIGIN` unset in development / test: `DEFAULT_DEVELOPMENT_CORS_ORIGINS` (`localhost` / `127.0.0.1` on the frontend dev ports) and any other loopback origin (desktop consoles), with credentials.
- `CORS_ORIGIN` unset in a production-like run: CORS disabled.
- `X-CSRF-Token` and `X-Session-Transport` are always added to the allowed request headers.

## CSRF and session transport pattern (backends)

Interactive console sessions use a short-lived access JWT kept in memory by the browser and a rotating refresh token in
an `HttpOnly` cookie on the API host (`REFRESH_COOKIE_NAME`, `__Host-fp_session`; `fp_session` only on plain-HTTP
non-localhost origins). The cookie is an ambient credential, so every route it authenticates (refresh, logout,
step-up) must:

1. Run `checkTrustedBrowserRequest(req, { requireOrigin: true })` and reject anything but `null` with `403`.
2. Verify the CSRF token from the `X-CSRF-Token` header with `verifyCsrfToken(secret, sessionId, token)`; reject with
   `403` and code `CSRF_INVALID` on mismatch.
3. On success, rotate the refresh token, set the new cookie with `serializeCookie(..., { httpOnly: true, secure: true,
sameSite: 'Strict' | 'Lax', path: '/' })` + `appendSetCookie`, and return the new access token plus a fresh
   `issueCsrfToken(secret, sessionId)` in the response **body** (the console runs on another origin and cannot read
   API cookies).

Clients that cannot keep cookies across sites (the desktop consoles) send `X-Session-Transport: body`; they receive the
refresh token in the response body instead of a cookie and store it in OS-protected storage. Bearer-token requests
(access JWT, PAT, API key) are not cookie-authenticated and need no CSRF token.

## Tests

`nx run shared-backend-util-security:test`
