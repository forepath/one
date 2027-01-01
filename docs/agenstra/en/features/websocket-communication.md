<!-- nav: WebSocket Communication -->

# WebSocket Communication

Real-time bidirectional communication between frontend, controller, and manager using Socket.IO WebSocket connections.

## Overview

Agenstra uses WebSocket (Socket.IO) for real-time bidirectional communication. The architecture supports:

- **Frontend ↔ Controller (`socket/clients` namespace)**: Workspace selection (`setClient`), `forward` to remote agent-managers, and controller-originated ticket hints for chat
- **Frontend ↔ Controller (`socket/tickets` namespace)**: Ticket board and automation realtime for subscribers
- **Frontend ↔ Controller (`socket/status` namespace)**: Per-user workspace/environment notification state (git dirty, unread chat) without `setClient`
- **Frontend ↔ Controller (`socket/notifications` namespace)**: In-app notifications of the console (toasts and notification center)
- **Controller ↔ Manager**: Event forwarding to remote agent-managers
- **Manager ↔ Agent Containers**: Real-time chat and container communication

On the controller, Socket.IO namespaces **`socket/clients`**, **`socket/tickets`**, **`socket/pages`** (knowledge), **`socket/status`** and **`socket/notifications`** share the HTTP **`PORT`** (default 3100) with REST (`/api/`) and VNC (`/socket/vnc`). Engine.IO path is `/socket.io/`.

### Live updates (`socket/live` namespace)

The console opens one Socket.IO connection per browser tab to **`socket/live`** (`LIVE_WEBSOCKET_NAMESPACE`). When an entry changes, no matter whether by a person, a background job or a webhook, the console gets a notice and loads the entry again through the REST API. The connection never carries contents.

- **Client to server**: `watch` with `{ watches: [{ area, id? }] }` is the complete list of what the open page shows. The answer names the areas that the account may watch.
- **Server to client**: `changed` with `{ changes: [{ area, id?, action }] }`, where `action` is `created`, `updated` or `deleted`. Without an `id`, several entries of the area have changed.
- **Access**: an account only learns about entries that it may read. Access tokens need `websocket:live:read` and the read scope of the area. The session is checked every 30 seconds and right after a change of role or a lock.
- **Without a connection**, open pages load again every 60 seconds.
- **Several API processes** share the notices through the key-value store.

## Authentication

WebSocket connections to the controller require authentication. Pass the `Authorization` header in the handshake (same as HTTP):

- **API key**: `Bearer <static-api-key>` or `ApiKey <static-api-key>`
- **mTLS**: `Certificate <certificate-assertion>`, or no header when the client certificate was presented in the TLS handshake of the native listener (full access, like the API key; see [Authentication](./authentication.md#mtls-client-certificate-authentication))
- **OIDC**: `Bearer <oidc-access-token>`
- **Users / SAML**: `Bearer <session-jwt>`
- **Users**: `Bearer <jwt-token>`

Unauthenticated connections are rejected with `connect_error` "Unauthorized". The `setClient` operation enforces per-client authorization: only users with access to the requested client (global admin, client creator, or client_users entry) can set that client context. Unauthorized attempts emit an `error` event with message "You do not have access to this client".

### Agent console status (`socket/status` namespace)

The agent console opens a dedicated Socket.IO connection to **`socket/status`** (derived from `controller.websocketUrl` by replacing `/socket/clients` with `/socket/status`, or via `controller.statusWebsocketUrl`). Handshake auth matches other controller namespaces.

- **No `setClient`**: the stream is scoped to the authenticated user only.
- **On connect**: server emits **`statusSnapshot`** with all accessible workspaces/environments (git dirty + unread flags, including nested `chats[]` for visible primary/user sessions).
- **While connected**: server emits **`statusPatch`** for deltas; background polling (`STATUS_POLL_INTERVAL_MS`, default 30s) refreshes git state and catches unread when no `socket/clients` socket is active. Successful VCS mutations proxied through the controller (stage, commit, fetch, pull, push including force, branch operations, conflict resolve, prepare-clean workspace) also emit **`statusPatch`** immediately to every user with access to that workspace.
- **Environment provisioning progress**: `statusSnapshot` / `statusPatch` carry optional `environmentProgress` (`[{ clientId, operations }]`) with running environment create / update operations per workspace; a patch with `operations: []` means the workspace finished. While any accessible workspace has running operations, a progress-only poll runs every `STATUS_PROVISIONING_POLL_INTERVAL_MS` (default 3s). Full and progress-only polls never overlap on the same socket, preventing older results from overwriting newer progress.
- **Agent workspace changes**: agent-manager broadcasts **`gitStateChanged`** on the **`socket/agents`** namespace after file writes, file-update notifications, workspace-affecting agent tool results, and local VCS/file mutations. The controller **`socket/clients`** gateway listens for **`gitStateChanged`** and **`fileUpdateNotification`**, then pushes **`statusPatch`** on the **`socket/status`** namespace to users with workspace access (same security model as VCS proxy hooks).
- **Client → server**: `markEnvironmentRead` `{ clientId, agentId, chatSessionId? }`, `markChatSessionRead` `{ clientId, agentId, chatSessionId }`, `setActiveEnvironment` `{ clientId, agentId | null, chatSessionId? }`.
- **Unread** is computed per visible chat session (latest agent message in that session; automation activity attributes to the primary session only). Environment `hasUnreadMessages` is the OR of those sessions. Per-session cursors live in `user_chat_session_read_state`; `user_environment_read_state` remains for env-level helpers.

See `libs/domains/agenstra/backend/feature-agent-controller/spec/asyncapi.yaml` and `libs/domains/agenstra/frontend/data-access-agent-console/docs/notifications-state.mmd`.

### In-app notifications (`socket/notifications` namespace)

The agent console opens a Socket.IO connection to **`socket/notifications`** (override via `NOTIFICATIONS_WEBSOCKET_NAMESPACE` on the server). It delivers what happened on the server (a deployment finished, a plan failed, an egress request was blocked, a provider reported a notice) as toasts and entries in the notification center.

- **Authentication**: interactive console sessions only. Personal access tokens, app tokens, the static API key / client certificate and locked users are rejected with `connect_error` "Unauthorized". Sessions are re-validated every 60 s (token expiry, lock state, current role) and after membership or role changes.
- **Rooms** are joined on the server only: the user's own room, one room per workspace the user is a member or creator of, and a staff room for admins and managers (they may access every workspace, so workspace events reach them through it). Personal outcomes (for example the result of a chat plan or a deployment someone triggered) go to that user only.
- **Server → Client**: `notification` with `{ id, type, severity, occurredAt, params, source, defaultMessage? }`. `severity` is `success`, `info`, `warning` or `danger`; `params` holds ids, names, statuses and counts only (never prompts, chat content, secrets or raw error texts); `source` is `platform` or the provider key of a `provider.notice`; `defaultMessage` (`{ en, de }`) is the plain-text fallback of provider notices. The console renders the texts from `type` and `params`.
- **Server → Client**: `notificationState` with `{ action, ids? }` when the user's stored notifications change (`read` / `removed` / `resolved` with ids, `read_all`, `cleared`), sent to all the user's own sockets so other tabs and devices follow. Events are stored per recipient for 30 days (at most 500 per user) and served by `GET /api/in-app-notifications` (see [Notifications](./notifications.md#history-api)).
- **Client → Server**: none (the namespace accepts no inbound events).

## Connection Flow

### Frontend to Controller

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller

    F->>AC: WebSocket Connect (with Authorization header)
    AC->>AC: Validate auth (api-key, mtls, oidc, users or saml)
    AC->>F: Connected
    F->>AC: setClient (clientId)
    AC->>AC: Check client access
    AC->>AC: Store Client Context
    AC->>F: setClientSuccess
```

### Controller to Manager

```mermaid
sequenceDiagram
    participant AC as Agent Controller
    participant AM as Agent Manager

    AC->>AM: WebSocket Connect
    AM->>AC: Connected
    AC->>AM: forward (login, credentials)
    AM->>AM: Validate & Authenticate
    AM-->>AC: loginSuccess
    AM-->>AC: chatMessage (history)
```

## Events

### Frontend → Controller

#### setClient

Set the client context for subsequent operations:

```typescript
socket.emit('setClient', {
  clientId: 'client-uuid',
});
```

#### forward

Forward an event to the remote agent-manager:

```typescript
socket.emit('forward', {
  event: 'chat',
  payload: { message: 'Hello, agent!', chatId: 'chat-session-uuid' }, // chatId optional; primary when omitted
  agentId: 'agent-uuid', // Optional, for auto-login
});
```

Common forwarded agent-manager events for chat:

- `login` — credentials plus optional `chatId` (defaults to the agent’s primary session)
- `chat` — message payload; optional `chatId` scopes persistence and emits to that user-visible session
- `restoreChat` — `{ chatId }` to re-emit history for a specific session after the client clears its local thread

### Controller → Frontend (`clients` namespace)

#### setClientSuccess

Confirmation that client context was set (or was already selected):

```typescript
{
  clientId: 'client-uuid',
  message: 'Client context set'
}
```

#### forwardAck

Acknowledgement that a `forward` command was accepted for dispatch to the manager.

#### Proxied manager events

The controller re-emits manager events **using their original event names** to the initiating browser socket only (for example `chatMessage`, `containerStats`, `terminalOutput`, `environmentProgress`). Shapes match the agent-manager AsyncAPI.

Terminal startup preserves the initial shell prompt without requiring an Enter keypress: the manager subscribes to PTY output before WebSocket connection completes and buffers startup output until `terminalCreated` is emitted. The console consumes output starting at sequence zero and initializes each terminal only once, so session-state updates do not reset its display.

`environmentProgress` is broadcast by the manager to every connected socket (no agent login required), so the console receives live provisioning progress as soon as a workspace is selected via `setClient`.

`opencodeConfigSynced` is also broadcast without agent login after effective OpenCode config and secrets are successfully applied (`data: { agentId }`). It covers environment, workspace, and global config changes, including updates without container recreation. The console refreshes cached model and slash-command catalogs for that environment; reconnecting/selecting a workspace also refreshes its previously requested catalogs to recover changes missed while disconnected. Failed or deferred config syncs do not emit this event.

Authenticated environments receive an immediate `containerStats` snapshot and periodic updates. Each periodic tick resolves the environment's current container ID, so config or environment-variable provisioning that replaces a container continues reporting its running status and stats without requiring another login or WebSocket reconnect.

#### Controller-originated ticket events (still on `clients`)

To refresh ticket metadata in chat without subscribing to `tickets`, the controller may emit `ticketChatTicketUpsert` and automation timeline payloads such as `ticketAutomationRunChatUpsert` to room `client:{clientId}`. Chat plan mode uses controller-handled `createChatPlan` / `refineChatPlan` / `executeChatPlan` / `cancelChatPlan` and emits `chatPlanUpsert` (hydrate on login + live room broadcast). See the agent-controller AsyncAPI for fields and [Chat plan mode](./chat-plan-mode.md).

### Manager → Controller

#### loginSuccess

Authentication successful:

```typescript
{
  message: 'Welcome, Agent Name!';
}
```

#### chatMessage

Chat messages (user or agent). When the turn belongs to a persisted user-visible session, `data` includes `chatId`:

```typescript
// User message
{
  from: 'user',
  text: 'Hello, agent!',
  timestamp: '2024-01-01T00:00:00Z',
  chatId: 'chat-session-uuid'
}

// Agent message
{
  from: 'agent',
  response: {
    type: 'text',
    result: 'Hello, user!'
  },
  timestamp: '2024-01-01T00:00:00Z',
  chatId: 'chat-session-uuid'
}
```

#### restoreChat / restoreChatSuccess

Client requests history for a session; server acknowledges after replaying events:

```typescript
// Client → Manager (via forward)
{ chatId: 'chat-session-uuid' }

// Manager → Client
{
  success: true,
  data: { chatId: 'chat-session-uuid', message: '...' },
  timestamp: '2024-01-01T00:00:00Z'
}
```

## Tickets board realtime (`tickets` namespace)

Use a second Socket.IO connection to the same controller origin with namespace **`socket/tickets`** (override via `TICKETS_WEBSOCKET_NAMESPACE` on the server).

### Flow

```mermaid
sequenceDiagram
    participant UI as TicketsBoard
    participant AC as AgentController

    UI->>AC: connect /tickets (Authorization)
    UI->>AC: setClient (clientId)
    AC->>AC: ensureClientAccess
    AC->>UI: setClientSuccess
    Note over AC: REST mutation persists ticket
    AC->>UI: ticketUpsert payload
```

### Client → Server

- `setClient` with `{ clientId }`, joins Socket.IO room `client:{clientId}` when authorized

### Server → Client

Typical events include `ticketUpsert`, `ticketRemoved`, `ticketCommentCreated`, `ticketActivityCreated`, `ticketAutomationUpsert`, `ticketAutomationRunUpsert`, `ticketAutomationRunStepAppended`, and `knowledgeRelationChanged` (same relation payload as the pages namespace). Errors use the `error` event on this namespace.

See **[Tickets and Workspaces](./tickets-and-workspaces.md)** for product context and **[Backend Agent Controller Application](../applications/backend-agent-controller.md)** for configuration.

## Knowledge board realtime (`pages` namespace)

Use namespace **`socket/pages`** on the same controller origin. After `setClient`, room broadcasts include `knowledgeTreeChanged`, `knowledgeRelationChanged`, and `knowledgePageActivityCreated`. Errors use `error`.

REST source of truth: OpenAPI `/knowledge/*` on the agent-controller.

## Reconnection Handling

### Frontend Reconnection

When the frontend reconnects to the controller:

1. WebSocket automatically reconnects (repeat for `tickets` if used)
2. Frontend sends `setClient` event to restore context on each namespace
3. Frontend sends `forward` event with `login` (optional `chatId`) to restore agent login (`clients` only)
4. Controller forwards login to manager
5. Manager restores chat history for the selected or primary session
6. Frontend clears old events to prevent duplicates; switching sessions uses `restoreChat` with the target `chatId`

### Controller-to-Manager Reconnection

When the controller reconnects to a manager:

1. WebSocket automatically reconnects
2. Controller automatically restores agent logins for all previously logged-in agents
3. Manager restores chat history for each agent
4. Events are forwarded to the frontend

## Chat History Restoration

Chat history is restored per session:

1. On `login`, the manager loads recent history for the requested `chatId` (or the primary session when omitted)
2. History is sent as `chatMessage` events (with `chatId` when applicable)
3. To switch sessions without re-login, the client emits `restoreChat` with `{ chatId }`; the manager re-emits history and then `restoreChatSuccess`
4. Frontend clears the previous local thread before restore to prevent duplicates

## Event Forwarding

The controller forwards events bidirectionally:

- **Frontend → Manager**: User events (chat, file operations, etc.)
- **Manager → Frontend**: Agent responses and events

### Example: Chat Message Flow

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant A as Agent Container

    F->>AC: forward (chat, message, chatId)
    AC->>AM: forward (chat, message, chatId)
    AM->>A: Send Message (stdin)
    A-->>AM: Agent Response
    AM->>AM: Save Messages (session)
    AM-->>AC: chatMessage (user, chatId)
    AM-->>AC: chatMessage (agent, chatId)
    AC-->>F: chatMessage (user, chatId)
    AC-->>F: chatMessage (agent, chatId)
```

## Error Handling

### Connection Errors

- Automatic reconnection with exponential backoff
- State restoration on reconnection
- Error events sent to frontend

### Authentication Errors

- `connect_error` "Unauthorized" when WebSocket auth fails
- `error` "You do not have access to this client" when setClient is forbidden
- `loginError` event on agent authentication failure
- Generic error messages to prevent information disclosure
- Automatic retry on reconnection

## Related documentation

- **[Chat Interface](./chat-interface.md)** Chat functionality details
- **[Tickets and Workspaces](./tickets-and-workspaces.md)** Ticket board and automation
- **[Agent Management](./agent-management.md)** Agent authentication
- **[Backend Agent Controller Application](../applications/backend-agent-controller.md)** Controller WebSocket details
- **[Backend Agent Manager Application](../applications/backend-agent-manager.md)** Manager WebSocket details

---

_For detailed WebSocket event specifications, see the [API Reference](../api-reference/README.md) and the published [Agent Controller AsyncAPI](/spec/agent-controller/asyncapi.yaml) and [Agent Manager AsyncAPI](/spec/agent-manager/asyncapi.yaml)._
