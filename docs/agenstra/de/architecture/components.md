<!-- nav: Komponenten -->

# Komponenten

Dieses Dokument schlüsselt alle Systemkomponenten mit ihren Zuständigkeiten und Beziehungen im Detail auf.

## Backend-Anwendungen

### Backend Agent Controller

**Speicherort**: `apps/agenstra/backend-agent-controller`

**Zweck**: Zentrale Steuerungsebene zur Verwaltung mehrerer verteilter Agent-Manager-Instanzen.

**Wichtige Komponenten** (über `ClientsModule` und zugehörige Provider aus `@forepath/agenstra/backend`):

- `ClientsController` - HTTP-REST-API für Clients. Agents, Dateien, Chats, Umgebungsvariablen, Bereitstellung und weitere Themen haben eigene Controller, zum Beispiel `ClientAgentsController`
- Bereich `workspaces` - Clients mit Berechtigungsprüfungen, siehe [Workspaces](#workspaces)
- `ClientUsersService` - Verwaltet die Beziehungen zwischen Clients und Benutzern sowie die Rollen pro Client
- `ClientsGateway` - WebSocket-Namespace `socket/clients` (Manager-Proxy, Ticket-Hinweise für den Chat)
- `TicketsBoardGateway` - WebSocket-Namespace `socket/tickets` (Echtzeit-Updates des Ticket-Boards)
- `ClientAgentProxyService` - Leitet HTTP-Requests per Proxy an entfernte Agent-Manager weiter
- `ClientIsolationController` / `IsolationSummariesService` - Übersichten zur Container-Isolation des Workspaces (`/api/clients/:id/isolation`), Validierung beim Anlegen, Capability-Snapshots und Benachrichtigungen bei Zustandswechseln
- Bereich `provisioning` - Server für Workspaces, siehe [Server-Bereitstellung](#server-bereitstellung)
- `DeploymentConnectionsController` (`/api/connections/deployments`, Instanz-Admins) und `ClientDeploymentsController` (`/api/clients/:clientId/deployments`) mit `DeploymentConnectionsService`, `DeploymentWorkflowsService`, `DeploymentRunsService`, `DeploymentRealtimeService`, `AgentDeploymentRequestHandlerService` und den Providern für GitHub / GitLab / Jenkins (`DeploymentProviderRegistry`) - [Workspace-Deployments](../features/deployment.md)
- Services und Repositorys für Tickets, Automatisierung, Statistiken und die Aufnahme von Egress-Events (siehe Quellcode der Bibliothek)

**Abhängigkeiten**:

- `@forepath/agenstra/backend` (Nest-Modul: Feature-Bundle des Agent Controllers)
- PostgreSQL-Datenbank
- OIDC- / SAML-Identity-Provider (optional; alternativ API-Schlüssel oder Users-Authentifizierung)

**Ports**:

- HTTP-API: `3100` (Standard)
- Socket.IO / VNC: derselbe HTTP-Port `3100` (Namespaces `socket/clients`, `socket/tickets`, `socket/pages`, `socket/status`; VNC `/socket/vnc`)

**Dokumentation**: [Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)

### Backend Agent Manager

**Speicherort**: `apps/agenstra/backend-agent-manager`

**Zweck**: Agentenverwaltung mit HTTP-REST-API und WebSocket-Gateway.

**Wichtige Komponenten** (über `AgentsModule` aus `@forepath/agenstra/backend`):

- `AgentsController` - HTTP-REST-API für die Agentenverwaltung (Bereich `agents`, siehe [Agenten](#agenten))
- `AgentsContextDeploymentsController` - Kontextbrücke des Agenten für die MCP-Tools `agenstra_deployments_*` (`/api/agent-context/deployments`, als `agentDeploymentRequest` an den Controller weitergeleitet)
- `AgentsGateway` - WebSocket-Gateway für die Agentenkommunikation
- `DockerService` - Container-Verwaltung und Log-Streaming
- `AgentEgressService`, `AgentEgressEventsCollectorService` und `AgentsEgressController` für den Egress-Guard-Sidecar pro Agent (`/api/agents/:id/egress`, `/api/egress/events`)
- `IsolationCapabilitiesService` und `IsolationController` - Prüfungen der Container-Isolation (`runc` / gVisor `runsc-systrap` / gVisor auf KVM `runsc-kvm`, jede gVisor-Stufe wird separat geprüft) und Capability-Datensatz (`/api/isolation`, `/api/isolation/probe`)

**Abhängigkeiten**:

- `@forepath/agenstra/backend` (Nest-Modul: Feature-Bundle des Agent Managers)
- PostgreSQL-Datenbank
- Docker (für die Container-Verwaltung)
- OIDC-Identity-Provider (optional; alternativ API-Schlüssel)

**Ports**:

- HTTP-API: `3000` (Standard)
- Socket.IO / VNC: derselbe HTTP-Port `3000` (Namespace `socket/agents`; VNC `/socket/vnc`)

**Dokumentation**: [Anwendung Backend Agent Manager](../applications/backend-agent-manager.md)

## Frontend-Anwendungen

### Frontend Agent Console

**Speicherort**: `apps/agenstra/frontend-agent-console`

**Zweck**: Webbasierte IDE und Chat-Oberfläche für die Arbeit mit Agenten.

**Wichtige Komponenten**:

- `AgentConsoleChatComponent` - Zentrale Workspace-Shell (Chat, Dateien, Git, Umgebungsvariablen)
- `AgentConsoleContainerComponent` - Layout und per Lazy Loading geladene Routen
- `TicketsBoardComponent` - Ticket-Board
- `AuditComponent` - Audit-Ansichten für Admins
- Integration des Monaco Editors
- State Management mit NgRx (einschließlich der Identity-Auth-Routen)

**Abhängigkeiten**:

- `@forepath/agenstra/frontend/feature-agent-console` - Feature-Komponenten
- `@forepath/agenstra/frontend/data-access-agent-console` - State Management
- Angular-Framework
- NgRx-Store

**Ports**:

- Entwicklung: `4100` (Standard)
- Produktion: konfigurierbar

**Dokumentation**: [Anwendung Frontend Agent Console](../applications/frontend-agent-console.md)

## Backend-Bibliotheken

### Feature Agent Controller

**Speicherort**: `libs/domains/agenstra/backend/feature-agent-controller`

**Zweck**: Client-Verwaltung und Proxy-Funktionen.

**Wichtige Komponenten**:

- `ClientEntity` - Domänenmodell des Clients
- `ClientUserEntity` - Beziehung zwischen Client und Benutzer mit Rollen pro Client
- `ClientAgentCredentialEntity` - Speicherung der Agent-Zugangsdaten
- Entities für Tickets, Kommentare, Aktivitäten, Automatisierung und Body-Generierung
- Schatten- und Event-Entities der Statistik (Tabellen `statistics_*`)
- Entities für Egress-Events (`statistics_egress_events`, Ingest-Cursor)
- `ClientUsersRepository` - Datenzugriff für Client-Benutzer-Beziehungen
- `ClientUsersService` - Verwaltung der Client-Benutzer-Beziehungen
- `ClientAgentProxyService` - Proxy für HTTP-Requests
- `ClientsGateway` - WebSocket-Namespace `socket/clients`
- `TicketsBoardGateway` - WebSocket-Namespace `socket/tickets`
- Entities für Deployment-Verbindungen, -Workflows und -Läufe (`deployment_connections`, `deployment_workflows`, `deployment_runs`) sowie die CI/CD-Deployment-Provider

**Implementierung**: Bibliothek des Backend Agent Controllers

### Feature Agent Manager

**Speicherort**: `libs/domains/agenstra/backend/feature-agent-manager`

**Zweck**: Kernfunktionen der Agentenverwaltung.

**Wichtige Komponenten**:

- `AgentEnvironmentVariableEntity` - Umgebungsvariablen pro Agent
- `AgentEgressEventEntity` - Aggregierte Entscheidungen des Egress-Guards (die Tabelle `agents` speichert außerdem die wirksame `egressPolicy`, die `messageFilters` und den Guard-Status)
- `AgentMessageEventEntity` - Strukturierte Events des Agenten-Nachrichtenstroms
- `EgressOfAgentsService`, `ChatOfAgentsService` und weitere (`contributor-host/agents`) - Was diese Bereiche tun, wenn mit einer Umgebung etwas geschieht
- `AgentsGateway` - WebSocket-Gateway
- `DockerService` - Zugriff auf den Bereich `containers` für die übrigen Services dieser Bibliothek
- `AgentProvider` - Plugin-Schnittstelle für Agent-Provider
- `OpenCodeAgentProvider` - Agent-Implementierung für OpenCode

**Implementierung**: Bibliothek des Backend Agent Managers

### Agenten

**Speicherort**: `libs/domains/agenstra/areas/agents`

**Zweck**: Umgebungen des Agent Managers: erstellen, ändern, starten, stoppen und entfernen sowie eine Konfiguration in ihren Container bringen. Ein eigener Bereich mit zwei Bibliotheken:

- `@agenstra/agents-api` - Gespeicherte Spalten, Antworten der API, Fortschritt und die Hooks für andere Bereiche
- `@agenstra/agents-manager` - Im Agent Manager registriert (`apps/agenstra/backend-agent-manager/src/areas.ts`)

**Wichtige Komponenten**:

- `AgentCreationService`, `AgentContainersService`, `AgentChangesService` - Umgebungen erstellen, starten, stoppen, neu starten und entfernen, Name und Beschreibung ändern
- `AgentsStartupService` - Startet die Container aller Umgebungen neu, wenn der Agent Manager startet
- `AgentLifecycleService` - Ruft die Hooks anderer Bereiche in der Reihenfolge von `AGENT_LIFECYCLE_ORDER` auf. Der Egress-Guard kommt vor dem Container. Fehlt ein Hook, startet der Agent Manager nicht
- `AgentConfigurationChangesService` - Richtlinie, Proxy, Zertifikate und Variablen einer Konfiguration
- `AssistantsService` - Die Assistenten, die Contributors hinzufügen
- `AgentEntity` - Tabelle `agents`, auch mit der Isolationsstufe und ihrer Auswahl (`isolation_level`, `isolation_selection`)

Andere Bereiche injizieren Schnittstellen wie `AGENTS`, `AGENT_DETAILS` und `ASSISTANTS`, nie diese Klassen. Am Leben einer Umgebung nehmen sie mit `AGENT_LIFECYCLE_HOOKS` teil.

### Container

**Speicherort**: `libs/domains/agenstra/areas/containers`

**Zweck**: Alles rund um Container und ihre Isolationsstufen. Ein eigener Bereich mit zwei Bibliotheken:

- `@agenstra/containers-api` - Namen, Reihenfolge und Regeln der Isolationsstufen, gemeinsam mit Agent Controller und Konsole genutzt
- `@agenstra/containers-manager` - Im Agent Manager registriert (`apps/agenstra/backend-agent-manager/src/areas.ts`)

**Wichtige Komponenten**:

- `ContainerCreationService`, `ContainerUpdateService`, `ContainerLifecycleService` - Container erstellen, ändern, starten, stoppen und entfernen
- `WorkloadExecService`, `ContainerCommandService`, `ContainerStreamsService` - Befehle in Containern und virtuellen Maschinen
- `IsolationCapabilitiesService` und `IsolationController` - Prüfungen der Isolationsstufen

Andere Bereiche injizieren Schnittstellen wie `CONTAINERS`, `CONTAINER_EXEC` und `HOST_ISOLATION`, nie diese Klassen.

### Benachrichtigungen

**Speicherort**: `libs/domains/agenstra/areas/notifications`

**Zweck**: Die eine Stelle, an der der Agent Controller meldet, was passiert ist. Ein eigener Bereich mit drei Bibliotheken:

- `@agenstra/notifications-api` - Schnittstellen und der Typ einer Regel für Hinweise
- `@agenstra/notifications-controller` - Im Agent Controller registriert (`apps/agenstra/backend-agent-controller/src/areas.ts`)
- `@agenstra/notifications-console` - Texte für die Hinweise von Providern, in der Agentenkonsole registriert

**Wichtige Komponenten**:

- `AgenstraEventsService` - Schickt ein Ereignis an Webhooks, Benachrichtigungszentrale und Aufgabenzentrale
- `InAppNoticesService`, `InAppRecipientsService`, `InAppViewersService` - Machen aus Ereignissen Hinweise, bestimmen die Empfänger und wer zuhören darf
- `ProviderNoticesService` - Hinweise, die Provider für Server und Importe senden
- `IdentityEventsService`, `IdentityEmailsService` - Ereignisse und E-Mails zu Konten und Workspace-Mitgliedern

Andere Bereiche injizieren die Schnittstellen `AGENSTRA_EVENTS` und `PROVIDER_NOTICES`, nie diese Klassen. Was ein Ereignis enthält und ob daraus ein Hinweis wird, bestimmt der Bereich, aus dem es kommt: In `lib/notifications/<bereich>` der Feature-Bibliothek liegen Namen, Inhalte und Regeln, bis diese Bereiche eigene Bibliotheken sind.

### Workspaces

**Speicherort**: `libs/domains/agenstra/areas/workspaces`

**Zweck**: Wer welchen Workspace nutzen darf, wie der Agent Controller dessen Agent Manager erreicht und was dessen Computer ausführen kann. Ein eigener Bereich mit zwei Bibliotheken:

- `@agenstra/workspaces-api` - Schnittstellen, die Namen der Events und die Regeln für Hinweise
- `@agenstra/workspaces-controller` - Im Agent Controller registriert (`apps/agenstra/backend-agent-controller/src/areas.ts`)

**Wichtige Komponenten**:

- `WorkspaceAccessService` - Die einzige Stelle, die entscheidet, wer einen Workspace lesen, ändern und löschen darf
- `WorkspaceListService`, `WorkspaceAnswersService`, `WorkspaceChangesService`, `WorkspaceCredentialsService` - Workspaces auflisten, anzeigen, anlegen, ändern und löschen
- `AgentManagerClient` - Jeder Aufruf eines Agent Managers: prüft die Adresse, meldet sich an und übersetzt Antworten in Fehler
- `ClientAgentMembershipAccess` - Agent-Routen erreichen nur Umgebungen des Workspace in der Adresse
- `IsolationSummariesService`, `IsolationObservationsService`, `IsolationPlansService` - Isolationsstufen des Computers
- `ClientIsolationSnapshotEntity` - Was der Computer jedes Workspace zuletzt angeboten hat

Andere Bereiche injizieren Schnittstellen wie `WORKSPACES`, `WORKSPACE_ACCESS` und `AGENT_MANAGER`, nie diese Klassen. Workspaces wissen nicht, wer zu ihnen gehört: Wer etwas zu einem Workspace speichert, registriert sich als `WORKSPACE_LISTENERS`, `WORKSPACE_REMOVERS` oder `WORKSPACE_DETAILS`. Konten und Mitgliedschaften bleiben in der Identity-Bibliothek.

### Server-Bereitstellung

**Speicherort**: `libs/domains/agenstra/areas/provisioning`

**Zweck**: Bestellt einen Server bei einer Cloud, richtet darauf einen Agent Manager ein und legt den Workspace an. Siehe [Server-Bereitstellung](../features/server-provisioning.md). Ein eigener Bereich mit zwei Bibliotheken:

- `@agenstra/provisioning-api` - Schnittstelle zum Hinzufügen von Clouds, Typen der Routen, Namen der Ereignisse und die Regeln für Hinweise
- `@agenstra/provisioning-controller` - Im Agent Controller registriert (`apps/agenstra/backend-agent-controller/src/areas.ts`)

**Wichtige Komponenten**:

- `ServerProvidersService` - Clouds der Contributors und Provider aus `DYNAMIC_PROVISIONING_PROVIDERS`
- `ServerCatalogService` - Provider, Servertypen und Standorte zur Auswahl
- `ServerProvisioningService` - Bestellt einen Server und legt den Workspace an
- `ProvisionedServersService` - Zeigt und löscht die Server bestehender Workspaces
- `ProvisioningReferenceEntity` - Welcher Server zu welchem Workspace gehört

Über `WORKSPACE_DETAILS` und `WORKSPACE_REMOVERS` erfahren Workspaces, welche von ihnen einen Server haben. Wer von Servern erfahren will, registriert sich als `PROVISIONED_SERVER_LISTENERS`, zum Beispiel die Statistik.

## Frontend-Bibliotheken

### Feature Agent Console

**Speicherort**: `libs/domains/agenstra/frontend/feature-agent-console`

**Zweck**: Feature-Komponenten und Benutzeroberfläche des Frontends.

**Wichtige Komponenten**:

- `AgentConsoleChatComponent` - Workspace-Shell
- `AgentConsoleContainerComponent` - Shell-Layout
- `TicketsBoardComponent`, `RuleManagerComponent`, `AuditComponent`
- `FileEditorComponent` - Integration des Monaco Editors
- `agentConsoleRoutes` - Routentabelle und Feature-Provider

**Implementierung**: Bibliothek Frontend Feature Agent Console

### Data Access Agent Console

**Speicherort**: `libs/domains/agenstra/frontend/data-access-agent-console`

**Zweck**: State Management (NgRx) und Datenzugriff.

**Wichtige Komponenten**:

- **State-Slices**:
  - `clients` - State Management der Clients
  - `agents` - State Management der Agenten
  - `containerSocket` - Verbindungs-/Kontextzustand des WebSocket-Namespace `socket/clients`
  - `chatTimeline` - Chat-Nachrichten, Events, Filter und Paginierung
  - `terminals` - Register der Terminalsitzungen und Ausgabe-Ringpuffer
  - `ticketsBoardSocket` - Zustand des WebSocket-Namespace `socket/tickets`
  - `files` - Zustand des Dateisystems (einschließlich der letzten Konfliktbenachrichtigung)
  - `env` - Umgebungsvariablen
  - `vcs` - Zustand der Versionsverwaltung
  - `authentication` - Authentifizierungszustand (Identity-Bundle)
  - `stats` - Zustand der Container-Statistiken
  - `statistics` - Nutzungsstatistiken des Controllers
  - `workspaceDeployments` - Deployment-Workflows und -Läufe des Workspaces (`/pipelines/:clientId`)
  - `deploymentConnections` - CI/CD-Verbindungen für Admins (`/connections/deployments`)
  - `tickets`, `ticketAutomation` - Ticket-Board und Automatisierung
  - `clientAgentAutonomy` - Konfiguration der Autonomie
- **Facades**:
  - `ClientsFacade` - Client-Operationen
  - `AgentsFacade` - Agent-Operationen
  - `ContainerSocketFacade` - WebSocket-Verbindung und Hilfsfunktionen zum Senden
  - `ChatTimelineFacade` - Zustand der Chat-Timeline
  - `TerminalsFacade` - Zustand der Terminalausgabe
  - `TicketsBoardSocketFacade` - Namespace tickets
  - `FilesFacade` - Dateioperationen
  - `EnvFacade` - Umgebungsvariablen
  - `VcsFacade` - Git-Operationen
  - `StatisticsFacade`, `WorkspaceDeploymentsFacade`, `DeploymentConnectionsFacade`, `TicketsFacade`, `TicketAutomationFacade`, `ClientAgentAutonomyFacade`
- **Effects**: NgRx-Effects für Seiteneffekte
- **Selectors**: Selectors für den Zustand

**Implementierung**: Bibliothek Frontend Data Access Agent Console

## Abhängigkeiten der Komponenten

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

## Datenbankschema

### Datenbank des Agent Controllers

**Tabellen**:

- `clients` - Client-Entities (entfernte Agent-Manager-Instanzen)
- `client_users` - n:m-Beziehungen zwischen Benutzern und Clients mit Rollen pro Client (admin/user)
- `client_agent_credentials` - Gespeicherte Agent-Zugangsdaten für die automatische Anmeldung
- `provisioning_references` - Verknüpft Clients mit provisionierten Cloud-Servern

### Datenbank des Agent Managers

**Tabellen**:

- `agents` - Agent-Entities mit Container-Informationen
- `agent_chat_messages` - Verlauf der Chat-Nachrichten (falls implementiert)

## Externe Abhängigkeiten

### Infrastruktur

- **PostgreSQL** Datenbank für Controller und Manager
- **Docker** Container-Runtime für die Agentenausführung
- **OIDC- / SAML-Identity-Provider** (z. B. Keycloak) Identitäts- und Zugriffsverwaltung (optional)

### Cloud-Provider

- **Hetzner** Provider für die Server-Bereitstellung
- **DigitalOcean** Provider für die Server-Bereitstellung
- **Vultr**, **Akamai (Linode)**, **AWS**, **Azure**, **dataforest** Provider für die Server-Bereitstellung

## Kommunikation zwischen Komponenten

### HTTP-REST-API

- Frontend → Agent Controller: Client-Verwaltung, per Proxy weitergeleitete Agent-Operationen
- Agent Controller → Agent Manager: Per Proxy weitergeleitete HTTP-Requests

### WebSocket

- Frontend ↔ Agent Controller (`socket/clients`): Workspace-Kontext, `forward` an den Manager, weitergeleitete Events unter ihrem Namen
- Frontend ↔ Agent Controller (`socket/tickets`): Echtzeit-Updates für Ticket-Board und Automatisierung
- Agent Controller ↔ Agent Manager (`socket/agents`): Event-Weiterleitung, Agentenkommunikation

### Datenbank

- **Agent Controller**: Clients, Zugangsdaten, Bereitstellungsreferenzen, Client-Benutzer, Tickets (`tickets`, `ticket_comments`, `ticket_activity`, `ticket_body_generation_sessions`), Ticket-Automatisierung (`client_agent_autonomy`, `ticket_automation`, `ticket_automation_run`, `ticket_automation_lease`, `ticket_automation_run_step`), Schatten- und Event-Tabellen der Statistik (`statistics_users`, `statistics_clients`, `statistics_agents`, `statistics_provisioning_references`, `statistics_client_users`, `statistics_chat_io`, `statistics_chat_filter_drops`, `statistics_chat_filter_flags`, `statistics_entity_events`, `statistics_egress_events`), Egress-Ingest-Cursor, Snapshots der Container-Isolation (`client_isolation_snapshots`), Workspace-Deployments (`deployment_connections`, `deployment_workflows`, `deployment_runs`)
- **Agent Manager**: Agenten, Chat-Nachrichten (`agent_chat_messages`), Agent-Nachrichten-Events (`agent_message_events`), Umgebungsvariablen (`agent_environment_variables`), Egress-Guard-Events (`agent_egress_events`); Agenten tragen `isolation_level` und `isolation_selection`

## Weiterführende Dokumentation

- **[Systemübersicht](./system-overview.md)** Architektur im Überblick
- **[Datenfluss](./data-flow.md)** Kommunikationsmuster
- **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)** Details zur Anwendung
- **[Anwendung Backend Agent Manager](../applications/backend-agent-manager.md)** Details zur Anwendung
- **[Anwendung Frontend Agent Console](../applications/frontend-agent-console.md)** Details zur Anwendung

---

_Details zur Implementierung finden Sie in den README-Dateien der jeweiligen Bibliotheken und Anwendungen._
