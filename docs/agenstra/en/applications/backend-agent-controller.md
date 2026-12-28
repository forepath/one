<!-- nav: Backend Agent Controller -->

# Backend Agent Controller

NestJS backend application for managing clients and proxying agent operations to remote agent-manager services.

## Purpose

This application provides a centralized control plane for managing multiple distributed agent-manager instances. It enables the creation, management, and real-time interaction with agents across multiple remote agent-manager services through both synchronous HTTP requests and persistent WebSocket connections.

## Features

This application provides:

- **HTTP REST API** Full CRUD operations for client management and proxied agent operations
- **WebSocket Gateway** Real-time bidirectional event forwarding to remote agent-manager services
- **Server Provisioning** Automated cloud server provisioning (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) with Docker and agent-manager deployment
- **Tickets and Automation** Workspace tickets, migration, and automation APIs with optional ticket board WebSocket namespace
- **Usage Statistics** Aggregated chat, filter, and entity metrics for operators and admins
- **Message filters and egress policy** Layered `message_filters` and `egress` (web traffic) policy in the agent configuration, resolved and synced to managers; egress events ingested for the audit page
- **Container isolation levels** Workspace isolation summaries, server-side validation of the isolation level on environment creation, and capability transition notifications; see [Container Isolation Levels](../features/container-isolation.md)
- **Atlassian import** Admin-managed Atlassian site connections and Jira/Confluence import configurations (scheduled and on-demand)
- **Workspace deployments** Admin-managed CI/CD connections (GitHub Actions, GitLab CI, Jenkins), workspace deployment workflows (global or per environment), run history with live status, and `agenstra_deployments_*` MCP access for environments; see [Deployments](../features/deployment.md)
- **Agent configuration** Three-layer OpenCode V2 overlays (`/admin/opencode/config`, client and agent `/opencode/config`) with heredity locks and worker sync; see [Agent configuration](../features/agent-configuration.md)
- **Per-Client Permissions** Fine-grained access control with user roles per client (users/oidc/saml mode)
- **Secure Authentication** API key, OIDC, SAML 2.0, or built-in users (JWT) for HTTP and WebSocket
- **Database Support** PostgreSQL with TypeORM for data persistence
- **Auto Migrations** Automatic database schema migrations on startup
- **Rate Limiting** Configurable rate limiting on all API endpoints
- **CORS Configuration** Production-safe CORS defaults

## Architecture

This application is built using:

- **NestJS** Progressive Node.js framework
- **TypeORM** Object-Relational Mapping for database operations
- **OIDC / SAML identity provider** (optional, can use API key or users)
- **Socket.IO** WebSocket communication
- **PostgreSQL** Database for client and credential storage

The thin Nest application composes **`ClientsModule`** and **`IdentityStatisticsBridgeModule`** from `@forepath/agenstra/backend` and **`MonitoringModule`** from `@forepath/shared/backend`, which bundle client management, ticket and proxy behavior, usage statistics bridging, and health endpoints from the agent-controller implementation.

## API Endpoints

All HTTP endpoints are prefixed with `/api` and protected by the configured authentication method (OIDC by default, or API key authentication if `STATIC_API_KEY` is set).

### Client Management

- `GET /api/clients` - List all clients (filtered by user access in users/oidc/saml mode; supports `limit` and `offset`)
- `GET /api/clients/:id` - Get a single client by UUID
- `POST /api/clients` - Create a new client (returns API key if API_KEY authentication type)
- `POST /api/clients/:id` - Update an existing client
- `DELETE /api/clients/:id` - Delete a client

Client responses include `isolation`, the container isolation summary of the workspace host (falls back to the last stored snapshot with `stale: true` when the manager is unreachable).

### Container isolation

See [Container Isolation Levels](../features/container-isolation.md).

- `GET /api/clients/:id/isolation` - Isolation summary of the workspace host (`clients:read`, workspace access)
- `POST /api/clients/:id/isolation/probe` - Re-probe the workspace host (`clients:write`, workspace management access)

Capability transitions are stored in `client_isolation_snapshots` and published as `isolation.sandbox_available`, `isolation.sandbox_unavailable`, `isolation.sandbox_kvm_available`, `isolation.sandbox_kvm_unavailable`, `isolation.microvm_available`, `isolation.microvm_unavailable` and `isolation.baseline_failed`; environment creation publishes `agent.isolation_overridden` and `agent.sandbox_creation_failed` (see [Webhooks](../features/webhooks.md)). The `isolation-capabilities` coordinator job refreshes snapshots in the background. Summaries always list `standard`, `sandboxed`, `sandboxed-kvm` and `microvm`; levels an older manager does not report are filled as `unsupported` (`E_MANAGER_UNSUPPORTED`).

### Client User Management (users/oidc/saml authentication only)

- `GET /api/clients/:id/users` - List users associated with a client
- `POST /api/clients/:id/users` - Add a user to a client by email
- `DELETE /api/clients/:id/users/:relationshipId` - Remove a user from a client

In api-key mode, users do not play a role; these endpoints are not applicable.

### Proxied Agent Operations

- `GET /api/clients/:id/agents` - List all agents for a client
- `GET /api/clients/:id/agents/progress` - Running environment create / update operations of the workspace (proxied)
- `GET /api/clients/:id/agents/:agentId` - Get a single agent by UUID
- `POST /api/clients/:id/agents` - Create a new agent for a client (returns auto-generated password, saves credentials). Optional `isolationLevel` / `capabilityRevision` are validated against the host's current capabilities (`400` invalid, `409` stale or unavailable, `503` host cannot run environments); gVisor start failures are passed through as `400` with `code: E_ISOLATION_RUNTIME_FAILED` and `isolationLevel`; the selection record is derived server-side
- `POST /api/clients/:id/agents/:agentId` - Update an existing agent
- `DELETE /api/clients/:id/agents/:agentId` - Delete an agent (also deletes stored credentials)
- `GET /api/clients/:id/agents/:agentId/models` - List models for an agent (proxied)

### Proxied agent lifecycle

- `POST /api/clients/:id/agents/:agentId/start` - Start the agent container (proxied)
- `POST /api/clients/:id/agents/:agentId/stop` - Stop the agent container (proxied)
- `POST /api/clients/:id/agents/:agentId/restart` - Restart the agent container (proxied)

### Proxied environment variables

- `GET /api/clients/:id/agents/:agentId/environment` - List environment variables (proxied; supports `limit` and `offset`)
- `GET /api/clients/:id/agents/:agentId/environment/count` - Count environment variables (proxied)
- `POST /api/clients/:id/agents/:agentId/environment` - Create environment variable (proxied)
- `PUT /api/clients/:id/agents/:agentId/environment/:envVarId` - Update environment variable (proxied)
- `DELETE /api/clients/:id/agents/:agentId/environment/:envVarId` - Delete environment variable (proxied)
- `DELETE /api/clients/:id/agents/:agentId/environment` - Delete all environment variables (proxied)

### Proxied chat sessions

User-visible chat sessions for an agent environment. See [Chat Interface](../features/chat-interface.md). PAT scopes: `agent_chats:read` / `agent_chats:write`.

- `GET /api/clients/:id/agents/:agentId/chats` - List sessions (proxied; `limit`, `offset`)
- `GET /api/clients/:id/agents/:agentId/chats/count` - Count sessions (proxied)
- `POST /api/clients/:id/agents/:agentId/chats` - Create a user session (proxied)
- `GET /api/clients/:id/agents/:agentId/chats/:chatId` - Get a session (proxied)
- `PUT /api/clients/:id/agents/:agentId/chats/:chatId` - Update session title (proxied)
- `DELETE /api/clients/:id/agents/:agentId/chats/:chatId` - Delete a session (proxied)
- `GET /api/clients/:id/agents/:agentId/chats/:chatId/messages` - List session messages (proxied)

Agent profile responses from the manager include `chats` and `primaryChatId`. Create/update/delete publish `chat_session.*` webhooks.

### Tickets and automation (controller-native)

Tickets live on the controller database (not on the remote manager). See [Tickets and Workspaces](../features/tickets-and-workspaces.md).

- `GET/POST /api/tickets` - List and create tickets
- `GET/PATCH/DELETE /api/tickets/:id` - Read, update, delete
- `GET/POST /api/tickets/:id/comments` - Comments
- `GET /api/tickets/:id/activity` - Activity feed
- `GET/POST /api/tickets/:id/prototype-prompt` - Prototype prompt helpers
- `GET/POST /api/tickets/:id/body-generation-sessions` and related apply endpoint - Assisted body generation flow
- `POST /api/tickets/:id/migrate` - Move ticket subtree to another workspace (`targetClientId`)
- `GET/PATCH /api/tickets/:ticketId/automation` - Automation configuration
- `POST .../automation/approve` and `POST .../automation/unapprove` - Approve or revoke approval
- `GET .../automation/runs`, `GET .../automation/runs/:runId`, `POST .../automation/runs/:runId/cancel` - Runs and cancel

### Knowledge tree (controller-native)

Workspace knowledge folders/pages and relations. See OpenAPI `/knowledge/*` and Socket.IO namespace **socket/pages**.

- `GET/POST /api/knowledge` - List and create nodes (`clientId` query on list)
- `POST /api/knowledge/upload` - Upload `.md` / `.mmd` / `.txt` as pages (`onConflict`: reject | replace | number)
- `GET /api/knowledge/tree` - Nested tree
- `GET/PATCH/DELETE /api/knowledge/:id` - Read, update, delete
- `GET /api/knowledge/:id/activity` - Page activity
- `POST /api/knowledge/:id/reorder` / `POST /api/knowledge/:id/duplicate` (duplicate titles use `Title (n)`)
- `GET/POST /api/knowledge/relations`, `DELETE /api/knowledge/relations/:id`
- `GET /api/knowledge/relations/prompt-context` / `GET /api/knowledge/by-sha`

### Usage statistics

See [Usage Statistics](../features/usage-statistics.md).

- `GET /api/clients/:id/statistics/summary` - Summary for one workspace
- `GET /api/clients/:id/statistics/chat-io` - Chat I/O metrics
- `GET /api/clients/:id/statistics/filter-drops` - Filter drop metrics
- `GET /api/clients/:id/statistics/filter-flags` - Filter flag metrics
- `GET /api/clients/:id/statistics/entity-events` - Entity event stream for statistics
- `GET /api/statistics/summary` - Aggregate summary (access rules per OpenAPI)
- `GET /api/statistics/chat-io`, `filter-drops`, `filter-flags`, `entity-events` - Global aggregates

### Message filters and web traffic (egress)

Message filters and egress policy are authored in the layered agent configuration (no dedicated CRUD routes). See [Message Filters](../features/message-filters.md) and [Egress Filtering](../features/egress-filtering.md).

- `GET /api/clients/:id/agents/:agentId/egress` - Guard status, policy in force, message filters and recent decisions
- `POST /api/clients/:id/agents/:agentId/egress/evaluate` - Evaluate a destination against the environment's effective egress policy
- `GET /api/clients/:id/statistics/egress-events` and `GET /api/statistics/egress-events` - Ingested egress decision events

### Atlassian connections and import (controller-native, admin)

See [Atlassian connections](../features/atlassian-import.md). All paths are under **`/api/connections/atlassian`** with the same admin authorization model as the admin agent configuration (global admin session, or API key authentication; PATs need `connections:admin`).

- `GET/POST /api/connections/atlassian/connections` - List (paginated) and create Atlassian connections (`authType` `app`: service account OAuth client credentials, default; `token`: email + API token)
- `GET/PUT/DELETE /api/connections/atlassian/connections/{id}` - Read, update, delete a connection (secrets are write-only)
- `POST /api/connections/atlassian/connections/{id}/test` - Verify credentials against Atlassian REST and persist the connection status
- `GET/POST /api/connections/atlassian/configs` - List (paginated) and create import configurations
- `GET/PUT/DELETE /api/connections/atlassian/configs/{id}` - Read, update, delete a configuration
- `POST /api/connections/atlassian/configs/{id}/run` - Run one import (accepted asynchronously)
- `DELETE /api/connections/atlassian/configs/{id}/markers` - Clear sync markers for a configuration

### Workspace deployments (controller-native)

See [Deployments](../features/deployment.md). Connections are instance-wide and admin-only; workflows and runs belong to a workspace.

Admin (`/api/connections/deployments`, global admin session or API key; PATs need `connections:admin`):

- `GET/POST /api/connections/deployments` - List (paginated: `limit` default 10, `offset`, `search`, `provider`) and create CI/CD connections (`github` with `authType` `app` (default) or `token`, `gitlab` and `jenkins` with `token`)
- `GET/PUT/DELETE /api/connections/deployments/{id}` - Read, update (provider immutable, omitted secrets are kept), delete (`409` while workflows use the connection)
- `POST /api/connections/deployments/{id}/test` - Verify credentials against the provider and persist the connection status

Workspace (`/api/clients/{clientId}/deployments`; read: `deployments:read` + workspace access; trigger / cancel / sync: `deployments:write` + workspace access; workflow management and connection browsing: `deployments:write` + workspace admin):

- `GET .../connections` - Connections usable by the workspace (picker)
- `GET .../connections/{connectionId}/repositories|branches|workflows` - Browse the provider (`search`, `repository`)
- `GET/POST .../workflows` - List (`agentId`, `search`, `limit`, `offset`) and create deployment workflows
- `GET/PUT/DELETE .../workflows/{workflowId}` - Read, update, delete (deletes its runs)
- `POST .../workflows/{workflowId}/trigger` - Trigger a run (`ref`, `inputs`, optional `agentId`)
- `POST .../workflows/{workflowId}/sync` - Import recent provider runs and refresh active ones
- `GET .../runs` - Run history (`workflowId`, `agentId`, `status`, `search`, `limit` default 25 / max 100, `offset`; `{ items, total }`)
- `GET .../runs/{runId}` - Run with jobs (active runs refreshed from the provider)
- `GET .../runs/{runId}/logs` - Log tail of the run or one job (`jobId`)
- `POST .../runs/{runId}/cancel` - Cancel an active run

Live updates on `socket/clients` (room of the workspace): `deploymentWorkflowUpsert`, `deploymentWorkflowRemoved`, `deploymentRunUpsert` (machine tokens need `deployments:read`). Environments reach the same data through `agentDeploymentRequest` from their manager (never forwarded to browsers).

### Agent autonomy (workspace configuration)

- `GET/PUT /api/clients/:id/agent-autonomy/enabled-agent-ids` - Which agents may run with autonomy for this workspace
- `GET/PUT /api/clients/:id/agents/:agentId/autonomy` - Per-agent autonomy configuration (workspace managers; see OpenAPI for `403` cases)

### Users authentication HTTP (users mode only)

When `AUTHENTICATION_METHOD=users`, public and authenticated user endpoints include registration, login, password flows, and admin user management. See [Authentication](../features/authentication.md) and OpenAPI paths `/auth/*` and `/users/*`.

### Proxied File Operations

- `GET /api/clients/:id/agents/:agentId/files` - List directory contents
- `GET /api/clients/:id/agents/:agentId/files/:path` - Read file content
- `POST /api/clients/:id/agents/:agentId/files/:path` - Create file or directory
- `PUT /api/clients/:id/agents/:agentId/files/:path` - Write file content
- `DELETE /api/clients/:id/agents/:agentId/files/:path` - Delete file or directory
- `PATCH /api/clients/:id/agents/:agentId/files/:path` - Move file or directory

### Proxied VCS Operations

- `GET /api/clients/:id/agents/:agentId/vcs/status` - Get git status
- `GET /api/clients/:id/agents/:agentId/vcs/branches` - List all branches
- `GET /api/clients/:id/agents/:agentId/vcs/diff?path={filePath}` - Get file diff
- `POST /api/clients/:id/agents/:agentId/vcs/stage` - Stage files
- `POST /api/clients/:id/agents/:agentId/vcs/unstage` - Unstage files
- `POST /api/clients/:id/agents/:agentId/vcs/commit` - Commit staged changes
- `POST /api/clients/:id/agents/:agentId/vcs/push` - Push changes to remote
- `POST /api/clients/:id/agents/:agentId/vcs/pull` - Pull changes from remote
- `POST /api/clients/:id/agents/:agentId/vcs/fetch` - Fetch changes from remote
- `POST /api/clients/:id/agents/:agentId/vcs/rebase` - Rebase current branch
- `POST /api/clients/:id/agents/:agentId/vcs/branches/:branch/switch` - Switch to a branch
- `POST /api/clients/:id/agents/:agentId/vcs/branches` - Create a new branch
- `DELETE /api/clients/:id/agents/:agentId/vcs/branches/:branch` - Delete a branch
- `POST /api/clients/:id/agents/:agentId/vcs/conflicts/resolve` - Resolve merge conflicts
- `POST /api/clients/:id/agents/:agentId/vcs/workspace/prepare-clean` - Prepare a clean workspace (proxied)
- `POST /api/clients/:id/agents/:agentId/automation/verify-commands` - Verify automation command configuration (proxied)

### Server Provisioning

- `GET /api/clients/provisioning/providers` - List available provisioning providers
- `GET /api/clients/provisioning/providers/:providerType/server-types` - Get available server types for a provider
- `POST /api/clients/provisioning/provision` - Provision a new server and create a client
- `GET /api/clients/:id/provisioning/info` - Get server information for a provisioned client
- `DELETE /api/clients/:id/provisioning` - Delete a provisioned server and its associated client

For complete API endpoint documentation, request/response schemas, and authentication requirements, see the application and API reference docs linked below.

## WebSocket Gateway

Socket.IO shares HTTP **`PORT`** (default `3100`) with REST (`/api/`) and VNC (`/socket/vnc`). Engine.IO path is `/socket.io/`. CORS resolves as `WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*`.

- **`socket/clients`** (default `WEBSOCKET_NAMESPACE`), proxy to the selected workspace’s agent-manager; chat, terminals, stats, and controller-originated ticket hints for the chat UI
- **`socket/tickets`** (default `TICKETS_WEBSOCKET_NAMESPACE`), ticket board and automation realtime (see [Tickets and Workspaces](../features/tickets-and-workspaces.md))
- **`socket/pages`** (default `KNOWLEDGE_WEBSOCKET_NAMESPACE`) knowledge board realtime (`knowledgeTreeChanged`, `knowledgeRelationChanged`, `knowledgePageActivityCreated`)
- **`socket/status`** (default `STATUS_WEBSOCKET_NAMESPACE`) per-user notification snapshots/patches (see [WebSocket Communication](../features/websocket-communication.md))

Connect with full namespace paths (e.g. `io('http://localhost:3100/socket/clients', options)`).

### Authentication

WebSocket connections require authentication via the `Authorization` header (polling) or `handshake.auth.Authorization` (WebSocket transport). The same authentication methods as HTTP apply:

- **API key**: `Bearer <static-api-key>` or `ApiKey <static-api-key>`
- **mTLS**: `Certificate <certificate-assertion>` or the TLS client certificate of the handshake
- **OIDC**: `Bearer <oidc-access-token>`
- **Users / SAML**: `Bearer <session-jwt>`
- **Users**: `Bearer <jwt-token>`

Unauthenticated connections are rejected with `connect_error` "Unauthorized". The `setClient` operation enforces per-client authorization: only users with access to the requested client can set that client context. Unauthorized attempts emit an `error` event with message "You do not have access to this client".

### Namespace `socket/clients` (events)

#### Client → Server

- `setClient` - Set the client context for subsequent operations (requires access to the client)
- `forward` - Forward an event to the remote agent-manager WebSocket (same event names as on the manager, e.g. `chat`, `login`, `restoreChat`; chat/login payloads may include `chatId`)

#### Server → Client

- `setClientSuccess` - Confirmation that client context was set (or already set)
- `forwardAck` - Acknowledgement that a `forward` was accepted
- **Proxied manager events** Responses are re-emitted using their original event names (for example `chatMessage`, `containerStats`, `terminalOutput`) to the initiating socket only
- `remoteDisconnected`, `remoteReconnecting`, `remoteReconnected`, `remoteReconnectError`, `remoteReconnectFailed` - Remote agent-manager link state
- `ticketAutomationRunChatUpsert`, `ticketChatTicketUpsert` - Controller-originated ticket timeline and metadata for chat clients (see AsyncAPI)
- `deploymentWorkflowUpsert`, `deploymentWorkflowRemoved`, `deploymentRunUpsert` - Workspace deployment workflows and runs (see [Deployments](../features/deployment.md#live-updates))
- `error` - Error messages

### Namespace `socket/tickets` (events)

Same handshake auth as `socket/clients`. After `setClient` with a workspace id, the socket joins room `client:{clientId}`.

#### Client → Server

- `setClient` - Select workspace for board realtime

#### Server → Client

- `setClientSuccess` - Workspace context set
- `ticketUpsert`, `ticketRemoved`, `ticketCommentCreated`, `ticketActivityCreated`
- `ticketAutomationUpsert`, `ticketAutomationRunUpsert`, `ticketAutomationRunStepAppended`
- `knowledgeRelationChanged` - Linked knowledge relations changed (same payload as pages namespace)
- `error` - Tickets namespace errors

### Namespace `pages` (events)

Same handshake auth as `clients`. After `setClient`, the socket joins room `client:{clientId}`.

#### Client → Server

- `setClient` - Select workspace for knowledge board realtime

#### Server → Client

- `setClientSuccess` - Workspace context set
- `knowledgeTreeChanged`, `knowledgeRelationChanged`, `knowledgePageActivityCreated`
- `error` - Pages namespace errors

For complete WebSocket event specifications and usage examples, see the application and API reference docs linked below.

## Authentication

Authentication is configured via `AUTHENTICATION_METHOD` (or inferred from `STATIC_API_KEY`). See [Authentication Feature](../features/authentication.md) for details.

### HTTP Endpoints

All HTTP endpoints require authentication. The method depends on configuration:

**API Key** (`AUTHENTICATION_METHOD=api-key`):

- Include the API key: `Authorization: Bearer <static-api-key>` or `ApiKey <static-api-key>`
- All permission checks are bypassed

**mTLS** (`AUTHENTICATION_METHOD=mtls`):

- Present a client certificate of a CA in `MTLS_CA_CERT` in the TLS handshake (native listener, `MTLS_SERVER_CERT` / `MTLS_SERVER_KEY`) or send `Authorization: Certificate <certificate-assertion>`
- All permission checks are bypassed (same as the API key); see [Authentication](../features/authentication.md#mtls-client-certificate-authentication)

**OIDC** (`AUTHENTICATION_METHOD=oidc`):

- Include a valid OIDC access token: `Authorization: Bearer <access-token>`
- Per-client permissions apply (global admin, client creator, or client_users entry)

**SAML** (`AUTHENTICATION_METHOD=saml`):

- Sign in via `GET /api/auth/saml/login` (see [Authentication](../features/authentication.md)), then use the session JWT: `Authorization: Bearer <session-jwt>`
- Per-client permissions apply (global admin, client creator, or client_users entry)

**Users** (`AUTHENTICATION_METHOD=users`):

- Include a valid JWT from login: `Authorization: Bearer <jwt-token>`
- Per-client permissions apply

### WebSocket Gateway

The WebSocket gateway uses the same authentication as HTTP. Clients must authenticate on connect and set their context using the `setClient` event before forwarding events. Per-client access is enforced on `setClient`.

For detailed authentication requirements, see the [Authentication Feature](../features/authentication.md).

## Rate Limiting

The application implements configurable rate limiting on all API endpoints to prevent abuse and protect against DoS attacks.

### Configuration

Rate limiting is configured via environment variables:

- **`RATE_LIMIT_ENABLED`** Enable/disable rate limiting
  - Default: `true` in production, `false` in development
- **`RATE_LIMIT_TTL`** Time window in seconds (default: `60`)
- **`RATE_LIMIT_LIMIT`** Maximum number of requests per window (default: `100`)

### Behavior

- **Production**: Rate limiting is **enabled by default** (100 requests per 60 seconds)
- **Development**: Rate limiting is **disabled by default** (allows up to 10,000 requests per window)

### Error Response

When rate limit is exceeded, the API returns:

- **Status Code**: `429 Too Many Requests`
- **Message**: `"Too many requests, please try again later."`

## CORS Configuration

The application implements production-safe CORS defaults to prevent unauthorized cross-origin requests.

### Configuration

CORS is configured via the `CORS_ORIGIN` environment variable:

- **`CORS_ORIGIN`** Comma-separated list of allowed origins
  - Example: `"https://agenstra.com,https://app.agenstra.com"`
  - If not set:
    - **Production**: CORS is **disabled** (no origins allowed) - most secure default
    - **Development**: CORS allows **all origins** (`*`) - convenient for local development

### Behavior

- **Production**: CORS is **disabled by default** (empty origins array)
  - **Warning**: If `CORS_ORIGIN` is not set in production, the application will log a warning and CORS will be disabled
  - **Required**: Set `CORS_ORIGIN` to allow specific origins in production

- **Development**: CORS allows **all origins** (`*`) by default

## Outbound client workspace URLs (SSRF)

Requests and WebSocket handshakes to each workspace’s **stored agent-manager base URL** are validated to reduce SSRF and DNS rebinding risk: URL shape, optional hostname allowlist, HTTPS in production, TLS verification (configurable in non-production), and DNS checks on resolved addresses (unless opted out). Variable names align with frontend **`CONFIG_*`** patterns where applicable. See **[Environment configuration](../deployment/environment-configuration.md)** for `CLIENT_ENDPOINT_*` settings (including production requirement for `CLIENT_ENDPOINT_ALLOWED_HOSTS`).

## Environment Variables

See the application docs and environment configuration for complete environment variable documentation.

**Application-specific:** `PORT` - HTTP / Socket.IO / VNC port (default: `3100`)

- `WEBSOCKET_NAMESPACE` - Socket.IO namespace for agent proxying (default: `socket/clients`)
- `TICKETS_WEBSOCKET_NAMESPACE` - Ticket board namespace (default: `socket/tickets`)
- `KNOWLEDGE_WEBSOCKET_NAMESPACE` - Knowledge board namespace (default: `socket/pages`)
- `STATUS_WEBSOCKET_NAMESPACE` - Status notifications namespace (default: `socket/status`)
- `STATUS_PROVISIONING_POLL_INTERVAL_MS` - Fast status poll while environment provisioning is running (default: `3000`, 1000–30000)
- `WEBSOCKET_CORS_ORIGIN` - CORS origin(s) for WebSocket; falls back to `CORS_ORIGIN`, then `*` for Socket.IO
- `NODE_ENV` - Environment mode (`development` or `production`)
- **Migration:** `WEBSOCKET_PORT` and `CLIENTS_REMOTE_WS_PORT` are removed; re-provision existing stacks.

**CORS Configuration:** `CORS_ORIGIN` - Allowed CORS origins (comma-separated list)

**Rate Limiting:** `RATE_LIMIT_ENABLED` - Enable/disable rate limiting

- `RATE_LIMIT_TTL` - Time window in seconds (default: `60`)
- `RATE_LIMIT_LIMIT` - Maximum requests per window (default: `100`)

**Client workspace endpoints (SSRF):** `CLIENT_ENDPOINT_ALLOWED_HOSTS` - Allowed endpoint hostnames (comma-separated or `*`); **required in production** `CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP` - Allow `http:` endpoints in production when `true`

- `CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST` - Allow private/loopback targets and skip DNS rebinding check when `true` (same pattern as `CONFIG_*`: no separate skip-DNS flag)
- `CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED` - TLS verify outbound HTTPS (set `false` only outside production)
- `INTEGRATION_ALLOWED_INTERNAL_HOSTS` - Hostnames (comma-separated, or `*`) of deployment / Atlassian integrations allowed on private or loopback addresses (default: unset, public addresses only)

**Authentication:** `AUTHENTICATION_METHOD` - Authentication method: `api-key`, `mtls`, `users`, `oidc`, or `saml` (default: inferred from `STATIC_API_KEY`: api-key if set, else oidc; `mtls` requires `MTLS_CA_CERT`)

- `STATIC_API_KEY` - Static API key (required when `AUTHENTICATION_METHOD=api-key`)
- `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_TOKEN_VALIDATION` (`ONLINE` default / `OFFLINE`), `OIDC_AUDIENCE`, `OIDC_AUTHORIZED_PARTIES` - OIDC mode (`OIDC_ISSUER` is also the default issuer for `oidc` clients)
- `SAML_IDP_SSO_URL`, `SAML_IDP_CERT`, `SAML_IDP_ISSUER`, `SAML_SP_ENTITY_ID`, `SAML_SP_ACS_URL`, `SAML_FRONTEND_CALLBACK_URL` - SAML mode
- `JWT_SECRET` - Required for users, oidc and saml modes (sessions, PATs)
- Full reference: [Environment Configuration](../deployment/environment-configuration.md)

**Database:** `DB_HOST` - Database host (default: `localhost`)

- `DB_PORT` - Database port (default: `5432`)
- `DB_USERNAME` - Database username (default: `postgres`)
- `DB_PASSWORD` - Database password (default: `postgres`)
- `DB_DATABASE` - Database name (default: `postgres`)

**Server Provisioning:** `HETZNER_API_TOKEN` - Hetzner API token

- `DIGITALOCEAN_API_TOKEN` - DigitalOcean API token
- `VULTR_API_KEY` - Vultr API key
- `LINODE_API_TOKEN` - Akamai (Linode) API token
- `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY` - AWS access key
- `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID` - Azure app registration and subscription
- `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID` - API token and project of the dataforest team
- `ENCRYPTION_KEY` - Encryption key for sensitive data

**Dynamic provider plugins (optional):** `DYNAMIC_PROVISIONING_PROVIDERS` - Extra provisioning packages (critical registry)

- `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` - Extra context import provider packages
- `DYNAMIC_PROVIDERS_FAIL_FAST` - Abort startup on critical provider load errors when `true`
- `DYNAMIC_PROVIDER_PLUGIN_PATH` / `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Post-build plugin mount and startup install

See [Dynamic provider plugins](../features/dynamic-provider-plugins.md) and [Environment configuration](../deployment/environment-configuration.md).

**Container isolation:** `ISOLATION_CAPABILITIES_INTERVAL_MS` - Interval of the isolation capability refresh job (default: `900000`; `0` disables)

- `ISOLATION_CAPABILITIES_BATCH_SIZE` - Workspaces refreshed per run (default: `25`)

## Database Setup

The application uses TypeORM and requires a database connection to be configured. See the application docs for database setup requirements and entity schema.

## Docker Deployment

The application includes Dockerfiles for containerized deployment:

```bash
# Build API container
nx docker:api agenstra-backend-agent-controller
```

### Running the Container

```bash
# Run with docker-compose (recommended)
cd apps/agenstra/backend-agent-controller
docker compose up -d

# Or run directly
docker run \
  -p 3100:3100 \
  -e CORS_ORIGIN="https://agenstra.com" \
  -e RATE_LIMIT_ENABLED=true \
  -e RATE_LIMIT_LIMIT=100 \
  backend-agent-controller:api
```

The API image uses the same **non-root `agenstra`** user, **root entrypoint then privilege drop**, and optional Docker socket hardening as the agent manager when the socket is mounted. See **[Container image security](../security/container-images.md)** and **[Docker deployment](../deployment/docker-deployment.md#container-security-images)**.

## Production Deployment Checklist

Before deploying to production, ensure:

- `NODE_ENV=production` is set
- `CORS_ORIGIN` is configured with your production domain(s)
- `RATE_LIMIT_ENABLED=true` (or leave unset, defaults to `true` in production)
- `RATE_LIMIT_LIMIT` is set to an appropriate value for your use case
- `STATIC_API_KEY` or OIDC / SAML settings are configured
- Database credentials are secure
- `ENCRYPTION_KEY` is set for sensitive data encryption

## Related documentation

- **[Client Management Feature](../features/client-management.md)** Client management guide
- **[Server Provisioning Feature](../features/server-provisioning.md)** Server provisioning guide
- **[WebSocket Communication Feature](../features/websocket-communication.md)** WebSocket communication guide
- **[Tickets and Workspaces](../features/tickets-and-workspaces.md)** Tickets, migration, automation
- **[Usage Statistics](../features/usage-statistics.md)** Controller usage metrics
- **[Message Filters](../features/message-filters.md)** Layered chat message filters
- **[Egress Filtering](../features/egress-filtering.md)** Per-environment web traffic filtering
- **[Container Isolation Levels](../features/container-isolation.md)** Standard (`runc`), gVisor-sandboxed, gVisor-on-KVM and microVM environments
- **[Atlassian import](../features/atlassian-import.md)** Atlassian site connections and Jira/Confluence import configurations
- **[Agent configuration](../features/agent-configuration.md)** Three-layer runtime overlays and worker sync
- **[Dynamic provider plugins](../features/dynamic-provider-plugins.md)** Runtime provisioning and import provider extensions
- **[Deployments](../features/deployment.md)** Workspace deployments on CI/CD connections (GitHub Actions, GitLab CI, Jenkins)
- **[Deployment Guide](../deployment/production-checklist.md)** Production deployment guide

## License

This application is licensed under the **Business Source License 1.1 (BUSL-1.1)**.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

---

_For detailed technical specifications, see the application and API reference docs linked below._
