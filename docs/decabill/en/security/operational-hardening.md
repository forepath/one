<!-- nav: Operational Hardening -->

# Operational hardening

This page describes **implemented** security controls for Decabill that operators and security reviewers should know about. For **environment variable names and defaults**, see **[Environment configuration](../deployment/environment-configuration.md)**.

## Container images (Docker)

First-party Decabill images are hardened for production use. Full detail: **[Container image security](./container-images.md)**.

| Practice                | Detail                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Non-root runtime**    | Billing API runs as **`decabill`** (UID/GID **10001** by default); frontend servers run as **`node`** (**1000**).           |
| **No baked-in secrets** | Database, Stripe, encryption keys, and API keys are **not** defaulted in image `ENV`; operators supply them at deploy time. |
| **No Docker socket**    | Billing manager does not mount `/var/run/docker.sock`; provisioning uses cloud APIs and SSH from worker processes.          |
| **Image scanning**      | Repository `trivy.yaml` configures filesystem/config/image scans; CI fails on fixable HIGH and CRITICAL findings.           |

Deploy **billing API, worker, and scheduler** from the **same release tag** when migrations or job handlers change.

## Authentication mode (backends)

Resolution is implemented in **`getAuthenticationMethod`** (`libs/domains/identity/backend/util-auth/src/lib/authentication-method.ts`):

- If **`AUTHENTICATION_METHOD`** is set to **`api-key`**, **`users`**, **`oidc`**, or **`saml`**, that value is used. Any other value (including the removed **`keycloak`**) fails at boot.
- If **`AUTHENTICATION_METHOD`** is **unset**:
  - If **`STATIC_API_KEY`** is set → effective mode **`api-key`**.
  - Otherwise → effective mode **`oidc`**.

**`api-key`** without **`STATIC_API_KEY`** fails at runtime. Health endpoints **`/api/health`** and **`/health`** remain unauthenticated by design.

**Operator note:** Set **`AUTHENTICATION_METHOD`** explicitly if your security policy requires unambiguous configuration. See **DR-004** in **[Accepted risks](./accepted-risks.md)**.

## Billing manager multi-tenancy

| Control                        | Purpose                                                                                                                                                                                                                                       |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`X-Tenant` header**          | Selects tenant context on HTTP and billing WebSocket handshakes. Validated against **`TENANTS`** (includes `default` unless **`TENANTS_ALLOW_DEFAULT=false`**; then missing, blank, or `default` values are rejected); unknown ids → **400**. |
| **`TenantUserGuard`**          | Ensures authenticated users' **`tenant_id`** matches the request tenant.                                                                                                                                                                      |
| **`STATIC_API_KEY_TENANT_ID`** | Optional bind of API key auth to one tenant.                                                                                                                                                                                                  |

**Accepted risk [DR-002](./accepted-risks.md#dr-002-billing-multi-tenant-api-key-scope-static_api_key_tenant_id-unset):** With **`STATIC_API_KEY`** and **without** **`STATIC_API_KEY_TENANT_ID`**, one deployment API key grants **admin access to every tenant** in **`TENANTS`** (tenant chosen per request via **`X-Tenant`**). Interactive **oidc** / **saml** / **users** sessions remain limited to the user's tenant.

Code: `libs/domains/decabill/backend/feature-billing-manager/src/lib/guards/tenant-user.guard.ts`, `libs/domains/shared/backend/util-http-context/src/lib/tenant-id.middleware.ts`.

## Stripe webhooks

- Webhook signatures verified with **`STRIPE_WEBHOOK_SECRET`** Invalid signatures are rejected; do not disable verification in production
- Route webhook URL only to the billing API ingress; restrict by network policy where possible

## Logging and correlation

- **Correlation ID middleware** runs first on the billing API: accepts or generates `X-Correlation-Id` / `X-Request-Id`, binds AsyncLocalStorage, sets the response header, logs one **access line per request** with **path only** (no query string) and **`redactSecretsInString`** (Bearer, Basic, ApiKey-style fragments, email patterns).
- **`CorrelationAwareConsoleLogger`** adds `[corr=…]` (text) or `correlationId` (JSON) to Nest framework logs inside the request async context.

Code: `libs/domains/shared/backend/util-http-context/`.

Do not log Stripe secrets, full card data, or `STATIC_API_KEY` values.

## Frontend runtime configuration (`GET /config`)

When **`CONFIG`** points to a remote JSON URL, Express servers validate fetches using **`@forepath/shared/frontend/util-runtime-config-server`**:

- Production: **HTTPS** unless **`CONFIG_ALLOW_INSECURE_HTTP=true`**; **`CONFIG_ALLOWED_HOSTS`** required when `CONFIG` is set.
- Timeout, max bytes, JSON object shape, content-type, redirect blocking, optional key count/depth limits.
- DNS check against private/loopback resolution (skippable via **`CONFIG_SKIP_DNS_CHECK`** in exceptional cases).
- Console SPA shells **inline** warm CONFIG into `index.html` (`#runtime-config`) so bootstrap can skip a critical-path `GET /config`. After CONFIG changes, purge HTML and/or `/config` if a CDN retains a stale shell.
- Landing and docs Express paths (prerender, delegating front, SSR) use the same inline inject.

**`CONFIG_ALLOWED_HOSTS`** supports **`*`** to explicitly allow **any host**. Prefer explicit host allowlists in production.

Applies to **decabill-frontend-billing-console** and **decabill-frontend-docs**.

See **[Environment configuration frontend applications](../deployment/environment-configuration.md#frontend-applications-express-ssr)**.

## Content Security Policy (frontend Express)

- CSP is **enforced by default** (`CSP_ENFORCE=false` sends report-only while diagnosing). Every frontend server, including prerendered files of the delegating front, sends it.
- **`script-src`** uses a **per-response nonce** injected into every `<script>` of the served HTML (and `ngCspNonce` on `<app-root>`); no `'unsafe-inline'` or `'unsafe-eval'` (Monaco and Mermaid need neither; `CSP_ALLOW_UNSAFE_EVAL=true` is an opt-in escape hatch for third-party tags).
- **`style-src`** keeps `'unsafe-inline'` for Angular component styles and Bootstrap.
- **`connect-src`** allows only `'self'`, the origins of the URLs in the runtime `CONFIG` (API, WebSocket, OIDC issuer), third-party script hosts and `CSP_CONNECT_SRC_EXTRA`; list API origins there when they are not in `CONFIG`.
- Frontend servers disable `X-Powered-By`, answer errors as plain text without stack traces, and the consoles bind to `HOST` (default `127.0.0.1`; images set `0.0.0.0`).
- Console static file fallbacks resolve request paths strictly inside the build directory (no `..`, backslashes, NUL or encoded traversal characters).

Accepted risk: **DR-003** in **[Accepted risks](./accepted-risks.md)**.

## WebSocket CORS (billing manager)

- Socket.IO CORS origin resolves as **`WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*`** (empty/whitespace counts as unset).
- Prefer setting **`WEBSOCKET_CORS_ORIGIN`** (or at least **`CORS_ORIGIN`**) to your billing console origins in production instead of relying on `*`.

Dashboard status streaming is available to interactive authenticated users, not to API key clients.

## Origin allowlist (unsafe HTTP methods)

Browser-originated **state-changing** requests can be restricted by origin allowlist middleware on backends (`origin-allowlist.middleware.ts` in identity util-auth). Configure per deployment expectations.

## Bull Board

When enabled, `/admin/queues` uses HTTP Basic auth and bypasses API HybridAuthGuard so operators can manage jobs. Restrict network access to this path in production. See **[Background jobs](../deployment/background-jobs.md)**.

## Documents, e-signatures and public endpoints

[Documents and e-signatures](../features/documents-and-signatures.md) add unauthenticated endpoints and key material. Implemented controls:

- **Public endpoints** (`/public/documents/sign/{token}*` for external signers, `/public/documents/verify*` for the `/verify` page) are throttled to 10 requests per minute per client and answer with `Cache-Control: no-store`. Unknown, expired, replaced, voided, declined and expired-document links all answer the same `404`, so links cannot be probed.
- **Tokens and codes**: signing link tokens have 256 bits and are stored as SHA-256 only; emailed signing codes are stored encrypted, expire after `DOCUMENT_SIGNING_CODE_TTL_MINUTES` and allow 5 attempts; confirmation tokens are single-use, stored as SHA-256 and valid for 30 minutes. Codes and tokens are never logged. Void, decline, expiry and party replacement invalidate links, codes and confirmations.
- **Signer confirmation**: a signer key is only used after the signer confirmed (identity step-up with password and second factor, or an emailed code); paper signatures uploaded by an employee on a signer's behalf are recorded with the uploader.
- **Keys**: a per-tenant CA, platform seal key and signer keys; private keys are encrypted at rest (AES-256-GCM, `ENCRYPTION_KEY`) and never returned by the API. Retired keys stay for verification. The platform key rotates automatically (`DOCUMENT_PLATFORM_KEY_ROTATION_DAYS`) or manually (admins only).
- **Stored-file signatures**: HMAC key ring `BILLING_FILE_SIGNING_KEYS` with key ids (v2), legacy single secret verifiable (v1); production fails closed when neither is configured.
- **Content and uploads**: document markdown is rendered without raw HTML (links only `http(s)` and `mailto`), variables come from an allowlist and are escaped; PDFs are rendered by Playwright with JavaScript off and network blocked. Uploaded PDFs and scans are checked by content (PDF, JPEG, PNG) and limited to 15 MiB; signature images are PNG only (512 KiB, 2,000 px). Verification uploads are hashed in memory and never stored.
- **Integrity**: the frozen content PDF is checked against its SHA-256 before completion; the final PDF carries one embedded signature per signer and the platform seal; webhook payloads carry ids, numbers, states and counts only (no names, emails, field values, reasons or evidence).
- **Trust**: the tenant root certificate is self-generated, so PDF readers show "validity unknown" until it is trusted; admins download the root certificates for that purpose.

## Provisioning SSH

Script may configure root SSH for first-boot automation. See **DR-001** in **[Accepted risks](./accepted-risks.md)**.

## Related documentation

- **[Accepted risks](./accepted-risks.md)** DR-001 through DR-005
- **[Environment configuration](../deployment/environment-configuration.md)** Security-related environment variables
- **[Production checklist](../deployment/production-checklist.md)** Pre-flight production checks
- **[Vulnerability reporting and artifacts](./vulnerability-reporting-and-artifacts.md)** Disclosure and response commitments

---

_For provisioning SSH, CSP, and API key scope operator summaries, see [Accepted risks](./accepted-risks.md)._
