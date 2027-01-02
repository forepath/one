<!-- nav: Frontend Agent Console -->

# Frontend Agent Console

Angular-Webanwendung mit einer webbasierten IDE und einer Chat-Oberfläche für die Arbeit mit KI-Agenten.

## Zweck

Die Anwendung bietet eine umfassende Benutzeroberfläche, mit der Sie Clients, Agenten, Tickets, Deployments und Filterrichtlinien verwalten und in Echtzeit mit KI-Agenten arbeiten. Sie enthält einen Code-Editor auf Basis des Monaco Editors, eine Chat-Oberfläche, eine Dateiverwaltung und Git-Operationen. Der gesamte Workspace-bezogene Datenverkehr läuft über die API und die WebSockets des **Agent Controllers**; die Konsole kommuniziert nicht direkt mit Agent-Manager-Instanzen.

## Funktionen

Die Anwendung bietet:

- **Chat-Oberfläche** Bidirektionale Echtzeitkommunikation mit KI-Agenten über WebSocket; Berechtigungsabfragen des plattformeigenen MCP-Servers `agenstra` (Kontextzugriff, Inhaltsänderungen `ctx_chg_…`, Deployment-Aktionen `ctx_dep_…` mit dem Subtyp `context_deployment`) beantworten Sie mit **Einmal erlauben** / **Für diesen Chat erlauben** / **Ablehnen**
- **Plan Mode im Chat** Über den Composer gesteuerter Planungsablauf (Erkunden, Verfeinern, Ausführen) mit Timeline-Karten im Chat und einer modalen Oberfläche zum Verfeinern ([Plan Mode im Chat](../features/chat-plan-mode.md))
- **Pläne** `/plans/:clientId` (Seitenleiste zwischen „Wissen“ und „Aufgaben“): durchsuchbare Pläne einer Umgebung, Markdown-Bearbeitung, bis ein Plan ausgeführt wird, Verfeinern mit dem Agenten, Aktivitätsprotokoll, Kontextreferenz (`plan:<sha>`); Plankarten im Chat verlinken hierher, und **Kontext auswählen** verknüpft Pläne der Umgebung als Chat-Kontext ([Plan Mode im Chat](../features/chat-plan-mode.md#seite-pläne))
- **Monaco Editor** Integrierter Code-Editor mit Syntaxhervorhebung und Codevervollständigung
- **Dateiverwaltung** Dateien in Agent-Containern durchsuchen, lesen, schreiben, anlegen und löschen
- **Versionsverwaltung** Vollständige Git-Operationen (Status, Branches, Commit, Push, Pull, Rebase)
- **Container-Statistiken** Echtzeitüberwachung der Container-Ressourcen (CPU, Arbeitsspeicher, Netzwerk)
- **Client-Verwaltung** Clients (entfernte Agent-Manager-Instanzen) anlegen, aktualisieren und löschen
- **Agentenverwaltung** Agenten anlegen, aktualisieren, löschen, starten, stoppen und neu starten; Umgebungsvariablen; Modellliste
- **Tickets** Ticket-Board des Workspaces mit Kommentaren, Aktivität, Migration und Automatisierungsläufen ([Tickets und Workspaces](../features/tickets-and-workspaces.md)); die Einstellungen der Ticket-Automatisierung enthalten die Opt-ins **Ticketänderungen** und **Erlaubte CI-Aktionen** (Pipeline-Läufe ohne Rückfrage starten / abbrechen; `allowedDeploymentOperations`)
- **Aufgaben** Wiederkehrende Agentenaufgaben mit Freigabe von Aufgaben, die ein Agent angelegt oder geändert hat; Aufgabeneditor und Detailansicht zeigen **Erlaubte Ticket- / Wissensänderungen** und **Erlaubte CI-Aktionen** (**Pipeline-Läufe starten**, **Pipeline-Läufe abbrechen**). Beide Opt-ins gehören zum freigegebenen Inhalt: Speichert ein Workspace-Benutzer das Formular vollständig, gibt er die Aufgabe frei, und das Banner für ausstehende Freigaben listet sie auf. CI-Aktionen funktionieren nur bei Pipelines, die Läufe durch Umgebungen erlauben, und nur mit dem Standard-Branch und den definierten Eingaben
- **Pipelines** (Seitenleiste **Pipelines**) Workspace-Pipelines (in der API: Deployment-Workflows) auf instanzweiten CI/CD-Verbindungen (GitHub Actions, GitLab CI/CD, Jenkins): Läufe, Jobs und Logs starten, verfolgen, abbrechen und prüfen ([Deployment](../features/deployment.md))
- **Verbindungen** Admin-Bereich für CI/CD-Verbindungen (Tab **CI/CD** in der Leiste) und Atlassian-Verbindungen
- **Nutzungsstatistiken** Vom Controller bereitgestellte Auswertungen für Betreiber ([Nutzungsstatistiken](../features/usage-statistics.md))
- **Nachrichtenfilter und Webverkehr** Sicherheits-Tabs im Editor der Agent-Konfiguration ([Nachrichtenfilter](../features/message-filters.md), [Egress-Filterung](../features/egress-filtering.md))
- **Container-Isolation** Auswahl der Isolationsstufe beim Anlegen von Umgebungen, Isolations-Badges und eine Aktion zum erneuten Prüfen des Hosts ([Container-Isolationsstufen](../features/container-isolation.md))
- **Atlassian-Import** Admin-Oberfläche für Atlassian-Site-Verbindungen und Jira-/Confluence-Importkonfigurationen ([Atlassian-Import](../features/atlassian-import.md))
- **Agentenautonomie** Legen Sie pro Workspace fest, welche Agenten autonom arbeiten dürfen
- **Server-Bereitstellung** Cloud-Server (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) automatisiert bereitstellen
- **Audit** Audit-Ansichten für Administratoren (`/audit`)
- **State Management** NgRx für ein vorhersagbares State Management
- **Authentifizierung** Je nach Konfiguration der Bereitstellung OIDC, SAML, integrierte Benutzer (JWT) oder API-Schlüssel über `@forepath/identity/frontend`

## Architektur

Die Anwendung basiert auf:

- **Angular** Frontend-Framework
- **NgRx** State Management (Actions, Reducers, Effects, Selectors, Facades)
- **Monaco Editor** Code-Editor (der VS-Code-Editor im Browser)
- **Socket.IO Client** WebSocket-Kommunikation
- **Bootstrap** UI-Framework
- **RxJS** Reaktive Programmierung

Die Anwendung bindet ein:

- `@forepath/agenstra/frontend/feature-agent-console` - Feature-Komponenten
- `@forepath/agenstra/frontend/data-access-agent-console` - State Management und Datenzugriff

## State Management (NgRx)

Die Anwendung verwaltet ihren Zustand mit NgRx in folgenden State-Slices:

### Clients-State

- Client-Liste und ausgewählter Client
- Ladezustände der Clients
- Client-Operationen (anlegen, aktualisieren, löschen)

### Agents-State

- Agentenliste und ausgewählter Agent
- Ladezustände der Agenten
- Agent-Operationen (anlegen, aktualisieren, löschen)

### Fortschritts-State der Umgebungen (`environmentProgress`)

- Laufende Operationen zum Anlegen / Aktualisieren von Umgebungen pro Workspace (`EnvironmentProgressFacade`)
- Ausgewählter Workspace: REST-Snapshot (`GET /clients/:id/agents/progress`) bei `setClientSuccess` / erneuter Remote-Verbindung sowie weitergeleitete `environmentProgress`-Socket-Events
- Andere Workspaces: `environmentProgress` aus dem Snapshot / den Patches von `socket/status`
- Modals zum Anlegen / Aktualisieren von Umgebungen: `getCreateEnvironmentProgress$` (laufender Anlegevorgang, über den Namen zugeordnet) und `getEnvironmentProgressForAgent$` steuern den Fortschritt neben dem ladenden Absenden-Button
- Aggregate (Durchschnitt + gestapelte Segmente) für die Workspace-Liste
- Der Agents-Slice erfasst Ladefehler der Liste separat (`listErrors`), um nicht erreichbare Workspaces zu kennzeichnen

### Sockets-State

- Status der WebSocket-Verbindung
- Client-Kontext
- Weitergeleitete Events (Chat-Nachrichten usw.)
- Behandlung von Neuverbindungen

### Files-State

- Dateisystembaum
- Inhalt der aktuellen Datei
- Dateioperationen (lesen, schreiben, anlegen, löschen, verschieben)

### VCS-State

- Git-Status
- Branch-Liste
- Datei-Diffs
- VCS-Operationen (Stage, Commit, Push, Pull)

### Umgebungs-State (`env`)

- Umgebungsvariablen des ausgewählten Agenten
- Hilfsfunktionen für Batch-Laden und Zählen

### State der Workspace-Deployments (`workspaceDeployments`)

- `WorkspaceDeploymentsFacade` / `WorkspaceDeploymentsService` (`/clients/:clientId/deployments/...`)
- Workflow-Seite (serverseitige Suche / Umgebungsfilter / Paging) und der geöffnete Workflow, Lauf-Seite (`{ items, total }`, Statusfilter, Suche) und der geöffnete Lauf mit seinen Jobs, Lauf- / Job-Logs, Requests zum Auslösen / Synchronisieren / Abbrechen, Verbindungsoptionen für den Workflow-Editor
- Live-Updates: `deploymentWorkflowUpsert`, `deploymentWorkflowRemoved` und `deploymentRunUpsert` auf dem Clients-Socket (`client-deployments.constants.ts`, geroutet durch `routeForwardedEvents$`); neuere Snapshots (`updatedAt`) setzen sich durch, neue Läufe werden einer ungefilterten ersten Seite vorangestellt
- Freigabe von Workflows, die eine Umgebung vorgeschlagen oder geändert hat: `approveWorkflow(clientId, workflowId, updatedAt)` → `POST /clients/:clientId/deployments/workflows/:workflowId/approval` `{ updatedAt }` (die geprüfte Version); der freigegebene Workflow wird per Upsert übernommen, bei `409` (seit der Prüfung geändert) bleibt die Backend-Meldung erhalten, und die angezeigte Seite sowie der geöffnete Workflow werden neu geladen (`reloadDeploymentWorkflowAfterApprovalConflict$`)

### State der Deployment-Verbindungen (`deploymentConnections`)

- `DeploymentConnectionsFacade` / `DeploymentConnectionsService` (`/connections/deployments`, Instanz-Admins): Verbindungsseite (serverseitige Suche / Provider-Filter / Paging), anlegen / aktualisieren / löschen (409-Meldung bei Verbindungen, die noch von Workflows genutzt werden), Verbindungstests (Ergebnis wird in der Zeile gespiegelt)

### Tickets-State (`tickets`, `ticketAutomation`)

- Ticketlisten und -details, Kommentare, Automatisierungskonfiguration (inkl. `allowedContentWrites` und `allowedDeploymentOperations`) und Läufe

### State der Agentenautonomie pro Client (`clientAgentAutonomy`)

- Aktivierte Agent-IDs und Autonomie-Payloads pro Agent für den aktiven Workspace

### Nutzungsstatistik-State (`statistics`)

- Zusammenfassung, Chat-Ein-/Ausgabe, verworfene/markierte Nachrichten der Filter und Entity-Events (Controller-API)

### State des Atlassian-Kontextimports (`atlassianContextImport`)

- Site-Verbindungen und Importkonfigurationen für Administratoren (wird geladen, sobald die Feature-Routen der Agent Console aktiv sind)

### Socket-State des Ticket-Boards (`ticketsBoardSocket`)

- Verbindungslebenszyklus für den Socket.IO-Namespace **`tickets`** des Controllers

### Authentifizierungs-State

- Authentifizierungsstatus
- Benutzerinformationen
- Token-Verwaltung (aus dem Identity-Frontend-Bundle)

### Stats-State

- Container-Statistiken (CPU, Arbeitsspeicher, Netzwerk)
- Echtzeit-Updates

## Routing

Die Routen sind in der Framework-Bibliothek `libs/domains/agenstra/frontend/feature-agent-console/src/lib/agent-console.routes.ts` definiert. Seiten, State und Effects der einzelnen Themen liegen daneben in `parts/`. Die wichtigsten:

- ``(leer) → Weiterleitung zu`clients`
- **Identity** `identityAuthRoutes` (Anmeldung, Registrierung, Passwort zurücksetzen, E-Mail-Bestätigung, Benutzerverwaltung), unter der Shell-Komponente zusammengeführt
- `/audit`. Audit (angemeldet)
- `/agent-config`. Admin-Editor **Agent-Konfiguration** (strukturiert + roh; **Admin**-Guard); siehe [Agent-Konfiguration](../features/agent-configuration.md)
- `/connections` → Weiterleitung zu `/connections/deployments` (**Admin**-Popover-Eintrag **Verbindungen**)
- `/connections/deployments`. **CI/CD-Verbindungen** (GitHub Actions, GitLab CI/CD, Jenkins) (**Admin**-Guard; Seitentitel „CI/CD-Verbindungen“)
- `/connections/atlassian`. Atlassian-Verbindungen und Importkonfigurationen (**Admin**-Guard; Seitenleiste **Verbindungen**)
- `/pipelines`, `/pipelines/:clientId`. Seite **Pipelines**: die Pipelines (Deployment-Workflows) eines Workspaces (**angemeldet**; erfordert einen aktiven Client-Kontext; Seitenleiste **Pipelines** (Play-Symbol `bi-play-circle`, Tooltip „CI/CD-Pipelines“) nach **Aufgaben**); Query-Parameter `agentId` (Umgebungsfilter), `workflowId`, `runId` (Deep Links, z. B. aus dem Audit-Log; eine `runId` ohne `workflowId` ermittelt den Workflow aus dem Lauf)
- `/tickets`, `/tickets/:clientId`. Ticket-Board (**angemeldet**; erfordert einen aktiven Client-Kontext)
- `/clients`. Standardansicht **Workspaces**: Shell für Workspaces und Umgebungs-Chat
  - `/clients`. Einstiegsliste
  - `/clients/:clientId`. Workspace ausgewählt
  - `/clients/:clientId/agents/:agentId`. Agenten-Chat
  - `/clients/:clientId/agents/:agentId/editor`. Editor-Layout derselben Shell
- `**` → Weiterleitung zu `clients`

## Komponenten

### AgentConsoleContainerComponent

Haupt-Container-Komponente, die Layout und Routing-Struktur bereitstellt.

### AgentConsoleChatComponent

Zentrale Workspace-Shell: Chat (mit einem **Sitzungswechsler** für mehrere für den Benutzer sichtbare Chat-Sitzungen pro Umgebung, mit Badges für ungelesene Nachrichten pro Sitzung), Dateibaum, Git, Umgebungsvariablen, Einstieg zu den Deployments, Statistiken sowie Modals für die Client- und Agentenverwaltung. Die Sitzungen werden über `/clients/{id}/agents/{agentId}/chats` des Controllers verwaltet und über WebSocket mit `login` / `restoreChat` `chatId` wiederhergestellt (siehe [Chat-Oberfläche](../features/chat-interface.md)). Den Ungelesen-Status jeder sichtbaren Sitzung liefert der Snapshot/Patch des WebSockets `status` (`environments[].chats[]`). Das Modal **Umgebung anlegen** zeigt die Container-Isolationsstufen des Workspace-Hosts als Radiogruppe (**MicroVM (KVM)** und **Sandboxed (gVisor auf KVM)**, wenn der Host die Stufe meldet, **Sandboxed (gVisor)**, **Standard-Docker**; die empfohlene Stufe ist vorausgewählt, nicht verfügbare Stufen sind mit Begründung deaktiviert) und sendet die angezeigte Capability-Revision mit. Wählen Sie eine schwächere Stufe als die empfohlene, öffnet sich zuerst ein Bestätigungsdialog („gVisor-Sandbox statt einer MicroVM verwenden?“ bei sandboxed-kvm statt microvm, „gVisor-Sandbox ohne KVM verwenden?“ bei sandboxed, „Standard-Docker verwenden?“ bei standard); bei `409` (veraltete Revision oder Stufe nicht mehr verfügbar) werden die Stufen zur erneuten Prüfung neu geladen. Umgebungen zeigen ein Isolations-Badge (standard / sandboxed / sandboxed-kvm mit `bi-shield-fill-check` / microvm mit `bi-cpu`), die Workspace-Liste zeigt **MicroVM verfügbar** oder **KVM-Sandbox verfügbar**, sobald eine solche Stufe bereitsteht, und das Modal **Workspace bearbeiten** zeigt den Zustand aller Stufen mit der Aktion **Isolation erneut prüfen** (`POST /clients/{id}/isolation/probe`, nur für Workspace-Manager), die den Host erneut prüft ([Container-Isolationsstufen](../features/container-isolation.md)). Während Umgebungen angelegt oder aktualisiert werden, zeigen Umgebungs- und Workspace-Einträge `fpc-progress`-Balken. Ist der ausgewählte Workspace nicht erreichbar, zeigt die Umgebungsliste unterhalb der Suche einen Leerzustand mit dem Verbindungsfehler, die Such- und Hinzufügen-Steuerelemente sind deaktiviert, und der Workspace-Eintrag zeigt ein Warnsymbol.

### TicketsBoardComponent

Ticket-Board und Detailansicht für den aktiven Workspace (`/tickets`).

### DeploymentsBoardComponent

Die Seite **Pipelines** (`/pipelines/:clientId`, `feature-agent-console/src/lib/deployments/`; Seitenleiste **Pipelines**). Die Oberfläche nennt Deployment-Workflows **Pipelines**; **GitHub-Workflow** bezeichnet nur die GitHub-Actions-Workflow-Datei, die eine Pipeline auslöst. Workspace-Chip / -Wechsel und Smartphone-Layout entsprechen denen von „Aufgaben“ und „Pläne“: die Pipeline-Tabelle (Status = letzter Lauf oder deaktiviert, Suche, Filter **Umgebung** und **Freigabe** (alle / wartet auf Freigabe / freigegeben; `?approval=`) in der Filter-Schublade, Zeilenmenü öffnen / starten / bearbeiten / ID kopieren / löschen, Massenaktionen synchronisieren / aktivieren / deaktivieren / löschen) und eine Detailspalte mit der Pipeline-Übersicht (Verbindung, Repository, GitHub-Workflow, Standard-Branch, Standardeingaben, Verfügbarkeit: alle Umgebungen oder die zugewiesenen, ob Umgebungen Läufe auslösen dürfen) und ihrem Laufverlauf (serverseitig paginiert, Suche, Statusfilter, live). Ein ausgewählter Lauf öffnet sich in einer eigenen Spalte rechts daneben (wie der Chat unter `/clients`; die Pipeline und ihr Laufverlauf bleiben sichtbar, jede Spalte wird nur schmaler; auf Smartphones ersetzt er die Pipeline) mit seiner Job-Tabelle, einem Log-Modal für den Lauf oder einen Job (kopieren, herunterladen; Hinweis auf gekürztes Ende), **Beim Anbieter öffnen** und **Lauf abbrechen** (mit Bestätigung). **Pipeline starten** öffnet das Modal zum Auslösen (Ref mit Branch-Vorschlägen für Workspace-Admins, sonst Freitext; Eingaben mit den Standardwerten der Pipeline vorausgefüllt; optionale Umgebung). Workspace-Admins (`canManageWorkspaceConfiguration`) können zusätzlich Pipelines anlegen (**Neue Pipeline**), bearbeiten und löschen (`DeploymentWorkflowEditorComponent`: Verbindung, Repository-Typeahead, Auswahl von GitHub-Workflow und Standard-Branch, Standardeingaben, Geltungsbereich, Auslösen durch Agenten, aktiviert); für andere Mitglieder sind die Verwaltungsaktionen ausgeblendet. Laufverlauf und Job-Tabelle zeigen die neuesten Läufe / Jobs nach Startzeit zuerst (noch nicht gestartete Läufe verwenden ersatzweise ihren Erstellungszeitpunkt, Jobs ohne Start stehen am Ende; Live-Upserts behalten diese Reihenfolge bei); die Job-Tabelle ist anfangs absteigend nach **Gestartet** sortiert.

Workflows, die eine Umgebung über den MCP-Server `agenstra` vorgeschlagen oder geändert hat (`approvalStatus: pending`), zeigen in der Tabelle und als Badge in der Kopfzeile **Wartet auf Freigabe** (Warnstatus mit Sanduhr-Symbol) sowie ein Banner mit **Vorgeschlagen von Umgebung …** / **Geändert von Umgebung …** (die Übersicht listet zusätzlich **Vorgeschlagen von**). Solange kann niemand Läufe starten: **Pipeline starten** ist mit einem Tooltip deaktiviert, auch im Zeilenmenü. Workspace-Admins erhalten **Freigeben** (Kopfzeile, Banner und Zeilenmenü) mit einem Bestätigungsdialog, der zeigt, was freigegeben wird (Verbindung, Repository, Workflow, Standard-Branch, Eingaben, Verfügbarkeit und ob Umgebungen Läufe auslösen dürfen); die Freigabe ist an das geprüfte `updatedAt` gebunden, und bei `409` erscheint die Backend-Meldung, und der Workflow wird neu geladen. Auch das Speichern des vollständigen Workflows im Editor gibt ihn frei (der Editor sendet immer alle Inhaltsfelder und zeigt bei ausstehenden Workflows einen Hinweis).

### DeploymentConnectionsAdminComponent

CI/CD-Verbindungen für Instanz-Admins (`/connections/deployments`). Tabelle mit Provider, Authentifizierungs-Badge, Workspace-Zugriff, Verbindungsstatus (ok / fehlgeschlagen / ungetestet mit Zeitpunkt und Meldung des letzten Tests), einzelnem und gesammeltem **Testen** sowie Löschen mit Bestätigung (der Controller lehnt Verbindungen ab, die noch von Pipelines genutzt werden, und die Meldung wird angezeigt). Das Modal zum Anlegen / Bearbeiten bietet nur die Authentifizierungsarten an, die der Provider unterstützt (`DEPLOYMENT_PROVIDER_AUTH_TYPES`, Standard zuerst: GitHub App oder Token für GitHub; Token für GitLab; Benutzername + API-Token für Jenkins), außerdem die Basis-URL (Pflicht für Jenkins, optional für GitHub Enterprise / GitLab Self-Managed) und den Workspace-Zugriff (alle oder ausgewählte Workspaces). Secrets können nur geschrieben werden (bleiben sie beim Bearbeiten leer, bleiben die gespeicherten erhalten, sofern sich die Authentifizierungsart nicht ändert). Beide Verbindungsseiten sind Kind-Routen von `ConnectionsShellComponent` (`/connections`), deren linke Leiste (vertikale Tab-Gruppe, wie bei `/agent-config`) zwischen **CI/CD** und **Atlassian** umschaltet.

### AtlassianImportAdminComponent

Administrative Oberfläche für Atlassian-Verbindungen und Importkonfigurationen (`/connections/atlassian`, **Verbindungen → Atlassian**). Verbindungen legen Sie mit einem Umschalter für die Authentifizierungsvariante an (**OAuth (Dienstkonto)**, Standard: Client-ID + Client-Secret; **API-Token**: E-Mail + Token). Die Liste zeigt ihren Verbindungsstatus (Badge ok / fehlgeschlagen / ungetestet mit Zeitpunkt und Meldung des letzten Tests) und aktualisiert ihn, wenn **Testen** ausgeführt wird. Secrets können nur geschrieben werden: Lassen Sie sie beim Bearbeiten leer, bleiben die gespeicherten erhalten.

### AuditComponent

Administrative Audit-Ansichten (`/audit`).

Entity-Events vom Typ `deployment_workflow` / `deployment_run` (Freigaben und Änderungen durch Umgebungen sind `updated`-Events des Workflows) tragen die Bezeichnung **Pipeline** / **Pipeline-Lauf** und verlinken auf `/pipelines/:clientId?workflowId=…` / `?runId=…` (gelöschte Workflows werden nicht verlinkt).

### FileEditorComponent

Integration des Monaco Editors zur Codebearbeitung mit:

- Syntaxhervorhebung
- Codevervollständigung
- Dateisystem-Browser mit Mehrfachauswahl, Kopieren/Ausschneiden/Einfügen und Verschiebungen in einer Warteschlange (siehe `docs/file-tree.md` der Feature-Bibliothek)
- Speicherfunktion

Editor und Diff-Ansicht werden erst geladen, wenn die erste Textdatei oder der erste Diff geöffnet wird, nicht schon mit der Seite. Schlägt das Laden fehl, zeigt der Editorbereich eine Meldung mit **Erneut versuchen**.

## WebSocket-Kommunikation

Bei Bedarf öffnet die Anwendung **zwei** Socket.IO-Verbindungen zur **`WEBSOCKET_URL`** des Controllers:

1. **Namespace `clients`** Derselbe Port wie bei der bisherigen `WEBSOCKET_URL`; `setClient` wählt den Workspace aus, anschließend sendet `forward` Agent-Manager-Events (Chat, Login, Terminals usw.). Antworten des Managers kommen unter ihren ursprünglichen Event-Namen auf diesem Socket an.
2. **Namespace `tickets`** Optionale zweite Verbindung für Echtzeit-Updates des Ticket-Boards (`setClient` pro Workspace, danach Ticket- und Automatisierungs-Events). Chat-zentrierte Oberflächen können stattdessen auf Controller-Events im Namespace `clients` zurückgreifen; siehe [WebSocket-Kommunikation](../features/websocket-communication.md).

Bei einer Neuverbindung werden der Client-Kontext, ggf. die Agentenanmeldung und der Kontext des Ticket-Boards wiederhergestellt.

### Behandlung von Neuverbindungen

Bei einer Neuverbindung:

1. Verbindet sich die Anwendung automatisch erneut mit dem bzw. den WebSockets
2. Stellt sie den Client-Kontext wieder her (`setClient`)
3. Stellt sie die Agentenanmeldung wieder her (falls zuvor angemeldet)
4. Leert sie bei Bedarf veraltete lokale Puffer, um Duplikate zu vermeiden
5. Empfängt sie den Chatverlauf der aktiven Sitzung (`chatId` / primär) und Karten der Ticket-Automatisierung nur in der **primären** Sitzung (wie in den NgRx-Selectors/-Effects umgesetzt); **Plankarten im Chat** werden für die passende `plan.chatId` (primäre oder Benutzersitzung) geladen. Sitzungswechsel verwenden `restoreChat`

## Authentifizierung

Das Verhalten hängt von der Konfiguration des Controllers ab:

- **OIDC** Authorization Code + PKCE (`oidc-client-ts`); Token werden an HTTP-Requests und WebSocket-Handshakes angehängt, die Erneuerung übernimmt die Identity-Frontend-Schicht.
- **SAML** Anmeldung über das Backend (`/api/auth/saml/login`); die Callback-Route `/login/saml/callback` tauscht einen Einmalcode gegen ein Sitzungs-JWT. Danach verhält sich die Anwendung wie im Users-Modus.
- **Users (JWT)** Routen für Anmeldung mit E-Mail/Passwort und Registrierung aus `identityAuthRoutes`; Token werden gespeichert und als `Bearer` bei HTTP-Requests und WebSocket-Handshakes gesendet.
- **mTLS (Client-Zertifikat)** Die Anmeldeseite fragt nach einer PEM-Zertifikatsdatei (und optional einer separaten PKCS#8-Datei mit dem privaten Schlüssel). Der Schlüssel wird nicht exportierbar in IndexedDB importiert; kurzlebige Zertifikats-Assertions (`Authorization: Certificate …`) werden an HTTP-Requests und WebSocket-Handshakes angehängt. Voller Zugriff wie mit dem API-Schlüssel (keine Oberfläche für PATs / Benutzerverwaltung).

Umgebungsvariablen und Betriebshinweise finden Sie unter [Authentifizierung](../features/authentication.md).

## Umgebungskonfiguration

Sie konfigurieren die Anwendung über Umgebungsvariablen. Die **Express**-Runtime (`/config`-Proxy, CSP und zugehörige Variablen) teilt sie mit **agenstra-frontend-landingpage** und **agenstra-frontend-docs** (Patch-Apps auf der gemeinsamen Docs-Basis). Die vollständige Liste finden Sie unter [Umgebungskonfiguration](../deployment/environment-configuration.md).

### Laufzeitkonfiguration (Docker-Container)

- `CONFIG` - URL einer entfernten JSON-Konfigurationsdatei, die zur Laufzeit geladen und mit den Standardwerten aus dem Build zusammengeführt wird (optional)
  - Ist sie gesetzt, ruft die Anwendung diese Konfiguration bei der Initialisierung über den Endpoint `/config` ab
  - Die entfernte Konfiguration hat Vorrang vor den Standardwerten aus dem Build
  - Ist sie nicht gesetzt oder schlägt der Abruf fehl, verwendet die Anwendung die Standardwerte aus dem Build
  - Nur pro Bereitstellung (kein gemeinsames Beispiel im Repository unter `configs/`); das JSON verwendet einen verschachtelten Abschnitt `console` (`console.urls.restApi`, `console.urls.websocket`, …)
  - Für die Users-Authentifizierung mit deaktivierter Registrierung nehmen Sie `authentication: { type: "users", disableSignup: true }` auf; damit wird der Link „Konto erstellen“ ausgeblendet und ein direkter Aufruf von /register zur Anmeldung umgeleitet

#### Härtung des Runtime-Config-Proxys (`/config`)

Ist `CONFIG` gesetzt, ruft der Frontend-Server das entfernte JSON mit zusätzlichen Schutzmaßnahmen ab und validiert es (Abwehr von SSRF/DNS-Rebinding, Größenlimits, Caching-Richtlinie).

- `CONFIG_ALLOWED_HOSTS` - Kommagetrennte Erlaubnisliste der Hostnamen für `CONFIG`
  - Produktion: **Pflicht**, wenn `CONFIG` gesetzt ist
  - Ist sie außerhalb der Produktion nicht gesetzt/leer, sind **alle Hosts erlaubt** (bisheriges Verhalten; nicht empfohlen)
  - Mit `*` erlauben Sie jeden Host (nicht empfohlen)
- `CONFIG_ALLOW_INSECURE_HTTP` - Bei `true` sind `http://`-URLs für `CONFIG` in der Produktion erlaubt (Standard: `false`)
- `CONFIG_ALLOW_INTERNAL_HOST` - Bei `true` sind `CONFIG`-Ziele erlaubt, die private oder Loopback-Adressen verwenden bzw. darauf auflösen (Standard: `false`, nicht empfohlen)
- `CONFIG_FETCH_TIMEOUT_MS` - Timeout für den Abruf in Millisekunden (Standard: `10000`, min.: `1000`, max.: `120000`)
- `CONFIG_FETCH_MAX_BYTES` - Maximale Antwortgröße in Byte (Standard: `262144` = 256 KiB, min.: `1024`, max.: `2097152` = 2 MiB)
- `CONFIG_JSON_MAX_DEPTH` - Maximale Durchlauftiefe im JSON beim Zählen der Schlüssel (Standard: `12`, min.: `1`, max.: `32`)
- `CONFIG_JSON_MAX_KEYS` - Maximale Gesamtzahl an JSON-Schlüsseln über alle Objekte/Arrays bis `CONFIG_JSON_MAX_DEPTH` (Standard: `512`, min.: `1`, max.: `10000`)

#### Content Security Policy (Express)

- `HOST` - Bind-Adresse des Konsolenservers (Standard: `127.0.0.1`; das Container-Image setzt `HOST=0.0.0.0`).
- `CSP_ENFORCE` - Standardmäßig wird `Content-Security-Policy` erzwungen; bei `false` wird stattdessen `Content-Security-Policy-Report-Only` gesendet.
- `CSP_ALLOW_UNSAFE_EVAL` - `true` ergänzt `'unsafe-eval'` in `script-src` (Standard: aus; Monaco benötigt es nicht).
- `CSP_DEFAULT_SRC_EXTRA` - Optionale zusätzliche Origins für `default-src` (nach `'self'`). Dieselbe komma- oder leerzeichengetrennte URL-Liste wie bei `CSP_CONNECT_SRC_EXTRA`.
- `CSP_BASE_URI_EXTRA` - Optionale zusätzliche Origins für `base-uri` (nach `'self'`). Gleiches Format der URL-Liste.
- **`script-src`** `'self'`, eine Nonce pro Antwort (in jedes `<script>` von `index.html` und als `ngCspNonce` in `<app-root>` eingefügt) sowie der Hash von Angulars `onload`-Handler für Critical CSS. Kein `'unsafe-inline'` / `'unsafe-eval'`.
- **`connect-src`** `'self'`, die Origins aller URLs in der Laufzeit-`CONFIG` (API, WebSocket, OIDC-Issuer) mit ihren `ws(s)`- / `http(s)`-Gegenstücken, die Hosts aus `CSP_SCRIPT_SRC_EXTRA` und `CSP_CONNECT_SRC_EXTRA`. Kein pauschales `https:` / `wss:`; `NODE_ENV=development` / `test` ergänzt die Schema-Schlüsselwörter.
- `CSP_CONNECT_SRC_EXTRA` - Komma- oder leerzeichengetrennte URLs (auf Origins normalisiert, mit WebSocket-Gegenstücken). Erforderlich für API-Origins, die nicht in der Laufzeit-`CONFIG` stehen. Beispiel: `CSP_CONNECT_SRC_EXTRA=http://host.docker.internal:3100`
- `CSP_SCRIPT_SRC_EXTRA` - Zusätzliche Origins für `script-src` (auch in `connect-src` erlaubt). Beispiel: `CSP_SCRIPT_SRC_EXTRA=https://www.googletagmanager.com`
- `CSP_WORKER_SRC_EXTRA`, `CSP_STYLE_SRC_EXTRA`, `CSP_IMG_SRC_EXTRA`, `CSP_FONT_SRC_EXTRA`, `CSP_FRAME_SRC_EXTRA` - Optionale zusätzliche Origins für `worker-src` (nach `'self'` und `blob:`), `style-src` (nach `'self'` und `'unsafe-inline'`), `img-src` (nach `'self'`, `data:` und `blob:`), `font-src` (nach `'self'` und `data:`) und `frame-src` (nach `'self'` und `blob:`). Dieselbe komma- oder leerzeichengetrennte URL-Liste wie bei `CSP_CONNECT_SRC_EXTRA`.
- `CSP_FRAME_ANCESTORS` - Optionale **vollständige Überschreibung** der CSP-Direktive `frame-ancestors` (Standard `'none'`, wenn nicht gesetzt). Zur Abstimmung mit `X-Frame-Options` siehe [Umgebungskonfiguration](../deployment/environment-configuration.md) (Abschnitt Content Security Policy).

### API-Konfiguration

- `API_URL` - Endpoint der Backend-API (Standard: `http://localhost:3100`)
- `WEBSOCKET_URL` - URL des Socket.IO-Namespace clients (Standard: `http://localhost:3100/socket/clients`)

### Authentifizierung (Laufzeitkonfiguration)

- OIDC: `authentication.config = { "type": "oidc", "issuer": "…", "clientId": "…", "scope"?: "openid profile email", "postLogoutRedirectUri"?: "…" }` (Public Client)
- SAML: `authentication.config = { "type": "saml" }`
- mTLS: `authentication.config = { "type": "mtls", "assertionLifetimeSeconds"?: 120, "audience"?: "…" }` (`audience` muss mit `MTLS_ASSERTION_AUDIENCE` der API übereinstimmen, sofern diese gesetzt ist; die Lebensdauer darf `MTLS_ASSERTION_MAX_LIFETIME` nicht überschreiten)

## Entwicklung

### Lokal ausführen

```bash
# Serve the application
nx serve agenstra-frontend-agent-console

# Build for production
nx build agenstra-frontend-agent-console

# Run tests
nx test frontend-agent-console
```

### Docker-Bereitstellung

```bash
# Build container
nx docker:server agenstra-frontend-agent-console

# Run with docker-compose
cd apps/agenstra/frontend-agent-console
docker compose up -d
```

## Produktivbereitstellung

Vor der Bereitstellung in der Produktion:

1. Konfigurieren Sie die Umgebungsvariablen
2. Setzen Sie `API_URL` auf den produktiven HTTP-Endpoint des **Agent Controllers**
3. Setzen Sie `WEBSOCKET_URL` auf die produktive WebSocket-Basis des Controllers (die Namespaces `clients` und `tickets` teilen sich diesen Origin)
4. Konfigurieren Sie den OIDC- / SAML-Client (oder die Users-Authentifizierung) für die Produktivdomain
5. (Optional) Setzen Sie die Umgebungsvariable `CONFIG` auf die URL einer entfernten JSON-Konfiguration für die Laufzeitkonfiguration
6. Bauen Sie die Anwendung: `nx build agenstra-frontend-agent-console --configuration=production`
7. Stellen Sie die gebauten Dateien über einen Webserver bereit (nginx, Apache usw.)

## Weiterführende Dokumentation

- **[Funktion Chat-Oberfläche](../features/chat-interface.md)** Anleitung zur Chat-Funktion
- **[Plan Mode im Chat](../features/chat-plan-mode.md)** Plankarten im reinen Erkundungsmodus, Verfeinern und Ausführen
- **[Funktion Web-IDE](../features/web-ide.md)** Anleitung zum Code-Editor
- **[Funktion Dateiverwaltung](../features/file-management.md)** Anleitung zu Dateioperationen
- **[Funktion Versionsverwaltung](../features/version-control.md)** Anleitung zu Git-Operationen
- **[Tickets und Workspaces](../features/tickets-and-workspaces.md)** Ticket-Board und Automatisierung
- **[Deployment](../features/deployment.md)** Deployment-Workflows im Workspace und CI/CD-Verbindungen
- **[Nutzungsstatistiken](../features/usage-statistics.md)** Auswertungen des Controllers
- **[Nachrichtenfilter](../features/message-filters.md)** Mehrstufige Filter für Chat-Nachrichten
- **[Egress-Filterung](../features/egress-filtering.md)** Filterung des Webverkehrs pro Umgebung
- **[Container-Isolationsstufen](../features/container-isolation.md)** Umgebungen mit Standard (`runc`), gVisor-Sandbox, gVisor auf KVM und MicroVM
- **[Atlassian-Import](../features/atlassian-import.md)** Atlassian-Site-Verbindungen und Importkonfigurationen (Admin-Oberfläche)
- **[WebSocket-Kommunikation](../features/websocket-communication.md)** Verhalten mit zwei Namespaces
- **[Backend Agent Controller](./backend-agent-controller.md)** API- und WebSocket-Schnittstelle

---

_Eine detaillierte Dokumentation der Komponenten finden Sie in den oben verlinkten Funktions- und Bereitstellungsdokumenten._
