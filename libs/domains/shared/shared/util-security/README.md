# shared-shared-util-security

Isomorphic security constants and helpers (`@forepath/shared/shared/util-security`), usable from backends and Angular
frontends. Node-only helpers (cookies, CSRF tokens, headers, CORS) live in
[`@forepath/shared/backend/util-security`](../../backend/util-security/README.md).

## Exports

- Session transport contract: `REFRESH_COOKIE_NAME` (`__Host-fp_session`), `REFRESH_COOKIE_NAME_INSECURE` (`fp_session`), `CSRF_HEADER_NAME` (`X-CSRF-Token`), `SESSION_TRANSPORT_HEADER_NAME` (`X-Session-Transport`), `SESSION_TRANSPORT_BODY` (`body`), `ACCESS_TOKEN_TTL_SECONDS` (900), error codes `SESSION_REFRESH_INVALID_CODE`, `CSRF_INVALID_CODE`, `STEP_UP_REQUIRED_CODE`
- `isSafeGitRef(value)` — conservative branch / tag check before a value reaches a git command line (no leading `-`, `..`, `@{`, `.lock`, …)
- `escapeRegExp(value)` — match user input literally in a `RegExp` (also for MongoDB / OpenSearch regex queries)
- `neutralizeSpreadsheetFormula(value)` — prefixes text cells starting with `=`, `+`, `-`, `@`, tab or CR with `'` in CSV exports
- `redactUrl(url)` / `redactQueryString(query)` — replace query values and userinfo with `REDACTED` before logging or tracing

## CSRF and session transport pattern (frontends)

- Keep the access JWT in memory only (never `localStorage`); it lives `ACCESS_TOKEN_TTL_SECONDS`.
- Call the refresh / logout endpoints with `withCredentials: true` so the browser sends the `HttpOnly` refresh cookie,
  and send the CSRF token from the last login / refresh response body in the `CSRF_HEADER_NAME` header.
- Replace the stored CSRF token with the one returned by every refresh; on `401` with `SESSION_REFRESH_INVALID_CODE`
  the session is over (redirect to login). `403` with `CSRF_INVALID_CODE` means the token is stale: refresh once, then
  give up. `401` with `STEP_UP_REQUIRED_CODE` asks for a fresh password / second factor before retrying.
- Desktop consoles send `SESSION_TRANSPORT_HEADER_NAME: SESSION_TRANSPORT_BODY` and keep the refresh token in
  OS-protected storage instead of a cookie.
- Bearer requests (`Authorization: Bearer <access JWT>`) need no CSRF header.

## Tests

`nx run shared-shared-util-security:test`
