<!-- nav: Features -->

# Features Documentation

This section provides comprehensive documentation for all features in the Agenstra system.

## Overview

Agenstra provides a complete set of features for managing distributed AI agent infrastructure:

- **[Agent configuration](./agent-configuration.md)** Three-layer runtime settings UI (structured + raw), V2-only overlays, heredity locks
- **Client Management** Manage multiple remote agent-manager instances
- **Agent Management** Create, manage, and interact with AI agents
- **Server Provisioning** Automated cloud server provisioning
- **WebSocket Communication** Real-time bidirectional communication
- **File Management** File system operations in agent containers
- **Version Control** Git operations directly from the web interface
- **Web IDE** Monaco Editor integration for code editing
- **Chat Interface** AI chat functionality with real-time responses
- **[File attachments](./file-attachments.md)** Attach/download files on tickets, knowledge pages, and chat context with read-only agent mirroring
- **[Chat plan mode](./chat-plan-mode.md)** Explore-only OpenCode planning with refine and execute-into-chat; a searchable **Plans** page edits plans until they run
- **[Agent tasks](./agent-tasks.md)** Recurring, cron-scheduled agent prompts managed in the console or by the agent itself
- **[Environment graphs](./environment-graphs.md)** Per-environment code / knowledge, path and prompt reference graphs, workspace and global graph exploration, and `agenstra_graph_*` MCP tools
- **[Agent handoffs](./agent-handoffs.md)** Agents hand tasks to other agents of the same workspace and always get a response back
- **[Deployments](./deployment.md)** Workspace deployment workflows on admin-managed CI/CD connections (GitHub Actions, GitLab CI, Jenkins), run history, live status and `agenstra_deployments_*` MCP tools
- **Authentication** Multiple authentication methods with configurable user registration
- **Tickets and Workspaces** Ticket boards, migration, and automation on the controller
- **Usage Statistics** Controller-backed usage and filter metrics (distinct from container stats)
- **[Admin Overview](./admin-overview.md)** Admin and manager dashboard of the instance: activity, tickets, runs and security, combined or per workspace
- **[Action Center](./action-center.md)** Live to-do sidebar for admins and managers: approvals, failed automation and deployments, broken integrations and setup suggestions, with silencing
- **[Notifications](./notifications.md)** Toasts for every result and live event, a notification center behind the bell (server events stored per user for 30 days) and optional desktop notifications
- **Message Filters** Layered regex policies for chat traffic
- **Egress Filtering** Per-environment web traffic filtering via an egress guard sidecar
- **Container Isolation Levels** Per-environment choice between standard Docker (`runc`), a gVisor sandbox, gVisor on KVM and a KVM microVM, validated by runtime probes
- **Atlassian import** Admin-managed site connections and import configs (Jira and Confluence) into tickets and knowledge
- **Dynamic provider plugins** Extend provisioning, agents, context import, and chat filters via env-configured packages
- **OpenTelemetry** Optional Prometheus metrics and OTLP export (disabled by default)

## Features

### [Agent configuration](./agent-configuration.md)

Three-layer (admin / workspace / environment) runtime settings with a shared structured editor, raw JSON mode, path heredity locks, and V2-only overlays synced to agent workers.

**Key Capabilities**:

- Structured sectioned tabs plus always-available raw JSON
- Stackable MCP / skills / plugins; replace-and-lock for permissions and policies
- Network settings stored as layer secrets (`HTTP_PROXY`, …)
- Console route `/agent-config` and chat workspace/environment modals

### [Client Management](./client-management.md)

Create and manage clients (remote agent-manager instances). Connect to existing agent-managers or provision new servers automatically.

**Key Capabilities**:

- Create, read, update, and delete clients
- Configure authentication (API key or OIDC client credentials)
- Per-client permissions (users / oidc / saml mode): add and remove users with roles
- View client configuration and available agent types
- Manage multiple agent-manager instances from one console

### [Agent Management](./agent-management.md)

Create and manage AI agents with full lifecycle support. Agents run in Docker containers and can be interacted with via chat and file operations.

**Key Capabilities**:

- Create, read, update, and delete agents
- Agent authentication and credential management
- Container lifecycle management
- Plugin-based agent provider system

### [Server Provisioning](./server-provisioning.md)

Automated cloud server provisioning with Docker and agent-manager deployment. Supports Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure and dataforest.

**Key Capabilities**:

- Provision servers at any provider with configured credentials
- Automated Docker installation
- Automated agent-manager deployment
- Configure authentication, Git repositories, and agent settings

### [WebSocket Communication](./websocket-communication.md)

Real-time bidirectional communication between frontend, controller, and manager. Handles chat messages, events, and state synchronization.

**Key Capabilities**:

- Real-time chat with AI agents
- Event forwarding between components
- Automatic reconnection with state restoration
- Chat history restoration

### [File Management](./file-management.md)

File system operations in agent containers. Read, write, create, delete, and move files and directories.

**Key Capabilities**:

- Browse file system
- Read and edit files
- Create files and directories
- Delete and move files
- Real-time file updates

### [Version Control](./version-control.md)

Full Git operations directly from the web interface. View status, manage branches, commit, push, pull, and resolve conflicts.

**Key Capabilities**:

- View git status and branches
- Stage and unstage files
- Commit changes
- Push and pull from remote
- Rebase and switch branches
- Resolve merge conflicts

### [Web IDE](./web-ide.md)

Monaco Editor integration for code editing in agent containers. Syntax highlighting, code completion, and file management.

**Key Capabilities**:

- Syntax highlighting for multiple languages
- Code completion and IntelliSense
- File system browser
- Save and reload files
- Real-time file updates

### [Chat Interface](./chat-interface.md)

AI chat functionality with real-time responses. Send messages to agents and receive instant responses.

**Key Capabilities**:

- Send messages to agents
- Receive real-time responses
- View chat history
- Markdown rendering
- Automatic history restoration

### [Chat plan mode](./chat-plan-mode.md)

Explore-only OpenCode planning from the composer: live chat-scoped cards, refine in a modal, execute into the same visible chat.

**Key Capabilities**:

- Plan button beside prompt enhance
- Full composer context injection snapshot
- Explore-only hidden `-plan-*` sessions
- Chat-scoped hydrate across hard reload
- Execute plan into the current chat
- Plans page: search, edit until executed (read-only afterwards), refine and activity log

### [Deployments](./deployment.md)

Workspace deployments on the agent controller. Instance admins manage CI/CD connections (**Connections → CI/CD**); workspace admins define deployment workflows on top of them and make each one available to every environment of the workspace or to selected environments. Runs are triggered from the console, the API or, where allowed, by an environment through the `agenstra` MCP server.

**Key Capabilities**:

- Connections to GitHub Actions (GitHub App or PAT), GitLab CI (access token) and Jenkins (user + API token), shared with all or selected workspaces
- Workflows with repository, provider workflow, default ref and inputs; `global` or assigned to environments
- Optional agent trigger permission (`agentTriggerEnabled`) for `agenstra_deployments_trigger` / `_cancel_run`
- Run history including runs started on the provider (`external`), live status, jobs and log tails
- Audit entity events, search indexes and `deployment_workflow.*` / `deployment_run.*` webhooks

### [Authentication](./authentication.md)

Multiple authentication methods with configurable user registration. Support for API key, OIDC, SAML 2.0, and built-in user authentication with optional signup disable.

**Key Capabilities**:

- API key authentication for simple deployments
- OIDC (any provider, e.g. Keycloak) or SAML 2.0 for enterprise SSO
- Built-in user registration with email confirmation
- Password reset with 6-character alphanumeric codes
- Admin user management
- Optional signup disable for controlled onboarding

### [OpenAI-compatible API](./openai-compatible-api.md)

Call agents through the OpenAI API standard (Chat Completions, Responses, Conversations, Models, function calling) with PATs, app tokens or the instance credentials.

**Key Capabilities**:

- One base URL per agent; `model` selects the agent's LLM, chat sessions via header, `conversation` or `previous_response_id`
- Streaming (SSE) that respects outgoing message filters
- Function calling: the agent can call the client's own tools (harnesses), next to its workspace tools
- Same scopes, workspace access, statistics and webhooks as console chat turns

### [MCP server](./mcp-server.md)

Connect AI clients through the Model Context Protocol, limited by the scopes of a personal access token.

**Key Capabilities**:

- All operations of the API through a few tools, plus live events
- A separate token scope `mcp:write` that is never assigned automatically
- Administration page with an off switch, access rules and an activity list

### [Agent harness libraries](./agent-harness.md)

Shared Node / NestJS / Angular libraries on top of the OpenAI-compatible API to embed agents into other products.

**Key Capabilities**:

- Register product tools (decorators in NestJS) with schema checks, per-user enablement and human approval
- Context providers per turn, conversations (chat sessions) and the client tool loop
- Relay turns from the product backend to its frontend (SSE) with NgRx chat state

### [Packages](./packages.md)

Check additional packages before they run inside the application, and confirm those without a trusted signature.

### [Building packages](./building-packages.md)

How developers write a package: one description, the rules, and how the package is created.

### [Queues](./queues.md)

State of background jobs, schedules and services (administrators)

### [Webhooks](./webhooks.md)

Instance-scoped outbound webhook endpoints for controller events with optional workspace filters.

### [Email notifications](./email-notifications.md)

Queued identity emails (confirmation, password reset) via BullMQ.

### [Tickets and Workspaces](./tickets-and-workspaces.md)

Workspace-scoped tickets with collaboration, migration between clients, and ticket automation with realtime board updates.

**Key Capabilities**:

- Ticket CRUD, comments, and activity
- Workspace migration with coherent realtime rooms
- Automation configuration, approval, runs, and cancel
- Optional assisted body generation flows (see OpenAPI)

### [Usage Statistics](./usage-statistics.md)

Aggregated usage and filter metrics on the agent controller for reporting and operations.

**Key Capabilities**:

- Per-workspace and global summaries
- Chat I/O, filter drops, filter flags, and entity events
- Complements live **container** statistics from the agent-manager

### [Admin Overview](./admin-overview.md)

Dashboard of the instance's key figures for admins and managers, laid out like the audit page.

**Key Capabilities**:

- Summary bar, messages and security charts and per-area figures for a selectable period
- Combined numbers over all workspaces with a per-workspace comparison, or one workspace
- Same chat and security totals as the audit page; PAT scope `statistics:admin`

### [Action Center](./action-center.md)

Live to-do list across all workspaces in a right-hand sidebar, opened from the light bulb in the top bar (admins and managers, both console modes).

**Key Capabilities**:

- Suggested setup steps on top, to-dos per area as card stacks with deep links into the right workspace
- Live over Socket.IO (HTTP changes, worker events, Valkey revisions); silencing for oneself or (admins) everyone
- PAT scope `action_center:admin` (PATs only see their user's workspaces)

### [Notifications](./notifications.md)

Toasts for results and live events, kept in a notification center behind the bell in the top bar (every signed-in user; server events are stored per user for 30 days, own feedback stays in the current tab).

**Key Capabilities**:

- Live workspace and platform events over Socket.IO `socket/notifications`, recipients resolved on the server
- Optional desktop notifications for warnings and errors while the tab is in the background
- Read state synchronized live across tabs and devices; history API `/in-app-notifications` (PAT scopes `notifications:read` / `notifications:write`)
- Provider plugins can send notices (`provider.notice`) without choosing recipients

### [Message Filters](./message-filters.md)

Regex-based message filters (`message_filters`) layered global, workspace and environment; most restrictive wins.

### [Egress Filtering](./egress-filtering.md)

Per-environment web traffic filtering through an egress guard sidecar (Squid, dnsmasq, iptables) with audit events.

**Key Capabilities**:

- Organization-wide policies synced from the controller
- Agent-specific tuning on each manager
- Metrics integration with usage statistics

### [Container Isolation Levels](./container-isolation.md)

Per-environment container isolation: **standard** (Docker `runc`), **sandboxed** (gVisor `runsc`, `systrap` platform) **sandboxed-kvm** (gVisor `runsc`, `kvm` platform; needs `/dev/kvm`) or **microvm** (KVM microVM with its own guest kernel; needs `/dev/kvm`). Levels are offered only after real runtime probes pass on the agent manager host and are never silently downgraded.

**Key Capabilities**:

- Automatic selection of the strongest ready level, with confirmed user overrides
- Runtime probes (worker image, filesystem, exec, logs, shared egress namespace) with stable reason codes
- Stale-selection protection through capability revisions
- Capability transition and override notifications
- gVisor host preparation (including KVM detection) in cloud-init and a standalone host script

### [Atlassian connections](./atlassian-import.md)

Admin-only **Atlassian Cloud** integrations (**Connections → Atlassian**): store encrypted site credentials (OAuth 2.0 client credentials of an Atlassian service account, or email + API token), define Jira or Confluence import scopes per workspace, run on a scheduler or on demand, and manage sync markers for idempotent imports.

**Key Capabilities**:

- Atlassian connection CRUD with two auth variants (`app` service account OAuth, `token` API token) and a connection test whose result is persisted as connection status
- Import configuration CRUD with Jira or Confluence parameters and optional parent ticket or folder
- Scheduled and manual import runs with configurable batching and budgets
- Marker cleanup and optional marker release on ticket or knowledge delete
- Optional extra import providers via `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` (see [Dynamic provider plugins](./dynamic-provider-plugins.md))

### [Dynamic provider plugins](./dynamic-provider-plugins.md)

Extend Agenstra backends with extra provider packages **without forking** the controller or manager images. Supports baked-in deploy-graph dependencies and post-build volume mounts with optional startup `npm install`.

**Key Capabilities**:

- Add cloud provisioning providers on the controller (`DYNAMIC_PROVISIONING_PROVIDERS`)
- Add agent backends and chat filters on the manager
- Mount `./provider-plugins` or install from registry/tarballs at container startup
- Tiered fail-fast for critical provisioning registry (`DYNAMIC_PROVIDERS_FAIL_FAST`)

### [OpenTelemetry](./opentelemetry.md)

Optional Prometheus metrics scrape and OTLP export for the agent controller and agent manager. Disabled by default; requires `OTEL_ENABLED=true` and Basic auth credentials.

**Key Capabilities**:

- Kill switch via `OTEL_ENABLED`
- Prometheus exposition at `/otel/metrics` (outside `/api`)
- HTTP Basic auth for scrapers
- BullMQ queue job gauges on the controller
- Host and runtime metrics on both backends

## Feature Relationships

```mermaid
graph TB
    CM[Client Management]
    AM[Agent Management]
    SP[Server Provisioning]
    WS[WebSocket Communication]
    FM[File Management]
    VC[Version Control]
    IDE[Web IDE]
    Chat[Chat Interface]
    DEP[Deployments]
    AUTH[Authentication]
    TK[Tickets and Workspaces]
    ST[Usage Statistics]
    FR[Message Filters]
    EG[Egress Filtering]
    CI[Container Isolation]
    DP[Dynamic Provider Plugins]

    SP --> CM
    CM --> AM
    AM --> WS
    AM --> FM
    AM --> VC
    AM --> IDE
    AM --> Chat
    CM --> DEP
    DEP --> AM
    WS --> Chat
    WS --> TK
    FM --> IDE
    VC --> IDE
    AUTH --> AM
    AUTH --> ST
    TK --> WS
    FR --> Chat
    FR --> ST
    TK --> AM
    DP --> SP
    DP --> AM
    SP --> CI
    CI --> AM
    EG --> CI
```

## Related documentation

- **[Getting Started](../getting-started.md)** Quick start guide
- **[Architecture](../architecture/README.md)** System architecture
- **[Applications](../applications/README.md)** Application documentation
- **[Deployment](../deployment/README.md)** Deployment guides

---

_For detailed information about each feature, see the individual feature documentation pages._
