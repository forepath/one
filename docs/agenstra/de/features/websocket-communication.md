<!-- nav: WebSocket-Kommunikation -->

# WebSocket-Kommunikation

Bidirektionale Echtzeitkommunikation zwischen Frontend, Controller und Manager über Socket.IO-WebSocket-Verbindungen.

## Übersicht

Agenstra nutzt WebSocket (Socket.IO) für die bidirektionale Echtzeitkommunikation. Die Architektur unterstützt:

- **Frontend ↔ Controller (Namespace `socket/clients`)**: Workspace-Auswahl (`setClient`), `forward` an entfernte Agent-Manager und vom Controller ausgehende Ticket-Hinweise für den Chat
- **Frontend ↔ Controller (Namespace `socket/tickets`)**: Echtzeit-Updates für Ticket-Board und Automatisierung an Abonnenten
- **Frontend ↔ Controller (Namespace `socket/status`)**: Benachrichtigungsstatus pro Benutzer für Workspaces und Umgebungen (ungespeicherte Git-Änderungen, ungelesene Chats) ohne `setClient`
- **Frontend ↔ Controller (Namespace `socket/notifications`)**: In-App-Benachrichtigungen der Konsole (Toasts und Benachrichtigungscenter)
- **Controller ↔ Manager**: Weiterleitung von Events an entfernte Agent-Manager
- **Manager ↔ Agent-Container**: Echtzeit-Chat und Kommunikation mit den Containern

Auf dem Controller teilen sich die Socket.IO-Namespaces **`socket/clients`**, **`socket/tickets`**, **`socket/pages`** (Wissen), **`socket/status`** und **`socket/notifications`** den HTTP-**`PORT`** (Standard 3100) mit REST (`/api/`) und VNC (`/socket/vnc`). Der Engine.IO-Pfad lautet `/socket.io/`.

### Live-Updates (Namespace `socket/live`)

Die Konsole öffnet pro Browser-Tab eine Socket.IO-Verbindung zu **`socket/live`** (`LIVE_WEBSOCKET_NAMESPACE`). Ändert sich ein Eintrag, egal ob durch eine Person, einen Hintergrund-Job oder einen Webhook, bekommt die Konsole einen Hinweis und lädt den Eintrag über die REST-API neu. Inhalte laufen nie über diese Verbindung.

- **Client zu Server**: `watch` mit `{ watches: [{ area, id? }] }` ist die vollständige Liste dessen, was die offene Seite zeigt. Die Antwort nennt die Bereiche, die das Konto beobachten darf.
- **Server zu Client**: `changed` mit `{ changes: [{ area, id?, action }] }`, wobei `action` `created`, `updated` oder `deleted` ist. Ohne `id` haben sich mehrere Einträge des Bereichs geändert.
- **Zugriff**: Ein Konto erfährt nur von Einträgen, die es lesen darf. Zugriffstoken brauchen `websocket:live:read` und den Lese-Scope des Bereichs. Die Sitzung wird alle 30 Sekunden und direkt nach einer Rollenänderung oder Sperre geprüft.
- **Ohne Verbindung** laden offene Seiten alle 60 Sekunden neu.
- **Mehrere API-Prozesse** teilen die Hinweise über den Key-Value-Store.

## Authentifizierung

WebSocket-Verbindungen zum Controller erfordern eine Authentifizierung. Übergeben Sie den `Authorization`-Header im Handshake (wie bei HTTP):

- **API-Schlüssel**: `Bearer <static-api-key>` oder `ApiKey <static-api-key>`
- **mTLS**: `Certificate <certificate-assertion>` oder kein Header, wenn das Client-Zertifikat im TLS-Handshake des nativen Listeners vorgelegt wurde (voller Zugriff wie mit dem API-Schlüssel; siehe [Authentifizierung](./authentication.md#mtls-authentifizierung-client-zertifikat))
- **OIDC**: `Bearer <oidc-access-token>`
- **Benutzer / SAML**: `Bearer <session-jwt>`
- **Benutzer**: `Bearer <jwt-token>`

Nicht authentifizierte Verbindungen werden mit `connect_error` „Unauthorized“ abgewiesen. Die Operation `setClient` prüft die Berechtigung pro Client: Nur Benutzer mit Zugriff auf den angeforderten Client (globaler Admin, Ersteller des Clients oder Eintrag in client_users) können diesen Client-Kontext setzen. Bei unberechtigten Versuchen wird ein `error`-Event mit der Meldung „You do not have access to this client“ ausgelöst.

### Status der Agent-Konsole (Namespace `socket/status`)

Die Agent-Konsole öffnet eine eigene Socket.IO-Verbindung zu **`socket/status`**. Die URL ergibt sich aus `controller.websocketUrl`, indem `/socket/clients` durch `/socket/status` ersetzt wird, oder aus `controller.statusWebsocketUrl`. Die Handshake-Authentifizierung entspricht der der übrigen Controller-Namespaces.

- **Kein `setClient`**: Der Stream ist ausschließlich auf den authentifizierten Benutzer beschränkt.
- **Beim Verbinden**: Der Server sendet **`statusSnapshot`** mit allen zugänglichen Workspaces und Umgebungen (Flags für ungespeicherte Git-Änderungen und Ungelesenes, einschließlich verschachtelter `chats[]` für sichtbare primäre und Benutzer-Sitzungen).
- **Während der Verbindung**: Der Server sendet **`statusPatch`** für Änderungen. Ein Polling im Hintergrund (`STATUS_POLL_INTERVAL_MS`, Standard 30 s) aktualisiert den Git-Status und erkennt ungelesene Nachrichten, wenn kein `socket/clients`-Socket aktiv ist. Erfolgreiche VCS-Änderungen, die über den Controller laufen (Stage, Commit, Fetch, Pull, Push einschließlich Force, Branch-Operationen, Konfliktauflösung, Workspace bereinigen), senden **`statusPatch`** ebenfalls sofort an alle Benutzer mit Zugriff auf diesen Workspace.
- **Fortschritt der Umgebungsbereitstellung**: `statusSnapshot` und `statusPatch` enthalten optional `environmentProgress` (`[{ clientId, operations }]`) mit den laufenden Erstellungs- und Aktualisierungsoperationen für Umgebungen pro Workspace. Ein Patch mit `operations: []` bedeutet, dass der Workspace fertig ist. Solange ein zugänglicher Workspace laufende Operationen hat, läuft alle `STATUS_PROVISIONING_POLL_INTERVAL_MS` (Standard 3 s) ein Polling nur für den Fortschritt. Vollständiges Polling und Fortschritts-Polling überschneiden sich auf demselben Socket nie, sodass ältere Ergebnisse keinen neueren Fortschritt überschreiben.
- **Änderungen im Agent-Workspace**: Der Agent-Manager sendet **`gitStateChanged`** im Namespace **`socket/agents`** nach Dateischreibvorgängen, Benachrichtigungen über Dateiänderungen, Agent-Tool-Ergebnissen, die den Workspace betreffen, sowie lokalen VCS- und Dateiänderungen. Das Gateway **`socket/clients`** des Controllers lauscht auf **`gitStateChanged`** und **`fileUpdateNotification`** und sendet dann **`statusPatch`** im Namespace **`socket/status`** an Benutzer mit Zugriff auf den Workspace (gleiches Sicherheitsmodell wie bei den VCS-Proxy-Hooks).
- **Client → Server**: `markEnvironmentRead` `{ clientId, agentId, chatSessionId? }`, `markChatSessionRead` `{ clientId, agentId, chatSessionId }`, `setActiveEnvironment` `{ clientId, agentId | null, chatSessionId? }`.
- **Ungelesen** wird pro sichtbarer Chat-Sitzung berechnet (neueste Agent-Nachricht in dieser Sitzung; Automatisierungsaktivität wird nur der primären Sitzung zugeordnet). `hasUnreadMessages` einer Umgebung ist die ODER-Verknüpfung dieser Sitzungen. Die Lesepositionen pro Sitzung liegen in `user_chat_session_read_state`; `user_environment_read_state` bleibt für Hilfsfunktionen auf Umgebungsebene bestehen.

Siehe `libs/domains/agenstra/backend/feature-agent-controller/spec/asyncapi.yaml` und `libs/domains/agenstra/frontend/data-access-agent-console/docs/notifications-state.mmd`.

### In-App-Benachrichtigungen (Namespace `socket/notifications`)

Die Agent-Konsole öffnet eine Socket.IO-Verbindung zu **`socket/notifications`** (auf dem Server über `NOTIFICATIONS_WEBSOCKET_NAMESPACE` überschreibbar). Darüber kommt, was auf dem Server passiert ist (ein Deployment ist fertig, ein Plan ist fehlgeschlagen, eine Egress-Anfrage wurde blockiert, ein Provider hat einen Hinweis gemeldet), als Toast und Eintrag im Benachrichtigungscenter an.

- **Authentifizierung**: nur interaktive Konsolensitzungen. Persönliche Zugriffstokens, App-Tokens, der statische API-Schlüssel bzw. das Client-Zertifikat und gesperrte Benutzer werden mit `connect_error` „Unauthorized“ abgewiesen. Sitzungen werden alle 60 s (Tokenablauf, Sperrstatus, aktuelle Rolle) und nach Änderungen von Mitgliedschaft oder Rolle erneut geprüft.
- **Räume** werden ausschließlich auf dem Server betreten: der eigene Raum des Benutzers, ein Raum pro Workspace, in dem der Benutzer Mitglied oder Ersteller ist, und ein Staff-Raum für Admins und Manager (sie dürfen auf jeden Workspace zugreifen und erhalten Workspace-Ereignisse über diesen Raum). Persönliche Ergebnisse (zum Beispiel das Ergebnis eines Chat-Plans oder eines selbst ausgelösten Deployments) gehen nur an diesen Benutzer.
- **Server → Client**: `notification` mit `{ id, type, severity, occurredAt, params, source, defaultMessage? }`. `severity` ist `success`, `info`, `warning` oder `danger`; `params` enthält nur IDs, Namen, Status und Anzahlen (nie Prompts, Chat-Inhalte, Geheimnisse oder rohe Fehlertexte); `source` ist `platform` oder der Provider-Schlüssel eines `provider.notice`; `defaultMessage` (`{ en, de }`) ist der Klartext-Fallback von Provider-Hinweisen. Die Konsole erzeugt die Texte aus `type` und `params`.
- **Server → Client**: `notificationState` mit `{ action, ids? }`, wenn sich die gespeicherten Benachrichtigungen der Person ändern (`read` / `removed` / `resolved` mit IDs, `read_all`, `cleared`), an alle eigenen Sockets der Person, damit andere Tabs und Geräte folgen. Ereignisse werden pro Empfänger 30 Tage gespeichert (höchstens 500 pro Benutzer) und von `GET /api/in-app-notifications` geliefert (siehe [Benachrichtigungen](./notifications.md#verlaufs-api)).
- **Client → Server**: keine (der Namespace nimmt keine eingehenden Events an).

## Verbindungsablauf

### Frontend zum Controller

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller

    F->>AC: WebSocket-Verbindung (mit Authorization-Header)
    AC->>AC: Authentifizierung prüfen (api-key, mtls, oidc, users oder saml)
    AC->>F: Verbunden
    F->>AC: setClient (clientId)
    AC->>AC: Client-Zugriff prüfen
    AC->>AC: Client-Kontext speichern
    AC->>F: setClientSuccess
```

### Controller zum Manager

```mermaid
sequenceDiagram
    participant AC as Agent Controller
    participant AM as Agent Manager

    AC->>AM: WebSocket-Verbindung
    AM->>AC: Verbunden
    AC->>AM: forward (login, credentials)
    AM->>AM: Prüfen und authentifizieren
    AM-->>AC: loginSuccess
    AM-->>AC: chatMessage (Verlauf)
```

## Events

### Frontend → Controller

#### setClient

Setzt den Client-Kontext für nachfolgende Operationen:

```typescript
socket.emit('setClient', {
  clientId: 'client-uuid',
});
```

#### forward

Leitet ein Event an den entfernten Agent-Manager weiter:

```typescript
socket.emit('forward', {
  event: 'chat',
  payload: { message: 'Hello, agent!', chatId: 'chat-session-uuid' }, // chatId optional; primary when omitted
  agentId: 'agent-uuid', // Optional, for auto-login
});
```

Häufig weitergeleitete Agent-Manager-Events für den Chat:

- `login`: Zugangsdaten plus optionale `chatId` (Standard ist die primäre Sitzung des Agenten)
- `chat`: Nachrichten-Payload; die optionale `chatId` begrenzt die Speicherung auf diese für den Benutzer sichtbare Sitzung und sendet dorthin
- `restoreChat`: `{ chatId }`, um den Verlauf einer bestimmten Sitzung erneut zu senden, nachdem der Client seinen lokalen Thread geleert hat

### Controller → Frontend (Namespace `clients`)

#### setClientSuccess

Bestätigung, dass der Client-Kontext gesetzt wurde (oder bereits ausgewählt war):

```typescript
{
  clientId: 'client-uuid',
  message: 'Client context set'
}
```

#### forwardAck

Bestätigung, dass ein `forward`-Befehl zur Weitergabe an den Manager angenommen wurde.

#### Weitergeleitete Manager-Events

Der Controller sendet Manager-Events **unter ihren ursprünglichen Event-Namen** ausschließlich an den auslösenden Browser-Socket weiter (zum Beispiel `chatMessage`, `containerStats`, `terminalOutput`, `environmentProgress`). Die Strukturen entsprechen der AsyncAPI des Agent-Managers.

Beim Start eines Terminals bleibt der erste Shell-Prompt erhalten, ohne dass Sie Enter drücken müssen: Der Manager abonniert die PTY-Ausgabe, bevor die WebSocket-Verbindung steht, und puffert die Startausgabe, bis `terminalCreated` gesendet wird. Die Konsole verarbeitet die Ausgabe ab Sequenz null und initialisiert jedes Terminal nur einmal, sodass Aktualisierungen des Sitzungsstatus die Anzeige nicht zurücksetzen.

`environmentProgress` sendet der Manager an jeden verbundenen Socket (kein Agent-Login nötig). So erhält die Konsole den Bereitstellungsfortschritt live, sobald ein Workspace über `setClient` ausgewählt ist.

Auch `opencodeConfigSynced` wird ohne Agent-Login gesendet, nachdem die wirksame OpenCode-Konfiguration und die Secrets erfolgreich angewendet wurden (`data: { agentId }`). Das Event deckt Konfigurationsänderungen an Umgebung, Workspace und globaler Konfiguration ab, auch Aktualisierungen ohne Neuerstellung des Containers. Die Konsole aktualisiert daraufhin die zwischengespeicherten Kataloge für Modelle und Slash-Befehle dieser Umgebung. Beim erneuten Verbinden oder Auswählen eines Workspace werden außerdem die zuvor angeforderten Kataloge aktualisiert, damit Änderungen aus der Zeit ohne Verbindung nicht verloren gehen. Fehlgeschlagene oder zurückgestellte Konfigurationssynchronisierungen lösen dieses Event nicht aus.

Authentifizierte Umgebungen erhalten sofort einen `containerStats`-Snapshot und danach regelmäßige Aktualisierungen. Jeder Intervallschritt ermittelt die aktuelle Container-ID der Umgebung. Ersetzt eine Bereitstellung von Konfiguration oder Umgebungsvariablen den Container, werden Laufstatus und Statistiken daher weiter gemeldet, ohne dass ein erneuter Login oder ein Neuaufbau der WebSocket-Verbindung nötig ist.

#### Vom Controller ausgehende Ticket-Events (weiterhin auf `clients`)

Um Ticket-Metadaten im Chat zu aktualisieren, ohne `tickets` zu abonnieren, kann der Controller `ticketChatTicketUpsert` und Payloads der Automatisierungs-Zeitleiste wie `ticketAutomationRunChatUpsert` an den Raum `client:{clientId}` senden. Der Plan Mode im Chat nutzt die vom Controller verarbeiteten Events `createChatPlan` / `refineChatPlan` / `executeChatPlan` / `cancelChatPlan` und sendet `chatPlanUpsert` (Befüllung beim Login und live per Raum-Broadcast). Felder finden Sie in der AsyncAPI des Agent-Controllers und unter [Plan Mode im Chat](./chat-plan-mode.md).

### Manager → Controller

#### loginSuccess

Authentifizierung erfolgreich:

```typescript
{
  message: 'Welcome, Agent Name!';
}
```

#### chatMessage

Chat-Nachrichten (Benutzer oder Agent). Gehört die Runde zu einer gespeicherten, für den Benutzer sichtbaren Sitzung, enthält `data` die `chatId`:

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

Der Client fordert den Verlauf einer Sitzung an; der Server bestätigt, nachdem er die Events erneut gesendet hat:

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

## Echtzeit für das Ticket-Board (Namespace `tickets`)

Nutzen Sie eine zweite Socket.IO-Verbindung zum selben Controller-Origin mit dem Namespace **`socket/tickets`** (auf dem Server über `TICKETS_WEBSOCKET_NAMESPACE` änderbar).

### Ablauf

```mermaid
sequenceDiagram
    participant UI as TicketsBoard
    participant AC as AgentController

    UI->>AC: Verbindung zu /tickets (Authorization)
    UI->>AC: setClient (clientId)
    AC->>AC: ensureClientAccess
    AC->>UI: setClientSuccess
    Note over AC: REST-Änderung speichert Ticket
    AC->>UI: ticketUpsert-Payload
```

### Client → Server

- `setClient` mit `{ clientId }` tritt bei erfolgreicher Berechtigungsprüfung dem Socket.IO-Raum `client:{clientId}` bei

### Server → Client

Typische Events sind `ticketUpsert`, `ticketRemoved`, `ticketCommentCreated`, `ticketActivityCreated`, `ticketAutomationUpsert`, `ticketAutomationRunUpsert`, `ticketAutomationRunStepAppended` und `knowledgeRelationChanged` (gleiche Relations-Payload wie im Namespace `pages`). Fehler werden in diesem Namespace über das Event `error` gemeldet.

Den fachlichen Hintergrund finden Sie unter **[Tickets und Workspaces](./tickets-and-workspaces.md)**, die Konfiguration unter **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)**.

## Echtzeit für das Wissens-Board (Namespace `pages`)

Nutzen Sie den Namespace **`socket/pages`** auf demselben Controller-Origin. Nach `setClient` umfassen die Raum-Broadcasts `knowledgeTreeChanged`, `knowledgeRelationChanged` und `knowledgePageActivityCreated`. Fehler werden über `error` gemeldet.

Maßgebliche REST-Quelle: OpenAPI `/knowledge/*` des Agent-Controllers.

## Umgang mit Verbindungsabbrüchen

### Neuverbindung des Frontends

Wenn sich das Frontend erneut mit dem Controller verbindet:

1. Die WebSocket-Verbindung wird automatisch neu aufgebaut (bei Nutzung auch für `tickets`)
2. Das Frontend sendet das Event `setClient`, um den Kontext in jedem Namespace wiederherzustellen
3. Das Frontend sendet ein `forward`-Event mit `login` (optional `chatId`), um den Agent-Login wiederherzustellen (nur `clients`)
4. Der Controller leitet den Login an den Manager weiter
5. Der Manager stellt den Chat-Verlauf der ausgewählten oder primären Sitzung wieder her
6. Das Frontend verwirft alte Events, um Duplikate zu vermeiden; beim Sitzungswechsel wird `restoreChat` mit der Ziel-`chatId` verwendet

### Neuverbindung zwischen Controller und Manager

Wenn sich der Controller erneut mit einem Manager verbindet:

1. Die WebSocket-Verbindung wird automatisch neu aufgebaut
2. Der Controller stellt die Logins aller zuvor angemeldeten Agenten automatisch wieder her
3. Der Manager stellt den Chat-Verlauf für jeden Agenten wieder her
4. Die Events werden an das Frontend weitergeleitet

## Wiederherstellung des Chat-Verlaufs

Der Chat-Verlauf wird pro Sitzung wiederhergestellt:

1. Bei `login` lädt der Manager den aktuellen Verlauf der angeforderten `chatId` (oder der primären Sitzung, wenn keine angegeben ist)
2. Der Verlauf wird als `chatMessage`-Events gesendet (ggf. mit `chatId`)
3. Um ohne erneuten Login die Sitzung zu wechseln, sendet der Client `restoreChat` mit `{ chatId }`; der Manager sendet den Verlauf erneut und anschließend `restoreChatSuccess`
4. Das Frontend leert vor der Wiederherstellung den bisherigen lokalen Thread, um Duplikate zu vermeiden

## Weiterleitung von Events

Der Controller leitet Events in beide Richtungen weiter:

- **Frontend → Manager**: Benutzer-Events (Chat, Dateioperationen usw.)
- **Manager → Frontend**: Antworten und Events des Agenten

### Beispiel: Ablauf einer Chat-Nachricht

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant A as Agent Container

    F->>AC: forward (chat, message, chatId)
    AC->>AM: forward (chat, message, chatId)
    AM->>A: Nachricht senden (stdin)
    A-->>AM: Antwort des Agenten
    AM->>AM: Nachrichten speichern (Sitzung)
    AM-->>AC: chatMessage (user, chatId)
    AM-->>AC: chatMessage (agent, chatId)
    AC-->>F: chatMessage (user, chatId)
    AC-->>F: chatMessage (agent, chatId)
```

## Fehlerbehandlung

### Verbindungsfehler

- Automatische Neuverbindung mit exponentiellem Backoff
- Wiederherstellung des Zustands nach der Neuverbindung
- Fehler-Events werden an das Frontend gesendet

### Authentifizierungsfehler

- `connect_error` „Unauthorized“, wenn die WebSocket-Authentifizierung fehlschlägt
- `error` „You do not have access to this client“, wenn `setClient` nicht erlaubt ist
- Event `loginError`, wenn die Authentifizierung des Agenten fehlschlägt
- Allgemeine Fehlermeldungen, damit keine Informationen preisgegeben werden
- Automatischer erneuter Versuch bei der Neuverbindung

## Weiterführende Dokumentation

- **[Chat-Oberfläche](./chat-interface.md)**: Details zur Chat-Funktion
- **[Tickets und Workspaces](./tickets-and-workspaces.md)**: Ticket-Board und Automatisierung
- **[Agentenverwaltung](./agent-management.md)**: Authentifizierung von Agenten
- **[Anwendung Backend Agent Controller](../applications/backend-agent-controller.md)**: WebSocket-Details des Controllers
- **[Anwendung Backend Agent Manager](../applications/backend-agent-manager.md)**: WebSocket-Details des Managers

---

_Detaillierte Spezifikationen der WebSocket-Events finden Sie in der [API-Referenz](../api-reference/README.md) sowie in der veröffentlichten [AsyncAPI des Agent Controllers](/spec/agent-controller/asyncapi.yaml) und [AsyncAPI des Agent Managers](/spec/agent-manager/asyncapi.yaml)._
