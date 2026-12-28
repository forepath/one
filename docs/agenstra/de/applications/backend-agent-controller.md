<!-- nav: Backend Agent Controller -->

# Backend Agent Controller

NestJS-Backend-Anwendung, die Clients verwaltet und Agentenoperationen an entfernte Agent-Manager-Dienste weiterleitet.

## Zweck

Diese Anwendung ist die zentrale Steuerungsebene für mehrere verteilte Agent-Manager-Instanzen. Sie ermöglicht es, Agenten über mehrere entfernte Agent-Manager-Dienste hinweg anzulegen, zu verwalten und in Echtzeit mit ihnen zu interagieren, sowohl über synchrone HTTP-Requests als auch über dauerhafte WebSocket-Verbindungen.

## Funktionen

Diese Anwendung bietet:

- **HTTP-REST-API** Vollständige CRUD-Operationen für die Client-Verwaltung und weitergeleitete Agentenoperationen
- **WebSocket-Gateway** Bidirektionale Weiterleitung von Events in Echtzeit an entfernte Agent-Manager-Dienste
- **Server-Bereitstellung** Automatisierte Bereitstellung von Cloud-Servern (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) mit Installation von Docker und Agent-Manager
- **Tickets und Automatisierung** APIs für Workspace-Tickets, Migration und Automatisierung mit optionalem WebSocket-Namespace für das Ticket-Board
- **Nutzungsstatistiken** Zusammengefasste Kennzahlen zu Chat, Filtern und Entitäten für Betreiber und Admins
- **Nachrichtenfilter und Egress-Richtlinie** Geschichtete Richtlinien `message_filters` und `egress` (Web-Traffic) in der Agent-Konfiguration, aufgelöst und mit den Managern synchronisiert; Egress-Events werden für die Audit-Seite erfasst
- **Stufen der Container-Isolation** Übersichten zur Isolation pro Workspace, serverseitige Prüfung der Isolationsstufe beim Anlegen einer Umgebung und Benachrichtigungen bei geänderten Fähigkeiten; siehe [Container-Isolationsstufen](../features/container-isolation.md)
- **Atlassian-Import** Von Admins verwaltete Verbindungen zu Atlassian-Sites und Importkonfigurationen für Jira/Confluence (nach Zeitplan und auf Anforderung)
- **Workspace-Deployments** Von Admins verwaltete CI/CD-Verbindungen (GitHub Actions, GitLab CI, Jenkins), Deployment-Workflows des Workspaces (global oder pro Umgebung), Laufverlauf mit Live-Status und MCP-Zugriff `agenstra_deployments_*` für Umgebungen; siehe [Deployments](../features/deployment.md)
- **Agent-Konfiguration** Dreistufige OpenCode-V2-Overlays (`/admin/opencode/config`, `/opencode/config` für Client und Agent) mit Vererbungssperren und Synchronisierung in die Worker; siehe [Agent-Konfiguration](../features/agent-configuration.md)
- **Berechtigungen pro Client** Feingranulare Zugriffskontrolle mit Benutzerrollen pro Client (Modus users/oidc/saml)
- **Sichere Authentifizierung** API-Schlüssel, OIDC, SAML 2.0 oder integrierte Benutzer (JWT) für HTTP und WebSocket
- **Datenbankunterstützung** PostgreSQL mit TypeORM für die Datenhaltung
- **Automatische Migrationen** Automatische Migration des Datenbankschemas beim Start
- **Rate Limiting** Konfigurierbares Rate Limiting für alle API-Endpoints
- **CORS-Konfiguration** Für den Produktivbetrieb sichere CORS-Standardwerte

## Architektur

Die Anwendung basiert auf:

- **NestJS** Progressives Node.js-Framework
- **TypeORM** Objektrelationales Mapping für Datenbankoperationen
- **OIDC-/SAML-Identitätsanbieter** (optional; alternativ API-Schlüssel oder Benutzer)
- **Socket.IO** WebSocket-Kommunikation
- **PostgreSQL** Datenbank für Clients und Zugangsdaten

Die schlanke Nest-Anwendung setzt sich aus **`ClientsModule`** und **`IdentityStatisticsBridgeModule`** aus `@forepath/agenstra/backend` sowie **`MonitoringModule`** aus `@forepath/shared/backend` zusammen. Diese bündeln Client-Verwaltung, Ticket- und Proxy-Verhalten, die Anbindung der Nutzungsstatistiken und Health-Endpoints aus der Implementierung des Agent Controllers.

## API-Endpoints

Alle HTTP-Endpoints beginnen mit `/api` und sind durch die konfigurierte Authentifizierungsmethode geschützt (standardmäßig OIDC, oder Authentifizierung per API-Schlüssel, wenn `STATIC_API_KEY` gesetzt ist).

### Client-Verwaltung

- `GET /api/clients` - Alle Clients auflisten (im Modus users/oidc/saml nach Benutzerzugriff gefiltert; unterstützt `limit` und `offset`)
- `GET /api/clients/:id` - Einen einzelnen Client per UUID abrufen
- `POST /api/clients` - Einen neuen Client anlegen (liefert beim Authentifizierungstyp API_KEY den API-Schlüssel zurück)
- `POST /api/clients/:id` - Einen bestehenden Client aktualisieren
- `DELETE /api/clients/:id` - Einen Client löschen

Client-Antworten enthalten `isolation`, die Übersicht zur Container-Isolation des Workspace-Hosts (ist der Manager nicht erreichbar, wird der zuletzt gespeicherte Snapshot mit `stale: true` geliefert).

### Container-Isolation

Siehe [Container-Isolationsstufen](../features/container-isolation.md).

- `GET /api/clients/:id/isolation` - Übersicht zur Isolation des Workspace-Hosts (`clients:read`, Zugriff auf den Workspace)
- `POST /api/clients/:id/isolation/probe` - Workspace-Host erneut prüfen (`clients:write`, Verwaltungszugriff auf den Workspace)

Geänderte Fähigkeiten werden in `client_isolation_snapshots` gespeichert und als `isolation.sandbox_available`, `isolation.sandbox_unavailable`, `isolation.sandbox_kvm_available`, `isolation.sandbox_kvm_unavailable`, `isolation.microvm_available`, `isolation.microvm_unavailable` und `isolation.baseline_failed` veröffentlicht; das Anlegen einer Umgebung veröffentlicht `agent.isolation_overridden` und `agent.sandbox_creation_failed` (siehe [Webhooks](../features/webhooks.md)). Der Koordinator-Job `isolation-capabilities` aktualisiert die Snapshots im Hintergrund. Übersichten führen immer `standard`, `sandboxed`, `sandboxed-kvm` und `microvm` auf; Stufen, die ein älterer Manager nicht meldet, werden als `unsupported` (`E_MANAGER_UNSUPPORTED`) ergänzt.

### Benutzer eines Clients verwalten (nur bei Authentifizierung per users/oidc/saml)

- `GET /api/clients/:id/users` - Die einem Client zugeordneten Benutzer auflisten
- `POST /api/clients/:id/users` - Einen Benutzer per E-Mail-Adresse zu einem Client hinzufügen
- `DELETE /api/clients/:id/users/:relationshipId` - Einen Benutzer aus einem Client entfernen

Im Modus api-key spielen Benutzer keine Rolle; diese Endpoints sind dort nicht anwendbar.

### Weitergeleitete Agentenoperationen

- `GET /api/clients/:id/agents` - Alle Agenten eines Clients auflisten
- `GET /api/clients/:id/agents/progress` - Laufende Anlege- und Aktualisierungsvorgänge von Umgebungen des Workspaces (weitergeleitet)
- `GET /api/clients/:id/agents/:agentId` - Einen einzelnen Agenten per UUID abrufen
- `POST /api/clients/:id/agents` - Einen neuen Agenten für einen Client anlegen (liefert ein automatisch erzeugtes Passwort und speichert die Zugangsdaten). Optionales `isolationLevel` / `capabilityRevision` wird gegen die aktuellen Fähigkeiten des Hosts geprüft (`400` ungültig, `409` veraltet oder nicht verfügbar, `503` Host kann keine Umgebungen ausführen); Startfehler von gVisor werden als `400` mit `code: E_ISOLATION_RUNTIME_FAILED` und `isolationLevel` durchgereicht; der Auswahldatensatz wird serverseitig abgeleitet
- `POST /api/clients/:id/agents/:agentId` - Einen bestehenden Agenten aktualisieren
- `DELETE /api/clients/:id/agents/:agentId` - Einen Agenten löschen (löscht auch die gespeicherten Zugangsdaten)
- `GET /api/clients/:id/agents/:agentId/models` - Modelle eines Agenten auflisten (weitergeleitet)

### Weitergeleiteter Agenten-Lebenszyklus

- `POST /api/clients/:id/agents/:agentId/start` - Den Agent-Container starten (weitergeleitet)
- `POST /api/clients/:id/agents/:agentId/stop` - Den Agent-Container stoppen (weitergeleitet)
- `POST /api/clients/:id/agents/:agentId/restart` - Den Agent-Container neu starten (weitergeleitet)

### Weitergeleitete Umgebungsvariablen

- `GET /api/clients/:id/agents/:agentId/environment` - Umgebungsvariablen auflisten (weitergeleitet; unterstützt `limit` und `offset`)
- `GET /api/clients/:id/agents/:agentId/environment/count` - Umgebungsvariablen zählen (weitergeleitet)
- `POST /api/clients/:id/agents/:agentId/environment` - Umgebungsvariable anlegen (weitergeleitet)
- `PUT /api/clients/:id/agents/:agentId/environment/:envVarId` - Umgebungsvariable aktualisieren (weitergeleitet)
- `DELETE /api/clients/:id/agents/:agentId/environment/:envVarId` - Umgebungsvariable löschen (weitergeleitet)
- `DELETE /api/clients/:id/agents/:agentId/environment` - Alle Umgebungsvariablen löschen (weitergeleitet)

### Weitergeleitete Chat-Sitzungen

Für Benutzer sichtbare Chat-Sitzungen einer Agentenumgebung. Siehe [Chat-Oberfläche](../features/chat-interface.md). PAT-Scopes: `agent_chats:read` / `agent_chats:write`.

- `GET /api/clients/:id/agents/:agentId/chats` - Sitzungen auflisten (weitergeleitet; `limit`, `offset`)
- `GET /api/clients/:id/agents/:agentId/chats/count` - Sitzungen zählen (weitergeleitet)
- `POST /api/clients/:id/agents/:agentId/chats` - Eine Benutzersitzung anlegen (weitergeleitet)
- `GET /api/clients/:id/agents/:agentId/chats/:chatId` - Eine Sitzung abrufen (weitergeleitet)
- `PUT /api/clients/:id/agents/:agentId/chats/:chatId` - Titel einer Sitzung ändern (weitergeleitet)
- `DELETE /api/clients/:id/agents/:agentId/chats/:chatId` - Eine Sitzung löschen (weitergeleitet)
- `GET /api/clients/:id/agents/:agentId/chats/:chatId/messages` - Nachrichten einer Sitzung auflisten (weitergeleitet)

Die Agentenprofile, die der Manager liefert, enthalten `chats` und `primaryChatId`. Anlegen, Ändern und Löschen veröffentlichen die Webhooks `chat_session.*`.

### Tickets und Automatisierung (im Controller)

Tickets liegen in der Datenbank des Controllers (nicht auf dem entfernten Manager). Siehe [Tickets und Workspaces](../features/tickets-and-workspaces.md).

- `GET/POST /api/tickets` - Tickets auflisten und anlegen
- `GET/PATCH/DELETE /api/tickets/:id` - Lesen, aktualisieren, löschen
- `GET/POST /api/tickets/:id/comments` - Kommentare
- `GET /api/tickets/:id/activity` - Aktivitäts-Feed
- `GET/POST /api/tickets/:id/prototype-prompt` - Hilfsfunktionen für Prototyp-Prompts
- `GET/POST /api/tickets/:id/body-generation-sessions` und der zugehörige Endpoint zum Übernehmen - Unterstützte Erzeugung von Ticket-Inhalten
- `POST /api/tickets/:id/migrate` - Ticket-Teilbaum in einen anderen Workspace verschieben (`targetClientId`)
- `GET/PATCH /api/tickets/:ticketId/automation` - Konfiguration der Automatisierung
- `POST .../automation/approve` und `POST .../automation/unapprove` - Freigeben bzw. Freigabe zurückziehen
- `GET .../automation/runs`, `GET .../automation/runs/:runId`, `POST .../automation/runs/:runId/cancel` - Läufe und Abbruch

### Wissensbaum (im Controller)

Wissensordner und -seiten des Workspaces sowie deren Beziehungen. Siehe OpenAPI `/knowledge/*` und den Socket.IO-Namespace **socket/pages**.

- `GET/POST /api/knowledge` - Knoten auflisten und anlegen (Query-Parameter `clientId` beim Auflisten)
- `POST /api/knowledge/upload` - `.md` / `.mmd` / `.txt` als Seiten hochladen (`onConflict`: reject | replace | number)
- `GET /api/knowledge/tree` - Verschachtelter Baum
- `GET/PATCH/DELETE /api/knowledge/:id` - Lesen, aktualisieren, löschen
- `GET /api/knowledge/:id/activity` - Aktivität einer Seite
- `POST /api/knowledge/:id/reorder` / `POST /api/knowledge/:id/duplicate` (Duplikate erhalten Titel nach dem Muster `Title (n)`)
- `GET/POST /api/knowledge/relations`, `DELETE /api/knowledge/relations/:id`
- `GET /api/knowledge/relations/prompt-context` / `GET /api/knowledge/by-sha`

### Nutzungsstatistiken

Siehe [Nutzungsstatistiken](../features/usage-statistics.md).

- `GET /api/clients/:id/statistics/summary` - Zusammenfassung für einen Workspace
- `GET /api/clients/:id/statistics/chat-io` - Kennzahlen zu Chat-Ein- und -Ausgaben
- `GET /api/clients/:id/statistics/filter-drops` - Kennzahlen zu durch Filter verworfenen Nachrichten
- `GET /api/clients/:id/statistics/filter-flags` - Kennzahlen zu durch Filter markierten Nachrichten
- `GET /api/clients/:id/statistics/entity-events` - Stream der Entitäts-Events für Statistiken
- `GET /api/statistics/summary` - Gesamtzusammenfassung (Zugriffsregeln gemäß OpenAPI)
- `GET /api/statistics/chat-io`, `filter-drops`, `filter-flags`, `entity-events` - Globale Auswertungen

### Nachrichtenfilter und Web-Traffic (Egress)

Nachrichtenfilter und Egress-Richtlinie werden in der geschichteten Agent-Konfiguration festgelegt (es gibt keine eigenen CRUD-Routen). Siehe [Nachrichtenfilter](../features/message-filters.md) und [Egress-Filterung](../features/egress-filtering.md).

- `GET /api/clients/:id/agents/:agentId/egress` - Guard-Status, geltende Richtlinie, Nachrichtenfilter und letzte Entscheidungen
- `POST /api/clients/:id/agents/:agentId/egress/evaluate` - Ein Ziel gegen die wirksame Egress-Richtlinie der Umgebung prüfen
- `GET /api/clients/:id/statistics/egress-events` und `GET /api/statistics/egress-events` - Erfasste Egress-Entscheidungs-Events

### Atlassian-Verbindungen und -Import (im Controller, Admin)

Siehe [Atlassian-Verbindungen](../features/atlassian-import.md). Alle Pfade liegen unter **`/api/connections/atlassian`** und nutzen dasselbe Admin-Berechtigungsmodell wie die Agent-Konfiguration im Admin-Bereich (globale Admin-Sitzung oder Authentifizierung per API-Schlüssel; PATs benötigen `connections:admin`).

- `GET/POST /api/connections/atlassian/connections` - Atlassian-Verbindungen auflisten (paginiert) und anlegen (`authType` `app`: OAuth-Client-Credentials eines Dienstkontos, Standard; `token`: E-Mail-Adresse plus API-Token)
- `GET/PUT/DELETE /api/connections/atlassian/connections/{id}` - Eine Verbindung lesen, aktualisieren, löschen (Secrets sind nur schreibbar)
- `POST /api/connections/atlassian/connections/{id}/test` - Zugangsdaten gegen die Atlassian-REST-API prüfen und den Verbindungsstatus speichern
- `GET/POST /api/connections/atlassian/configs` - Importkonfigurationen auflisten (paginiert) und anlegen
- `GET/PUT/DELETE /api/connections/atlassian/configs/{id}` - Eine Konfiguration lesen, aktualisieren, löschen
- `POST /api/connections/atlassian/configs/{id}/run` - Einen Import ausführen (wird asynchron angenommen)
- `DELETE /api/connections/atlassian/configs/{id}/markers` - Synchronisierungsmarker einer Konfiguration zurücksetzen

### Workspace-Deployments (im Controller)

Siehe [Deployments](../features/deployment.md). Verbindungen gelten instanzweit und sind nur für Admins zugänglich; Workflows und Läufe gehören zu einem Workspace.

Admin (`/api/connections/deployments`, globale Admin-Sitzung oder API-Schlüssel; PATs benötigen `connections:admin`):

- `GET/POST /api/connections/deployments` - CI/CD-Verbindungen auflisten (paginiert: `limit` Standard 10, `offset`, `search`, `provider`) und anlegen (`github` mit `authType` `app` (Standard) oder `token`, `gitlab` und `jenkins` mit `token`)
- `GET/PUT/DELETE /api/connections/deployments/{id}` - Lesen, aktualisieren (Provider unveränderlich, weggelassene Secrets bleiben erhalten), löschen (`409`, solange Workflows die Verbindung nutzen)
- `POST /api/connections/deployments/{id}/test` - Zugangsdaten gegen den Provider prüfen und den Verbindungsstatus speichern

Workspace (`/api/clients/{clientId}/deployments`; Lesen: `deployments:read` plus Zugriff auf den Workspace; Starten / Abbrechen / Synchronisieren: `deployments:write` plus Zugriff auf den Workspace; Verwalten von Workflows und Durchsuchen von Verbindungen: `deployments:write` plus Workspace-Admin):

- `GET .../connections` - Für den Workspace nutzbare Verbindungen (Auswahl)
- `GET .../connections/{connectionId}/repositories|branches|workflows` - Den Provider durchsuchen (`search`, `repository`)
- `GET/POST .../workflows` - Deployment-Workflows auflisten (`agentId`, `search`, `limit`, `offset`) und anlegen
- `GET/PUT/DELETE .../workflows/{workflowId}` - Lesen, aktualisieren, löschen (löscht auch die Läufe)
- `POST .../workflows/{workflowId}/trigger` - Einen Lauf starten (`ref`, `inputs`, optional `agentId`)
- `POST .../workflows/{workflowId}/sync` - Aktuelle Läufe beim Provider importieren und aktive Läufe aktualisieren
- `GET .../runs` - Laufverlauf (`workflowId`, `agentId`, `status`, `search`, `limit` Standard 25 / maximal 100, `offset`; `{ items, total }`)
- `GET .../runs/{runId}` - Lauf mit Jobs (aktive Läufe werden beim Provider aktualisiert)
- `GET .../runs/{runId}/logs` - Log-Ende des Laufs oder eines Jobs (`jobId`)
- `POST .../runs/{runId}/cancel` - Einen aktiven Lauf abbrechen

Live-Aktualisierungen auf `socket/clients` (Raum des Workspaces): `deploymentWorkflowUpsert`, `deploymentWorkflowRemoved`, `deploymentRunUpsert` (Maschinen-Token benötigen `deployments:read`). Umgebungen erreichen dieselben Daten über `agentDeploymentRequest` von ihrem Manager (wird nie an Browser weitergeleitet).

### Agentenautonomie (Workspace-Konfiguration)

- `GET/PUT /api/clients/:id/agent-autonomy/enabled-agent-ids` - Welche Agenten in diesem Workspace autonom arbeiten dürfen
- `GET/PUT /api/clients/:id/agents/:agentId/autonomy` - Autonomiekonfiguration pro Agent (Workspace-Manager; Fälle mit `403` siehe OpenAPI)

### HTTP-Authentifizierung für Benutzer (nur im Modus users)

Bei `AUTHENTICATION_METHOD=users` umfassen die öffentlichen und authentifizierten Benutzer-Endpoints Registrierung, Anmeldung, Passwortabläufe und die Benutzerverwaltung für Admins. Siehe [Authentifizierung](../features/authentication.md) und die OpenAPI-Pfade `/auth/*` und `/users/*`.

### Weitergeleitete Dateioperationen

- `GET /api/clients/:id/agents/:agentId/files` - Inhalt eines Verzeichnisses auflisten
- `GET /api/clients/:id/agents/:agentId/files/:path` - Dateiinhalt lesen
- `POST /api/clients/:id/agents/:agentId/files/:path` - Datei oder Verzeichnis anlegen
- `PUT /api/clients/:id/agents/:agentId/files/:path` - Dateiinhalt schreiben
- `DELETE /api/clients/:id/agents/:agentId/files/:path` - Datei oder Verzeichnis löschen
- `PATCH /api/clients/:id/agents/:agentId/files/:path` - Datei oder Verzeichnis verschieben

### Weitergeleitete VCS-Operationen

- `GET /api/clients/:id/agents/:agentId/vcs/status` - Git-Status abrufen
- `GET /api/clients/:id/agents/:agentId/vcs/branches` - Alle Branches auflisten
- `GET /api/clients/:id/agents/:agentId/vcs/diff?path={filePath}` - Diff einer Datei abrufen
- `POST /api/clients/:id/agents/:agentId/vcs/stage` - Dateien stagen
- `POST /api/clients/:id/agents/:agentId/vcs/unstage` - Dateien aus dem Staging entfernen
- `POST /api/clients/:id/agents/:agentId/vcs/commit` - Gestagte Änderungen committen
- `POST /api/clients/:id/agents/:agentId/vcs/push` - Änderungen zum Remote pushen
- `POST /api/clients/:id/agents/:agentId/vcs/pull` - Änderungen vom Remote pullen
- `POST /api/clients/:id/agents/:agentId/vcs/fetch` - Änderungen vom Remote abrufen (Fetch)
- `POST /api/clients/:id/agents/:agentId/vcs/rebase` - Aktuellen Branch rebasen
- `POST /api/clients/:id/agents/:agentId/vcs/branches/:branch/switch` - Zu einem Branch wechseln
- `POST /api/clients/:id/agents/:agentId/vcs/branches` - Einen neuen Branch anlegen
- `DELETE /api/clients/:id/agents/:agentId/vcs/branches/:branch` - Einen Branch löschen
- `POST /api/clients/:id/agents/:agentId/vcs/conflicts/resolve` - Merge-Konflikte lösen
- `POST /api/clients/:id/agents/:agentId/vcs/workspace/prepare-clean` - Einen sauberen Workspace vorbereiten (weitergeleitet)
- `POST /api/clients/:id/agents/:agentId/automation/verify-commands` - Befehlskonfiguration der Automatisierung prüfen (weitergeleitet)

### Server-Bereitstellung

- `GET /api/clients/provisioning/providers` - Verfügbare Bereitstellungs-Provider auflisten
- `GET /api/clients/provisioning/providers/:providerType/server-types` - Verfügbare Servertypen eines Providers abrufen
- `POST /api/clients/provisioning/provision` - Einen neuen Server bereitstellen und einen Client anlegen
- `GET /api/clients/:id/provisioning/info` - Serverinformationen eines bereitgestellten Clients abrufen
- `DELETE /api/clients/:id/provisioning` - Einen bereitgestellten Server und den zugehörigen Client löschen

Die vollständige Dokumentation der API-Endpoints, die Request- und Response-Schemas sowie die Anforderungen an die Authentifizierung finden Sie in der unten verlinkten Anwendungs- und API-Referenz.

## WebSocket-Gateway

Socket.IO nutzt denselben HTTP-**`PORT`** (Standard `3100`) wie REST (`/api/`) und VNC (`/socket/vnc`). Der Engine.IO-Pfad ist `/socket.io/`. CORS wird in der Reihenfolge `WEBSOCKET_CORS_ORIGIN` → `CORS_ORIGIN` → `*` aufgelöst.

- **`socket/clients`** (Standard für `WEBSOCKET_NAMESPACE`): Proxy zum Agent Manager des ausgewählten Workspaces; Chat, Terminals, Statistiken und vom Controller stammende Ticket-Hinweise für die Chat-Oberfläche
- **`socket/tickets`** (Standard für `TICKETS_WEBSOCKET_NAMESPACE`): Echtzeit für Ticket-Board und Automatisierung (siehe [Tickets und Workspaces](../features/tickets-and-workspaces.md))
- **`socket/pages`** (Standard für `KNOWLEDGE_WEBSOCKET_NAMESPACE`): Echtzeit für das Wissens-Board (`knowledgeTreeChanged`, `knowledgeRelationChanged`, `knowledgePageActivityCreated`)
- **`socket/status`** (Standard für `STATUS_WEBSOCKET_NAMESPACE`): Benachrichtigungs-Snapshots und -Patches pro Benutzer (siehe [WebSocket-Kommunikation](../features/websocket-communication.md))

Verbinden Sie sich mit dem vollständigen Namespace-Pfad (z. B. `io('http://localhost:3100/socket/clients', options)`).

### Authentifizierung

WebSocket-Verbindungen erfordern eine Authentifizierung über den Header `Authorization` (Polling) oder `handshake.auth.Authorization` (WebSocket-Transport). Es gelten dieselben Authentifizierungsmethoden wie bei HTTP:

- **API-Schlüssel**: `Bearer <static-api-key>` oder `ApiKey <static-api-key>`
- **mTLS**: `Certificate <certificate-assertion>` oder das TLS-Client-Zertifikat des Handshakes
- **OIDC**: `Bearer <oidc-access-token>`
- **Benutzer / SAML**: `Bearer <session-jwt>`
- **Benutzer**: `Bearer <jwt-token>`

Nicht authentifizierte Verbindungen werden mit `connect_error` „Unauthorized“ abgelehnt. Die Operation `setClient` erzwingt die Berechtigung pro Client: Nur Benutzer mit Zugriff auf den angeforderten Client können diesen Client-Kontext setzen. Unberechtigte Versuche lösen ein `error`-Event mit der Meldung „You do not have access to this client“ aus.

### Namespace `socket/clients` (Events)

#### Client → Server

- `setClient` - Setzt den Client-Kontext für nachfolgende Operationen (erfordert Zugriff auf den Client)
- `forward` - Leitet ein Event an den WebSocket des entfernten Agent Managers weiter (dieselben Event-Namen wie auf dem Manager, z. B. `chat`, `login`, `restoreChat`; Payloads für Chat und Anmeldung können `chatId` enthalten)

#### Server → Client

- `setClientSuccess` - Bestätigung, dass der Client-Kontext gesetzt wurde (oder bereits gesetzt war)
- `forwardAck` - Bestätigung, dass ein `forward` angenommen wurde
- **Weitergeleitete Manager-Events** Antworten werden unter ihren ursprünglichen Event-Namen (z. B. `chatMessage`, `containerStats`, `terminalOutput`) erneut ausgesendet, und zwar nur an den auslösenden Socket
- `remoteDisconnected`, `remoteReconnecting`, `remoteReconnected`, `remoteReconnectError`, `remoteReconnectFailed` - Verbindungsstatus zum entfernten Agent Manager
- `ticketAutomationRunChatUpsert`, `ticketChatTicketUpsert` - Vom Controller stammende Ticket-Zeitleiste und Metadaten für Chat-Clients (siehe AsyncAPI)
- `deploymentWorkflowUpsert`, `deploymentWorkflowRemoved`, `deploymentRunUpsert` - Deployment-Workflows und Läufe des Workspaces (siehe [Deployments](../features/deployment.md#live-updates))
- `error` - Fehlermeldungen

### Namespace `socket/tickets` (Events)

Gleiche Handshake-Authentifizierung wie bei `socket/clients`. Nach `setClient` mit einer Workspace-ID tritt der Socket dem Raum `client:{clientId}` bei.

#### Client → Server

- `setClient` - Workspace für die Echtzeitfunktionen des Boards auswählen

#### Server → Client

- `setClientSuccess` - Workspace-Kontext gesetzt
- `ticketUpsert`, `ticketRemoved`, `ticketCommentCreated`, `ticketActivityCreated`
- `ticketAutomationUpsert`, `ticketAutomationRunUpsert`, `ticketAutomationRunStepAppended`
- `knowledgeRelationChanged` - Verknüpfte Wissensbeziehungen haben sich geändert (gleicher Payload wie im Namespace pages)
- `error` - Fehler im Namespace tickets

### Namespace `pages` (Events)

Gleiche Handshake-Authentifizierung wie bei `clients`. Nach `setClient` tritt der Socket dem Raum `client:{clientId}` bei.

#### Client → Server

- `setClient` - Workspace für die Echtzeitfunktionen des Wissens-Boards auswählen

#### Server → Client

- `setClientSuccess` - Workspace-Kontext gesetzt
- `knowledgeTreeChanged`, `knowledgeRelationChanged`, `knowledgePageActivityCreated`
- `error` - Fehler im Namespace pages

Vollständige Spezifikationen der WebSocket-Events und Anwendungsbeispiele finden Sie in der unten verlinkten Anwendungs- und API-Referenz.

## Authentifizierung

Die Authentifizierung wird über `AUTHENTICATION_METHOD` konfiguriert (oder aus `STATIC_API_KEY` abgeleitet). Details finden Sie unter [Authentifizierung](../features/authentication.md).

### HTTP-Endpoints

Alle HTTP-Endpoints erfordern eine Authentifizierung. Die Methode hängt von der Konfiguration ab:

**API-Schlüssel** (`AUTHENTICATION_METHOD=api-key`):

- Übergeben Sie den API-Schlüssel: `Authorization: Bearer <static-api-key>` oder `ApiKey <static-api-key>`
- Alle Berechtigungsprüfungen entfallen

**mTLS** (`AUTHENTICATION_METHOD=mtls`):

- Legen Sie im TLS-Handshake ein Client-Zertifikat einer CA aus `MTLS_CA_CERT` vor (nativer Listener, `MTLS_SERVER_CERT` / `MTLS_SERVER_KEY`) oder senden Sie `Authorization: Certificate <certificate-assertion>`
- Alle Berechtigungsprüfungen entfallen (wie beim API-Schlüssel); siehe [Authentifizierung](../features/authentication.md#mtls-authentifizierung-client-zertifikat)

**OIDC** (`AUTHENTICATION_METHOD=oidc`):

- Übergeben Sie ein gültiges OIDC-Access-Token: `Authorization: Bearer <access-token>`
- Es gelten Berechtigungen pro Client (globaler Admin, Ersteller des Clients oder Eintrag in client_users)

**SAML** (`AUTHENTICATION_METHOD=saml`):

- Melden Sie sich über `GET /api/auth/saml/login` an (siehe [Authentifizierung](../features/authentication.md)) und verwenden Sie anschließend das Sitzungs-JWT: `Authorization: Bearer <session-jwt>`
- Es gelten Berechtigungen pro Client (globaler Admin, Ersteller des Clients oder Eintrag in client_users)

**Benutzer** (`AUTHENTICATION_METHOD=users`):

- Übergeben Sie ein gültiges JWT aus der Anmeldung: `Authorization: Bearer <jwt-token>`
- Es gelten Berechtigungen pro Client

### WebSocket-Gateway

Das WebSocket-Gateway verwendet dieselbe Authentifizierung wie HTTP. Clients müssen sich beim Verbindungsaufbau authentifizieren und ihren Kontext mit dem Event `setClient` setzen, bevor sie Events weiterleiten. Der Zugriff pro Client wird bei `setClient` durchgesetzt.

Ausführliche Anforderungen an die Authentifizierung finden Sie unter [Authentifizierung](../features/authentication.md).

## Rate Limiting

Die Anwendung setzt ein konfigurierbares Rate Limiting für alle API-Endpoints um, um Missbrauch zu verhindern und vor DoS-Angriffen zu schützen.

### Konfiguration

Das Rate Limiting wird über Umgebungsvariablen konfiguriert:

- **`RATE_LIMIT_ENABLED`** Rate Limiting aktivieren/deaktivieren
  - Standard: `true` in Produktion, `false` in der Entwicklung
- **`RATE_LIMIT_TTL`** Zeitfenster in Sekunden (Standard: `60`)
- **`RATE_LIMIT_LIMIT`** Maximale Anzahl von Requests pro Zeitfenster (Standard: `100`)

### Verhalten

- **Produktion**: Rate Limiting ist **standardmäßig aktiviert** (100 Requests pro 60 Sekunden)
- **Entwicklung**: Rate Limiting ist **standardmäßig deaktiviert** (bis zu 10.000 Requests pro Zeitfenster erlaubt)

### Fehlerantwort

Wird das Rate Limit überschritten, antwortet die API mit:

- **Statuscode**: `429 Too Many Requests`
- **Meldung**: `"Too many requests, please try again later."`

## CORS-Konfiguration

Die Anwendung verwendet für den Produktivbetrieb sichere CORS-Standardwerte, um unberechtigte Cross-Origin-Requests zu verhindern.

### Konfiguration

CORS wird über die Umgebungsvariable `CORS_ORIGIN` konfiguriert:

- **`CORS_ORIGIN`** Kommagetrennte Liste erlaubter Origins
  - Beispiel: `"https://agenstra.com,https://app.agenstra.com"`
  - Ist die Variable nicht gesetzt:
    - **Produktion**: CORS ist **deaktiviert** (keine Origins erlaubt) - der sicherste Standard
    - **Entwicklung**: CORS erlaubt **alle Origins** (`*`) - bequem für die lokale Entwicklung

### Verhalten

- **Produktion**: CORS ist **standardmäßig deaktiviert** (leeres Origin-Array)
  - **Warnung**: Ist `CORS_ORIGIN` in Produktion nicht gesetzt, protokolliert die Anwendung eine Warnung und CORS bleibt deaktiviert
  - **Erforderlich**: Setzen Sie in Produktion `CORS_ORIGIN`, um bestimmte Origins zu erlauben

- **Entwicklung**: CORS erlaubt standardmäßig **alle Origins** (`*`)

## Ausgehende Workspace-URLs der Clients (SSRF)

Requests und WebSocket-Handshakes an die **gespeicherte Basis-URL des Agent Managers** jedes Workspaces werden geprüft, um das Risiko von SSRF und DNS-Rebinding zu verringern: Form der URL, optionale Erlaubnisliste für Hostnamen, HTTPS in Produktion, TLS-Prüfung (außerhalb der Produktion konfigurierbar) und DNS-Prüfungen der aufgelösten Adressen (sofern nicht abgeschaltet). Die Variablennamen folgen, wo sinnvoll, den **`CONFIG_*`**-Mustern des Frontends. Die Einstellungen `CLIENT_ENDPOINT_*` (einschließlich der in Produktion erforderlichen `CLIENT_ENDPOINT_ALLOWED_HOSTS`) beschreibt die **[Umgebungskonfiguration](../deployment/environment-configuration.md)**.

## Umgebungsvariablen

Die vollständige Dokumentation der Umgebungsvariablen finden Sie in der Anwendungsdokumentation und in der Umgebungskonfiguration.

**Anwendungsspezifisch:** `PORT` - Port für HTTP / Socket.IO / VNC (Standard: `3100`)

- `WEBSOCKET_NAMESPACE` - Socket.IO-Namespace für die Weiterleitung an Agenten (Standard: `socket/clients`)
- `TICKETS_WEBSOCKET_NAMESPACE` - Namespace für das Ticket-Board (Standard: `socket/tickets`)
- `KNOWLEDGE_WEBSOCKET_NAMESPACE` - Namespace für das Wissens-Board (Standard: `socket/pages`)
- `STATUS_WEBSOCKET_NAMESPACE` - Namespace für Statusbenachrichtigungen (Standard: `socket/status`)
- `STATUS_PROVISIONING_POLL_INTERVAL_MS` - Schnelles Status-Polling, während eine Umgebung bereitgestellt wird (Standard: `3000`, 1000–30000)
- `WEBSOCKET_CORS_ORIGIN` - CORS-Origin(s) für WebSocket; greift ersatzweise auf `CORS_ORIGIN` und danach für Socket.IO auf `*` zurück
- `NODE_ENV` - Umgebungsmodus (`development` oder `production`)
- **Migration:** `WEBSOCKET_PORT` und `CLIENTS_REMOTE_WS_PORT` wurden entfernt; stellen Sie bestehende Stacks neu bereit.

**CORS-Konfiguration:** `CORS_ORIGIN` - Erlaubte CORS-Origins (kommagetrennte Liste)

**Rate Limiting:** `RATE_LIMIT_ENABLED` - Rate Limiting aktivieren/deaktivieren

- `RATE_LIMIT_TTL` - Zeitfenster in Sekunden (Standard: `60`)
- `RATE_LIMIT_LIMIT` - Maximale Anzahl von Requests pro Zeitfenster (Standard: `100`)

**Workspace-Endpoints der Clients (SSRF):** `CLIENT_ENDPOINT_ALLOWED_HOSTS` - Erlaubte Hostnamen der Endpoints (kommagetrennt oder `*`); **in Produktion erforderlich** `CLIENT_ENDPOINT_ALLOW_INSECURE_HTTP` - Erlaubt bei `true` Endpoints mit `http:` in Produktion

- `CLIENT_ENDPOINT_ALLOW_INTERNAL_HOST` - Erlaubt bei `true` private bzw. Loopback-Ziele und überspringt die Prüfung auf DNS-Rebinding (gleiches Muster wie `CONFIG_*`: kein separates Flag zum Überspringen der DNS-Prüfung)
- `CLIENT_ENDPOINT_TLS_REJECT_UNAUTHORIZED` - TLS-Prüfung für ausgehendes HTTPS (nur außerhalb der Produktion auf `false` setzen)
- `INTEGRATION_ALLOWED_INTERNAL_HOSTS` - Hostnamen (kommagetrennt oder `*`) von Deployment- bzw. Atlassian-Integrationen, die auf privaten oder Loopback-Adressen erlaubt sind (Standard: nicht gesetzt, nur öffentliche Adressen)

**Authentifizierung:** `AUTHENTICATION_METHOD` - Authentifizierungsmethode: `api-key`, `mtls`, `users`, `oidc` oder `saml` (Standard: abgeleitet aus `STATIC_API_KEY`: api-key, wenn gesetzt, sonst oidc; `mtls` erfordert `MTLS_CA_CERT`)

- `STATIC_API_KEY` - Statischer API-Schlüssel (erforderlich bei `AUTHENTICATION_METHOD=api-key`)
- `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_TOKEN_VALIDATION` (`ONLINE` Standard / `OFFLINE`), `OIDC_AUDIENCE`, `OIDC_AUTHORIZED_PARTIES` - Modus OIDC (`OIDC_ISSUER` ist auch der Standard-Issuer für `oidc`-Clients)
- `SAML_IDP_SSO_URL`, `SAML_IDP_CERT`, `SAML_IDP_ISSUER`, `SAML_SP_ENTITY_ID`, `SAML_SP_ACS_URL`, `SAML_FRONTEND_CALLBACK_URL` - Modus SAML
- `JWT_SECRET` - Erforderlich in den Modi users, oidc und saml (Sitzungen, PATs)
- Vollständige Referenz: [Umgebungskonfiguration](../deployment/environment-configuration.md)

**Datenbank:** `DB_HOST` - Datenbank-Host (Standard: `localhost`)

- `DB_PORT` - Datenbank-Port (Standard: `5432`)
- `DB_USERNAME` - Datenbank-Benutzername (Standard: `postgres`)
- `DB_PASSWORD` - Datenbank-Passwort (Standard: `postgres`)
- `DB_DATABASE` - Datenbankname (Standard: `postgres`)

**Server-Bereitstellung:** `HETZNER_API_TOKEN` - API-Token für Hetzner

- `DIGITALOCEAN_API_TOKEN` - API-Token für DigitalOcean
- `VULTR_API_KEY` - API-Schlüssel für Vultr
- `LINODE_API_TOKEN` - API-Token für Akamai (Linode)
- `AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY` - AWS-Zugriffsschlüssel
- `AZURE_PROVISIONING_TENANT_ID`, `AZURE_PROVISIONING_CLIENT_ID`, `AZURE_PROVISIONING_CLIENT_SECRET`, `AZURE_PROVISIONING_SUBSCRIPTION_ID` - App-Registrierung und Abonnement in Azure
- `DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID` - API-Token und Projekt des dataforest-Teams
- `ENCRYPTION_KEY` - Schlüssel zur Verschlüsselung sensibler Daten

**Dynamische Provider-Plugins (optional):** `DYNAMIC_PROVISIONING_PROVIDERS` - Zusätzliche Bereitstellungspakete (kritische Registry)

- `DYNAMIC_CONTEXT_IMPORT_PROVIDERS` - Zusätzliche Pakete für Kontext-Import-Provider
- `DYNAMIC_PROVIDERS_FAIL_FAST` - Bricht bei `true` den Start ab, wenn kritische Provider nicht geladen werden können
- `DYNAMIC_PROVIDER_PLUGIN_PATH` / `DYNAMIC_PROVIDER_PLUGIN_INSTALL` - Nach dem Build eingehängte Plugins und Installation beim Start

Siehe [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md) und [Umgebungskonfiguration](../deployment/environment-configuration.md).

**Container-Isolation:** `ISOLATION_CAPABILITIES_INTERVAL_MS` - Intervall des Jobs, der die Isolationsfähigkeiten aktualisiert (Standard: `900000`; `0` deaktiviert ihn)

- `ISOLATION_CAPABILITIES_BATCH_SIZE` - Pro Lauf aktualisierte Workspaces (Standard: `25`)

## Datenbank einrichten

Die Anwendung verwendet TypeORM und benötigt eine konfigurierte Datenbankverbindung. Die Anforderungen an die Datenbank und das Entitätsschema finden Sie in der Anwendungsdokumentation.

## Docker-Bereitstellung

Die Anwendung enthält Dockerfiles für die Bereitstellung in Containern:

```bash
# Build API container
nx docker:api agenstra-backend-agent-controller
```

### Container ausführen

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

Das API-Image verwendet denselben **Benutzer `agenstra` ohne Root-Rechte**, denselben **Entrypoint, der als root startet und dann die Rechte abgibt**, und dieselbe optionale Härtung des Docker-Sockets (sofern der Socket eingehängt ist) wie der Agent Manager. Siehe **[Sicherheit der Container-Images](../security/container-images.md)** und **[Docker-Bereitstellung](../deployment/docker-deployment.md#container-sicherheit-images)**.

## Checkliste für die Bereitstellung in Produktion

Stellen Sie vor der Bereitstellung in Produktion Folgendes sicher:

- `NODE_ENV=production` ist gesetzt
- `CORS_ORIGIN` ist mit Ihrer bzw. Ihren Produktionsdomain(s) konfiguriert
- `RATE_LIMIT_ENABLED=true` (oder nicht gesetzt; in Produktion ist der Standard `true`)
- `RATE_LIMIT_LIMIT` ist auf einen für Ihren Anwendungsfall passenden Wert gesetzt
- `STATIC_API_KEY` oder die Einstellungen für OIDC bzw. SAML sind konfiguriert
- Die Datenbank-Zugangsdaten sind sicher
- `ENCRYPTION_KEY` ist für die Verschlüsselung sensibler Daten gesetzt

## Weiterführende Dokumentation

- **[Client-Verwaltung](../features/client-management.md)** Anleitung zur Client-Verwaltung
- **[Server-Bereitstellung](../features/server-provisioning.md)** Anleitung zur Server-Bereitstellung
- **[WebSocket-Kommunikation](../features/websocket-communication.md)** Anleitung zur WebSocket-Kommunikation
- **[Tickets und Workspaces](../features/tickets-and-workspaces.md)** Tickets, Migration, Automatisierung
- **[Nutzungsstatistiken](../features/usage-statistics.md)** Nutzungskennzahlen des Controllers
- **[Nachrichtenfilter](../features/message-filters.md)** Geschichtete Filter für Chat-Nachrichten
- **[Egress-Filterung](../features/egress-filtering.md)** Filterung des Web-Traffics pro Umgebung
- **[Container-Isolationsstufen](../features/container-isolation.md)** Umgebungen mit Standard (`runc`), gVisor-Sandbox, gVisor auf KVM und microVM
- **[Atlassian-Import](../features/atlassian-import.md)** Verbindungen zu Atlassian-Sites und Importkonfigurationen für Jira/Confluence
- **[Agent-Konfiguration](../features/agent-configuration.md)** Dreistufige Laufzeit-Overlays und Synchronisierung in die Worker
- **[Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md)** Erweiterungen zur Laufzeit für Bereitstellungs- und Import-Provider
- **[Deployments](../features/deployment.md)** Workspace-Deployments über CI/CD-Verbindungen (GitHub Actions, GitLab CI, Jenkins)
- **[Bereitstellungsleitfaden](../deployment/production-checklist.md)** Anleitung für die Bereitstellung in Produktion

## Lizenz

Diese Anwendung steht unter der **Business Source License 1.1 (BUSL-1.1)**.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

---

_Ausführliche technische Spezifikationen finden Sie in der unten verlinkten Anwendungs- und API-Referenz._
