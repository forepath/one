<!-- nav: Authentication -->

# Authentication

Authentication system supporting multiple methods with configurable user registration for the billing console and billing manager API.

## Overview

Decabill supports five authentication methods:

- **API Key Authentication** Static API key for automation and operator scripts
- **mTLS Authentication** Client certificates of a CA you control; full access like the API key
- **OIDC Authentication** Any OpenID Connect provider (for example Keycloak)
- **SAML Authentication** SAML 2.0 single sign-on
- **Users Authentication** Built-in user registration with JWT

Each method is configured via environment variables on the billing manager. The billing console runtime config must match the backend method.

## Authentication Methods

### API Key Authentication

Simple authentication using a static API key. Suitable for automation, CI, and single-operator deployments.

**Configuration**:

```bash
AUTHENTICATION_METHOD=api-key
STATIC_API_KEY=your-secure-api-key-here
```

When `STATIC_API_KEY` is set and `AUTHENTICATION_METHOD` is unset, the backend may infer api-key mode. See [Security - Operational hardening](../security/operational-hardening.md) for resolution behavior.

**Features**:

- All requests require `Authorization: Bearer <key>` or `Authorization: ApiKey <key>` header
- API key authentication grants admin rights on billing admin routes
- No interactive user identity; WebSocket dashboard status is rejected (see [Real-time Status](./real-time-status.md))
- Combine with [Multi-tenancy](./multi-tenancy.md) and optional `STATIC_API_KEY_TENANT_ID`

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

**Security notes**:

- Use a CA **dedicated to API clients**: every certificate it issues is an administrator. Restrict shared CAs with `MTLS_ALLOWED_FINGERPRINTS` / `MTLS_ALLOWED_SUBJECTS`.
- Revocation is not fetched (no CRL / OCSP): prefer short-lived certificates, and list compromised ones in `MTLS_REVOKED_FINGERPRINTS`.
- Never give a reverse proxy an upstream client certificate issued by the trusted CA: with the native listener every request forwarded over that connection would be authenticated as the proxy.
- A certificate assertion is a bearer credential for its short lifetime (≤ `MTLS_ASSERTION_MAX_LIFETIME`); set `MTLS_ASSERTION_AUDIENCE` when several APIs trust the same CA. Unlike a static API key, it expires on its own and the private key never leaves the client.
- Rejections answer `401 Missing client certificate` / `401 Invalid client certificate`; the reason (expired, untrusted, revoked, …) is only logged.

### OIDC Authentication

Provider-agnostic OpenID Connect (any compliant IdP, for example Keycloak, Entra ID, Okta, Auth0, Authentik). The API acts as an OAuth 2.0 resource server and validates access tokens; the billing console signs in with Authorization Code + PKCE.

**Configuration**:

```bash
AUTHENTICATION_METHOD=oidc
OIDC_ISSUER=https://idp.example.com/realms/decabill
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

Billing console runtime config (public SPA client, Authorization Code + PKCE):

```json
{ "authentication": { "config": { "type": "oidc", "issuer": "https://idp.example.com/realms/decabill", "clientId": "console", "scope": "openid profile email" } } }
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

Billing console runtime config: `{ "authentication": { "config": { "type": "saml" } } }`.

**Flow**:

1. The console creates a PKCE verifier and opens `GET /api/auth/saml/login?code_challenge=…&redirect=/path`.
2. The IdP posts the response to `POST /api/auth/saml/acs`; the API validates signature, audience (SP entity id), `InResponseTo` (consumed once; unsolicited / IdP-initiated responses are rejected) and assertion replay.
3. The API redirects to `SAML_FRONTEND_CALLBACK_URL?code=…` with a single-use code (60 s).
4. The console redeems it at `POST /api/auth/saml/token` with `{ "code", "codeVerifier" }` and receives the session JWT.

Multi-tenant APIs: the browser redirect to `GET /api/auth/saml/login` cannot carry `X-Tenant`, so the console passes `tenant=<id>` (validated against `TENANTS` like the header). The tenant is bound to the single-use relay state and restored at the ACS; the code exchange then requires the same tenant (`X-Tenant`).

`GET /api/auth/saml/metadata` serves SP metadata for IdP configuration. Logout uses `POST /auth/logout` as in users mode. Password login, registration and local 2FA endpoints are not available. Identity mapping, roles, locking and tenants work as in OIDC mode (`external_provider = saml`, `external_subject` = NameID).

### Users Authentication

Built-in user registration and authentication with JWT tokens.

**Configuration**:

```bash
AUTHENTICATION_METHOD=users
JWT_SECRET=your-jwt-secret-key
DISABLE_SIGNUP=false
DISABLE_FORCE_LOGIN_2FA=false
PRODUCT_NAME=Decabill  # Issuer label on TOTP QR / authenticator entries (default: Forepath)
WEBAUTHN_RP_ID=example.com  # Optional: WebAuthn relying party ID (default: hostname of the first usable WEBAUTHN_ORIGINS / CORS_ORIGIN entry)
WEBAUTHN_ORIGINS=https://billing.example.com  # Optional: console origins allowed for security keys (default: CORS_ORIGIN)
```

**Features**:

- User registration with email and password
- Email confirmation with 6-character alphanumeric codes (consumed atomically; single-use under concurrency)
- Password reset functionality (reset codes consumed atomically; single-use under concurrency)
- JWT-based authentication (7-day expiry)
- **Login 2FA** (forced by default): email OTP unless authenticator enrolled; set `DISABLE_FORCE_LOGIN_2FA=true` for opt-in only. Email OTP codes are consumed atomically (single-use under concurrency).
- Self-service authenticator, security keys and passkeys (WebAuthn) and email 2FA; admins can remove a user's authenticator or security keys; see [Security keys and passkeys (WebAuthn)](#security-keys-and-passkeys-webauthn)
- Self-service password change under Security settings (current password, new password, confirmation; own account only)
- TOTP QR / authenticator account name uses `PRODUCT_NAME` (falls back to `Forepath`) plus the user email
- First registered user gets admin role
- Admin user management (CRUD, lock, unlock)
- Optional signup disable for controlled onboarding
- **Personal access tokens (PATs)** for machine/API automation (see below)

### Personal access tokens (users, oidc and saml modes)

User-bound tokens for scripts and CI (for example usage recording). They are **not** a billing-console login password. **Not available** when `AUTHENTICATION_METHOD=api-key` or `mtls`.

| Concern                  | Behavior                                                                                                                                                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Create / update / revoke | Console **Access Tokens** page (`/settings/tokens`); interactive console session only (password, OIDC or SAML session)                                             |
| Exchange                 | `POST /auth/token` with `{ "token": "fp_pat_…" }` only (no email) → JWT with `amr: ["pat"]` and `scopes`                                                           |
| Raw PAT bearer           | Only on the [MCP server](./mcp-server.md) (`/api/mcp`): `Authorization: Bearer fp_pat_…` is exchanged in-process like `POST /auth/token`; rejected everywhere else |
| Console                  | Login rejects `fp_pat_` secrets; SPA rejects JWTs whose `amr` includes `pat`                                                                                       |
| WebSockets               | Only with the socket's `websocket:<socket>:read` scope; every event is capped by its domain scopes (see [WebSockets](#websockets))                                 |
| OIDC / SAML              | Local `users` row is linked on first sign-in (`external_subject`); PAT CRUD and exchange require `JWT_SECRET`                                                      |
| Scopes                   | `BILLING_PAT_SCOPES` (see [Scope model](#scope-model)); each enforced via `@RequireScopes`                                                                         |

Prefer PATs over a shared `STATIC_API_KEY` for multi-tenant automation (see accepted risk DR-002).

Updating a token changes **name** and **scopes** only; the secret is never rotated by update. Exchanged PAT JWTs embed `patId`; each request re-checks the PAT row so **revoke**, **expiry**, and **scope updates** take effect immediately. **Role demotion** also takes effect immediately: request roles come from the live DB user (not the JWT claim), admin-only scopes are stripped from the effective grant set, and changing a user’s role bumps `tokenVersion` so outstanding JWTs are rejected.

#### Scope model

Scopes follow `<resource>:<level>` with three hierarchical levels per resource (similar to GitHub token permissions):

| Level   | Grants                                                                                      | Implies            |
| ------- | ------------------------------------------------------------------------------------------- | ------------------ |
| `read`  | Read operations in non-admin scope                                                          | —                  |
| `write` | All other non-admin operations on the resource                                              | `read`             |
| `admin` | Operations reserved to admins and their console / API (admin or manager role also required) | `write` and `read` |

`:admin` scopes are only grantable to admins and managers and are stripped from the effective grant set when the user is neither. Routes without `@RequireScopes` reject PATs (fail-closed). Each operation's required scope is listed in the OpenAPI spec as the role name on its `bearerAuth` security requirement; when several are listed (e.g. `invoices:admin` and `letters:admin` for sending an invoice as a letter), the token needs all of them.

**Other users' records:** customer routes that also let admins act on records they do not own (backorder retry/cancel, invoice PDFs/create/void by subscription, project tickets, comments, attachments, milestones, time entries, project detail/summary) require the resource's `:admin` scope for PATs on the cross-owner path (e.g. `invoices:admin`, `subscriptions:admin`, `tickets:admin`, `projects:admin`). The route-level scope only covers the caller's own records; interactive admin sessions are unaffected.

| Resource              | Levels               | Covers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| --------------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `catalog`             | read / admin         | Service plans/types, order options, plan addons/meters, pricing preview; admin: catalog management (plans, types, addons, meters, scripts) and per-currency catalog price previews                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `subscriptions`       | read / write / admin | Subscriptions, items, servers, containers, backorders, availability, config changes; admin: all subscriptions and items, suspend / unsuspend services                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `dns`                 | read / write / admin | Own services' DNS (DNS add-on): zones, subdomains and records; write: records, claim subdomains, add, assign and remove own domains (own DNS accounts: `cloud_accounts`); admin: DNS zones, plan offers and every service's DNS                                                                                                                                                                                                                                                                                                                                                                      |
| `domains`             | read / write / admin | Registered domains (Domain add-on): own domains, endings, availability; write: nameservers, lock, privacy, DNSSEC, contacts, renew, retry; admin: domains of every customer. The transfer code needs a signed-in session                                                                                                                                                                                                                                                                                                                                                                             |
| `domain_contacts`     | read / write / admin | Contacts of domain owners (personal data); admin: contacts of every customer                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `orders`              | read / write / admin | Shop article orders; write: place and cancel own orders; admin: all article orders, confirm / decline                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `invoices`            | read / write / admin | Invoices and PDFs; write: pay; admin: manual invoices, issue, void, mark paid, send (email, spooled) and mark as sent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `customer_profile`    | read / write / admin | Own customer profile and auto-billing; admin: all customer profiles, their currency, custom data, trust score, VAT id revalidation and auto-billing                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `supplier_profile`    | admin                | Supplier profiles and contracts                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `employee_profile`    | admin                | Own employee profile (admins and managers); managing all employee profiles and internal hourly cost rates, revaluing hours (admin role only); with the admin role also unlocks internal costs (labour cost, margin, driver time cost) in project, overview, fleet and cost center statistics                                                                                                                                                                                                                                                                                                         |
| `supplier_invoices`   | admin                | Supplier (expense) invoices                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `usage`               | read / admin         | Usage summaries; admin: record usage, subscription meters and meter entries                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `promotions`          | read / write / admin | Validate and list promotions; write: redeem; admin: manage promotions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `offers`              | read / write / admin | Offers; write: accept/decline; admin: manage offers, send (email, spooled), mark as sent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `documents`           | read / write / admin | Signable documents: own documents (as signer, copy recipient or shared with the customer) and their PDFs; write: sign, decline, request codes, upload paper signatures for own parties; admin: documents, parties, links, send, void, resend, replace, deliver (with `letters:admin` for letters) and print (with `spooler:admin`), templates and building blocks, paper uploads on a signer's behalf, signing keys; publishing and signing keys need the admin role                                                                                                                                 |
| `letters`             | admin                | Physical letters through the postal provider (they cost money): required in addition to `invoices:admin` / `offers:admin` / `dunning:admin` for the send-letter actions; letters to-dos in the action center                                                                                                                                                                                                                                                                                                                                                                                         |
| `dunning`             | admin                | Dunning: levels, cases and proposals, issue / send / mark notices, pause, resume, waive charges, exclude customers; dunning to-dos in the action center                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `collection`          | admin                | Collection handover (transfers debtor data to an agency): hand over, retry, payouts, close, notes, case files; collection to-dos in the action center                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `spooler`             | admin                | Spooler: list jobs, download their files, retry and cancel; required in addition to the domain scope (`<domain>:admin`) for every `POST …/spool` route: printouts (labels, inventory documents, effort reports) and admin downloads and exports (invoice documents, dunning notices, collection case files, offers, supplier invoice documents, DATEV exports, accounting exports, receipts, statement files, VAT return CSVs, cost center journal CSVs, vehicle logbooks, accident reports, fleet files); acting on a job also needs the domain scope of its kind (see [Spooler](./spooler.md#api)) |
| `projects`            | read / admin         | Projects and summaries; admin: project management, effort reports, billing effort (time and travel), project statistics (internal costs in them need the admin role and `employee_profile:admin` as well)                                                                                                                                                                                                                                                                                                                                                                                            |
| `milestones`          | read / admin         | Project milestones; admin: create, update, lock, delete                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `time_entries`        | read / admin         | Project time entries; admin: create, update, delete                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `tickets`             | read / write / admin | Project tickets and activity; write: comments; admin: create, update, delete                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `attachments`         | read / admin         | Project ticket attachments; admin: upload, delete                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `billing`             | admin                | Billing summary, admin overview, capabilities, tax preview, bill-now, statistics, default document terms; reading exchange rates (`GET /admin/billing/exchange-rates*`)                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `settings`            | admin                | Tenant / global settings (`/admin/billing/settings*`): issuer, accounting, DATEV, document branding, terms and notes, numbering, currencies. Admin role only (not managers); setup to-dos in the action center                                                                                                                                                                                                                                                                                                                                                                                       |
| `exchange_rates`      | admin                | Exchange rate changes, which apply to every tenant: manual rates and ECB fetch (`POST /admin/billing/exchange-rates*`, `POST /admin/billing/accounting/fx-rates*`); reading stays with `billing:admin` / `accounting_audit:admin`                                                                                                                                                                                                                                                                                                                                                                    |
| `action_center`       | admin                | Action center view, silence and lift silences (admins and managers); each to-do group additionally needs its domain scope (e.g. setup items `settings:admin`, receivables `invoices:admin`)                                                                                                                                                                                                                                                                                                                                                                                                          |
| `notifications`       | read / write         | Own notification history (stored server events of the token user, every role): read = `GET /in-app-notifications`; write = mark read, remove and clear                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `inventory`           | admin                | Inventory: warehouses, compartments, articles, stock movements, withdrawal requests and their documents; inventory socket events                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `files`               | admin                | Managed storage file explorer: reads and downloads stored documents of **all** domains (invoices, offers, dunning notices, accounting exports, fleet and project files), so it reaches more than the matching domain scope; issue it only to tokens that may see every stored document                                                                                                                                                                                                                                                                                                               |
| `datev`               | admin                | DATEV exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `accounting_audit`    | admin                | Accounting read access: journal, ledgers, reports, statements, VAT returns, banking lists, exports (auditor / tax-advisor tokens)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `accounting`          | admin                | Accounting writes: bookings, imports, reconciliation, closing, charts, settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `cost_centers`        | admin                | Cost accounting: cost centers, default assignments, budgets, cost center journal, reallocations, allocation keys and runs, statistics                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `vehicles`            | admin                | Fleet: vehicles, summary, statistics, fuel and charging entries, maintenance, drivers and licence checks, accidents, photos and documents ([Vehicles and logbook](./vehicles.md#access))                                                                                                                                                                                                                                                                                                                                                                                                             |
| `vehicle_trips`       | read / admin         | Logbook; read: business trips of the caller's own projects (customers); admin: trips, revisions, tracks, GPX import, logbook PDF, map configuration and geocoding                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `vehicle_telematics`  | admin                | Telematics ingest only (`POST /admin/billing/vehicle-telematics/positions`): enough on its own for telematics tokens, which cannot read or change the logbook                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `websocket:billing`   | read                 | `socket/billing` (dashboard status, subscription meters)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `websocket:projects`  | read                 | `socket/projects` (project board events)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `websocket:inventory` | read                 | `socket/inventory` (inventory events; events also need `inventory:admin`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `websocket:live`      | read                 | `socket/live` (notices that an entry has changed; only for areas whose read scope the token has)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `users`               | admin                | User management                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `webhooks`            | admin                | Webhook endpoints                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `mcp`                 | write                | Access to the [MCP server](./mcp-server.md) for AI clients; the other scopes decide what the client may do. PATs only, not available to apps, and never part of "select all"                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `updates`             | admin                | Application update checks                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

Stored tokens were migrated to this model (`RefactorBillingPatScopes1793600000000`); legacy scopes that could only be mapped by granting additional writes were dropped, so affected tokens must be re-issued.

**Breaking change (scope split, no migration):** `settings:admin`, `exchange_rates:admin` and `vehicle_telematics:admin` were split off broader scopes. Tokens and app authorizations that used `billing:admin` for settings or exchange rate changes, `accounting:admin` for accounting exchange rate changes, or `vehicle_trips:admin` for telematics ingest get 403 on those routes and must be re-issued (or updated) with the new scope.

**Interactive-only routes:** token and app management (`/auth/tokens*`, `/apps*`), the MCP settings (`/mcp-settings*`) and the grant page routes (`/auth/apps/authorize`, `/auth/apps/grants*`) never accept PATs or app tokens, whatever their scopes.

#### WebSockets

PAT JWTs and app access tokens (machine tokens) may use the Socket.IO namespaces like console sessions, within the same constraints as the REST API. Interactive sessions are unaffected; `STATIC_API_KEY` still receives no user streams.

| Concern              | Behavior                                                                                                                                                                                                                                                                                                                                                         |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Connect              | `Authorization: Bearer <JWT>` and the tenant handshake as for console sessions, plus `websocket:<socket>:read` for that namespace; otherwise the handshake is rejected                                                                                                                                                                                           |
| Billing socket       | `subscribeDashboardStatus` / `subscribeSubscriptionMeters` need `subscriptions:read` and only cover the token user's subscriptions; admins' tokens watch other users' meters only with `usage:admin`                                                                                                                                                             |
| Projects socket      | `setProject` needs `projects:read`; admins' tokens need `projects:admin` for other users' projects. Board events need the resource scope (`tickets`, `milestones`, `time_entries`, `projects`): `:read` on own projects, `:admin` on others                                                                                                                      |
| Inventory socket     | `subscribeInventory` needs `websocket:inventory:read` and `inventory:admin`; every inventory event needs `inventory:admin`                                                                                                                                                                                                                                       |
| Action center socket | `socket/action-center` rejects machine tokens (PATs, app tokens) and the static API key; use `GET /admin/billing/action-center` with `action_center:admin` instead                                                                                                                                                                                               |
| Notifications socket | `socket/notifications` (`NOTIFICATIONS_WEBSOCKET_NAMESPACE`) carries the console's live notifications (toasts and notification center) and rejects machine tokens (PATs, app tokens), the static API key and locked accounts; webhooks are the machine alternative, and the stored history is readable via `GET /in-app-notifications` with `notifications:read` |
| Unlisted events      | Rejected inbound (`error`) and never delivered outbound                                                                                                                                                                                                                                                                                                          |
| Live checks          | Every inbound event re-validates the token like a REST request (revoke, scope change, lock, demotion, app authorization); listen-only sockets are re-checked every `SOCKET_MACHINE_SESSION_REVALIDATE_MS` (default 60 s). The socket is closed when the check fails or the JWT expires; reconnect with a fresh token                                             |

The per-event scope maps live in `billing-websocket.scopes.ts` (product) on top of the shared helpers in `@forepath/identity/backend`.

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

The console sidebar has two modes. **User** mode lists the customer pages (Dashboard, Orders, Promotions, Offers, Billing, Documents, Projects); the areas of the user's add-ons (dynamic add-on entries, see [Addons: Navigation entries](./addons.md#navigation-entries)) are not in the sidebar but in the dashboard's **Modules** tab next to **Services** (the tabs appear only while at least one add-on lists an area; on service and add-on pages **Orders** is highlighted); **Admin** mode shows **Dashboard** directly and groups the other administration pages into areas, each an item that opens a popover with its pages: **Sales** (Customers, Subscriptions, Goods, Backorders, Offers, Promotions), **Finance** (Billing, Dunning, Cost centers, Exchange rates, plus Accounting and DATEV when enabled), **Operations** (Projects, Suppliers, Inventory, Shipments, Vehicles, Files, Spooler), **Catalog** (Plans, Providers, Configs, Add-ons, Meters), **HR** (Employees; admins only), **Extensions** (pages of installed extensions and the admin areas of add-on modules; hidden while empty) and **System** (Users, Apps, Webhooks, Updates, Settings; managers do not see Apps and Settings). An area item is highlighted while one of its pages is open and carries the Updates badge of its pages; an area with a single visible page shows that page directly. Admins and managers switch with the **Mode** item at the bottom of the sidebar (a popover with _User_ and _Admin_, the active one marked); regular users only have user mode and see no Mode item. The Mode item has a slight primary tint that looks the same in both modes. Sidebar items and popover entries show their icon with the label next to it; the sidebar starts collapsed to the icons and the toggle at the bottom expands or collapses it (the choice is remembered in the browser). On small screens the sidebar shows only the icons and the toggle expands it over the page.

- Switching opens the home page of the chosen mode: the customer overview (`/dashboard`) in user mode, the admin overview (`/administration/overview`) in admin mode. The logo leads to the home page of the current mode.
- The mode follows the page: administration pages switch to admin mode, the other pages to user mode; the account pages (Security, Tokens, Apps) keep the current mode.
- After login (and for `/` or unknown URLs) the console opens the home page of the highest available mode: the admin overview for admins and managers, otherwise the customer overview (`/dashboard`).
- Deep links win: a page requested while signed out opens after the login (password, API key and mTLS logins resume same-app paths only; OIDC and SAML return through the identity provider), and the mode follows that page.

## Users Authentication Flow

### Registration

1. User registers with email and password
2. System checks if signup is enabled (`DISABLE_SIGNUP`)
3. If signup is disabled, registration returns 503 Service Unavailable
4. If enabled, user account is created in the current tenant (from `X-Tenant`):
   - First user in the tenant: auto-confirmed and assigned admin role
   - Subsequent users: receive confirmation code via email (queued delivery; see [Email notifications](./email-notifications.md)); admins can skip this, see [Admin-managed confirmation](#admin-managed-confirmation)

### Email Confirmation

1. User receives confirmation code via email
2. User submits email and code on the confirmation page
3. System validates the code and consumes it atomically (only one concurrent confirmation can succeed)
4. User can log in

If the confirmation page was closed before the code was entered, the confirmation email explains how to continue: sign in again with the same email address (the app returns to the confirmation page), or open `/confirm-email` and enter the email address with the code manually.

#### Admin-managed confirmation

Admins can create or re-address accounts without the emailed code flow, e.g. for users managed on their behalf who do not sign in yet:

- `POST /users` and `POST /users/{id}` accept `emailConfirmed` (default `false`): the email is confirmed immediately and no confirmation email is sent
- They also accept `sendConfirmationEmail` (default `true`): with `false` the account stays unconfirmed and no code is sent or stored
- On update, both options only apply when the email address changes
- `POST /users/{id}/confirm-email` confirms an unconfirmed email without a code and clears any outstanding code (idempotent)
- The user manager offers these as checkboxes in the create / edit dialogs and as a row or bulk **Confirm email** action
- Public registration (`POST /auth/register`) does not accept these options; omitting them keeps the default behaviour

Customer and supplier profiles have no email verification of their own (only VAT ID validation), so nothing needs confirming there.

### Login

1. User enters email and password
2. System validates credentials and tenant scope
3. System checks email confirmation and account lock state
4. JWT access token is issued; the console keeps it in memory only (never in web storage) and refreshes it through an `HttpOnly` refresh cookie (desktop consoles: `X-Session-Transport: body` and OS-protected storage). The CSRF token needed for the refresh is kept in `localStorage` (`fp-session-csrf`); it is not a credential on its own. Tabs share new access tokens and logouts over a `BroadcastChannel` and serialize refreshes with a Web Lock. During login 2FA the password stays in memory only (a reload asks to sign in again)
5. Token is included in subsequent HTTP and WebSocket requests

When credentials are valid but the email is not confirmed yet, login returns `401` with code `EMAIL_NOT_CONFIRMED` and the frontend redirects to `/confirm-email` with the email pre-filled.

### Password Reset

1. User requests password reset with email
2. System sends 6-character alphanumeric reset code via email
3. User submits email, code, and new password
4. System validates the code and consumes it atomically while updating the password (only one concurrent reset can succeed)

## Disabling Signup

When `DISABLE_SIGNUP=true`:

- `POST /auth/register` returns 503 with message "Signup is disabled"
- Admin user creation via `POST /users` remains available
- Billing console hides "Create an account" and redirects `/register` to login

Frontend runtime config should set `authentication.disableSignup` to match the backend.

## User Roles

### Admin Role

- Full access to billing admin routes under `/admin/billing/*`
- User management (create, read, update, delete, lock, unlock)
- Service type and service plan administration
- Manual invoice and customer profile administration

### Manager Role

Managers use the administration console and API like admins, with six exceptions that stay admin-only:

- tenant and global settings (`/administration/settings`, `/api/admin/billing/settings`)
- employee profiles (`/administration/employee-profiles`, `/api/admin/billing/employee-profiles`); managers can only read their own employee number
- internal costs from employee cost rates: statistics routes open to managers (projects, admin overview, fleet, cost centers) return their labour cost, margin and driver time cost fields as `null` for managers
- identity app management (`/apps`)
- publishing document templates and building blocks, and the document signing keys (`/api/admin/billing/signing-keys`: list, rotate the platform key, download the root certificates); managers manage drafts and send documents (see [Documents and e-signatures](./documents-and-signatures.md#roles-and-permissions))
- the accounts of managers and admins: managers see every account in the user manager but can only create regular users and only edit, lock, unlock, sign out everywhere, confirm, reset 2FA of, delete or revoke tokens of regular users. They cannot grant the manager or admin role (the API answers `403`)

Managers can be granted `:admin` PAT scopes; admin-only routes stay closed to them regardless of scopes. Only admins can assign the manager role.

**Billing power over every customer account.** The account restriction above covers identity accounts only. In billing, managers act on every customer record of the tenant exactly like admins: subscriptions, backorders, invoices, credit notes, payments, dunning and collection, offers, projects, suspensions and customer billing profiles. This includes the customer records of admin users: an admin owns billing records only as a customer (orders, invoices and profile in the customer pages), and the administration pages, used by admins and managers alike, manage all customers, admins included. Grant the manager role only to people trusted with the complete customer billing of the tenant.

### User Role

- Standard customer access: subscriptions, invoices, customer profile
- Cannot access admin routes
- Can change own password and update own profile

## Security Features

### Password Security

- Passwords hashed with bcrypt
- Minimum password length enforced
- Password confirmation required on registration

### Token Security

- Interactive access tokens expire after 15 minutes and are renewed through the refresh session (see [Session model](#session-model-users-and-saml-modes))
- Tokens include user ID, email, role, and a token version (`tv`) claim
- Each request verifies the user still exists, is not locked, and that the JWT token version matches `token_version` in the database
- **Logout** (`POST /auth/logout`) revokes the current JWT session by default; optional `invalidateAllSessions: true` ends every session
- **Password change** increments `token_version`, ends every other session and every app session and re-issues the current session; personal access tokens stay valid
- **Password reset** and **admin lock** end every session, app session and personal access token; **admin password updates** end sessions and app sessions
- OIDC mode: session lifecycle is managed by the IdP (with `OIDC_TOKEN_VALIDATION=ONLINE` revoked IdP sessions stop working immediately)
- SAML mode issues the same session JWT as users mode (`amr: ["saml"]`), so logout, token version and revocation apply
- OIDC and SAML modes apply the same lock check against the linked local user row
- SPA HTTP interceptor dispatches logout on 401 with session-ending messages

### Session model (users and saml modes)

Interactive sign-ins (password login, SAML code exchange) start a **session**: a row in `identity_refresh_sessions` whose id is the session id. Responses of `POST /auth/login`, `POST /auth/saml/token`, `POST /auth/refresh` and the routes that re-issue the session (change password, TOTP confirm / disable, email 2FA disable) carry:

| Field                | Description                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------------- |
| `access_token`       | HS256 JWT, 15 minutes, with `iss` / `aud` and `sid` (session id). Keep it in memory only                |
| `expires_in`         | Access token lifetime in seconds (`900`)                                                                |
| `csrf_token`         | Bound to the session; send it as `X-CSRF-Token` on `POST /auth/refresh` with the cookie transport       |
| `refresh_token`      | Only with the body transport (request header `X-Session-Transport: body`, used by the desktop consoles) |
| `refresh_expires_in` | Body transport only: seconds until the session's absolute expiry                                        |
| `user`, `message`    | As before (login / SAML / refresh return `user`; re-issuing routes return `message`)                    |

**Refresh token transport**

- **Cookie** (default): `Set-Cookie: __Host-fp_session=…; Path=/; Max-Age=<absolute remaining>; HttpOnly; Secure; SameSite=Strict`. On plain-HTTP hosts other than `localhost` / `127.0.0.1` (local stacks reached through a LAN address) the cookie is `fp_session` without `Secure` (`SameSite=None` falls back to `Lax` there); it is never used on HTTPS or when `NODE_ENV` is unset / `production` (behind a TLS-terminating proxy set `TRUST_PROXY` so the API sees HTTPS). Browsers must call the auth routes with credentials, and `CORS_ORIGIN` must list the console origins (CORS answers with credentials for an explicit origin list).
- **Body** (`X-Session-Transport: body`): `refresh_token` in the response body, no cookie; the client sends it as `{ "refresh_token": "…" }` to `POST /auth/refresh`. The desktop consoles keep it in OS-protected storage; browser consoles whose API is cross-site (different scheme or registrable domain, where browsers never send the `SameSite` cookie) keep it per tab in `sessionStorage` (`fp-session-refresh`). Same-site hosting of console and API (e.g. `console.example.com` + `api.example.com`) keeps the stronger `HttpOnly` cookie and is the recommended topology.

**`POST /auth/refresh`** (public, 30 requests per minute per address) rotates the refresh token on every call (atomic compare-and-set):

- Cookie transport: the request must carry an `Origin` from the CORS allowlist and the session's `X-CSRF-Token`, otherwise `403` with `code: CSRF_INVALID`.
- The token rotated away last is accepted for another 30 seconds (parallel tabs): it returns a new access token without a new refresh token and without `Set-Cookie`. Presenting it later, after the grace window, is treated as theft: the whole session is revoked (`reuse`).
- `401` with `code: SESSION_REFRESH_INVALID` (and the cookie cleared) when the token is unknown, expired, revoked or reused, or when the account may no longer sign in: deleted or locked user, other tenant, changed token version, password session after a switch to SAML (or the other way round).
- Sessions slide by `SESSION_IDLE_TTL` (default 7 days) on every refresh and end at the latest `SESSION_ABSOLUTE_TTL` (default 30 days) after the sign-in.

**What ends sessions**

| Event                                                          | Refresh sessions + access tokens | Identity app sessions | Personal access tokens |
| -------------------------------------------------------------- | -------------------------------- | --------------------- | ---------------------- |
| Logout (`POST /auth/logout`)                                   | current session only             | kept                  | kept                   |
| Logout everywhere (`invalidateAllSessions: true`)              | all                              | all                   | all revoked            |
| Password reset, admin lock                                     | all                              | all                   | all revoked            |
| Admin sign out everywhere (`POST /users/{id}/sessions/revoke`) | all                              | all                   | kept                   |
| Password change (self-service or by an admin)                  | all (current one re-issued)      | all                   | kept                   |
| Authenticator / email 2FA change, admin authenticator reset    | all (current one re-issued)      | kept                  | kept                   |
| Security key added / removed, admin security key reset         | all (current one re-issued)      | kept                  | kept                   |

Access tokens carry `sid`: once a session is revoked, its access tokens are refused at once on HTTP (revocation lookups are cached in-process for up to 30 seconds; revocations made by the same process apply immediately). WebSockets authenticate once at the handshake; interactive sockets are re-checked every `SOCKET_MACHINE_SESSION_REVALIDATE_MS` (default 60 s: user locked or deleted, token version, revoked `jti`, revoked session) and closed when the check fails. They are **not** closed merely because the 15-minute access token expired; the consoles reconnect with a fresh token.

**Configuration**

| Variable                   | Default                   | Description                                                                                                  |
| -------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `JWT_SECRET`               | (required)                | HS256 key; at least 32 characters outside tests                                                              |
| `JWT_ISSUER`               | `forepath`                | `iss` of app-signed JWTs (signed and required)                                                               |
| `JWT_AUDIENCE`             | `decabill`                | `aud` of app-signed JWTs (signed and required). Products sharing a `JWT_SECRET` must use different audiences |
| `CSRF_SECRET`              | derived from `JWT_SECRET` | Key of the session CSRF tokens (at least 32 characters when set)                                             |
| `SESSION_IDLE_TTL`         | `7d`                      | Sliding session lifetime (seconds or `s` / `m` / `h` / `d`)                                                  |
| `SESSION_ABSOLUTE_TTL`     | `30d`                     | Maximum session lifetime from the sign-in                                                                    |
| `SESSION_COOKIE_SAMESITE`  | `Strict`                  | `Strict`, `Lax` or `None` (cross-site deployments; requires HTTPS)                                           |
| `APP_SESSION_ABSOLUTE_TTL` | `90d`                     | Maximum lifetime of an identity app session from its code exchange; refreshes never extend it                |

Tokens issued before this session model (7-day JWTs without `iss` / `aud`) are rejected after the upgrade; users sign in again once.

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
- **Login and step-up**: `POST /auth/login` (and PAT step-ups, app authorization) without a proof answers `401 LOGIN_2FA_REQUIRED` with `method` (preferred), `methods` and `webauthn` (request options for `navigator.credentials.get()`). The client answers with `method: "webauthn"` and `webauthn` (the browser's `AuthenticationResponseJSON`), or with `method: "totp"` and `code`. A bare `code` without `method` is still accepted (authenticator app when enrolled, otherwise email)
- **Challenges** are random, single use, bound to the user and to the purpose (login, step-up, app authorization, registration) and expire after 5 minutes; only their SHA-256 hash is stored. Request options are only issued after the password was verified
- **Verification**: origin (`WEBAUTHN_ORIGINS`, default `CORS_ORIGIN`) and RP ID (`WEBAUTHN_RP_ID`, default the hostname of the first usable origin) must match; the credential must belong to the account; the signature counter advances with a compare-and-set, a counter that goes back is rejected (cloned authenticator). Failures count towards the second-factor lock
- **Origins**: only `https://` origins and `http://localhost` (development) can use WebAuthn; IP-address origins cannot be a relying party. Consoles on several subdomains share credentials when `WEBAUTHN_RP_ID` is set to the common parent domain
- **Desktop apps**: the desktop consoles serve the UI from `http://127.0.0.1:<port>`, which cannot be a relying party, so security keys are web-only. The desktop apps use the account's other strong factor; accounts whose only strong factor is a security key are warned in Security settings and sign in with the web console
- **Not configured**: without a usable origin the API reports `webauthnAvailable: false` and offers no enrollment. Accounts whose only strong factor is a security key then get `503` on sign-in instead of falling back to email codes
- **External identity providers** (OIDC / SAML): no local second factor, as for the authenticator app; the identity provider owns MFA
- **Admin reset**: `DELETE /users/{id}/2fa/webauthn` removes every security key of the user (managers: regular users only), ends the user's sessions and publishes `user.updated` with `changed: ["webauthn_reset"]`

### Backup codes

Single-use **backup codes** sign the user in (and confirm step-ups) when the other second factor is not at hand, e.g. a lost phone, or a security-key-only account in a desktop app.

- **Codes**: 10 codes in the form `XXXXX-XXXXX` (unambiguous alphabet without `0`/`O`, `1`/`I`), stored only as salted scrypt hashes. Each works once; creating new codes replaces all earlier ones
- **Where**: offered as the last method (`backup_code`) everywhere a second factor is asked (login, personal access token step-ups, adding / removing security keys, app authorization, rotating the codes) while the account has a second factor and unused codes. Send `method: "backup_code"` with `code` (a bare 10-character `code` is recognized as well). Wrong codes count towards the second-factor lock
- **Creating / rotating** (`POST /auth/2fa/backup-codes`): the current password and a current second factor (`401 STEP_UP_REQUIRED` / `STEP_UP_2FA_REQUIRED` otherwise). The response contains the codes once; the console shows them with copy and download and keeps them out of any store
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

- Authentication endpoints are rate-limited
- Prevents brute force attacks

## API Endpoints

### Authentication Endpoints (Public)

- `POST /auth/login` - Login with email and password (console; PATs rejected)
- `POST /auth/token` - Exchange personal access token for machine JWT (`amr: pat`)
- `POST /auth/register` - Register new user (503 when signup disabled)
- `POST /auth/confirm-email` - Confirm email with code
- `POST /auth/request-password-reset` - Request password reset
- `POST /auth/reset-password` - Reset password with code
- `POST /auth/change-password` - Change password (authenticated; re-issues the session)
- `POST /auth/refresh` - Rotate the refresh token, new access token (users and saml auth; cookie + `X-CSRF-Token`, or body transport)
- `GET /auth/2fa` - Second-factor status (`methods`, `totpEnabled`, `webauthnEnabled`, `webauthnAvailable`, `backupCodesRemaining`, `backupCodesSetupRequired`, …; password session)
- `POST /auth/2fa/backup-codes` - Create or rotate backup codes (returns them once; `currentPassword` and a second factor, except the first codes right after sign-in)
- `GET /auth/2fa/webauthn/credentials` - List own security keys (password session)
- `POST /auth/2fa/webauthn/registration/options` - Creation options for a new security key (`currentPassword`, plus the second factor when strong; password session)
- `POST /auth/2fa/webauthn/registration` - Store the new security key (`name`, `response`; re-issues the session)
- `PATCH /auth/2fa/webauthn/credentials/{id}` - Rename a security key
- `DELETE /auth/2fa/webauthn/credentials/{id}` - Remove a security key (`currentPassword` and a second factor; re-issues the session)
- `POST /auth/logout` - Log out: revokes the current session and clears the refresh cookie; `invalidateAllSessions: true` ends every session, app session and PAT (users and saml auth)

### SAML Endpoints (Public, saml mode only)

- `GET /auth/saml/login` - Start sign-in (`code_challenge`, `redirect`); redirects to the IdP
- `POST /auth/saml/acs` - Assertion Consumer Service; redirects to the console callback with a one-time code
- `POST /auth/saml/token` - Redeem `{ code, codeVerifier }` for a session (same response and refresh transport as login)
- `GET /auth/saml/metadata` - SP metadata XML

### Personal Access Token Endpoints (Password session)

- `GET /auth/token-scopes` - Grantable scopes for the current user
- `GET /auth/tokens` - List own tokens
- `POST /auth/tokens` - Create token (plaintext returned once; step-up required)
- `PATCH /auth/tokens/{id}` - Update own token name and scopes (secret unchanged)
- `DELETE /auth/tokens/{id}` - Revoke own token
- `GET /users/{userId}/tokens` - List tokens for a user (admin)
- `DELETE /users/{userId}/tokens/{tokenId}` - Revoke a user's token (admin)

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

- `GET /users` - List users
- `POST /users` - Create user
- `GET /users/{id}` - Get user
- `POST /users/{id}` - Update user
- `DELETE /users/{id}` - Delete user
- `POST /users/{id}/lock` - Lock user account
- `POST /users/{id}/unlock` - Unlock user account
- `POST /users/{id}/sessions/revoke` - Sign the user out everywhere: ends every interactive session and app session (personal access tokens stay valid); not for the own account, managers only for regular users; publishes `user.updated` with `changed: ["sessions_revoked"]`
- `POST /users/{id}/confirm-email` - Confirm user email without a code
- `DELETE /users/{id}/2fa/totp` - Remove the user's authenticator app
- `DELETE /users/{id}/2fa/webauthn` - Remove all of the user's security keys and passkeys

These routes need the `users:admin` scope. **Deleting an account referenced by billing.** `DELETE /users/{id}` answers `409` while invoices or subscriptions of the account exist; the response carries `blockers` (`{ "invoices": n, "subscriptions": n }`); neither the account nor its profiles are deleted. The customer and employee detail pages of the billing console offer these actions for the profile's account (see [Customer profiles](./customer-profiles.md#account-actions)).

See [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml) for request and response schemas.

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
        AK1 --> AK2["Authorization: Bearer or ApiKey header"]
        AK2 --> AK3["Admin rights on billing admin routes"]
        AK2 --> AK4["No WebSocket dashboard user stream"]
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
        KC2 --> KC4["tenant_id enforced per request"]
    end

    subgraph SAML_FLOW["SAML Flow"]
        SAML --> SF1["Signed assertion at /auth/saml/acs"]
        SF1 --> SF2["One-time code + PKCE exchange"]
        SF2 --> SF3["Session JWT (amr: saml)"]
        SF1 --> KC2
    end

    subgraph USERS_FLOW["Users Flow"]
        USERS --> UF1["JWT-based auth"]
        UF1 --> UF2["Register / Login / Confirm Email"]
        UF2 --> UF3["DISABLE_SIGNUP: register returns 503"]
        UF2 --> UF4["First user in tenant = admin"]
        UF4 --> UF5["Admin CRUD and lock/unlock"]
    end
```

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

## Related documentation

- **[Multi-tenancy](./multi-tenancy.md)** Tenant header and API key scope
- **[Environment Configuration](../deployment/environment-configuration.md)** Environment variable reference
- **[Security (Accepted risks)](../security/accepted-risks.md)** Authentication and tenant scope entries
- **[Backend Billing Manager](../applications/backend-billing-manager.md)** Backend authentication implementation
- **[Frontend Billing Console](../applications/frontend-billing-console.md)** Frontend authentication UI

---

_For detailed API specifications, see [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)._
