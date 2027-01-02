<!-- nav: Components -->

# Components

This document provides a detailed breakdown of all system components, their responsibilities, and relationships.

## Backend Applications

### Backend Agent Controller

**Location**: `apps/agenstra/backend-agent-controller`

**Purpose**: Centralized control plane for managing multiple distributed agent-manager instances.

**Key Components** (via `ClientsModule` and related providers from `@forepath/agenstra/backend`):

- `ClientsController` - HTTP REST API for clients. Agents, files, chats, environment variables, provisioning and other topics have controllers of their own, such as `ClientAgentsController`
- Area `workspaces` - Clients with permission checks, see [Workspaces](#workspaces)
- `ClientUsersService` - Manages client-user relationships and per-client roles
- `ClientsGateway` - WebSocket `socket/clients` namespace (manager proxy, ticket hints for chat)
- `TicketsBoardGateway` - WebSocket `socket/tickets` namespace (ticket board realtime)
- `ClientAgentProxyService` - Proxies HTTP requests to remote agent-managers
- `ClientIsolationController` / `IsolationSummariesService` - Workspace container isolation summaries (`/api/clients/:id/isolation`), creation validation, capability snapshots and transition notifications
- Area `provisioning` - Servers for workspaces, see [Server Provisioning](#server-provisioning)
- `DeploymentConnectionsController` (`/api/connections/deployments`, instance admins) and `ClientDeploymentsController` (`/api/clients/:clientId/deployments`) with `DeploymentConnectionsService`, `DeploymentWorkflowsService`, `DeploymentRunsService`, `DeploymentRealtimeService`, `AgentDeploymentRequestHandlerService` and the GitHub / GitLab / Jenkins providers (`DeploymentProviderRegistry`) - [Workspace deployments](../features/deployment.md)
- Ticket, automation, statistics, and egress-event ingestion services and repositories (see library source)

**Dependencies**:

- `@forepath/agenstra/backend` (Nest module: agent-controller feature bundle)
- PostgreSQL database
- OIDC / SAML identity provider (optional, can use API key or users auth)

**Ports**:

- HTTP API: `3100` (default)
- Socket.IO / VNC: same HTTP port `3100` (namespaces `socket/clients`, `socket/tickets`, `socket/pages`, `socket/status`; VNC `/socket/vnc`)

**Documentation**: [Backend Agent Controller Application](../applications/backend-agent-controller.md)

### Backend Agent Manager

**Location**: `apps/agenstra/backend-agent-manager`

**Purpose**: Agent management system with HTTP REST API and WebSocket gateway.

**Key Components** (via `AgentsModule` from `@forepath/agenstra/backend`):

- `AgentsController` - HTTP REST API for agent management (area `agents`, see [Agents](#agents))
- `AgentsContextDeploymentsController` - Agent context bridge for the `agenstra_deployments_*` MCP tools (`/api/agent-context/deployments`, forwarded to the controller as `agentDeploymentRequest`)
- `AgentsGateway` - WebSocket gateway for agent communication
- `DockerService` - Container management and log streaming
- `AgentEgressService`, `AgentEgressEventsCollectorService` and `AgentsEgressController` for the per-agent egress guard sidecar (`/api/agents/:id/egress`, `/api/egress/events`)
- `IsolationCapabilitiesService` and `IsolationController` - Container isolation probes (`runc` / gVisor `runsc-systrap` / gVisor on KVM `runsc-kvm`, each gVisor level probed independently) and capability record (`/api/isolation`, `/api/isolation/probe`)

**Dependencies**:

- `@forepath/agenstra/backend` (Nest module: agent-manager feature bundle)
- PostgreSQL database
- Docker (for container management)
- OIDC identity provider (optional, can use API key)

**Ports**:

- HTTP API: `3000` (default)
- Socket.IO / VNC: same HTTP port `3000` (namespace `socket/agents`; VNC `/socket/vnc`)

**Documentation**: [Backend Agent Manager Application](../applications/backend-agent-manager.md)

## Frontend Applications

### Frontend Agent Console

**Location**: `apps/agenstra/frontend-agent-console`

**Purpose**: Web-based IDE and chat interface for interacting with agents.

**Key Components**:

- `AgentConsoleChatComponent` - Main workspace shell (chat, files, Git, env)
- `AgentConsoleContainerComponent` - Layout and lazy-loaded routes
- `TicketsBoardComponent` - Ticket board
- `AuditComponent` - Admin audit views
- Monaco Editor integration
- NgRx state management (including identity auth routes)

**Dependencies**:

- `@forepath/agenstra/frontend/feature-agent-console` - Feature components
- `@forepath/agenstra/frontend/data-access-agent-console` - State management
- Angular framework
- NgRx store

**Ports**:

- Development: `4100` (default)
- Production: Configurable

**Documentation**: [Frontend Agent Console Application](../applications/frontend-agent-console.md)

## Backend Libraries

### Feature Agent Controller

**Location**: `libs/domains/agenstra/backend/feature-agent-controller`

**Purpose**: Client management and proxying functionality.

**Key Components**:

- `ClientEntity` - Client domain model
- `ClientUserEntity` - Client-user relationship with per-client roles
- `ClientAgentCredentialEntity` - Agent credential storage
- Ticket, comment, activity, automation, and body-generation entities
- Statistics shadow and event entities (`statistics_*` tables)
- Egress event entities (`statistics_egress_events`, ingest cursors)
- `ClientUsersRepository` - Client-user relationship data access
- `ClientUsersService` - Client-user relationship management
- `ClientAgentProxyService` - HTTP request proxying
- `ClientsGateway` - WebSocket `socket/clients` namespace
- `TicketsBoardGateway` - WebSocket `socket/tickets` namespace
- Deployment connection, workflow and run entities (`deployment_connections`, `deployment_workflows`, `deployment_runs`) and the CI/CD deployment providers

**Implementation**: Backend Agent Controller library

### Feature Agent Manager

**Location**: `libs/domains/agenstra/backend/feature-agent-manager`

**Purpose**: Agent management core functionality.

**Key Components**:

- `AgentEnvironmentVariableEntity` - Per-agent environment variables
- `AgentEgressEventEntity` - Aggregated egress guard decisions (the table `agents` also stores the effective `egressPolicy`, `messageFilters` and guard status)
- `AgentMessageEventEntity` - Structured agent message stream events
- `EgressOfAgentsService`, `ChatOfAgentsService` and others (`contributor-host/agents`) - What these areas do when something happens to an environment
- `AgentsGateway` - WebSocket gateway
- `DockerService` - Access to the area `containers` for the other services of this library
- `AgentProvider` - Plugin interface for agent providers
- `OpenCodeAgentProvider` - OpenCode agent implementation

**Implementation**: Backend Agent Manager library

### Agents

**Location**: `libs/domains/agenstra/areas/agents`

**Purpose**: Environments of the agent manager: create, change, start, stop and remove them, and bring a configuration into their container. An area of its own with two libraries:

- `@agenstra/agents-api` - Stored columns, answers of the API, progress, and the hooks for other areas
- `@agenstra/agents-manager` - Registered in the agent manager (`apps/agenstra/backend-agent-manager/src/areas.ts`)

**Key Components**:

- `AgentCreationService`, `AgentContainersService`, `AgentChangesService` - Create environments, start, stop, restart and remove them, change their name and description
- `AgentsStartupService` - Restarts the containers of all environments when the agent manager starts
- `AgentLifecycleService` - Calls the hooks of other areas in the order of `AGENT_LIFECYCLE_ORDER`. The egress guard comes before the container. When a hook is missing, the agent manager does not start
- `AgentConfigurationChangesService` - Policy, proxy, certificates and variables of a configuration
- `AssistantsService` - The assistants that contributors add
- `AgentEntity` - Table `agents`, also with the isolation level and its selection (`isolation_level`, `isolation_selection`)

Other areas inject interfaces such as `AGENTS`, `AGENT_DETAILS` and `ASSISTANTS`, never these classes. They take part in the life of an environment with `AGENT_LIFECYCLE_HOOKS`.

### Containers

**Location**: `libs/domains/agenstra/areas/containers`

**Purpose**: Everything around containers and their isolation levels. An area of its own with two libraries:

- `@agenstra/containers-api` - Names, order and rules of the isolation levels, shared with the agent controller and the console
- `@agenstra/containers-manager` - Registered in the agent manager (`apps/agenstra/backend-agent-manager/src/areas.ts`)

**Key Components**:

- `ContainerCreationService`, `ContainerUpdateService`, `ContainerLifecycleService` - Create, change, start, stop and remove containers
- `WorkloadExecService`, `ContainerCommandService`, `ContainerStreamsService` - Commands in containers and virtual machines
- `IsolationCapabilitiesService` and `IsolationController` - Checks of the isolation levels

Other areas inject interfaces such as `CONTAINERS`, `CONTAINER_EXEC` and `HOST_ISOLATION`, never these classes.

### Notifications

**Location**: `libs/domains/agenstra/areas/notifications`

**Purpose**: The one place where the agent controller announces what happened. An area of its own with three libraries:

- `@agenstra/notifications-api` - Interfaces and the type of a rule for notices
- `@agenstra/notifications-controller` - Registered in the agent controller (`apps/agenstra/backend-agent-controller/src/areas.ts`)
- `@agenstra/notifications-console` - Words for the notices of providers, registered in the agent console

**Key Components**:

- `AgenstraEventsService` - Sends an event to webhooks, the notification center and the action center
- `InAppNoticesService`, `InAppRecipientsService`, `InAppViewersService` - Turn events into notices, find who gets them and who may listen
- `ProviderNoticesService` - Notices that providers for servers and imports send
- `IdentityEventsService`, `IdentityEmailsService` - Events and emails of accounts and workspace members

Other areas inject the interfaces `AGENSTRA_EVENTS` and `PROVIDER_NOTICES`, never these classes. What an event contains and whether it becomes a notice is up to the area it comes from: `lib/notifications/<area>` in the feature library has the names, the contents and the rules until those areas are libraries of their own.

### Workspaces

**Location**: `libs/domains/agenstra/areas/workspaces`

**Purpose**: Who may use which workspace, how the agent controller reaches its agent manager, and what its computer can run. An area of its own with two libraries:

- `@agenstra/workspaces-api` - Interfaces, the names of its events and the rules for its notices
- `@agenstra/workspaces-controller` - Registered in the agent controller (`apps/agenstra/backend-agent-controller/src/areas.ts`)

**Key Components**:

- `WorkspaceAccessService` - The only place that decides who may read, change and delete a workspace
- `WorkspaceListService`, `WorkspaceAnswersService`, `WorkspaceChangesService`, `WorkspaceCredentialsService` - List, show, create, change and delete workspaces
- `AgentManagerClient` - Every call to an agent manager: checks the address, signs in and turns answers into errors
- `ClientAgentMembershipAccess` - Agent routes only reach environments of the workspace in the address
- `IsolationSummariesService`, `IsolationObservationsService`, `IsolationPlansService` - Isolation levels of the computer
- `ClientIsolationSnapshotEntity` - What the computer of each workspace offered last

Other areas inject interfaces such as `WORKSPACES`, `WORKSPACE_ACCESS` and `AGENT_MANAGER`, never these classes. Workspaces do not know who belongs to them: whoever stores something for a workspace registers as `WORKSPACE_LISTENERS`, `WORKSPACE_REMOVERS` or `WORKSPACE_DETAILS`. Accounts and memberships stay in the identity library.

### Server Provisioning

**Location**: `libs/domains/agenstra/areas/provisioning`

**Purpose**: Orders a server from a cloud, sets up an agent manager on it and creates the workspace. See [Server Provisioning](../features/server-provisioning.md). An area of its own with two libraries:

- `@agenstra/provisioning-api` - Interface for adding clouds, types of the routes, names of its events and the rules for its notices
- `@agenstra/provisioning-controller` - Registered in the agent controller (`apps/agenstra/backend-agent-controller/src/areas.ts`)

**Key Components**:

- `ServerProvidersService` - Clouds of the contributors and providers from `DYNAMIC_PROVISIONING_PROVIDERS`
- `ServerCatalogService` - Providers, server types and locations to choose from
- `ServerProvisioningService` - Orders a server and creates the workspace
- `ProvisionedServersService` - Shows and deletes the servers of existing workspaces
- `ProvisioningReferenceEntity` - Which server belongs to which workspace

Workspaces learn through `WORKSPACE_DETAILS` and `WORKSPACE_REMOVERS` which of them have a server. Whoever wants to know about servers registers as `PROVISIONED_SERVER_LISTENERS`, for example the statistics.

## Frontend Libraries

### Feature Agent Console

**Location**: `libs/domains/agenstra/frontend/feature-agent-console`

**Purpose**: Frontend feature components and UI.

**Key Components**:

- `AgentConsoleChatComponent` - Workspace shell
- `AgentConsoleContainerComponent` - Shell layout
- `TicketsBoardComponent`, `RuleManagerComponent`, `AuditComponent`
- `FileEditorComponent` - Monaco Editor integration
- `agentConsoleRoutes` - Route table and feature providers

**Implementation**: Frontend Feature Agent Console library

### Data Access Agent Console

**Location**: `libs/domains/agenstra/frontend/data-access-agent-console`

**Purpose**: State management (NgRx) and data access.

**Key Components**:

- **State Slices**:
  - `clients` - Client state management
  - `agents` - Agent state management
  - `containerSocket` - WebSocket `socket/clients` namespace connection/context state
  - `chatTimeline` - Chat messages, events, filters, and pagination
  - `terminals` - Terminal session registry and output ring
  - `ticketsBoardSocket` - WebSocket `socket/tickets` namespace state
  - `files` - File system state (including latest conflict notification)
  - `env` - Environment variables
  - `vcs` - Version control state
  - `authentication` - Authentication state (identity bundle)
  - `stats` - Container statistics state
  - `statistics` - Controller usage statistics
  - `workspaceDeployments` - Workspace deployment workflows and runs (`/pipelines/:clientId`)
  - `deploymentConnections` - Admin CI/CD connections (`/connections/deployments`)
  - `tickets`, `ticketAutomation` - Ticket board and automation
  - `clientAgentAutonomy` - Autonomy configuration
- **Facades**:
  - `ClientsFacade` - Client operations
  - `AgentsFacade` - Agent operations
  - `ContainerSocketFacade` - WebSocket connection and emit helpers
  - `ChatTimelineFacade` - Chat timeline state
  - `TerminalsFacade` - Terminal output state
  - `TicketsBoardSocketFacade` - Tickets namespace
  - `FilesFacade` - File operations
  - `EnvFacade` - Environment variables
  - `VcsFacade` - Git operations
  - `StatisticsFacade`, `WorkspaceDeploymentsFacade`, `DeploymentConnectionsFacade`, `TicketsFacade`, `TicketAutomationFacade`, `ClientAgentAutonomyFacade`
- **Effects**: NgRx effects for side effects
- **Selectors**: State selectors

**Implementation**: Frontend Data Access Agent Console library

## Component Dependencies

```mermaid
graph TB
    subgraph "Frontend"
        FE[frontend-agent-console]
        FFC[feature-agent-console]
        FDAC[data-access-agent-console]
    end

    subgraph "Backend"
        BAC[backend-agent-controller]
        BAM[backend-agent-manager]
        FBAC[feature-agent-controller]
        FBAM[feature-agent-manager]
        CONT[containers-manager]
    end

    FE --> FFC
    FE --> FDAC
    FFC --> FDAC

    BAC --> FBAC
    BAM --> FBAM
    BAM --> CONT

    FBAC -.->|HTTP/WS| FBAM
    FDAC -.->|HTTP/WS| BAC
```

## Database Schema

### Agent Controller Database

**Tables**:

- `clients` - Client entities (remote agent-manager instances)
- `client_users` - Many-to-many user-client relationships with per-client roles (admin/user)
- `client_agent_credentials` - Stored agent credentials for auto-login
- `provisioning_references` - Links clients to provisioned cloud servers

### Agent Manager Database

**Tables**:

- `agents` - Agent entities with container information
- `agent_chat_messages` - Chat message history (if implemented)

## External Dependencies

### Infrastructure

- **PostgreSQL** Database for both controller and manager
- **Docker** Container runtime for agent execution
- **OIDC / SAML identity provider** (e.g. Keycloak) Identity and access management (optional)

### Cloud Providers

- **Hetzner** Server provisioning provider
- **DigitalOcean** Server provisioning provider
- **Vultr**, **Akamai (Linode)**, **AWS**, **Azure**, **dataforest** Server provisioning providers

## Component Communication

### HTTP REST API

- Frontend → Agent Controller: Client management, proxied agent operations
- Agent Controller → Agent Manager: Proxied HTTP requests

### WebSocket

- Frontend ↔ Agent Controller (`socket/clients`): Workspace context, `forward` to manager, proxied events by name
- Frontend ↔ Agent Controller (`socket/tickets`): Ticket board and automation realtime
- Agent Controller ↔ Agent Manager (`socket/agents`): Event forwarding, agent communication

### Database

- **Agent Controller**: Clients, credentials, provisioning references, client users, tickets (`tickets`, `ticket_comments`, `ticket_activity`, `ticket_body_generation_sessions`), ticket automation (`client_agent_autonomy`, `ticket_automation`, `ticket_automation_run`, `ticket_automation_lease`, `ticket_automation_run_step`), statistics shadow and event tables (`statistics_users`, `statistics_clients`, `statistics_agents`, `statistics_provisioning_references`, `statistics_client_users`, `statistics_chat_io`, `statistics_chat_filter_drops`, `statistics_chat_filter_flags`, `statistics_entity_events`, `statistics_egress_events`), egress ingest cursors, container isolation snapshots (`client_isolation_snapshots`), workspace deployments (`deployment_connections`, `deployment_workflows`, `deployment_runs`)
- **Agent Manager**: Agents, chat messages (`agent_chat_messages`), agent message events (`agent_message_events`), environment variables (`agent_environment_variables`), egress guard events (`agent_egress_events`); agents carry `isolation_level` and `isolation_selection`

## Related documentation

- **[System Overview](./system-overview.md)** High-level architecture
- **[Data Flow](./data-flow.md)** Communication patterns
- **[Backend Agent Controller Application](../applications/backend-agent-controller.md)** Application details
- **[Backend Agent Manager Application](../applications/backend-agent-manager.md)** Application details
- **[Frontend Agent Console Application](../applications/frontend-agent-console.md)** Application details

---

_For implementation details, see the respective library and application README files._
