<!-- nav: Environment Configuration -->

# Environment Configuration

Complete reference for all environment variables used in Agenstra.

## Console settings overrides

Most agent controller settings below (everything except infrastructure, cryptography, authentication, CORS / rate limits, client endpoint SSRF guardrails, embedding model / dimensions and dynamic plugins) can be overridden in the agent console's admin mode under **Settings** (`/system-settings`). A sidebar groups them by category; each row shows whether the value comes from an override, the environment or the built-in default, and offers **Save** and **Reset to default**.

An override takes precedence over the environment variable. Resetting removes the override, so the environment variable applies again; the environment itself is never changed. Settings marked **Restart required** (scheduler intervals, values read at startup) apply after the controller processes restart. Other processes (API, scheduler, worker) pick up changes within `SETTINGS_OVERRIDES_REFRESH_INTERVAL_MS` (default `30000`). API: `GET/PUT/DELETE /api/admin/settings[/:settingKey]` (admins, scope `clients:admin`). Values are stored in `controller_settings_overrides`, encrypted with `ENCRYPTION_KEY` (AES-256-GCM); secret settings are write-only.

If somebody else changes the same value while you are editing it, nothing is overwritten: the console shows both values and you decide which one stays. Changes made by others appear on the open page by themselves, and your unsaved input is kept. API callers can send the field `version` of a setting in the header `X-Entry-Version`; if the setting has changed since, the answer is `409` with the code `ENTRY_CHANGED`.

## Backend Agent Controller

### Application Configuration

- `PORT` - HTTP API / Socket.IO / VNC port (default: `3100`). Socket.IO namespaces and `/socket/vnc` share this port; Engine.IO path `/socket.io/`; REST `/api/`.
- `WEBSOCKET_NAMESPACE` - Clients gateway namespace (default: `socket/clients`)
- `TICKETS_WEBSOCKET_NAMESPACE` - Tickets board namespace (default: `socket/tickets`)
- `KNOWLEDGE_WEBSOCKET_NAMESPACE` - Knowledge board namespace (default: `socket/pages`)
- `STATUS_WEBSOCKET_NAMESPACE` - Status notifications namespace (default: `socket/status`)
- `ACTION_CENTER_WEBSOCKET_NAMESPACE` - Action center namespace (default: `socket/action-center`); timing see below
- `STATUS_PROVISIONING_POLL_INTERVAL_MS` - Fast `socket/status` poll interval while environment create / update operations are running (default: `3000`, clamped to 1000–30000)
- `WEBSOCKET_CORS_ORIGIN` - Socket.IO CORS origins (comma-separated). Falls back to `CORS_ORIGIN`, then `*` when unset.
- `NODE_ENV` - Environment mode (`development` or `production`; the container images set `production`, the local compose files override it with `${NODE_ENV:-development}`). Security relaxations (development encryption key, private / plain-HTTP webhook targets, Bull Board default user, disabled rate limiting, open origin checks, plain-HTTP OIDC providers, SMTP without STARTTLS) apply **only** when `NODE_ENV` is explicitly `development` or `test`; an unset or unknown value counts as production.
- **Migration:** `WEBSOCKET_PORT` is removed. Operators must re-provision existing stacks so nginx proxies `/api/`, `/socket/`, and `/socket.io/` to a single `PORT`.

### Action center

Live to-dos for admins and managers (see [Action Center](../features/action-center.md)). Intervals are clamped to their ranges.

| Variable                                       | Description                                                                     | Default |
| ---------------------------------------------- | ------------------------------------------------------------------------------- | ------- |
| `ACTION_CENTER_RECOMPUTE_DEBOUNCE_MS`          | Delay (0–10000 ms) between a change and the recompute (coalesces bursts)        | `400`   |
| `ACTION_CENTER_REVISION_POLL_INTERVAL_MS`      | How often API processes check Valkey for changes of other processes (500–60000) | `2000`  |
| `ACTION_CENTER_REFRESH_INTERVAL_MS`            | Full recompute of watched scopes for time-based to-dos (10000–3600000)          | `60000` |
| `ACTION_CENTER_SESSION_REVALIDATE_INTERVAL_MS` | Re-validation of connected sessions (10000–600000)                              | `60000` |

### In-app notifications

Server events of the notification center (see [Notifications](../features/notifications.md)) are stored per recipient.

| Variable                             | Description                                                | Default                |
| ------------------------------------ | ---------------------------------------------------------- | ---------------------- |
| `NOTIFICATIONS_WEBSOCKET_NAMESPACE`  | Socket.IO namespace of the in-app notifications            | `socket/notifications` |
| `IN_APP_NOTIFICATION_RETENTION_DAYS` | Days a stored notification is kept (cleanup every 6 hours) | `30`                   |
| `IN_APP_NOTIFICATION_MAX_PER_USER`   | Stored notifications per user; older ones are dropped      | `500`                  |

### Database Configuration

- `DB_HOST` - Database host (default: `localhost`)
- `DB_PORT` - Database port (default: `5432`)
- `DB_USERNAME` - Database username (default: `postgres`)
- `DB_PASSWORD` - Database password (default: `postgres`)
- `DB_DATABASE` - Database name (default: `postgres`)

### Authentication

- `AUTHENTICATION_METHOD` - Explicit choice: `api-key`, `mtls`, `users`, `oidc`, or `saml`. If not set, inferred from `STATIC_API_KEY` (api-key if set, else oidc; `mtls` is never inferred). Any other value (including the removed `keycloak`) fails at boot.

**Option 1: API Key Authentication** (`AUTHENTICATION_METHOD=api-key`)

- `STATIC_API_KEY` - Static API key for authentication (required)

**Option 1b: mTLS / Client Certificate Authentication** (`AUTHENTICATION_METHOD=mtls`, controller and agent-manager; full access like the API key; see [Authentication](../features/authentication.md#mtls-client-certificate-authentication))

- `MTLS_CA_CERT` / `MTLS_CA_CERT_FILE` - PEM bundle of the CA(s) issuing API client certificates (required; boot fails without it)
- `MTLS_ALLOWED_FINGERPRINTS` - Optional comma-separated SHA-256 fingerprints allowed to authenticate
- `MTLS_ALLOWED_SUBJECTS` - Optional comma-separated subject common names allowed to authenticate (a certificate must match one of the allowlists when either is set)
- `MTLS_REVOKED_FINGERPRINTS` - Optional comma-separated SHA-256 fingerprints that are always rejected
- `MTLS_ASSERTION_MAX_LIFETIME` - Maximum certificate assertion lifetime in seconds (default `300`, max `3600`)
- `MTLS_ASSERTION_AUDIENCE` - Optional required `aud` of certificate assertions
- `MTLS_SERVER_CERT` / `MTLS_SERVER_CERT_FILE`, `MTLS_SERVER_KEY` / `MTLS_SERVER_KEY_FILE` - Optional: serve HTTPS and request client certificates in the TLS handshake (otherwise plain HTTP behind a TLS-terminating proxy; clients send certificate assertions). The image health check switches to HTTPS automatically

**Option 2: OIDC Authentication** (`AUTHENTICATION_METHOD=oidc`)

- `OIDC_ISSUER` - Issuer of the OpenID provider (required; exact `iss` match, discovery at `<issuer>/.well-known/openid-configuration`)
- `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` - Confidential client of the API, used for token introspection (required for `ONLINE`)
- `OIDC_TOKEN_VALIDATION` - `ONLINE` (default: signature + RFC 7662 introspection) or `OFFLINE` (JWKS signature and claims only)
- `OIDC_AUDIENCE` - Optional comma-separated audiences; the token `aud` must contain one
- `OIDC_AUTHORIZED_PARTIES` - Optional comma-separated `azp` allowlist (client ids)
- `OIDC_DISCOVERY_URL` - Optional discovery URL override (issuer must still match)
- `OIDC_ALLOWED_ALGORITHMS` - Optional; asymmetric algorithms only (default RS/PS/ES 256–512)
- `OIDC_EMAIL_CLAIM` - Claim used as account email (default: `email`)
- `OIDC_CLOCK_TOLERANCE_SECONDS` - Allowed clock skew (default: `0`)
- `OIDC_ALLOW_INSECURE_HTTP` - Allow http provider URLs in production (default: `false`)
- `OIDC_ALLOW_UNRESTRICTED_AUDIENCE` - Allow running without `OIDC_AUDIENCE` / `OIDC_AUTHORIZED_PARTIES` in production (default: `false`)
- `OIDC_TRUSTED_CLIENT_ISSUERS` - Comma-separated additional issuers that per-client OIDC credentials may use without the client-endpoint SSRF policy (e.g. an internal `http://keycloak:8080/realms/x`); the controller's `OIDC_ISSUER` is always trusted
- `TRUST_PROXY` - Express `trust proxy` (opt-in): number of proxy hops (e.g. `1`) or `loopback` / address list. Enable only when the API is reachable exclusively through the proxy, so rate limits key on real client addresses Prefer address-based values (`uniquelocal` or the proxy/docker subnet) over hop counts when the API port is also published directly.
- `EXTERNAL_AUTH_AUTO_PROVISION_TENANTS` - Tenants in which unknown OIDC / SAML identities get an account on first sign-in (default: all; comma-separated list or `none`)
- `OIDC_TRUST_EMAIL` / `SAML_TRUST_EMAIL` - Trust emails the IdP does not mark as verified (default: `false`; untrusted emails are not linked or stored)
- `JWT_SECRET` - Signs app-issued PAT / app access JWTs (required on the controller)

**Option 2b: SAML Authentication** (`AUTHENTICATION_METHOD=saml`)

- `SAML_IDP_SSO_URL` - IdP single sign-on URL, HTTP-Redirect binding (required)
- `SAML_IDP_CERT` - IdP signing certificate(s), PEM or bare base64 (required)
- `SAML_IDP_ISSUER` - Expected IdP entity id (recommended)
- `SAML_SP_ENTITY_ID` - SP entity id / required audience (default: origin of `SAML_SP_ACS_URL`)
- `SAML_SP_ACS_URL` - Public URL of `POST /api/auth/saml/acs` (required)
- `SAML_FRONTEND_CALLBACK_URL` - Console callback route, e.g. `https://console.example.com/login/saml/callback` (required)
- `SAML_NAMEID_FORMAT` - Default `urn:oasis:names:tc:SAML:2.0:nameid-format:persistent`; `unspecified` omits it; transient NameIDs are rejected
- `SAML_EMAIL_ATTRIBUTE` - Attribute holding the email (default: `email`, `mail`, `urn:oid:0.9.2342.19200300.100.1.3`, emailaddress claim, or an email-format NameID)
- `SAML_WANT_ASSERTIONS_SIGNED` / `SAML_WANT_RESPONSE_SIGNED` - Default `true`; must not both be `false`
- `SAML_SP_PRIVATE_KEY` - Optional PEM key to sign AuthnRequests
- `SAML_SP_DECRYPTION_PRIVATE_KEY` - Optional PEM key to decrypt encrypted assertions
- `SAML_CLOCK_SKEW_MS` - Allowed clock skew (default: `0`)
- `JWT_SECRET` - Signs the session JWT issued after the assertion exchange (required)

See **[Authentication](../features/authentication.md)** for flows and migration from `keycloak`.

**Option 3: Users Authentication** (`AUTHENTICATION_METHOD=users`)

- `JWT_SECRET` - Secret for signing JWT tokens (required)
- `DISABLE_SIGNUP` - When `true`, disables self-registration. The register endpoint returns 503 Service Unavailable. Use admin user creation for onboarding. (default: `false`)
- `DISABLE_FORCE_LOGIN_2FA` - When `true`, login 2FA is not forced (users may still opt into email OTP or authenticator). When unset/`false`, every users-mode login requires email OTP or enrolled TOTP. (default: `false`)
- `PRODUCT_NAME` - Display name used as the TOTP issuer in authenticator apps (otpauth label/issuer). Defaults to `Forepath` when unset.

**Note for Backend Agent Manager**: the agent-manager supports only `api-key` and `oidc`. In `oidc` mode it validates the controller's client credentials tokens; set `OIDC_AUTHORIZED_PARTIES` to the controller's client id.

### Email (SMTP)

Transactional identity email via BullMQ (`email-deliver`). See [Email notifications](../features/email-notifications.md).

- `SMTP_HOST` - SMTP server host (required to enable sending; compose default `mailhog`)
- `SMTP_PORT` - SMTP port (compose default `1025`)
- `SMTP_USER` / `SMTP_PASSWORD` - Optional SMTP auth. With credentials on any port other than `465` (implicit TLS) the connection must upgrade via STARTTLS (`requireTLS`); credentials are never sent in clear text. Unauthenticated relays skip STARTTLS only in development / test (MailHog); elsewhere STARTTLS is used when the server offers it.
- `EMAIL_FROM` - Envelope From address (default `noreply@localhost`)
- `EMAIL_COMPANY_NAME` - Brand name in email header/footer (falls back to `BILLING_ISSUER_NAME`)
- `EMAIL_COMPANY_ADDRESS_LINE1` - Footer address (falls back to `BILLING_ISSUER_ADDRESS_LINE1`)
- `EMAIL_COMPANY_POSTAL_CODE` - Footer postal code (falls back to `BILLING_ISSUER_POSTAL_CODE`)
- `EMAIL_COMPANY_CITY` - Footer city (falls back to `BILLING_ISSUER_CITY`)
- `EMAIL_COMPANY_COUNTRY` - Footer country ISO-2 (falls back to `BILLING_ISSUER_COUNTRY`)
- `EMAIL_COMPANY_VAT_ID` - Footer VAT id (falls back to `BILLING_ISSUER_VAT_ID`)
- `EMAIL_COMPANY_EMAIL` - Footer contact email (falls back to `BILLING_ISSUER_EMAIL`)

### CORS Configuration

- `CORS_ORIGIN` - Allowed CORS origins (comma-separated list). Responses to listed origins allow credentials (needed for the `HttpOnly` refresh-token cookie); the CORS preflight accepts `X-CSRF-Token` and `X-Session-Transport`.
  - Production (and any run without `NODE_ENV=development` / `test`): **Required** Set to allow specific origins (CORS disabled if not set)
  - Development / test: Optional - Defaults to the local dev servers (`http://localhost` and `http://127.0.0.1` on ports 4100-4103, 4200-4202, 4300, 4301, 4400, 4401, 4500) plus any other loopback origin (desktop consoles), with credentials. A literal `*` still allows every origin, but without credentials (cookie sessions then do not work).
- `WEBSOCKET_CORS_ORIGIN` - Socket.IO / VNC Origin allowlist (comma-separated)
  - Resolution: `WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*` (Socket.IO). VNC uses the same chain without defaulting to `*` (production fail-closed when both unset).

### Rate Limiting

- `RATE_LIMIT_ENABLED` - Enable/disable rate limiting (default: `false` only when `NODE_ENV` is `development` / `test`, otherwise `true`, including an unset `NODE_ENV`)
- `RATE_LIMIT_TTL` - Time window in seconds (default: `60`)
- `RATE_LIMIT_LIMIT` - Maximum requests per window (default: `100`)

### OpenAI-compatible API

- `OPENAI_COMPATIBLE_API_ENABLED` - `false` disables the [OpenAI-compatible API](../features/openai-compatible-api.md) (`/api/clients/:id/agents/:agentId/openai/v1/*` answers 404 after authentication). Default: enabled
- `REMOTE_AGENT_CHAT_TIMEOUT_MS` - Maximum wait for an agent answer on server-side chat turns, including OpenAI-compatible requests (default: `600000`; client tool round trips restart it)
- `OPENAI_CLIENT_TOOL_RESULT_TIMEOUT_MS` - How long the agent waits for the result of a client tool call (function calling) before the call fails (default: `600000`, 10 s – 1 h)
- Continuations of client tool turns on another API replica go through the controller's Valkey / Redis connection (`REDIS_*`, `CACHE_CLIENT`); with `CACHE_ENABLED=false` they must reach the replica that started the turn

### MCP server

- `MCP_ENABLED` - `false` switches the [MCP server](../features/mcp-server.md) (`/api/mcp`) off for the whole installation (default: `true`)

### Client workspace endpoints (SSRF guardrails)

These variables apply to **stored client workspace URLs** (the agent-manager base URL the controller proxies to). They mirror the semantics of frontend **`CONFIG_*`** runtime-config settings where noted.

- `CLIENT_ENDPOINT_ALLOWED_HOSTS` - Comma-separated lowercase hostnames allowed in client endpoint URLs, or `*` for any host (default: unset in non-production; **required in production** the process exits on startup if unset when `NODE_ENV=production`).
- `CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP` - Set to `true` to allow `http:` client endpoints when `NODE_ENV=production` (default: HTTPS only in production).
- `CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST` - Set to `true` to allow private/loopback hostnames and literal private IPs in client endpoints, and to **skip DNS rebinding checks** (mirrors `CONFIG_ALLOW_INTERNAL_HOST` for `/config`; neither side uses a dedicated skip-DNS env var). Use only in trusted lab or air-gapped deployments.
- `CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED` - Defaults to TLS certificate verification **on** for outbound HTTPS to client endpoints. Set to `false` **only in non-production** to allow self-signed certificates (disallowed when `NODE_ENV=production`).

### Integration hosts (SSRF guardrails)

Outbound requests to admin-configured integrations (CI/CD deployment connections for GitHub, GitLab and Jenkins, and Atlassian site connections) only reach **public** addresses: literal private / loopback IPs, `localhost`, `*.local` and hostnames that resolve to private or loopback addresses are rejected before every request. Redirects are never followed implicitly (a `3xx` counts as an error); only GitHub / GitLab job log downloads follow up to 3 redirects, each target checked again and credentials dropped when the origin changes. Upstream error bodies are not reflected beyond a short sanitized provider message (JSON `message` / `error` fields; plain text and HTML bodies are dropped).

- `INTEGRATION_ALLOWED_INTERNAL_HOSTS` - Comma-separated lowercase hostnames (or literal IPs) of integrations that may live on private networks, for example a self-hosted Jenkins, GitLab, GitHub Enterprise or Confluence / Jira Server; `*` allows every host (default: unset, public addresses only).

### Server Provisioning

- `HETZNER_API_TOKEN` - Hetzner API token (for server provisioning)
- `DIGITALOCEAN_API_TOKEN` - DigitalOcean API token (for server provisioning)
- `VULTR_API_KEY` - Vultr API key (for server provisioning)
- `LINODE_API_TOKEN` - Akamai (Linode) API token (for server provisioning)
- `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY` - AWS access key (for server provisioning)
- `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID` - Azure app registration and subscription (for server provisioning)
- `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID` - API token and project of the dataforest team (for server provisioning)

A provider is only offered while all of its values are set. Required permissions: see [Server provisioning](../features/server-provisioning.md#supported-providers).

- `ENCRYPTION_KEY` - Encryption key for sensitive data (Atlassian tokens, webhook auth/signing secrets), base64-encoded 32 bytes. **Required** unless `NODE_ENV` is `development` / `test` (the process exits at startup otherwise; only development / test fall back to a fixed development key). A stored value that cannot be decrypted (wrong key) now fails the read instead of reading as empty, so a key mistake can no longer wipe encrypted JSON settings on the next save.

### Atlassian import (external)

These variables tune the **Atlassian Cloud** import scheduler and provider on the agent controller. Site connection API tokens are stored encrypted; **`ENCRYPTION_KEY`** (above) must be set in environments that persist connections. See [Atlassian import](../features/atlassian-import.md) for behavior, admin-only HTTP routes, and OpenAPI paths.

- `CONTEXT_IMPORT_SCHEDULER_INTERVAL_MS` - Milliseconds between scheduler ticks that run enabled import configs (default: `120000`). Set to `0` or less to **disable** the periodic scheduler (manual `POST …/configs/{id}/run` still works unless imports are disabled below).
- `CONTEXT_IMPORT_SCHEDULER_CONFIG_BATCH` - Maximum number of enabled configs processed per scheduler tick (default: `3`).
- `CONTEXT_IMPORT_ITEM_BUDGET` - Soft cap on import items processed **per config per run** for scheduler and on-demand runs (default: `25`).
- `ATLASSIAN_IMPORT_DISABLED` - When set to `true`, the Atlassian import provider skips work for import runs (connections and configs remain manageable via the admin API).

### Egress events ingestion

- `EGRESS_EVENTS_INGEST_INTERVAL_MS` - Milliseconds between coordinator runs that pull egress guard events from agent managers (default: `30000`; `0` disables). See [Egress Filtering](../features/egress-filtering.md).
- `EGRESS_EVENTS_INGEST_BATCH_SIZE` - Workspaces polled per coordinator run (default: `10`).

### Container isolation capabilities

- `ISOLATION_CAPABILITIES_INTERVAL_MS` - Milliseconds between coordinator runs that refresh the container isolation capabilities of workspace hosts and publish `isolation.*` transitions (default: `900000`; `0` disables). See [Container Isolation Levels](../features/container-isolation.md).
- `ISOLATION_CAPABILITIES_BATCH_SIZE` - Workspaces refreshed per coordinator run, oldest snapshots first (default: `25`).

### Dynamic provider plugins

Optional runtime extensions for provisioning and context import. See [Dynamic provider plugins](../features/dynamic-provider-plugins.md) for resolution order, post-build mounts, and export contract.

- `DYNAMIC_PROVISIONING_PROVIDERS` - Comma-separated extra provisioning packages (`alias=@forepath/pkg` or `alias=file:dir`). **Critical** registry; use `DYNAMIC_PROVIDERS_FAIL_FAST=true` in production when set.
- `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` - Comma-separated extra context import provider packages (optional).
- `DYNAMIC_PROVIDERS_FAIL_FAST` - When `true`, abort startup if a **critical** dynamic provider fails to load.
- `DYNAMIC_PROVIDER_PLUGIN_PATH` - Absolute plugin root for post-build loading (unset by default; use `/var/lib/forepath/provider-plugins` with the compose volume when enabling plugins).
- `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Comma-separated `npm install` targets into the plugin path at container startup.
- `AGENSTRA_CONTRIBUTORS` - Packages to load next to the application, separated by commas (optional, see [Packages](../features/packages.md)).
- `AGENSTRA_CONTRIBUTORS_CONFIRMED` - Checksums of packages without a trusted signature that may run.
- `CONTRIBUTOR_TRUSTED_KEYS` - Public keys (PEM) of publishers whose packages run without a question.

## Backend Agent Manager

### Application Configuration

- `PORT` - HTTP API / Socket.IO / VNC port (default: `3000`). Namespace default `socket/agents`; VNC path `/socket/vnc`; Engine.IO `/socket.io/`.
- `WEBSOCKET_NAMESPACE` - Agents gateway namespace (default: `socket/agents`)
- `WEBSOCKET_CORS_ORIGIN` - Socket.IO CORS origins (comma-separated). Falls back to `CORS_ORIGIN`, then `*` when unset.
- `NODE_ENV` - Environment mode (`development` or `production`; the container images set `production`, the local compose files override it with `${NODE_ENV:-development}`). Security relaxations (development encryption key, private / plain-HTTP webhook targets, Bull Board default user, disabled rate limiting, open origin checks, plain-HTTP OIDC providers, SMTP without STARTTLS) apply **only** when `NODE_ENV` is explicitly `development` or `test`; an unset or unknown value counts as production.
- **Migration:** `WEBSOCKET_PORT` is removed; re-provision stacks that still expose a separate WebSocket port.

### Database Configuration

- `DB_HOST` - Database host (default: `localhost`)
- `DB_PORT` - Database port (default: `5432`)
- `DB_USERNAME` - Database username (default: `postgres`)
- `DB_PASSWORD` - Database password (default: `postgres`)
- `DB_DATABASE` - Database name (default: `postgres`)

### Authentication

**Option 1: API Key Authentication** `STATIC_API_KEY` - Static API key for authentication

**Option 2: OIDC Authentication** (`AUTHENTICATION_METHOD=oidc`; `api-key` and `oidc` are the only methods the agent-manager accepts)

- `OIDC_ISSUER` - Issuer of the OpenID provider (required; exact `iss` match, discovery at `<issuer>/.well-known/openid-configuration`)
- `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` - Confidential client of the API, used for token introspection (required for `ONLINE`)
- `OIDC_TOKEN_VALIDATION` - `ONLINE` (default: signature + RFC 7662 introspection) or `OFFLINE` (JWKS signature and claims only)
- `OIDC_AUDIENCE` - Optional comma-separated audiences; the token `aud` must contain one
- `OIDC_AUTHORIZED_PARTIES` - Optional comma-separated `azp` allowlist (client ids)
- `OIDC_DISCOVERY_URL` - Optional discovery URL override (issuer must still match)
- `OIDC_ALLOWED_ALGORITHMS` - Optional; asymmetric algorithms only (default RS/PS/ES 256–512)
- `OIDC_EMAIL_CLAIM` - Claim used as account email (default: `email`)
- `OIDC_CLOCK_TOLERANCE_SECONDS` - Allowed clock skew (default: `0`)

Provisioned managers receive `OIDC_ISSUER`, `OIDC_TOKEN_VALIDATION=OFFLINE` and `OIDC_AUTHORIZED_PARTIES=<clientId>` (never the client secret), so only the controller's client credentials tokens are accepted.

### CORS Configuration

- `CORS_ORIGIN` - Allowed CORS origins (comma-separated list). Responses to listed origins allow credentials (needed for the `HttpOnly` refresh-token cookie); the CORS preflight accepts `X-CSRF-Token` and `X-Session-Transport`.
  - Production (and any run without `NODE_ENV=development` / `test`): **Required** Set to allow specific origins (CORS disabled if not set)
  - Development / test: Optional - Defaults to the local dev servers (`http://localhost` and `http://127.0.0.1` on ports 4100-4103, 4200-4202, 4300, 4301, 4400, 4401, 4500) plus any other loopback origin (desktop consoles), with credentials. A literal `*` still allows every origin, but without credentials (cookie sessions then do not work).
- `WEBSOCKET_CORS_ORIGIN` - Socket.IO / VNC Origin allowlist (comma-separated)
  - Resolution: `WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*` (Socket.IO). VNC uses the same chain without defaulting to `*` (production fail-closed when both unset).

### Rate Limiting

- `RATE_LIMIT_ENABLED` - Enable/disable rate limiting (default: `false` only when `NODE_ENV` is `development` / `test`, otherwise `true`, including an unset `NODE_ENV`)
- `RATE_LIMIT_TTL` - Time window in seconds (default: `60`)
- `RATE_LIMIT_LIMIT` - Maximum requests per window (default: `100`)

### Container stats broadcasting (WebSocket)

- `CONTAINER_STATS_SCHEDULER_INTERVAL` - Milliseconds between periodic `containerStats` broadcasts per authenticated agent on the `/socket/agents` gateway (default: `15000`). The first snapshot is sent immediately after successful `login`; subsequent updates use this interval while at least one client remains authenticated for that agent.

### Git Repository Configuration

**For HTTPS Repositories:** `GIT_REPOSITORY_URL` - Git repository URL (HTTPS)

- `GIT_USERNAME` - Git username
- `GIT_TOKEN` - Git personal access token (preferred)
- `GIT_PASSWORD` - Git password (alternative to token)

**For SSH Repositories:** `GIT_REPOSITORY_URL` - Git repository URL (SSH)

- `GIT_PRIVATE_KEY` - SSH private key (PEM or OpenSSH format, no passphrase)

**Credential scope:** the workspace-wide credentials (`GIT_TOKEN` / `GIT_PASSWORD` / `GIT_PRIVATE_KEY`) are only used for repositories with the same scheme, host and port as `GIT_REPOSITORY_URL`. An environment created with a `gitRepositoryUrl` on another host is cloned without credentials (Git fails instead of prompting, so only public repositories can be cloned) and its worker does not receive these variables; add per-agent credentials through the environment variables of that agent for later pushes and pulls. Without `GIT_REPOSITORY_URL` the workspace credentials only apply to environments without their own `gitRepositoryUrl`. A per-request `gitRepositoryUrl` must be `https://host/path`, `ssh://[user@]host[:port]/path` or `user@host:path` without embedded passwords / tokens, whitespace or option-like hosts and paths (`400` otherwise). Credential values containing whitespace or control characters are rejected for `.netrc` (`400`).

### Agent worker limits

- `AGENT_CONTAINER_PIDS_LIMIT` - Process limit (`PidsLimit`) of agent worker containers (default: `4096`; `0` = unlimited).
- `AGENT_CONTAINER_MEMORY_BYTES` - Memory limit of agent worker containers in bytes (default: unset = unlimited).
- `AGENT_CONTAINER_NANO_CPUS` - CPU limit of agent worker containers in units of 10^-9 CPUs, e.g. `2000000000` for two CPUs (default: unset = unlimited).
- `AGENT_CONTAINER_NO_NEW_PRIVILEGES` - `false` drops `no-new-privileges` from worker containers, only for custom images whose agents rely on setuid tools such as `sudo` (default: `true`).
- `AGENT_EXEC_MAX_OUTPUT_BYTES` - Maximum output the manager buffers from one command it runs inside a worker (`docker exec`); larger output fails the call and the exec stream is dropped (default: `16777216`, 16 MiB).
- `AGENT_EXEC_TIMEOUT_MS` - Default timeout of commands the manager runs inside a worker (default: `900000`, 15 minutes). Git clones (60 minutes), Git push / pull / fetch (30 minutes) and verifier commands (their requested timeout) use their own limits.

Limits are applied when a worker is created; existing workers receive missing settings on their next recreate (for example after an environment variable change that recreates the container). See [Container image security](../security/container-images.md#agent-worker-hardening).

### OpenCode Agent Configuration

- `OPENCODE_AGENT_DOCKER_IMAGE` - Primary worker image (default: `ghcr.io/forepath/agenstra-manager-worker:latest`)
- `OPENCODE_CONFIG_RELOAD_TIMEOUT_MS` - After a config change, how long the manager waits for OpenCode to dispose its instances (`global.disposed`) before it goes on; until then requests would still run with the old config (default: `60000`, minimum `5000`).
- `OPENCODE_AGENT_OPERATION_WAIT_MS` - Config syncs and MCP authorization calls of one Environment run one after another. An authorization call waits at most this long for a running sync, then answers 409 (default: `60000`, minimum `1000`).

### Chat turns

- `AGENT_CHAT_TURN_QUEUE_TIMEOUT_MS` - Turns of one visible chat session run one after another (overlapping prompts in one agent session would receive each other's answers). A turn waits at most this long for the previous one, then fails with `CHAT_BUSY` (default: `900000`, minimum `10000`). The user message is persisted and shown immediately.

### Agent context MCP

- `AGENT_CONTEXT_MCP_MANAGER_URL` - Manager base URL (including `/api`) as reachable **from worker containers**, e.g. `http://agent-manager-api:3000/api` on the `AGENT_DOCKER_NETWORK` bridge (default: empty = context MCP disabled, ticket / knowledge context stays inlined into prompts).
- `AGENT_CONTEXT_MCP_ENABLED` - `false` forces the inline prompt context even when a URL is set (default: enabled when the URL is set).
- `AGENT_CONTEXT_TOKEN_SECRET` - HMAC secret for per-agent context tokens. **Required in production** (unset or unknown `NODE_ENV`) for the context MCP: at least 32 characters (the manager refuses to start with a shorter value), e.g. `openssl rand -base64 48`. Without it the context MCP stays disabled and context is inlined into prompts. Only `NODE_ENV=development` / `test` fall back to `ENCRYPTION_KEY`. Rotating it invalidates tokens until the next OpenCode config sync.

See [Agent Context MCP](../ai-agents/context-mcp.md).

### Egress guard (web traffic filtering)

- `AGENT_EGRESS_GUARD_ENABLED` - Allow per-agent egress guard sidecars on this manager (default: `true`).
- `AGENT_EGRESS_GUARD_IMAGE` - Guard image (default: `ghcr.io/forepath/agenstra-manager-egress-guard:latest`).
- `AGENT_EGRESS_GUARD_MEMORY_MB` - Memory limit per guard container (default: `256`).
- `AGENT_EGRESS_EVENTS_COLLECTOR_ENABLED` - Collect guard decision events (default: `true`).
- `AGENT_EGRESS_EVENTS_POLL_INTERVAL_MS` - Collector poll interval (default: `15000`).
- `AGENT_EGRESS_EVENTS_RETENTION_HOURS` - Event retention on the manager (default: `72`).
- `AGENT_EGRESS_GIT_SSH_ENABLED` - Allow Git over SSH (TCP/22) through the guard to curated Git hosting providers (default: `true`). See [Egress Filtering](../features/egress-filtering.md#git-over-ssh).
- `AGENT_EGRESS_GIT_SSH_HOSTS` - Additional Git SSH host names, e.g. self-hosted GitLab (comma separated; default: empty).

See [Egress Filtering](../features/egress-filtering.md).

### Container isolation levels

- `AGENT_SANDBOX_RUNTIME` - Docker runtime name of the sandboxed (gVisor) level (default: `runsc-systrap`; must match `[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}`, otherwise the default is used).
- `AGENT_SANDBOX_SHARED_NETNS_RUNTIME` - gVisor runtime with `--network=host` for sandboxed workers that share their egress guard's network namespace or are attached to `AGENT_DOCKER_NETWORK` (default: `runsc-systrap-hostnet`; required for the sandboxed level while egress guards are enabled or an agent network is configured).
- `AGENT_ISOLATION_SANDBOX_ENABLED` - `false` disables the sandboxed level on this manager (default: `true`).
- `AGENT_SANDBOX_KVM_RUNTIME` - Docker runtime name of the sandboxed-kvm (gVisor on KVM) level (default: `runsc-kvm`; same charset validation as `AGENT_SANDBOX_RUNTIME`).
- `AGENT_SANDBOX_KVM_SHARED_NETNS_RUNTIME` - gVisor KVM runtime with `--network=host` for sandboxed-kvm workers that share their egress guard's network namespace or are attached to `AGENT_DOCKER_NETWORK` (default: `runsc-kvm-hostnet`; required for the sandboxed-kvm level while egress guards are enabled or an agent network is configured).
- `AGENT_ISOLATION_SANDBOX_KVM_ENABLED` - `false` disables the sandboxed-kvm level on this manager (default: `true`).
- `AGENT_ISOLATION_MICROVM_ENABLED` - `false` disables the microvm (KVM microVM) level on this manager (default: `true`).
- `AGENT_MICROVM_IMAGE` - Image of microVM workers and of the microvm probe (default: `ghcr.io/forepath/agenstra-manager-worker-microvm:latest`). It must be a microVM worker image of the same release (bridge protocol label `io.agenstra.microvm.protocol`).
- `AGENT_ISOLATION_MICROVM_PROBE_TIMEOUT_MS` - Upper bound of the microvm probe, including the boot of the probe microVM (default: `240000`, minimum `30000`).
- `AGENT_ISOLATION_PROBE_ENABLED` - `false` disables the periodic re-probe; startup, on-demand and failure-triggered probes still run (default: `true`).
- `AGENT_ISOLATION_PROBE_INTERVAL_MS` - Periodic re-probe interval, ±10 % jitter (default: `21600000`, minimum `60000`).
- `AGENT_ISOLATION_PROBE_TIMEOUT_MS` - Upper bound of one level probe, excluding the image pull (default: `90000`, minimum `5000`).
- `AGENT_ISOLATION_PROBE_IMAGE` - Probe image (default: empty, uses `OPENCODE_AGENT_DOCKER_IMAGE` / `AGENT_DEFAULT_IMAGE`).
- `AGENT_ISOLATION_FAILURE_THRESHOLD` - Consecutive runtime failures of a gVisor level that trigger a re-probe, counted per level (default: `3`).

The gVisor runtimes are installed on the Docker host, not in the manager container (cloud-init on provisioned servers, or `apps/agenstra/backend-agent-manager/host/agenstra-gvisor.sh`; the release and checksums are pinned; `GVISOR_RELEASE` / `GVISOR_SHA512` override them for the standalone script only). The host preparation makes `/dev/kvm` usable first and independently of gVisor (the microvm level needs `/dev/kvm` only: libvirt and QEMU run inside the microVM worker image); `AGENSTRA_KVM=0` skips that. The gVisor KVM runtimes are only registered when `/dev/kvm` is usable; `GVISOR_KVM=0` skips them. See [Container Isolation Levels](../features/container-isolation.md).

### API image build arguments (manager / controller)

When building `Dockerfile.api` images that mount `/var/run/docker.sock`:

- `APP_UID` / `APP_GID` - Runtime user `agenstra` (default **10001**)
- `DOCKER_GID` - GID of the in-container `docker` group; should match `stat -c '%g' /var/run/docker.sock` on the host (default **995**)

### Git Author Configuration

- `GIT_AUTHOR_NAME` - Git commit author name (default: `Agenstra`)
- `GIT_AUTHOR_EMAIL` - Git commit author email (default: `noreply@agenstra.com`)

### Egress events ingestion

- `EGRESS_EVENTS_INGEST_INTERVAL_MS` - Milliseconds between coordinator runs that pull egress guard events from agent managers (default: `30000`; `0` disables). See [Egress Filtering](../features/egress-filtering.md).
- `EGRESS_EVENTS_INGEST_BATCH_SIZE` - Workspaces polled per coordinator run (default: `10`).

### Dynamic provider plugins

Optional runtime extensions for agents and chat filters. See [Dynamic provider plugins](../features/dynamic-provider-plugins.md).

- `AGENSTRA_CONTRIBUTORS` - Packages with AI assistants or chat filters, separated by commas (optional, see [Packages](../features/packages.md)).
- `AGENSTRA_CONTRIBUTORS_CONFIRMED` - Checksums of packages without a trusted signature that may run.
- `CONTRIBUTOR_TRUSTED_KEYS` - Public keys (PEM) of publishers whose packages run without a question.
- `DYNAMIC_CHAT_FILTERS` - Comma-separated extra chat filter packages.
- `DYNAMIC_PROVIDERS_FAIL_FAST` - When `true`, abort startup if a **critical** dynamic provider fails to load (manager registries are optional; this mainly affects shared loader policy when combined with critical env on other services).
- `DYNAMIC_PROVIDER_PLUGIN_PATH` - Absolute plugin root for post-build loading (unset by default; use `/var/lib/forepath/provider-plugins` with the compose volume when enabling plugins).
- `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Comma-separated `npm install` targets into the plugin path at container startup.

## Frontend applications (Express SSR)

The Angular apps **agenstra-frontend-agent-console**, **agenstra-frontend-landingpage**, and **agenstra-frontend-docs** use the same Express layer for `GET /config` (runtime JSON proxy) and security headers. The variables below are written with the agent console in mind. They apply to all listed apps unless an app-specific doc says otherwise.

### Runtime Configuration

- `CONFIG` - URL to a remote JSON configuration file that will be loaded at runtime and merged with build-time defaults (optional)
  - If set, the application will fetch this configuration during initialization via `/config` endpoint
  - The remote configuration takes precedence over build-time defaults
  - If not set or fetch fails, the application falls back to build-time defaults
  - Example: `CONFIG=https://config.example.com/agenstra/billing.json` (billing console) or `…/agenstra/landingpage.json` (landing). Agent-console overlays are per-deployment (nested `console` section; no shared file under `configs/`).
  - For users auth, include `authentication: { type: "users", disableSignup: true }` to hide the signup link and disable registration when backend has DISABLE_SIGNUP=true
- `CONSOLE_PARTS_API_URL` - Agent console only: address of the agent controller API from which the server fetches the [pages of packages](../features/packages.md) (default: `console.urls.restApi` from `CONFIG`)

The links to the legal disclosure, terms of service, privacy policy and status page (sign-in pages, bottom of the console pages, end of the docs pages) come from `cookieConsent.urls` (`legalDisclosure`, `terms`, `privacyPolicy`, `status`). Installations with their own legal pages set their URLs there; an empty string hides a link. In apps with a cookie prompt, a "Cookie Settings" link follows, which reopens the prompt; it does not appear when `cookieConsent.enabled` is `false`. The status link also appears in the landing page footer.

#### Runtime config proxy hardening (`/config`)

When `CONFIG` is set, the frontend server fetches and validates the remote JSON with additional controls (SSRF/DNS rebinding defense, size limits, caching policy). Hostname allowlist parsing and private/loopback detection (including **IPv6** and **IPv4-mapped IPv6** addresses) are implemented in **`@forepath/shared/shared/util-network-address`**, shared with backend **client workspace endpoint** validation (`CLIENT_ENDPOINT_*`).

- `CONFIG_ALLOWED_HOSTS` - Comma-separated hostname allowlist for `CONFIG`
  - Production: **Required** when `CONFIG` is set
  - If unset/empty outside production, **all hosts are allowed** (legacy behavior; not recommended)
  - Set to `*` to allow any host (not recommended)
  - Example: `CONFIG_ALLOWED_HOSTS=config.example.com,config2.example.com`
- `CONFIG_ALLOW_INSECURE_HTTP` - When `true`, allows `http://` `CONFIG` URLs in production (default: `false`)
- `CONFIG_ALLOW_INTERNAL_HOST` - When `true`, allows `CONFIG` targets that use/resolve to private or loopback addresses (default: `false`, not recommended)
- `CONFIG_FETCH_TIMEOUT_MS` - Fetch timeout in milliseconds (default: `10000`, min: `1000`, max: `120000`)
- `CONFIG_FETCH_MAX_BYTES` - Maximum response size in bytes (default: `262144` = 256 KiB, min: `1024`, max: `2097152` = 2 MiB)
- `CONFIG_JSON_MAX_DEPTH` - Maximum JSON traversal depth for key counting (default: `12`, min: `1`, max: `32`)
- `CONFIG_JSON_MAX_KEYS` - Maximum total JSON keys across all objects/arrays up to `CONFIG_JSON_MAX_DEPTH` (default: `512`, min: `1`, max: `10000`)
- `CONFIG_CACHE_TTL_MS` - In-process success-cache TTL for upstream CONFIG fetches (default: `60000`; set `0` to disable). Used by `GET /config` and by console `index.html` inject (`#runtime-config`) so SPA bootstrap can avoid a separate `/config` RTT when HTML already carries warm JSON.

### Content Security Policy (Express)

Every frontend server (consoles, landings, docs, including prerendered files of the delegating front) sends the same security headers. The policy uses a **per-response nonce** for scripts: the server injects `nonce="<nonce>"` into every `<script>` of the served HTML (inline theme script, Google Tag Manager snippet, import map, runtime config, SSR event replay) and `ngCspNonce="<nonce>"` on `<app-root>`, so Angular applies the nonce to the styles and scripts it adds. Cached HTML never contains a nonce; HTML responses are `Cache-Control: private, max-age=0, must-revalidate`, and a `304` omits the CSP header so the browser keeps the policy that matches its cached copy.

- `CSP_ENFORCE` - Enforcing `Content-Security-Policy` by default. Set `false` (or `0` / `off` / `no`) to send `Content-Security-Policy-Report-Only` instead while validating a deployment.
- `CSP_ALLOW_UNSAFE_EVAL` - When `true`, adds `'unsafe-eval'` to `script-src` (escape hatch for third-party tags that evaluate strings, for example Google Tag Manager custom JavaScript variables). Default: off; Monaco and Mermaid do not need it.
- `CSP_DEFAULT_SRC_EXTRA` - Extra origins appended to `default-src` after `'self'` (same URL list rules as `CSP_CONNECT_SRC_EXTRA`). Use when a resource type has no more specific directive and must load from another origin.
- `CSP_BASE_URI_EXTRA` - Extra origins appended to `base-uri` after `'self'` (same URL list rules). Restricts which URLs may appear in a document’s `<base href>`.
- **`connect-src` behavior** `'self'`, the origins of **every URL in the runtime `CONFIG`** (REST API, WebSocket endpoints, OIDC issuer, …; refreshed whenever the server fetches `CONFIG`), the script hosts (`CSP_SCRIPT_SRC_EXTRA` and built-in third parties), and `CSP_CONNECT_SRC_EXTRA`. Every `http(s)` origin also gets its `ws(s)` counterpart (and vice versa) for Socket.IO. There is **no** blanket `https:` / `wss:` any more. With `NODE_ENV=development` or `test` the scheme keywords `http:`, `https:`, `ws:` and `wss:` are added.
- `CSP_CONNECT_SRC_EXTRA` - Extra `connect-src` entries: comma- or space-separated full URLs; each is normalized to an **origin** (`http`, `https`, `ws`, and `wss` accepted). **Required** for API / WebSocket / identity origins the browser calls when they are not in the runtime `CONFIG` (for example builds that use the baked-in environment). Example: `CSP_CONNECT_SRC_EXTRA=http://host.docker.internal:3100`
- **`script-src` behavior** `'self' 'nonce-<per response>' 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='` plus third-party hosts. No `'unsafe-inline'` and no `'unsafe-eval'`. The hash allows exactly the `onload="this.media='all'"` handler of Angular's inline critical CSS. Landings additionally allow Google Tag Manager (`https://www.googletagmanager.com`, `https://analytics.forepath.io`) and Cloudflare Turnstile (`https://challenges.cloudflare.com`); the docs allow Google Tag Manager.
- `CSP_SCRIPT_SRC_EXTRA` - Same URL list format as `CSP_CONNECT_SRC_EXTRA`; each URL is normalized to an origin and appended to `script-src` **and** `connect-src`. Example (Google Tag Manager on a console): `CSP_SCRIPT_SRC_EXTRA=https://www.googletagmanager.com https://analytics.forepath.io`
- **`worker-src` / `style-src` / `img-src` / `font-src` / `frame-src`** Defaults are `worker-src 'self' blob:`, `style-src 'self' 'unsafe-inline'` (Angular component styles and Bootstrap), `img-src 'self' data: blob:`, `font-src 'self' data:`, `frame-src 'self' blob:` (PDF previews). `object-src` is `'none'`. Append third-party origins with the matching `CSP_*_SRC_EXTRA` variable (same URL list rules as above).
- `CSP_WORKER_SRC_EXTRA`, `CSP_STYLE_SRC_EXTRA`, `CSP_IMG_SRC_EXTRA`, `CSP_FONT_SRC_EXTRA`, `CSP_FRAME_SRC_EXTRA` - Extra origins for those directives. Example (Google Fonts CSS + files): `CSP_STYLE_SRC_EXTRA=https://fonts.googleapis.com` and `CSP_FONT_SRC_EXTRA=https://fonts.gstatic.com`
- **`frame-ancestors`** Default is `'none'` (not set). **`CSP_FRAME_ANCESTORS` overrides the entire source list** (space-separated CSP sources, for example `'self'` or `https://parent.example`); it is **not** merged with `'none'`. Values containing `;` or newlines are rejected and treated as `'none'`. When the resolved list is exactly `'self'`, the middleware sends `X-Frame-Options: SAMEORIGIN`; when it is `'none'`, it sends `X-Frame-Options: DENY`; for other lists it omits `X-Frame-Options` so `frame-ancestors` alone controls embedding.
- Other headers: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and in production `Strict-Transport-Security` and `Cross-Origin-Resource-Policy: same-site`. `X-Powered-By` is disabled. Errors are answered as plain text without stack traces; a malformed `Host` header is rejected with `400`.

### API Configuration

- `API_URL` - Backend API endpoint (default: `http://localhost:3100`)
- `WEBSOCKET_URL` - Socket.IO clients namespace URL (default: `http://localhost:3100/socket/clients`). Tickets/status/VNC URLs derive by swapping the `/socket/clients` suffix when unset.

### Authentication (runtime config)

The console reads `authentication.config` from its runtime configuration:

- OIDC: `{ "type": "oidc", "issuer": "https://idp.example.com/realms/agenstra", "clientId": "agent-console", "scope": "openid profile email" }` (public SPA client, Authorization Code + PKCE; optional `postLogoutRedirectUri`)
- SAML: `{ "type": "saml" }` (sign-in via the backend; callback route `/login/saml/callback`)
- `{ "type": "users" }` or `{ "type": "api-key" }` as before

## Valkey (or Redis) and BullMQ (background jobs)

The bundled Compose stacks run **[Valkey](https://valkey.io)**, the open-source, Redis-compatible in-memory store. Valkey and Redis (7.2+) are interchangeable here. Configure the connection with the `VALKEY_*` variables or the legacy `REDIS_*` names. When both are set, the family matching `CACHE_CLIENT` wins (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`) and the other one is the fallback.

Used by **backend agent controller**. See [Background jobs](./background-jobs.md).

| Variable                                   | Description                                                                                                          | Default                                                                       |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `VALKEY_HOST`                              | Valkey host                                                                                                          | `localhost` (compose: `valkey`)                                               |
| `VALKEY_PORT`                              | Valkey port                                                                                                          | `6379`                                                                        |
| `VALKEY_HOST_PORT`                         | Host port published by compose                                                                                       | `6379`                                                                        |
| `VALKEY_PASSWORD`                          | Optional password                                                                                                    | empty                                                                         |
| `VALKEY_DB`                                | Valkey DB index                                                                                                      | `0`                                                                           |
| `VALKEY_KEY_PREFIX`                        | Key prefix                                                                                                           | `agenstra-controller`                                                         |
| `CACHE_CLIENT`                             | Client library for all Valkey connections (BullMQ queues, caches, update state): `glide` (Valkey GLIDE) or `ioredis` | `glide`                                                                       |
| `QUEUE_ROLE`                               | `api`, `scheduler`, `worker`, or `all`                                                                               | `all` locally                                                                 |
| `QUEUE_WORKER_CONCURRENCY`                 | Parallel jobs of a queue without a value of its own                                                                  | `5`                                                                           |
| `QUEUE_WORKER_CONCURRENCY_<QUEUE>`         | Parallel jobs of one queue, see [Queues](./background-jobs.md#queues)                                                | see the table of queues                                                       |
| `QUEUE_WORKER_QUEUES`                      | Queues this worker serves, separated by commas                                                                       | empty (all)                                                                   |
| `QUEUE_HISTORY_CLEANUP_INTERVAL`           | How often finished jobs past their time are deleted                                                                  | `1h`                                                                          |
| `DB_POOL_SIZE`                             | Database connections per process                                                                                     | `20`                                                                          |
| `QUEUE_BULL_BOARD_ENABLED`                 | Enable Bull Board                                                                                                    | `false`                                                                       |
| `QUEUE_BULL_BOARD_PATH`                    | Bull Board path                                                                                                      | `/admin/queues`                                                               |
| `QUEUE_BULL_BOARD_USERNAME`                | Bull Board HTTP Basic user                                                                                           | `admin` in development / test; **required** otherwise when Bull Board is on   |
| `QUEUE_BULL_BOARD_PASSWORD`                | Bull Board HTTP Basic password                                                                                       | empty; required when Bull Board is on                                         |
| `OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS`   | models.dev catalog refresh interval                                                                                  | `86400000` (24h); `0` disables repeatable job                                 |
| `OPENCODE_PROVIDERS_MODELS_DEV_URL`        | Catalog JSON URL                                                                                                     | `https://models.dev/api.json`                                                 |
| `OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS` | MCP Registry catalog refresh interval                                                                                | `86400000` (24h); `0` disables repeatable job                                 |
| `OPENCODE_MCP_REGISTRY_BASE_URL`           | Official MCP Registry base URL                                                                                       | `https://registry.modelcontextprotocol.io`                                    |
| `OPENCODE_CONFIG_SYNC_INTERVAL_MS`         | Durable OpenCode config sync interval                                                                                | `30000`                                                                       |
| `OPENCODE_CONFIG_SYNC_BATCH_SIZE`          | Config sync targets per coordinator run                                                                              | `10`                                                                          |
| `OPENCODE_LAYER_FILES_SYNC_INTERVAL_MS`    | Layer-file emit retry interval                                                                                       | `30000`                                                                       |
| `OPENCODE_LAYER_FILES_SYNC_BATCH_SIZE`     | Layer-file targets per coordinator run                                                                               | `20`                                                                          |
| `MCP_OAUTH_CALLBACK_SECRET`                | HMAC secret for public MCP OAuth callbacks                                                                           | required for Environment MCP Authenticate; Decabill provisions a random value |
| `MCP_OAUTH_PUBLIC_BASE_URL`                | Public controller origin for MCP OAuth redirects (non-privileged port)                                               | e.g. `http://localhost:3100`; Decabill uses `http://{fqdn}:3100`              |

## OpenSearch (search indexes)

Used by **agent controller** for list/typeahead search. See **[Search indexes](../features/search-indexes.md)** and **[System requirements](./system-requirements.md)**.

| Variable                  | Description                              | Default                             |
| ------------------------- | ---------------------------------------- | ----------------------------------- |
| `OPENSEARCH_ENABLED`      | Set `false` to disable                   | `true`                              |
| `OPENSEARCH_HOST`         | Host                                     | `localhost` (compose: `opensearch`) |
| `OPENSEARCH_PORT`         | Port                                     | `9200`                              |
| `OPENSEARCH_NODE`         | Full node URL                            | `http://opensearch:9200` in compose |
| `OPENSEARCH_USERNAME`     | Optional basic auth user                 | empty                               |
| `OPENSEARCH_PASSWORD`     | Optional basic auth password             | empty                               |
| `OPENSEARCH_INDEX_PREFIX` | Index name prefix                        | `agenstra`                          |
| `OPENSEARCH_HOST_PORT`    | Host port published by compose           | `9200`                              |
| `SEARCH_REINDEX_INTERVAL` | Periodic reindex interval (`15m`, ms, …) | `15m`                               |

Production: keep OpenSearch private; use TLS and secrets for credentials. Provisioned `agenstra-controller` stacks keep OpenSearch on the compose network only (no `OPENSEARCH_HOST_PORT` publish).

The local development compose file binds the published Valkey, OpenSearch and MailHog ports (`VALKEY_HOST_PORT`, `OPENSEARCH_HOST_PORT`, `SMTP_HOST_PORT`, `MAILHOG_HOST_PORT`) to `127.0.0.1`, so they are reachable from the developer machine only and not from the LAN. Containers on the compose network keep using the service names (`valkey`, `opensearch`, `mailhog`).

Scheduler interval variables (for example `AUTONOMOUS_TICKET_SCHEDULER_INTERVAL_MS`) configure **coordinator** repeat intervals in BullMQ.

## Agent tasks

Used by **agent controller** for [recurring agent tasks](../features/agent-tasks.md).

| Variable                             | Description                                                     | Default   |
| ------------------------------------ | --------------------------------------------------------------- | --------- |
| `AGENT_TASK_SCHEDULER_INTERVAL_MS`   | Coordinator interval (claims due occurrences, fails stale runs) | `30000`   |
| `AGENT_TASK_SCHEDULER_BATCH_SIZE`    | Due tasks claimed per coordinator run                           | `25`      |
| `AGENT_TASK_RUN_TIMEOUT_MS`          | Max wait for the agent's answer per run                         | `1800000` |
| `AGENT_TASK_MIN_INTERVAL_MINUTES`    | Minimum distance between two occurrences of one task            | `5`       |
| `AGENT_TASKS_MAX_PER_AGENT`          | Tasks per environment (console and agent-created)               | `25`      |
| `AGENT_TASK_HANDOFF_WAIT_TIMEOUT_MS` | How long a run waits for a handoff response before it fails     | `3600000` |
| `AGENT_TASK_RUN_MAX_HANDOFFS`        | Handoffs one run may make in total (one open at a time)         | `3`       |

## Workspace deployments

Used by **agent controller** for [workspace deployments](../features/deployment.md) (runs of deployment workflows on GitHub Actions, GitLab CI and Jenkins connections).

| Variable                                | Description                                                                                               | Default  |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------- | -------- |
| `DEPLOYMENT_RUN_POLL_INTERVAL_MS`       | Coordinator interval that refreshes active runs from the provider (`0` disables)                          | `30000`  |
| `DEPLOYMENT_RUN_POLL_BATCH`             | Active runs refreshed per poll; enabled workflows synced per history sync                                 | `50`     |
| `DEPLOYMENT_HISTORY_SYNC_INTERVAL_MS`   | Coordinator interval that imports runs started on the provider as `external` (`0` disables)               | `300000` |
| `DEPLOYMENT_REALTIME_RELAY_INTERVAL_MS` | API process: relays run / workflow changes made by the queue worker to the console sockets (`0` disables) | `5000`   |

## Agent handoffs

Used by **agent controller** for [agent handoffs](../features/agent-handoffs.md).

| Variable                                  | Description                                                         | Default   |
| ----------------------------------------- | ------------------------------------------------------------------- | --------- |
| `AGENT_HANDOFF_SCHEDULER_INTERVAL_MS`     | Coordinator interval (fails stalled handoffs, re-queues deliveries) | `60000`   |
| `AGENT_HANDOFF_TURN_TIMEOUT_MS`           | Max wait for one turn of the target agent                           | `1800000` |
| `AGENT_HANDOFFS_MAX_ACTIVE_PER_WORKSPACE` | Unanswered handoffs per workspace                                   | `20`      |
| `AGENT_HANDOFF_MAX_DEPTH`                 | How often a handed-over task may be handed over again               | `3`       |

## OpenTelemetry

Applies to **Backend Agent Controller** and **Backend Agent Manager**. See [OpenTelemetry](../features/opentelemetry.md).

| Variable                              | Description                                                                                 |
| ------------------------------------- | ------------------------------------------------------------------------------------------- |
| `OTEL_ENABLED`                        | Must be exactly `true` to enable (default: disabled)                                        |
| `OTEL_USERNAME` / `OTEL_PASSWORD`     | HTTP Basic credentials for the metrics scrape endpoint (both required when enabled)         |
| `OTEL_METRICS_PATH`                   | Prometheus path on the HTTP root, outside `/api` (default `/otel/metrics`)                  |
| `OTEL_SERVICE_NAME`                   | Service resource name (defaults to `agenstra-agent-controller` or `agenstra-agent-manager`) |
| `OTEL_EXPORTER_OTLP_ENDPOINT`         | Optional OTLP HTTP endpoint for traces, logs and metrics push (`/v1/metrics` appended)      |
| `OTEL_METRIC_EXPORT_INTERVAL`         | OTLP metrics push interval in milliseconds (default `60000`)                                |
| `OTEL_ACTION_CENTER_INTERVAL_SECONDS` | Action center gauge polling interval (default `300`)                                        |

## Environment-Specific Defaults

### Development

- `NODE_ENV=development` (must be set explicitly: an unset `NODE_ENV` gets the production defaults below)
- `CORS_ORIGIN` unset: local dev servers and loopback origins allowed, with credentials
- `RATE_LIMIT_ENABLED=false` (effectively unlimited)
- `RATE_LIMIT_LIMIT=10000`

### Production

- `NODE_ENV=production` (also applies when `NODE_ENV` is unset or has another value)
- `CORS_ORIGIN` - **Required** (must be set, otherwise CORS disabled)
- `ENCRYPTION_KEY` - **Required** (startup fails without it)
- `QUEUE_BULL_BOARD_USERNAME` and `QUEUE_BULL_BOARD_PASSWORD` - **Required** when Bull Board is enabled (startup fails otherwise)
- `RATE_LIMIT_ENABLED=true` (default)
- `RATE_LIMIT_LIMIT=100` (default)

## Related documentation

- **[Local Development](./local-development.md)** Local setup
- **[Docker Deployment](./docker-deployment.md)** Containerized deployment
- **[Production Checklist](./production-checklist.md)** Production deployment
- **[Background jobs](./background-jobs.md)** BullMQ roles, Valkey, and coordinators
- **[Atlassian import](../features/atlassian-import.md)** Import feature, markers, and console entry points

---

_For application-specific environment variables, see the [application documentation](../applications/README.md)._
