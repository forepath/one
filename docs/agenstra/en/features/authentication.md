<!-- nav: Authentication -->

# Authentication

Authentication system supporting multiple authentication methods with configurable user registration.

## Overview

Agenstra supports five authentication methods:

- **API Key Authentication** Static API key for simple authentication
- **mTLS Authentication** Client certificates of a CA you control; full access like the API key
- **OIDC Authentication** Any OpenID Connect provider (for example Keycloak)
- **SAML Authentication** SAML 2.0 single sign-on (controller only)
- **Users Authentication** Built-in user registration with JWT

Each method has different use cases and can be configured via environment variables.

## Authentication Methods

### API Key Authentication

Simple authentication using a static API key. Suitable for development and single-user deployments.

**Configuration**:

```bash
AUTHENTICATION_METHOD=api-key
STATIC_API_KEY=your-secure-api-key-here
```

**Features**:

- All requests require `Authorization: Bearer <key>` or `Authorization: ApiKey <key>` header
- API key authentication always grants admin rights
- No user management required
- Simple setup for development environments

### mTLS (Client Certificate) Authentication

Like API key authentication, but the credential is an X.509 client certificate issued by a CA you control instead of a shared secret. A trusted certificate grants **full admin access to every endpoint and websocket**, exactly like `STATIC_API_KEY`: there are no user accounts, roles, personal access tokens or apps. Use it when certificates are already your credential of choice (PKI, smart cards, short-lived CI certificates) or when a leaked bearer secret is an unacceptable risk.

**Configuration**:

```bash
AUTHENTICATION_METHOD=mtls
# PEM bundle of the CA(s) that issue API client certificates (inline with \n escapes, or a file)
MTLS_CA_CERT_FILE=/run/secrets/api-client-ca.pem
# Optional: native TLS listener that requests client certificates (see "Presenting the certificate")
MTLS_SERVER_CERT_FILE=/run/secrets/server.crt
MTLS_SERVER_KEY_FILE=/run/secrets/server.key
```

| Variable                                            | Required | Description                                                                                                                                              |
| --------------------------------------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MTLS_CA_CERT` / `MTLS_CA_CERT_FILE`                | yes      | Trusted client CA bundle (PEM). A self-signed client certificate without the CA flag can be listed to pin exactly that certificate.                      |
| `MTLS_ALLOWED_FINGERPRINTS`                         | no       | Comma-separated SHA-256 fingerprints (hex, colons optional). When this or `MTLS_ALLOWED_SUBJECTS` is set, a certificate must match one of the lists      |
| `MTLS_ALLOWED_SUBJECTS`                             | no       | Comma-separated subject common names (`CN`)                                                                                                              |
| `MTLS_REVOKED_FINGERPRINTS`                         | no       | Comma-separated SHA-256 fingerprints that are always rejected (revocation without a CRL)                                                                 |
| `MTLS_ASSERTION_MAX_LIFETIME`                       | no       | Maximum lifetime of a certificate assertion in seconds (default `300`, max `3600`)                                                                       |
| `MTLS_ASSERTION_AUDIENCE`                           | prod     | Required `aud` of certificate assertions (the API's public origin). Mandatory when `NODE_ENV` is unset or `production`                                   |
| `MTLS_ASSERTION_SINGLE_USE`                         | no       | `true`: every assertion `jti` is accepted once (in-process replay cache). Leave off for the browser consoles, which reuse an assertion while it is valid |
| `MTLS_SERVER_CERT[_FILE]`, `MTLS_SERVER_KEY[_FILE]` | no       | Serve HTTPS and request client certificates in the TLS handshake. Unset: plain HTTP (TLS terminated by a reverse proxy)                                  |

The API refuses to start when `MTLS_CA_CERT` is missing or invalid. `mtls` is never inferred: it must be selected explicitly.

**Certificate requirements** (checked for both ways of presenting a certificate):

- currently valid (`notBefore` / `notAfter`), not a CA certificate, chains to a trusted CA through valid CA intermediates (signatures verified; at most 5 certificates)
- `clientAuth` extended key usage when the certificate restricts extended key usage
- RSA ≥ 2048 bits, ECDSA P-256 / P-384 / P-521, or Ed25519
- not listed in `MTLS_REVOKED_FINGERPRINTS`, and matching the allowlists when configured

**Presenting the certificate**: the API accepts either of the following; both prove possession of the private key.

1. **TLS handshake (native mTLS)**: with `MTLS_SERVER_CERT` / `MTLS_SERVER_KEY` set the API serves HTTPS and requests a client certificate. Unknown or missing certificates do not abort the handshake (health checks and assertion clients must still connect); every protected route then rejects the request. Best for CLIs and services that reach the API directly:

   ```bash
   curl --cacert server-ca.pem --cert client.pem --key client.key https://api.example.com/api/clients
   ```

2. **Certificate assertion** (`Authorization: Certificate <assertion>`): a short-lived JWS signed with the certificate's private key that carries the certificate chain (`x5c`). Use it when TLS is terminated by a reverse proxy, or from browsers (the consoles do this automatically). Format:
   - header `{ "alg": "ES256" | "ES384" | "ES512" | "RS256" | "EdDSA", "typ": "cert-assertion+jwt", "x5c": ["<leaf DER, base64>", "<intermediate>", …] }`; `alg` must match the certificate key
   - payload `{ "iat", "exp", "jti", "aud"? }` with `exp - iat ≤ MTLS_ASSERTION_MAX_LIFETIME` (30 s clock skew tolerated)

   Node clients can use the shared helper:

   ```ts
   import { createMtlsAssertion } from '@forepath/identity/backend';

   const assertion = createMtlsAssertion({ certificateChain: certificatePem, privateKey: privateKeyPem, lifetimeSeconds: 120 });
   await fetch(`${apiUrl}/clients`, { headers: { Authorization: `Certificate ${assertion}` } });
   ```

**Console login**: with `authentication: { type: 'mtls' }` in the console's runtime configuration, the login page asks for a **certificate file** instead of an API key: a PEM file with the client certificate (and intermediates), plus the PKCS#8 private key in the same file or in a second, optional file. The console imports the key as a **non-extractable** WebCrypto key into IndexedDB (scripts can sign with it but never read it back), then signs a fresh assertion every ~90 seconds (lifetime 120 s, `assertionLifetimeSeconds` / `audience` configurable). HTTP requests and Socket.IO handshakes carry it like any other credential. Logout, an expired certificate or a 401 removes the stored key. Encrypted keys and PKCS#12 files are not read directly; convert them first:

```bash
openssl pkcs12 -in client.p12 -nodes -out client.pem          # PKCS#12 → PEM (certificate + key)
openssl pkcs8 -topk8 -nocrypt -in client.key -out client.pk8   # PKCS#1 / SEC1 / encrypted → PKCS#8
```

**Issuing client certificates** (example with a dedicated CA):

```bash
openssl req -x509 -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -days 3650 \
  -subj "/CN=API Client CA" -keyout ca.key -out ca.pem \
  -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign,cRLSign
openssl req -newkey ec -pkeyopt ec_paramgen_curve:P-256 -nodes -subj "/CN=ci-runner" -keyout client.key -out client.csr
openssl x509 -req -in client.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 90 -out client.pem \
  -extfile <(printf "basicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=clientAuth")
```

**WebSockets**: every Socket.IO namespace accepts the same credentials as HTTP (TLS client certificate of the handshake connection, or `Certificate <assertion>` in the `Authorization` header / `auth.Authorization`) and grants the same full access as the API key. Like API-key and interactive sockets, the certificate is checked at the handshake; reconnects present a fresh assertion.

#### Controller → agent-manager over mTLS

Agent-managers can run `AUTHENTICATION_METHOD=mtls` as well. The controller then authenticates with a **client certificate per client**:

1. Issue a client certificate for the controller from a CA the manager trusts (see _Issuing client certificates_ above) and configure the manager with `AUTHENTICATION_METHOD=mtls` and `MTLS_CA_CERT[_FILE]` (optionally `MTLS_ALLOWED_FINGERPRINTS` to pin exactly the controller's certificate, and `MTLS_SERVER_CERT` / `MTLS_SERVER_KEY` for a native TLS listener).
2. In the console, add (or edit) the client with authentication type **mTLS (client certificate)** and select the certificate (PEM, leaf first) and its unencrypted private key (PEM). Via the API: `authenticationType: "mtls"`, `mtlsCertificate`, `mtlsPrivateKey`.

The controller validates the pair (matching key, accepted key type, not expired), stores the key AES-256-GCM encrypted (`ENCRYPTION_KEY`) and never returns it (responses only include the certificate's fingerprint, CN and expiry). Every proxied HTTP request and every websocket (re)connect to the manager carries a **fresh** certificate assertion (`Authorization: Certificate …`, lifetime 60 s) whose `aud` is the manager endpoint's origin, so a manager can bind assertions to itself with `MTLS_ASSERTION_AUDIENCE=<its external origin>`. Rotate by uploading a new certificate and key together; switching the client to another authentication type deletes them. Provisioned servers keep using API key or OIDC (an mTLS manager needs an operator CA).

**Security notes**:

- Use a CA **dedicated to API clients**: every certificate it issues is an administrator. Restrict shared CAs with `MTLS_ALLOWED_FINGERPRINTS` / `MTLS_ALLOWED_SUBJECTS`.
- Revocation is not fetched (no CRL / OCSP): prefer short-lived certificates, and list compromised ones in `MTLS_REVOKED_FINGERPRINTS`.
- Never give a reverse proxy an upstream client certificate issued by the trusted CA: with the native listener every request forwarded over that connection would be authenticated as the proxy.
- A certificate assertion is a bearer credential for its short lifetime (≤ `MTLS_ASSERTION_MAX_LIFETIME`); set `MTLS_ASSERTION_AUDIENCE` when several APIs trust the same CA. Unlike a static API key, it expires on its own and the private key never leaves the client.
- Rejections answer `401 Missing client certificate` / `401 Invalid client certificate`; the reason (expired, untrusted, revoked, …) is only logged.

### OIDC Authentication

Provider-agnostic OpenID Connect (any compliant IdP, for example Keycloak, Entra ID, Okta, Auth0, Authentik). The API acts as an OAuth 2.0 resource server and validates access tokens; the agent console signs in with Authorization Code + PKCE.

**Configuration**:

```bash
AUTHENTICATION_METHOD=oidc
OIDC_ISSUER=https://idp.example.com/realms/agenstra
OIDC_CLIENT_ID=api-client            # confidential client of the API (introspection)
OIDC_CLIENT_SECRET=your-client-secret
OIDC_TOKEN_VALIDATION=ONLINE         # ONLINE (default): signature + RFC 7662 introspection; OFFLINE: JWKS only
OIDC_AUDIENCE=                       # optional, comma-separated; token `aud` must contain one
OIDC_AUTHORIZED_PARTIES=             # comma-separated `azp` allowlist (client ids); this or OIDC_AUDIENCE required in production
JWT_SECRET=your-jwt-secret-key       # signs PAT / app access JWTs
```

| Variable                           | Default                                     | Purpose                                                                                      |
| ---------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `OIDC_ISSUER`                      | required                                    | Exact `iss`; discovery at `<issuer>/.well-known/openid-configuration`                        |
| `OIDC_CLIENT_ID` / `_SECRET`       | required for `ONLINE`                       | Client credentials used for token introspection                                              |
| `OIDC_TOKEN_VALIDATION`            | `ONLINE`                                    | `ONLINE` also requires `active: true` at the introspection endpoint                          |
| `OIDC_AUDIENCE`                    | unset                                       | Restrict accepted tokens to this API (recommended where the IdP supports it)                 |
| `OIDC_AUTHORIZED_PARTIES`          | unset                                       | Restrict accepted tokens to these `azp` client ids                                           |
| `OIDC_DISCOVERY_URL`               | `<issuer>/.well-known/openid-configuration` | Override when the API reaches the IdP under another URL (issuer must still match)            |
| `OIDC_ALLOWED_ALGORITHMS`          | RS/PS/ES 256–512                            | Asymmetric algorithms only; `HS*` and `none` are always rejected                             |
| `OIDC_EMAIL_CLAIM`                 | `email`                                     | Claim used as the local account email                                                        |
| `OIDC_CLOCK_TOLERANCE_SECONDS`     | `0`                                         | Allowed clock skew (max 300)                                                                 |
| `OIDC_ALLOW_INSECURE_HTTP`         | `false`                                     | Production only accepts https provider URLs (issuer, JWKS, endpoints) unless `true`          |
| `OIDC_ALLOW_UNRESTRICTED_AUDIENCE` | `false`                                     | Production requires `OIDC_AUDIENCE` or `OIDC_AUTHORIZED_PARTIES` unless `true`               |
| `OIDC_TRUST_EMAIL`                 | `false`                                     | Treat emails without an `email_verified` claim as verified (only if the IdP controls emails) |

Agent console runtime config (public SPA client, Authorization Code + PKCE):

```json
{ "authentication": { "config": { "type": "oidc", "issuer": "https://idp.example.com/realms/agenstra", "clientId": "console", "scope": "openid profile email" } } }
```

`postLogoutRedirectUri` is optional.

**Features**:

- Tokens are verified locally (JWKS signature, exact issuer, expiry, optional audience / `azp`); tokens carrying a `typ` claim other than `Bearer` (ID / refresh tokens) are rejected
- OIDC identities are mapped to the local `users` table (`external_provider = oidc`, `external_subject = sub`)
- First user per tenant gets admin role; **roles always come from the local user**, IdP role claims are not used
- An existing local account is linked by email only when the email is trusted — `email_verified: true`, or no claim at all and `OIDC_TRUST_EMAIL=true` / `SAML_TRUST_EMAIL=true` (only set this when the IdP controls the addresses) — and the account is not linked to another identity yet. Untrusted emails are neither linked nor stored: the account gets a non-routable `…@external.invalid` placeholder, so nobody can claim an address (for example to be added to a workspace by email).
- In production `OIDC_AUDIENCE` or `OIDC_AUTHORIZED_PARTIES` is required (boot fails otherwise; `OIDC_ALLOW_UNRESTRICTED_AUDIENCE=true` opts out) and provider URLs must use https (`OIDC_ALLOW_INSECURE_HTTP=true` opts out). ID tokens are rejected as bearer tokens (`typ`, `at_hash` / `c_hash`).
- Provisioned OIDC consoles need a dedicated public console client (`oidc.frontendClientId`, different from `oidc.clientId`) or an `oidc.audience`, so the console API never accepts tokens of the API's own service client. Provisioned managers validate OFFLINE against the controller's client (`oidc.clientId`) or an `oidc.audience`, one of which is required, and never receive the client secret.
- Provisioned SAML consoles need `saml.idpSsoUrl`, `saml.idpCert` and `saml.idpIssuer` (the IdP entity id): the backend refuses to start in production without `SAML_IDP_ISSUER`. Orders missing any of these settings are rejected before they are placed. Stacks provisioned earlier without an IdP entity id need `SAML_IDP_ISSUER` added to their backend environment before they pull 6.x images.
- Email binding can be limited to domains you control: `OIDC_LINK_EMAIL_DOMAINS` / `SAML_LINK_EMAIL_DOMAINS` (comma-separated, case-insensitive). When set, an existing unlinked account is only bound when its email domain is listed; otherwise the sign-in is refused with `This email address is already in use by another account.` New accounts still follow the auto-provisioning rules below. At startup the API warns once when email binding is active, no allowlist is set and the issuer lets anyone register (Microsoft `common` / `organizations` / `consumers`, Google, Apple, GitHub).
- New accounts are created on first sign-in in every tenant by default. With several tenants behind one IdP, set `EXTERNAL_AUTH_AUTO_PROVISION_TENANTS` (comma-separated tenant ids, or `none`) so IdP users cannot claim an empty tenant; elsewhere only existing or linkable accounts can sign in. The first user of a tenant becomes admin atomically (concurrent first sign-ins cannot both become admin).
- SAML single logout (SLO) is not implemented: signing out at the IdP does not end an existing console session; use `POST /auth/logout` (or invalidate all sessions of the user).
- Console sessions are bound to the method that issued them: after switching between `users` and `saml`, existing sessions of the other method are rejected.
- Locked users are rejected; per-user `tenant_id` enforced
- OIDC token scopes are not enforced (unchanged); PAT scopes are

### SAML Authentication

SAML 2.0 single sign-on. The API is the SAML service provider; after a validated assertion it issues the same session JWT as users mode (`amr: ["saml"]`).

**Configuration**:

```bash
AUTHENTICATION_METHOD=saml
SAML_IDP_SSO_URL=https://idp.example.com/sso          # HTTP-Redirect binding
SAML_IDP_CERT="-----BEGIN CERTIFICATE-----..."        # PEM or bare base64; several allowed
SAML_IDP_ISSUER=https://idp.example.com/entity        # required in production: pin the IdP entity id
SAML_SP_ENTITY_ID=https://console.example.com         # default: origin of SAML_SP_ACS_URL
SAML_SP_ACS_URL=https://console.example.com/api/auth/saml/acs
SAML_FRONTEND_CALLBACK_URL=https://console.example.com/login/saml/callback
JWT_SECRET=your-jwt-secret-key
```

Optional: `SAML_NAMEID_FORMAT` (default `urn:oasis:names:tc:SAML:2.0:nameid-format:persistent`; `unspecified` omits it; transient NameIDs are rejected), `SAML_EMAIL_ATTRIBUTE` (default: `email`, `mail`, `urn:oid:0.9.2342.19200300.100.1.3`, the emailaddress claim, or an email-format NameID), `SAML_WANT_ASSERTIONS_SIGNED` / `SAML_WANT_RESPONSE_SIGNED` (default `true`; not both `false`), `SAML_SP_PRIVATE_KEY` (sign AuthnRequests), `SAML_SP_DECRYPTION_PRIVATE_KEY` (encrypted assertions), `SAML_CLOCK_SKEW_MS` (default `0`).

Agent console runtime config: `{ "authentication": { "config": { "type": "saml" } } }`.

**Flow**:

1. The console creates a PKCE verifier and opens `GET /api/auth/saml/login?code_challenge=…&redirect=/path`.
2. The IdP posts the response to `POST /api/auth/saml/acs`; the API validates signature, audience (SP entity id), `InResponseTo` (consumed once; unsolicited / IdP-initiated responses are rejected) and assertion replay.
3. The API redirects to `SAML_FRONTEND_CALLBACK_URL?code=…` with a single-use code (60 s).
4. The console redeems it at `POST /api/auth/saml/token` with `{ "code", "codeVerifier" }` and receives the session JWT.

Multi-tenant APIs: the browser redirect to `GET /api/auth/saml/login` cannot carry `X-Tenant`, so the console passes `tenant=<id>` (validated against `TENANTS` like the header). The tenant is bound to the single-use relay state and restored at the ACS; the code exchange then requires the same tenant (`X-Tenant`).

`GET /api/auth/saml/metadata` serves SP metadata for IdP configuration. Logout uses `POST /auth/logout` as in users mode. Password login, registration and local 2FA endpoints are not available. Identity mapping, roles, locking and tenants work as in OIDC mode (`external_provider = saml`, `external_subject` = NameID).

The agent-manager accepts `api-key`, `oidc` or `mtls` (it has no console; see [Controller → agent-manager over mTLS](#controller-agent-manager-over-mtls)). With `oidc` it only validates tokens (no user mapping); the controller authenticates against it with client credentials (see [Client Management](./client-management.md)). Provisioned managers additionally set `OIDC_AUTHORIZED_PARTIES=<clientId>` so only the controller's client can call them.

Provisioned managers validate tokens OFFLINE (JWKS) with `OIDC_AUTHORIZED_PARTIES=<controller client id>` and never receive the client secret, so a compromised manager host cannot mint tokens other managers or the controller would accept. Use one OIDC client per manager when you configure managers manually. The manager websocket (`/socket/agents`) requires the same service credentials on the handshake (static API key or OIDC access token); unauthenticated sockets are refused before they connect.

### Users Authentication

Built-in user registration and authentication with JWT tokens. Suitable for standalone deployments without external identity providers.

**Configuration**:

```bash
AUTHENTICATION_METHOD=users
JWT_SECRET=your-jwt-secret-key
DISABLE_SIGNUP=false  # Set to true to disable self-registration
DISABLE_FORCE_LOGIN_2FA=false  # Default: force email OTP (or TOTP if enrolled) on every login
PRODUCT_NAME=Agenstra  # Issuer label on TOTP QR / authenticator entries (default: Forepath)
WEBAUTHN_RP_ID=example.com  # Optional: WebAuthn relying party ID (default: hostname of the first usable WEBAUTHN_ORIGINS / CORS_ORIGIN entry)
WEBAUTHN_ORIGINS=https://console.example.com  # Optional: console origins allowed for security keys (default: CORS_ORIGIN)
```

**Features**:

- User registration with email/password
- Email confirmation with 6-character alphanumeric codes (consumed atomically; single-use under concurrency)
- Password reset functionality (reset codes consumed atomically; single-use under concurrency)
- JWT-based authentication
- **Login 2FA** (forced by default): email OTP on every login unless an authenticator is enrolled; set `DISABLE_FORCE_LOGIN_2FA=true` to make 2FA opt-in only. Email OTP codes are consumed atomically (single-use under concurrency).
- Self-service authenticator (TOTP), security keys and passkeys (WebAuthn) and optional email 2FA under Security settings; see [Security keys and passkeys (WebAuthn)](#security-keys-and-passkeys-webauthn)
- Self-service password change under Security settings (current password, new password, confirmation; own account only)
- TOTP QR / authenticator account name uses `PRODUCT_NAME` (falls back to `Forepath`) plus the user email
- Admin can remove a user's authenticator or all of a user's security keys (falls back to email OTP when force is on and no other strong factor is left)
- First registered user gets admin role
- Admin user management (CRUD operations)
- Optional signup disable for controlled onboarding
- **Personal access tokens (PATs)** for machine/API automation (see below)

### Personal access tokens (users, oidc and saml modes)

User-bound tokens for scripts and CI. They are **not** a console login password. **Not available** when `AUTHENTICATION_METHOD=api-key` or `mtls`.

| Concern                  | Behavior                                                                                                                                                                                                                                                                   |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Create / update / revoke | Console **Personal Access Tokens** page (`/settings/tokens`); interactive console session only (password, OIDC or SAML session)                                                                                                                                            |
| Exchange                 | `POST /auth/token` with `{ "token": "fp_pat_…" }` only (no email) → JWT with `amr: ["pat"]` and `scopes`                                                                                                                                                                   |
| Raw PAT bearer           | Only on the [OpenAI-compatible API](./openai-compatible-api.md) routes and the [MCP server](./mcp-server.md): `Authorization: Bearer fp_pat_…` is exchanged in-process like `POST /auth/token` (60 s cache, failed attempts limited per address); rejected everywhere else |
| Console                  | Login rejects `fp_pat_` secrets; SPA rejects JWTs whose `amr` includes `pat`                                                                                                                                                                                               |
| WebSockets               | Only with the socket's `websocket:<socket>:read` scope; every event is capped by its domain scopes (see [WebSockets](#websockets))                                                                                                                                         |
| OIDC / SAML              | Local `users` row is linked on first sign-in (`external_subject`); PAT CRUD and exchange require `JWT_SECRET`                                                                                                                                                              |
| Scopes                   | `AGENSTRA_PAT_SCOPES` (see [Scope model](#scope-model)); each enforced via `@RequireScopes`                                                                                                                                                                                |

Compared to `STATIC_API_KEY`, PATs are per-user, scoped, rotatable, and do not grant cross-tenant admin by default.

Updating a token changes **name** and **scopes** only; the secret is never rotated by update. Exchanged PAT JWTs embed `patId`; each request re-checks the PAT row so **revoke**, **expiry**, and **scope updates** take effect immediately. **Role demotion** also takes effect immediately: request roles come from the live DB user (not the JWT claim), admin-only scopes are stripped from the effective grant set, and changing a user’s role bumps `tokenVersion` so outstanding JWTs are rejected.

#### Scope model

Scopes follow `<resource>:<level>` with three hierarchical levels per resource (similar to GitHub token permissions):

| Level   | Grants                                                                                      | Implies            |
| ------- | ------------------------------------------------------------------------------------------- | ------------------ |
| `read`  | Read operations in non-admin scope                                                          | —                  |
| `write` | All other non-admin operations on the resource                                              | `read`             |
| `admin` | Operations reserved to admins and their console / API (admin or manager role also required) | `write` and `read` |

`:admin` scopes are only grantable to admins and managers and are stripped from the effective grant set when the user is neither. Routes without `@RequireScopes` reject PATs (fail-closed). Each operation's required scope is listed in the OpenAPI spec as the role name on its `bearerAuth` security requirement.

| Resource            | Levels               | Covers                                                                                                                                                                                                                                                                                       |
| ------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clients`           | read / write / admin | Workspaces, members, provisioning, isolation, egress, configuration overrides, workspace + agent OpenCode config, provider/MCP catalogs; admin: instance OpenCode config and layer files (`/admin/opencode/config`, `/admin/opencode/config/files`), controller settings (`/admin/settings`) |
| `agents`            | read / write         | Agent CRUD, models, permission/question replies, autonomy, start/stop/restart                                                                                                                                                                                                                |
| `agent_files`       | read / write         | Agent workspace files and workspace search (write: edit files, reindex)                                                                                                                                                                                                                      |
| `agent_environment` | read / write         | Agent environment variables                                                                                                                                                                                                                                                                  |
| `agent_chats`       | read / write         | Chat sessions and messages, chat plans, scheduled agent tasks (granting operations to a task also needs their mirrored scopes, see below)                                                                                                                                                    |
| `agent_vcs`         | read / write         | Git status/branches/diff; write: stage, commit, push, pull, rebase, branches, automation command checks                                                                                                                                                                                      |
| `deployments`       | read / write         | Workspace deployment workflows, runs, jobs and logs (`/clients/:id/deployments/*`); write: trigger, cancel, sync, plus workflow management (workspace admin)                                                                                                                                 |
| `agent_vnc`         | write                | Remote desktop session tickets (machine tokens also need `websocket:vnc:write`)                                                                                                                                                                                                              |
| `tickets`           | read / write         | Tickets, comments, activity, ticket automation (granting operations or approving also needs their mirrored scopes, see below)                                                                                                                                                                |
| `knowledge`         | read / write         | Knowledge tree, pages, relations                                                                                                                                                                                                                                                             |
| `attachments`       | read / write         | Ticket, knowledge and chat attachments                                                                                                                                                                                                                                                       |
| `graph`             | read / write         | Environment, workspace and global graphs; write: rebuild. PATs also need the mirrored scopes (`agent_files`, `agent_chats`, `tickets`, `knowledge`)                                                                                                                                          |
| `statistics`        | read / admin         | Workspace and aggregate statistics; admin: admin overview (`/admin/overview`)                                                                                                                                                                                                                |
| `notifications`     | read / write         | Your own in-app notification history (`/in-app-notifications`); write: mark as read, remove, clear                                                                                                                                                                                           |
| `action_center`     | admin                | Action center to-dos and silences (`/admin/action-center`)                                                                                                                                                                                                                                   |
| `websocket:clients` | read / write         | `socket/clients` (chat, agent relay, plans); write: send chat / enhance / ticket body / file updates, plan actions                                                                                                                                                                           |
| `websocket:status`  | read / write         | `socket/status` (environment status); write: mark environments / chats read, set the active environment (auto-marks it read)                                                                                                                                                                 |
| `websocket:tickets` | read                 | `socket/tickets` (ticket board events)                                                                                                                                                                                                                                                       |
| `websocket:live`    | read                 | `socket/live` (notices that an entry has changed; only for areas whose read scope the token has)                                                                                                                                                                                             |
| `websocket:pages`   | read                 | `socket/pages` (knowledge board events)                                                                                                                                                                                                                                                      |
| `websocket:vnc`     | write                | Remote desktop websocket (required to mint a VNC ticket with a machine token)                                                                                                                                                                                                                |
| `connections`       | admin                | Atlassian context import and CI/CD deployment connections (`/connections/*`)                                                                                                                                                                                                                 |
| `users`             | admin                | User management                                                                                                                                                                                                                                                                              |
| `webhooks`          | admin                | Webhook endpoints                                                                                                                                                                                                                                                                            |
| `mcp`               | write                | Access to the [MCP server](./mcp-server.md) for AI clients; the other scopes decide what the client may do. PATs only, not available to apps, and never part of "select all"                                                                                                                 |
| `updates`           | admin                | Application update checks                                                                                                                                                                                                                                                                    |

**Grants for unattended agent work.** A token may not let an agent do more than the token could do itself. When a PAT creates, updates or approves a scheduled agent task, or changes or approves a ticket automation, it also needs the mirrored scope of every operation it grants (403 `Insufficient token scope` otherwise):

| Granted                                                                                               | Also required       |
| ----------------------------------------------------------------------------------------------------- | ------------------- |
| `allowedContentWrites` `ticket.*`                                                                     | `tickets:write`     |
| `allowedContentWrites` `page.*`                                                                       | `knowledge:write`   |
| `allowedContentWrites` `plan.*`                                                                       | `agent_chats:write` |
| `allowedDeploymentOperations` `deployment.*`                                                          | `deployments:write` |
| Task `allowedHandoffAgentIds` (non-empty)                                                             | `agents:read`       |
| Approving a ticket automation, or letting it run without approval (commits and pushes the agent work) | `agent_vcs:write`   |

Task updates check only the grants they set; approving a task or an automation checks everything it holds. Interactive sessions and the API key are not affected. Agents managing their own tasks through the `agenstra` MCP server are not PAT callers (their changes always wait for a user's approval).

Stored tokens were migrated to this model (`RefactorPersonalAccessTokenScopes1793600000000`); legacy scopes that could only be mapped by granting additional writes were dropped, so affected tokens must be re-issued.

#### WebSockets

PAT JWTs and app access tokens (machine tokens) may use the Socket.IO namespaces like console sessions, within the same constraints as the REST API. Interactive sessions and `STATIC_API_KEY` are unaffected.

| Concern          | Behavior                                                                                                                                                                                                                                                                                                             |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect          | `Authorization: Bearer <JWT>` (header or `auth.Authorization`) plus `websocket:<socket>:read` for that namespace; otherwise the handshake is rejected                                                                                                                                                                |
| Inbound events   | Each event needs its socket scope (`:write` for state-changing events) **and** the domain scopes of its REST equivalent (e.g. `chat` → `websocket:clients:write` + `agent_chats:write`). Unlisted events are rejected (`error`)                                                                                      |
| Outbound events  | Each event needs the domain scopes of its REST equivalent (e.g. `fileUpdateNotification` → `agent_files:read`); events the token may not read are never delivered, unknown events are dropped                                                                                                                        |
| User limitations | Workspace membership applies as on REST; admin users' tokens get no console-admin bypass. The status socket only sends a token its own snapshot / patches                                                                                                                                                            |
| Context          | Ticket, knowledge and attachment context in chat / plan payloads (explicit or auto-enriched) is dropped unless the token has `tickets:read`, `knowledge:read` or `attachments:read`                                                                                                                                  |
| Never allowed    | Agent terminal events (`createTerminal`, `terminalInput`, …): shell access stays interactive-only                                                                                                                                                                                                                    |
| Live checks      | Every inbound event re-validates the token like a REST request (revoke, scope change, lock, demotion, app authorization); listen-only sockets are re-checked every `SOCKET_MACHINE_SESSION_REVALIDATE_MS` (default 60 s). The socket is closed when the check fails or the JWT expires; reconnect with a fresh token |

The per-event scope maps live in `agenstra-websocket.scopes.ts` (product) on top of the shared helpers in `@forepath/identity/backend` (`websocketScope`, `socketRoomsForUser`, `attachMachineSocketSession`).

### Apps (third-party authorization; users, oidc and saml modes)

Admins can register **apps**: external applications that act on behalf of users after the user authorizes them (similar to GitHub OAuth apps). Apps reuse the [PAT scope catalog](#scope-model). **Not available** when `AUTHENTICATION_METHOD=api-key` or `mtls`.

| Concern        | Behavior                                                                                                                                                                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Management     | Console **Apps** page (`/apps`, admin, interactive session only): name, description, return URL, scopes. The app id is the row UUID; the app secret (`fp_aps_…`) is shown once and stored as a bcrypt hash only                                            |
| Return URL     | Absolute `https` URL (`http` only for `localhost` / `127.0.0.1`), no credentials, no fragment. Redirects only ever go to the registered URL (no caller-supplied redirect URI)                                                                              |
| Grant page     | `/authorize?app_id=<uuid>&state=<opaque>[&code_challenge=<S256>&code_challenge_method=S256]`; shows the login mask first when needed, then app name, description and scopes                                                                                |
| Scope cap      | A user only grants the requested scopes their own role may grant (`:admin` scopes only for admins and managers); the rest is shown as "not granted". The cap is re-applied on every request                                                                |
| Second factor  | Approving a new (or changed) authorization requires the user's 2FA: authenticator code, or an emailed code when email 2FA is enabled or forced. OIDC / SAML accounts rely on the IdP's MFA                                                                 |
| Skip consent   | An existing, up-to-date authorization redirects back immediately with a new code (no consent, no 2FA)                                                                                                                                                      |
| Redirect       | Approved: `status=approved&app_id&code&state`. Denied: `status=denied&error=access_denied&error_description&state`. No grantable scope: `status=error&error=invalid_scope`                                                                                 |
| Token exchange | `POST /auth/apps/token` (public, rate-limited, server-to-server) with `app_id`, `app_secret` and either the `code` (+ `code_verifier`) or a `refresh_token`; returns an access JWT (1 h) and a refresh token                                               |
| Lifetime       | Authorizations never expire. Codes are single-use (10 min); refresh tokens rotate on every use. Replaying a code or an old refresh token revokes the affected session                                                                                      |
| Access tokens  | JWT with `amr: ["pat", "app"]`, `scopes`, `appId`, `appSessionId`. Treated exactly like PAT JWTs: fail-closed `@RequireScopes`, no interactive-only routes (token/app management, 2FA, password), [WebSockets](#websockets) only with `websocket:*` scopes |
| Live checks    | Every request re-checks session, authorization, app, user (locked, unconfirmed, tenant, token version) and the effective scopes; any drift rejects the token so the app refreshes                                                                          |
| Re-auth        | When the app gains a scope (or the user can now grant more), tokens keep the previously consented scopes and the token response sets `reauthorization_required: true`; the grant page asks again                                                           |
| Revocation     | Admins revoke one or all authorizations of an app; users revoke their own under **Authorized apps** (`/settings/apps`). Revoking ends all sessions and forces the full consent flow next time                                                              |

Effective scopes of an app token = consented scopes ∩ current app scopes ∩ scopes the user's current role may grant. Removing a scope from the app or demoting the user takes effect immediately; adding a scope requires re-authorization.

Example token exchange:

```bash
curl -X POST https://<host>/api/auth/apps/token \
  -H 'Content-Type: application/json' \
  -d '{"grant_type":"authorization_code","app_id":"<app id>","app_secret":"fp_aps_…","code":"fp_apc_…"}'
# → { "access_token": "…", "token_type": "Bearer", "expires_in": 3600, "refresh_token": "fp_apr_…",
#     "scope": "tickets:read", "scopes": ["tickets:read"], "reauthorization_required": false, "user": { … } }
```

## Console modes (user and admin)

The console sidebar has two modes. **User** mode lists the workspace pages (Workspaces, Tickets, Knowledge, Plans, Tasks, Pipelines, Graphs, Audit); **Admin** mode shows **Overview** directly and groups the other administration pages into areas, each an item that opens a popover with its pages: **Agents** (Agent config, Connections) and **System** (Users, Apps, Webhooks, Updates, Settings; managers do not see Apps and Settings). An area item is highlighted while one of its pages is open and carries the Updates badge of its pages. Admins and managers switch with the **Mode** item at the bottom of the sidebar (a popover with _User_ and _Admin_, the active one marked); regular users only have user mode and see no Mode item. The Mode item has a slight primary tint that looks the same in both modes. Sidebar items and popover entries show their icon with the label next to it; the sidebar starts collapsed to the icons and the toggle at the bottom expands or collapses it (the choice is remembered in the browser). On small screens the sidebar shows only the icons and the toggle expands it over the page.

- Switching opens the home page of the chosen mode: Workspaces (`/clients`) in user mode, the admin overview (`/overview`) in admin mode. The logo leads to the home page of the current mode.
- The mode follows the page: administration pages switch to admin mode, the other pages to user mode; Audit and the account pages (Security, Tokens, Apps) keep the current mode.
- After login (and for `/` or unknown URLs) the console opens the home page of the highest available mode: the admin overview for admins and managers, otherwise Workspaces (`/clients`).
- Deep links win: a page requested while signed out opens after the login (password, API key and mTLS logins resume same-app paths only; OIDC and SAML return through the identity provider), and the mode follows that page.

## Users Authentication Flow

### Registration

1. User registers with email and password
2. System checks if signup is enabled (`DISABLE_SIGNUP` environment variable)
3. If signup is disabled, registration returns 503 Service Unavailable
4. If enabled, user account is created:
   - First user: Auto-confirmed and assigned admin role
   - Subsequent users: Receive 6-character alphanumeric confirmation code via email (queued; see [Email notifications](./email-notifications.md))

### Email Confirmation

1. User receives confirmation code via email (6-character alphanumeric: uppercase letters and numbers)
2. User enters email and code on confirmation page
3. System validates the code and consumes it atomically (only one concurrent confirmation can succeed)
4. User can now log in

If the confirmation page was closed before the code was entered, the confirmation email explains how to continue: sign in again with the same email address (the app returns to the confirmation page), or open `/confirm-email` and enter the email address with the code manually.

#### Admin-managed confirmation

Admins can create or re-address accounts without the emailed code flow, e.g. for users managed on their behalf who do not sign in yet:

- `POST /api/users` and `POST /api/users/{id}` accept `emailConfirmed` (default `false`): the email is confirmed immediately and no confirmation email is sent
- They also accept `sendConfirmationEmail` (default `true`): with `false` the account stays unconfirmed and no code is sent or stored
- On update, both options only apply when the email address changes
- `POST /api/users/{id}/confirm-email` confirms an unconfirmed email without a code and clears any outstanding code (idempotent)
- The user manager offers these as checkboxes in the create / edit dialogs and as a row or bulk **Confirm email** action
- Public registration (`POST /api/auth/register`) does not accept these options; omitting them keeps the default behaviour

### Login

1. User enters email and password
2. System validates credentials
3. System checks if email is confirmed
4. System checks if the account is locked (`locked_at` must be null)
5. If valid, JWT token is issued
6. The console keeps the access token in memory only (never in web storage) and sends it as `Authorization: Bearer` on API requests and Socket.IO handshakes; see [Console session in the browser](#console-session-in-the-browser)

When credentials are valid but the email is not confirmed yet, login returns `401` with code `EMAIL_NOT_CONFIRMED` and the frontend redirects to `/confirm-email` with the email pre-filled.

### Password Reset

1. User requests password reset with email
2. System sends 6-character alphanumeric reset code via email
3. User enters email, code, and new password
4. System validates the code and consumes it atomically while updating the password (only one concurrent reset can succeed)
5. User can log in with new password

## Disabling Signup

When `DISABLE_SIGNUP=true` is set:

### Backend Behavior

- `POST /api/auth/register` endpoint returns `503 Service Unavailable` with message "Signup is disabled"
- Self-registration is completely disabled
- Admin user creation via `POST /api/users` remains available for onboarding

### Frontend Behavior

- "Create an account" link is hidden on the login page
- Direct navigation to `/register` redirects to `/login`
- Users must be created by administrators

### Configuration

**Backend**:

```bash
DISABLE_SIGNUP=true
```

**Frontend** (via CONFIG JSON):

```json
{
  "authentication": {
    "type": "users",
    "disableSignup": true
  }
}
```

The frontend configuration should match the backend `DISABLE_SIGNUP` setting to ensure consistent behavior.

## User Roles

### Admin Role

- Full access to all features
- User management (create, read, update, delete users)
- Can lock and unlock user accounts
- Can create users via `POST /api/users`
- First user in the system automatically gets admin role

### Manager Role

Managers use the administration console and API like admins, with three exceptions that stay admin-only:

- system settings (`/system-settings`, `/api/admin/settings`)
- identity app management (`/apps`)
- the accounts of managers and admins: managers see every account in the user manager but can only create regular users and only edit, lock, unlock, confirm, reset 2FA of, delete or revoke tokens of regular users. They cannot grant the manager or admin role (the API answers `403`)

Managers can be granted `:admin` PAT scopes; admin-only routes stay closed to them regardless of scopes. Only admins can assign the manager role.

### User Role

- Standard user access
- Cannot manage other users
- Can change own password
- Can update own profile

## Admin User Management

Admins can manage users via the user management interface or API:

### Create User

- Admin creates user via `POST /api/users`
- Non-first users receive confirmation email (unless the admin opts out, see [Admin-managed confirmation](#admin-managed-confirmation))
- User must confirm email before logging in

### Update User

- Admin can update user details
- Email changes require confirmation
- Password changes take effect immediately

### Delete User

- Admin can delete users
- Deletion removes all user data

### Lock / Unlock User

- Admin can lock users via `POST /api/users/:id/lock`
- Admin can unlock users via `POST /api/users/:id/unlock`
- Locked users cannot log in while `locked_at` has a timestamp value
- Existing JWTs stop working on the next API call once a user is locked (or deleted): the server reloads the user row and rejects locked or missing accounts
- In **oidc** and **saml** mode, the same `users` row is consulted after a valid token / assertion is accepted: HTTP requests fail with 401 if the linked user is locked, and WebSocket auth denies connections when the linked row is locked
- Admins cannot lock or unlock themselves

## Security Features

### Password Security

- Passwords are hashed using bcrypt
- Minimum password length enforced
- Password confirmation required on registration

### Token Security

- Interactive access tokens expire after 15 minutes and are renewed through the refresh session (see [Session model](#session-model-users-and-saml-modes))
- The console never stores session tokens in web storage (see [Console session in the browser](#console-session-in-the-browser))
- Tokens include user ID, email, role, and a token version (`tv`) claim
- Each authenticated request in **users** mode verifies the user still exists, is not locked (`locked_at` null), and that the JWT token version matches the user's `token_version` in the database
- **Logout** (`POST /api/auth/logout`) revokes the current JWT session by default; optional `invalidateAllSessions: true` bumps `token_version` and ends every session
- **Password change** increments `token_version`, ends every other session and every app session and re-issues the current session; personal access tokens stay valid
- **Password reset** and **admin lock** end every session, app session and personal access token; **admin password updates** end sessions and app sessions
- In **oidc** mode, session lifecycle is managed by the IdP (the app backend does not issue console JWTs); with `OIDC_TOKEN_VALIDATION=ONLINE` revoked IdP sessions stop working immediately
- In **saml** mode, the backend issues the same session JWT as users mode (`amr: ["saml"]`), so logout, token version and revocation apply
- Each authenticated request in **oidc** / **saml** mode applies the same lock check against the local user row
- The SPA registers an HTTP interceptor (`getUsersSessionInvalidationInterceptor`) that, in **users**, **saml** or **oidc** mode, dispatches logout on 401 with session-ending messages (locked account, invalid/expired token, etc.). In users / saml mode it first refreshes the session once and retries the request (the access token may simply have expired), and only then ends the session in memory; in oidc mode existing logout effects end the IdP session and return the UI to the login flow

### Session model (users and saml modes)

Interactive sign-ins (password login, SAML code exchange) start a **session**: a row in `identity_refresh_sessions` whose id is the session id. Responses of `POST /api/auth/login`, `POST /api/auth/saml/token`, `POST /api/auth/refresh` and the routes that re-issue the session (change password, TOTP confirm / disable, email 2FA disable) carry:

| Field                | Description                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| `access_token`       | HS256 JWT, 15 minutes, with `iss` / `aud` and `sid` (session id). Keep it in memory only                |
| `expires_in`         | Access token lifetime in seconds (`900`)                                                                |
| `csrf_token`         | Bound to the session; send it as `X-CSRF-Token` on `POST /api/auth/refresh` with the cookie transport   |
| `refresh_token`      | Only with the body transport (request header `X-Session-Transport: body`, used by the desktop consoles) |
| `refresh_expires_in` | Body transport only: seconds until the session's absolute expiry                                        |
| `user`, `message`    | As before (login / SAML / refresh return `user`; re-issuing routes return `message`)                    |

**Refresh token transport**

- **Cookie** (default): `Set-Cookie: __Host-fp_session=…; Path=/; Max-Age=<absolute remaining>; HttpOnly; Secure; SameSite=Strict`. On plain-HTTP hosts other than `localhost` / `127.0.0.1` (local stacks reached through a LAN address) the cookie is `fp_session` without `Secure` (`SameSite=None` falls back to `Lax` there); it is never used on HTTPS or when `NODE_ENV` is unset / `production` (behind a TLS-terminating proxy set `TRUST_PROXY` so the API sees HTTPS). Browsers must call the auth routes with credentials, and `CORS_ORIGIN` must list the console origins (CORS answers with credentials for an explicit origin list).
- **Body** (`X-Session-Transport: body`): `refresh_token` in the response body, no cookie; the client keeps the token in OS-protected storage and sends it as `{ "refresh_token": "…" }` to `POST /api/auth/refresh`.

**`POST /api/auth/refresh`** (public, 30 requests per minute per address) rotates the refresh token on every call (atomic compare-and-set):

- Cookie transport: the request must carry an `Origin` from the CORS allowlist and the session's `X-CSRF-Token`, otherwise `403` with `code: CSRF_INVALID`.
- The token rotated away last is accepted for another 30 seconds (parallel tabs): it returns a new access token without a new refresh token and without `Set-Cookie`. Presenting it later, after the grace window, is treated as theft: the whole session is revoked (`reuse`).
- `401` with `code: SESSION_REFRESH_INVALID` (and the cookie cleared) when the token is unknown, expired, revoked or reused, or when the account may no longer sign in: deleted or locked user, other tenant, changed token version, password session after a switch to SAML (or the other way round).
- Sessions slide by `SESSION_IDLE_TTL` (default 7 days) on every refresh and end at the latest `SESSION_ABSOLUTE_TTL` (default 30 days) after the sign-in.

**What ends sessions**

| Event                                                       | Refresh sessions + access tokens | Identity app sessions | Personal access tokens |
| ----------------------------------------------------------- | -------------------------------- | --------------------- | ---------------------- |
| Logout (`POST /api/auth/logout`)                            | current session only             | kept                  | kept                   |
| Logout everywhere (`invalidateAllSessions: true`)           | all                              | all                   | all revoked            |
| Password reset, admin lock                                  | all                              | all                   | all revoked            |
| Password change (self-service or by an admin)               | all (current one re-issued)      | all                   | kept                   |
| Authenticator / email 2FA change, admin authenticator reset | all (current one re-issued)      | kept                  | kept                   |
| Security key added / removed, admin security key reset      | all (current one re-issued)      | kept                  | kept                   |

Access tokens carry `sid`: once a session is revoked, its access tokens are refused at once on HTTP (revocation lookups are cached in-process for up to 30 seconds; revocations made by the same process apply immediately). WebSockets authenticate once at the handshake; interactive sockets are re-checked every `SOCKET_MACHINE_SESSION_REVALIDATE_MS` (default 60 s: user locked or deleted, token version, revoked `jti`, revoked session) and closed when the check fails. They are **not** closed merely because the 15-minute access token expired; the consoles reconnect with a fresh token.

**Configuration**

| Variable                   | Default                   | Description                                                                                                  |
| -------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `JWT_SECRET`               | (required)                | HS256 key; at least 32 characters outside tests                                                              |
| `JWT_ISSUER`               | `forepath`                | `iss` of app-signed JWTs (signed and required)                                                               |
| `JWT_AUDIENCE`             | `agenstra`                | `aud` of app-signed JWTs (signed and required). Products sharing a `JWT_SECRET` must use different audiences |
| `CSRF_SECRET`              | derived from `JWT_SECRET` | Key of the session CSRF tokens (at least 32 characters when set)                                             |
| `SESSION_IDLE_TTL`         | `7d`                      | Sliding session lifetime (seconds or `s` / `m` / `h` / `d`)                                                  |
| `SESSION_ABSOLUTE_TTL`     | `30d`                     | Maximum session lifetime from the sign-in                                                                    |
| `SESSION_COOKIE_SAMESITE`  | `Strict`                  | `Strict`, `Lax` or `None` (cross-site deployments; requires HTTPS)                                           |
| `APP_SESSION_ABSOLUTE_TTL` | `90d`                     | Maximum lifetime of an identity app session from its code exchange; refreshes never extend it                |

Tokens issued before this session model (7-day JWTs without `iss` / `aud`) are rejected after the upgrade; users sign in again once.

### Console session in the browser

Applies to the **users** and **saml** modes (console and desktop console):

- **Access token in memory only**: the short-lived access JWT (`expires_in`, 15 minutes) lives in the page's memory. It is never written to `localStorage` / `sessionStorage`; tokens left there by older versions are deleted on start
- **Refresh token**: an `HttpOnly` cookie on the API host that scripts cannot read. Login, the SAML code exchange, password change, TOTP confirm / disable and logout are sent with credentials so the API can set or clear it. The desktop consoles cannot keep a cross-site cookie: they send `X-Session-Transport: body`, receive `refresh_token` in the response and keep it in OS-protected storage through the Electron preload
- **Cross-site API**: browsers only send the `SameSite` refresh cookie when the console and the API are same-site (same scheme and registrable domain, e.g. `console.example.com` and `api.example.com`, or `localhost:4100` and `localhost:3100`). When the configured API is cross-site (a different registrable domain, a different scheme, or the local console containers calling `http://host.docker.internal:3100` from `http://localhost:4100`), the console uses the body transport instead and keeps the refresh token per tab in `sessionStorage` (`fp-session-refresh`): reloads of that tab stay signed in, new tabs sign in again. Unlike the cookie, scripts on the page can read that token, so same-site hosting is the recommended topology. Duplicated tabs hand rotated refresh tokens over through the `BroadcastChannel`
- **CSRF token**: returned as `csrf_token` and kept in `localStorage` (`fp-session-csrf`). It is not a credential on its own (it only works together with the `HttpOnly` cookie), and new tabs and reloads need it to refresh the session. It is sent as `X-CSRF-Token` on `POST /api/auth/refresh` and logout
- **Refresh**: about 30 seconds before the access token expires, the next request or socket (re)connect calls `POST /api/auth/refresh` once per tab; tabs serialize refreshes with a Web Lock and share new access tokens over a `BroadcastChannel`, so they do not all refresh at once. After a reload, one refresh restores the session from the cookie (only when a CSRF token hints at a session)
- **Session end**: `401 SESSION_REFRESH_INVALID` (expired, revoked or reused refresh token) or `403 CSRF_INVALID` ends the session in every tab and returns to the login page. Logout in one tab logs out the other tabs too
- **Login 2FA**: while the second factor is pending, the password stays in memory only; after a reload the user signs in again
- **Step-up**: creating a personal access token asks for the current password and, when login 2FA is enrolled, a current code or security key; disabling the authenticator app needs the current password and a code; adding a security key (when a strong factor exists) or removing one needs the current password and a current second factor. In saml mode the API answers `401 STEP_UP_REQUIRED` when the session is older than 10 minutes, and the console offers to sign in again

### Email Confirmation

- 6-character alphanumeric confirmation codes
- Codes expire after use
- Prevents unauthorized account creation

### Brute-force protection

In addition to the per-address rate limits (login, refresh, registration, email confirmation, password reset request and reset are limited per client address), every account has its own failure counters:

- Password sign-in (and the current-password checks of authenticated actions), second factor (TOTP and email codes, security key assertions), password reset codes and email confirmation codes each lock after 5 consecutive failures: 1 minute, then 2, 4, … minutes, at most 1 hour. A success resets the counter; a password reset also resets the password counter. While locked, the API answers `429` with `code: AUTH_THROTTLED` and `retryAfterSeconds` without checking the credential
- Unknown accounts, wrong passwords and external (OIDC / SAML) accounts all answer `Invalid email or password` after the same bcrypt work; locked and unconfirmed accounts are only reported after a correct password. Password reset requests answer the same way for every address and cost the same hashing work. Registration still answers `409` for an existing email (the console relies on it)
- Password reset and second-factor emails: at most one per minute and five per hour per account; within the limit nothing new is sent and the code sent before stays valid
- Authenticator codes are single use: the time step of the last accepted code is stored and the same or an older step is rejected
- Email confirmation codes expire after 24 hours
- Passwords are limited to 128 characters

### Security keys and passkeys (WebAuthn)

Users mode offers three second factors: email codes, an authenticator app (TOTP) and **security keys / passkeys** through the WebAuthn standard: hardware keys (USB, NFC, Bluetooth), platform authenticators such as Windows Hello and Touch ID, and synced passkeys.

- **Offered factors**: the strong factors the account has enrolled, security keys first, then the authenticator app. The user can switch between them on the verification screen. Email codes are only used when no strong factor is enrolled (forced by default or opted in), as before; backup codes are offered last (see [Backup codes](#backup-codes))
- **Several keys**: up to 10 named credentials per account (Security settings: add, rename, remove; device kind and last use are shown)
- **Adding** needs the current password and, when the account already has a strong factor, a current second factor; the browser then creates the credential (no attestation is requested). **Removing** needs the current password and a current second factor. Both end the user's other sessions and re-issue the current one
- **Login and step-up**: `POST /api/auth/login` (and PAT step-ups, app authorization) without a proof answers `401 LOGIN_2FA_REQUIRED` with `method` (preferred), `methods` and `webauthn` (request options for `navigator.credentials.get()`). The client answers with `method: "webauthn"` and `webauthn` (the browser's `AuthenticationResponseJSON`), or with `method: "totp"` and `code`. A bare `code` without `method` is still accepted (authenticator app when enrolled, otherwise email)
- **Challenges** are random, single use, bound to the user and to the purpose (login, step-up, app authorization, registration) and expire after 5 minutes; only their SHA-256 hash is stored. Request options are only issued after the password was verified
- **Verification**: origin (`WEBAUTHN_ORIGINS`, default `CORS_ORIGIN`) and RP ID (`WEBAUTHN_RP_ID`, default the hostname of the first usable origin) must match; the credential must belong to the account; the signature counter advances with a compare-and-set, a counter that goes back is rejected (cloned authenticator). Failures count towards the second-factor lock
- **Origins**: only `https://` origins and `http://localhost` (development) can use WebAuthn; IP-address origins cannot be a relying party. Consoles on several subdomains share credentials when `WEBAUTHN_RP_ID` is set to the common parent domain
- **Desktop apps**: the desktop consoles serve the UI from `http://127.0.0.1:<port>`, which cannot be a relying party, so security keys are web-only. The desktop apps use the account's other strong factor; accounts whose only strong factor is a security key are warned in Security settings and sign in with the web console
- **Not configured**: without a usable origin the API reports `webauthnAvailable: false` and offers no enrollment. Accounts whose only strong factor is a security key then get `503` on sign-in instead of falling back to email codes
- **External identity providers** (OIDC / SAML): no local second factor, as for the authenticator app; the identity provider owns MFA
- **Admin reset**: `DELETE /api/users/:id/2fa/webauthn` removes every security key of the user (managers: regular users only), ends the user's sessions and publishes `user.updated` with `changed: ["webauthn_reset"]`

### Backup codes

Single-use **backup codes** sign the user in (and confirm step-ups) when the other second factor is not at hand, e.g. a lost phone, or a security-key-only account in a desktop app.

- **Codes**: 10 codes in the form `XXXXX-XXXXX` (unambiguous alphabet without `0`/`O`, `1`/`I`), stored only as salted scrypt hashes. Each works once; creating new codes replaces all earlier ones
- **Where**: offered as the last method (`backup_code`) everywhere a second factor is asked (login, personal access token step-ups, adding / removing security keys, app authorization, rotating the codes) while the account has a second factor and unused codes. Send `method: "backup_code"` with `code` (a bare 10-character `code` is recognized as well). Wrong codes count towards the second-factor lock
- **Creating / rotating** (`POST /api/auth/2fa/backup-codes`): the current password and a current second factor (`401 STEP_UP_REQUIRED` / `STEP_UP_2FA_REQUIRED` otherwise). The response contains the codes once; the console shows them with copy and download and keeps them out of any store
- **Enforced 2FA**: the 2FA status reports `backupCodesSetupRequired` until the user has codes. After each sign-in without codes the console opens the backup codes page (once the regular post-login page is known, which stays the return target). The user creates the codes there without a further proof (only for a session younger than 10 minutes and only when the account has no codes yet) or skips for now, accepting the risk; the security settings create them at any time
- **Security settings**: remaining count (warning at 2 or fewer), create new codes after the identity confirmation
- **Notifications**: a security email when a code was used (with the number left) and when the codes were replaced. No webhook event
- **Security keys without WebAuthn configuration**: accounts whose only strong factor is a security key can still sign in with a backup code (never with email codes)

### Step-up for personal access tokens

Creating a personal access token, or adding scopes to one, needs a fresh proof of the user:

- **users** mode: `currentPassword` in the request body (missing: `401 STEP_UP_REQUIRED`), plus the second factor when the account has one: `code` (with `method: totp|email`) or `webauthn` (with `method: webauthn`). Without it the API answers `401 STEP_UP_2FA_REQUIRED` with `method`, `methods` and, for security keys, `webauthn` request options (an email code is sent like on login); a wrong proof answers `401 STEP_UP_2FA_INVALID` with fresh options
- **saml** mode: the sign-in of the current session must be younger than 10 minutes, otherwise `401 STEP_UP_REQUIRED` (`method: reauthenticate`): sign in again
- **oidc** mode: no local step-up (the identity provider owns re-authentication)

Disabling the authenticator needs the current code and the current password; disabling email 2FA needs the current password.

### Rate Limiting

- All endpoints are rate-limited
- Prevents brute force attacks
- Configurable limits per endpoint

## API Endpoints

### Authentication Endpoints (Public)

- `POST /api/auth/login` - Login with email/password (console; PATs rejected)
- `POST /api/auth/token` - Exchange personal access token for machine JWT (`amr: pat`)
- `POST /api/auth/register` - Register new user (returns 503 when `DISABLE_SIGNUP=true`)
- `POST /api/auth/confirm-email` - Confirm email with 6-character code
- `POST /api/auth/request-password-reset` - Request password reset
- `POST /api/auth/reset-password` - Reset password with code
- `POST /api/auth/change-password` - Change password (authenticated; re-issues the session)
- `POST /api/auth/refresh` - Rotate the refresh token, new access token (users and saml auth; cookie + `X-CSRF-Token`, or body transport)
- `GET /api/auth/2fa` - Second-factor status (`methods`, `totpEnabled`, `webauthnEnabled`, `webauthnAvailable`, `backupCodesRemaining`, `backupCodesSetupRequired`, …; password session)
- `POST /api/auth/2fa/backup-codes` - Create or rotate backup codes (returns them once; `currentPassword` and a second factor, except the first codes right after sign-in)
- `GET /api/auth/2fa/webauthn/credentials` - List own security keys (password session)
- `POST /api/auth/2fa/webauthn/registration/options` - Creation options for a new security key (`currentPassword`, plus the second factor when strong; password session)
- `POST /api/auth/2fa/webauthn/registration` - Store the new security key (`name`, `response`; re-issues the session)
- `PATCH /api/auth/2fa/webauthn/credentials/:id` - Rename a security key
- `DELETE /api/auth/2fa/webauthn/credentials/:id` - Remove a security key (`currentPassword` and a second factor; re-issues the session)
- `POST /api/auth/logout` - Log out: revokes the current session and clears the refresh cookie; `invalidateAllSessions: true` ends every session, app session and PAT (users and saml auth)

### SAML Endpoints (Public, saml mode only)

- `GET /api/auth/saml/login` - Start sign-in (`code_challenge`, `redirect`); redirects to the IdP
- `POST /api/auth/saml/acs` - Assertion Consumer Service; redirects to the console callback with a one-time code
- `POST /api/auth/saml/token` - Redeem `{ code, codeVerifier }` for a session (same response and refresh transport as login)
- `GET /api/auth/saml/metadata` - SP metadata XML

### Personal Access Token Endpoints (Password session)

- `GET /api/auth/token-scopes` - Grantable scopes for the current user
- `GET /api/auth/tokens` - List own tokens
- `POST /api/auth/tokens` - Create token (plaintext returned once; step-up required)
- `PATCH /api/auth/tokens/:id` - Update own token name and scopes (secret unchanged; adding scopes needs a step-up)
- `DELETE /api/auth/tokens/:id` - Revoke own token
- `GET /api/users/:userId/tokens` - List tokens for a user (admin)
- `DELETE /api/users/:userId/tokens/:tokenId` - Revoke a user's token (admin)

### App Endpoints

| Method   | Path                         | Auth                        | Purpose                                        |
| -------- | ---------------------------- | --------------------------- | ---------------------------------------------- |
| `POST`   | `/auth/apps/token`           | Public (app id + secret)    | Exchange code / refresh token for access token |
| `GET`    | `/auth/apps/authorize`       | Interactive session         | Grant page data                                |
| `POST`   | `/auth/apps/authorize`       | Interactive session (+ 2FA) | Approve or deny; returns redirect to the app   |
| `GET`    | `/auth/apps/grants`          | Interactive session         | Own authorized apps                            |
| `DELETE` | `/auth/apps/grants/:grantId` | Interactive session         | Revoke own authorization                       |
| `GET`    | `/apps`                      | Admin, interactive session  | List apps                                      |
| `POST`   | `/apps`                      | Admin, interactive session  | Create app (secret returned once)              |
| `PATCH`  | `/apps/:id`                  | Admin, interactive session  | Update app                                     |
| `DELETE` | `/apps/:id`                  | Admin, interactive session  | Delete app with all authorizations             |
| `POST`   | `/apps/:id/secret`           | Admin, interactive session  | Regenerate secret (returned once)              |
| `GET`    | `/apps/:id/grants`           | Admin, interactive session  | List user authorizations                       |
| `DELETE` | `/apps/:id/grants`           | Admin, interactive session  | Revoke all authorizations                      |
| `DELETE` | `/apps/:id/grants/:grantId`  | Admin, interactive session  | Revoke one authorization                       |

### User Management Endpoints (Admin Only)

- `GET /api/users` - List users
- `POST /api/users` - Create user
- `GET /api/users/:id` - Get user
- `POST /api/users/:id` - Update user
- `DELETE /api/users/:id` - Delete user
- `POST /api/users/:id/lock` - Lock user account
- `POST /api/users/:id/unlock` - Unlock user account
- `POST /api/users/:id/confirm-email` - Confirm user email without a code
- `DELETE /api/users/:id/2fa/totp` - Remove the user's authenticator app
- `DELETE /api/users/:id/2fa/webauthn` - Remove all of the user's security keys and passkeys

## Authentication Flow Diagram

```mermaid
flowchart TB
    subgraph AUTH["Authentication Methods"]
        direction TB
        AUTH_METHOD["AUTHENTICATION_METHOD env"]
        AUTH_METHOD --> API_KEY["api-key"]
        AUTH_METHOD --> MTLS["mtls"]
        AUTH_METHOD --> OIDC["oidc"]
        AUTH_METHOD --> SAML["saml"]
        AUTH_METHOD --> USERS["users"]
    end

    subgraph API_KEY_FLOW["API Key Flow"]
        API_KEY --> AK1["STATIC_API_KEY required"]
        AK1 --> AK2["Authorization: Bearer &lt;key&gt; or ApiKey &lt;key&gt;"]
        AK2 --> AK3["Always admin rights"]
    end

    subgraph MTLS_FLOW["mTLS Flow"]
        MTLS --> MT1["MTLS_CA_CERT required"]
        MT1 --> MT2["TLS client certificate or Authorization: Certificate &lt;assertion&gt;"]
        MT2 --> AK3
    end

    subgraph OIDC_FLOW["OIDC Flow"]
        OIDC --> KC1["Access token verified (JWKS / introspection)"]
        KC1 --> KC2["Identity linked to users table"]
        KC2 --> KC3["First user = admin, rest = user"]
    end

    subgraph SAML_FLOW["SAML Flow"]
        SAML --> SF1["Signed assertion at /api/auth/saml/acs"]
        SF1 --> SF2["One-time code + PKCE exchange"]
        SF2 --> SF3["Session JWT (amr: saml)"]
        SF1 --> KC2
    end

    subgraph USERS_FLOW["Users Flow (Built-in)"]
        USERS --> UF1["JWT-based auth"]
        UF1 --> UF2["Register / Login / Confirm Email"]
        UF2 --> UF2a["DISABLE_SIGNUP: register returns 503"]
        UF2 --> UF3["Password reset support (6-char alphanumeric code via email)"]
        UF3 --> UF4["First user = admin, rest = user"]
        UF4 --> UF5["Admin CRUD for users"]
        UF5 --> UF6["Admin create/email change: confirmation email sent"]
        UF5 --> UF7["Admin lock/unlock user accounts"]
        UF2 --> UF8["Login denied when account is locked (locked_at not null)"]
    end
```

## Registration Sequence Diagram

```mermaid
sequenceDiagram
    participant User
    participant Frontend
    participant Backend
    participant Email

    alt Signup Enabled
        User->>Frontend: Register (email, password)
        Frontend->>Backend: POST /api/auth/register
        Backend->>Backend: Check DISABLE_SIGNUP
        Backend->>Backend: Create user account
        alt First User
            Backend->>Backend: Auto-confirm, assign admin role
            Backend-->>Frontend: 201 {user, message: "Account created"}
        else Subsequent User
            Backend->>Backend: Generate 6-char code
            Backend->>Email: Send confirmation code
            Backend-->>Frontend: 201 {user, message: "Check email"}
        end
    else Signup Disabled
        User->>Frontend: Register (email, password)
        Frontend->>Backend: POST /api/auth/register
        Backend->>Backend: Check DISABLE_SIGNUP=true
        Backend-->>Frontend: 503 Service Unavailable
        Frontend->>User: Show error: "Signup is disabled"
    end
```

## Per-Client Permissions

When using **users**, **oidc** or **saml** authentication, access to clients is controlled by per-client permissions. Users can be assigned to clients with roles (admin/user). In **api-key** and **mtls** mode, users do not play a role and all permission checks are bypassed.

See **[Client Management](./client-management.md#per-client-permissions)** for details on access control rules and managing client users.

## Migrating from `keycloak`

The `keycloak` method was replaced by the provider-agnostic `oidc` method (Keycloak remains a supported OIDC and SAML identity provider). `AUTHENTICATION_METHOD=keycloak` now fails at boot.

| Before                                                         | After                                                              |
| -------------------------------------------------------------- | ------------------------------------------------------------------ |
| `AUTHENTICATION_METHOD=keycloak`                               | `AUTHENTICATION_METHOD=oidc`                                       |
| `KEYCLOAK_AUTH_SERVER_URL` + `KEYCLOAK_REALM`                  | `OIDC_ISSUER=<KEYCLOAK_AUTH_SERVER_URL>/realms/<realm>`            |
| `KEYCLOAK_CLIENT_ID` / `KEYCLOAK_CLIENT_SECRET`                | `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET`                            |
| `KEYCLOAK_TOKEN_VALIDATION`                                    | `OIDC_TOKEN_VALIDATION` (`ONLINE` / `OFFLINE`; `NONE` was removed) |
| `KEYCLOAK_SERVER_URL`                                          | removed (use `OIDC_DISCOVERY_URL` if the API needs another URL)    |
| Console `{ type: 'keycloak', authServerUrl, realm, clientId }` | `{ type: 'oidc', issuer, clientId }`                               |

Database migrations rename `users.keycloak_sub` to `external_subject` with `external_provider = 'oidc'`, so linked users keep their accounts (the Keycloak `sub` is unchanged).

Controller → agent-manager clients: authentication type `keycloak` becomes `oidc`, `keycloak_client_id` / `keycloak_client_secret` become `oidc_client_id` / `oidc_client_secret`, and the per-client realm is folded into `oidc_issuer` (`<KEYCLOAK_AUTH_SERVER_URL>/realms/<realm>`) only when `KEYCLOAK_AUTH_SERVER_URL` is still set while the migration runs; otherwise `oidc_issuer` stays empty and the controller's `OIDC_ISSUER` applies. Agent-managers previously running implicit keycloak mode need `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` (and ideally `OIDC_AUTHORIZED_PARTIES`). Migrated issuers equal to `OIDC_ISSUER` (when set while migrating) are stored as NULL and follow `OIDC_ISSUER`; other internal issuer URLs must be listed in `OIDC_TRUSTED_CLIENT_ISSUERS`, otherwise the client-endpoint SSRF policy (public addresses, allowlist, https in production) applies to them.

## Related documentation

- **[Environment Configuration](../deployment/environment-configuration.md)** Environment variable reference
- **[Security (Accepted risks)](../security/accepted-risks.md)** **AR-003** (implicit authentication method resolution when `AUTHENTICATION_METHOD` is unset)
- **[Security (Operational hardening)](../security/operational-hardening.md)** Backend authentication resolution behavior
- **[Client Management](./client-management.md)** Per-client permissions and user management
- **[Backend Agent Controller Application](../applications/backend-agent-controller.md)** Backend authentication implementation
- **[Frontend Agent Console Application](../applications/frontend-agent-console.md)** Frontend authentication UI

---

_For detailed API specifications, see the application and API reference docs linked below._
