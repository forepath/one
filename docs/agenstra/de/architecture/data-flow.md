<!-- nav: Datenfluss -->

# Datenfluss

Dieses Dokument beschreibt die Kommunikationsmuster und den Datenfluss im gesamten Agenstra-System.

## Ablauf über die HTTP-REST-API

### Ablauf der Client-Verwaltung

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant DB as Datenbank

    F->>AC: POST /api/clients
    AC->>AC: Request validieren
    AC->>DB: Client-Entity speichern
    DB-->>AC: Client gespeichert
    AC->>AC: API-Schlüssel erzeugen (bei Typ API_KEY)
    AC-->>F: Client-Antwort (mit API-Schlüssel)
    F->>F: State aktualisieren (NgRx)
```

### Anlegen eines Agenten über den Proxy

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant DB as Datenbank
    participant D as Docker

    F->>AC: POST /api/clients/:id/agents
    AC->>AC: Client laden
    AC->>AC: Auth-Token abrufen (OIDC Client Credentials / API-Schlüssel)
    AC->>AM: POST /api/agents (per Proxy mit Authentifizierung)
    AM->>AM: Request validieren
    AM->>DB: Agent-Entity speichern
    AM->>AM: Passwort erzeugen
    AM->>D: Container anlegen
    D-->>AM: Container angelegt
    AM->>DB: Agent aktualisieren (containerId)
    AM-->>AC: Agent-Antwort (mit Passwort)
    AC->>DB: Zugangsdaten speichern (verschlüsselt)
    AC-->>F: Agent-Antwort
    F->>F: State aktualisieren (NgRx)
```

### Ablauf einer Dateioperation

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    F->>AC: GET /api/clients/:id/agents/:agentId/files/:path
    AC->>AC: Client und Zugangsdaten laden
    AC->>AM: GET /api/agents/:agentId/files/:path (per Proxy)
    AM->>AM: Agent validieren
    AM->>C: Datei lesen
    C-->>AM: Dateiinhalt
    AM-->>AC: Datei-Antwort
    AC-->>F: Datei-Antwort
    F->>F: State aktualisieren (NgRx)
```

## Ablauf der WebSocket-Events

### Verbindungsaufbau und Authentifizierung

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant DB as Datenbank

    F->>AC: WebSocket-Verbindung aufbauen
    AC->>F: Verbunden
    F->>AC: setClient (clientId)
    AC->>AC: Client-Kontext speichern
    AC->>AM: WebSocket-Verbindung aufbauen
    AM->>AC: Verbunden
    F->>AC: forward (login, agentId)
    AC->>DB: Zugangsdaten laden
    DB-->>AC: Zugangsdaten
    AC->>AM: forward (login, Zugangsdaten)
    AM->>DB: Zugangsdaten validieren
    DB-->>AM: Gültig
    AM->>AM: Chatverlauf laden
    AM-->>AC: loginSuccess
    AM-->>AC: chatMessageBatch (Verlauf)
    AC-->>F: loginSuccess
    AC-->>F: chatMessageBatch (Verlauf)
    F->>F: State aktualisieren (NgRx)
```

### Ablauf einer Chat-Nachricht

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant A as Agent-Container

    F->>AC: forward (chat, Nachricht)
    AC->>AC: Client-Kontext validieren
    AC->>AM: forward (chat, Nachricht)
    AM->>AM: Agentenanmeldung validieren
    AM->>A: Nachricht senden (stdin)
    AM->>AM: Benutzernachricht speichern
    A-->>AM: Antwort des Agenten
    AM->>AM: Antwort des Agenten speichern
    AM-->>AC: chatMessage (Benutzer)
    AM-->>AC: chatMessage (Agent)
    AC-->>F: chatMessage (Benutzer)
    AC-->>F: chatMessage (Agent)
    F->>F: State aktualisieren (NgRx)
```

### Ablauf einer Neuverbindung

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant DB as Datenbank

    Note over F,AM: Verbindung bricht ab
    F->>AC: Neu verbinden
    AC->>F: Verbunden
    F->>AC: setClient (clientId)
    AC->>AC: Client-Kontext wiederherstellen
    AC->>AM: Neu verbinden
    AM->>AC: Verbunden
    AC->>DB: Angemeldete Agenten laden
    DB-->>AC: Agent-IDs
    loop Für jeden angemeldeten Agenten
        AC->>DB: Zugangsdaten laden
        DB-->>AC: Zugangsdaten
        AC->>AM: forward (login, Zugangsdaten)
        AM->>AM: Chatverlauf laden
        AM-->>AC: loginSuccess
        AM-->>AC: chatMessageBatch (Verlauf)
    end
    AC-->>F: Client-Kontext wiederhergestellt
    AC-->>F: Chatverlauf wiederhergestellt
    F->>F: Timeline leeren (Duplikate vermeiden)
    F->>F: State aktualisieren (NgRx)
```

## Ablauf des State Managements (NgRx)

### Ablauf Action → Effect → Service → Reducer

```mermaid
graph TB
    A["Action der Komponente"] --> B[Effect]
    B --> C[HTTP-Service / WebSocket]
    C --> D[Erfolgs-Action]
    C --> E[Fehler-Action]
    D --> F[Reducer]
    E --> F
    F --> G[Store-State]
    G --> H[Selector]
    H --> I[Komponente]
```

### Beispiel: Clients laden

```mermaid
sequenceDiagram
    participant C as Komponente
    participant F as Facade
    participant E as Effect
    participant S as Service
    participant API as API
    participant R as Reducer
    participant Store as Store

    C->>F: loadClients()
    F->>Store: Action loadClients dispatchen
    Store->>E: Effect loadClients$
    E->>S: getClients()
    S->>API: GET /api/clients
    API-->>S: Clients-Antwort
    S-->>E: Erfolgs-Action
    E->>Store: loadClientsSuccess dispatchen
    Store->>R: Reducer
    R->>Store: State aktualisieren
    Store-->>C: Selector (clients$)
    C->>C: Clients rendern
```

## Ablauf von Dateisystemoperationen

### Datei lesen

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    U->>F: Auf Datei klicken
    F->>F: Action readFile dispatchen
    F->>AC: GET /api/clients/:id/agents/:agentId/files/:path
    AC->>AM: GET /api/agents/:agentId/files/:path
    AM->>C: Datei lesen
    C-->>AM: Dateiinhalt
    AM-->>AC: Datei-Antwort
    AC-->>F: Datei-Antwort
    F->>F: State aktualisieren (files)
    F->>F: Im Editor öffnen
    U->>U: Datei ansehen
```

### Datei schreiben

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    U->>F: Datei bearbeiten und speichern
    F->>F: Action writeFile dispatchen
    F->>AC: PUT /api/clients/:id/agents/:agentId/files/:path
    AC->>AM: PUT /api/agents/:agentId/files/:path
    AM->>C: Datei schreiben
    C-->>AM: Erfolg
    AM->>AM: Andere Clients benachrichtigen (Event fileUpdate)
    AM-->>AC: Datei-Antwort
    AC-->>F: Datei-Antwort
    F->>F: State aktualisieren (files)
    F->>F: Erfolg anzeigen
    U->>U: Datei gespeichert
```

## Ablauf von Versionskontroll-Operationen

### Ablauf des Git-Status

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    U->>F: Git-Status ansehen
    F->>F: Action loadGitStatus dispatchen
    F->>AC: GET /api/clients/:id/agents/:agentId/vcs/status
    AC->>AM: GET /api/agents/:agentId/vcs/status
    AM->>C: git status
    C-->>AM: Statusausgabe
    AM->>AM: Status parsen
    AM-->>AC: Status-Antwort
    AC-->>F: Status-Antwort
    F->>F: State aktualisieren (vcs)
    F->>F: Status anzeigen
    U->>U: Status ansehen
```

### Ablauf eines Commits

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    U->>F: Änderungen committen
    F->>F: Action commit dispatchen
    F->>AC: POST /api/clients/:id/agents/:agentId/vcs/commit
    AC->>AM: POST /api/agents/:agentId/vcs/commit
    AM->>C: git commit -m "message"
    C-->>AM: Commit-Ausgabe
    AM->>AM: Commit parsen
    AM-->>AC: Commit-Antwort
    AC-->>F: Commit-Antwort
    F->>F: State aktualisieren (vcs)
    F->>F: Status aktualisieren
    U->>U: Änderungen committet
```

## Ablauf der Server-Bereitstellung

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant P as Cloud-Provider
    participant S as Server
    participant AM as Agent Manager

    U->>F: Server provisionieren
    F->>AC: POST /api/clients/provisioning/provision
    AC->>P: Server anlegen
    P->>S: Server provisionieren
    S->>S: Docker installieren (cloud-init)
    S->>S: PostgreSQL-Container starten
    S->>S: Agent-Manager-Container starten
    S-->>P: Server bereit
    P-->>AC: Serverinformationen
    AC->>AC: Client-Entity anlegen
    AC->>AC: Bereitstellungsreferenz anlegen
    AC-->>F: Client angelegt
    F->>F: State aktualisieren (clients)
    U->>U: Server provisioniert
```

## Weiterführende Dokumentation

- **[Systemübersicht](./system-overview.md)** Architektur im Überblick
- **[Komponenten](./components.md)** Aufschlüsselung der Komponenten
- **[WebSocket-Kommunikation](../features/websocket-communication.md)** Details zur Echtzeitkommunikation
- **[Client-Verwaltung](../features/client-management.md)** Client-Operationen
- **[Agentenverwaltung](../features/agent-management.md)** Agent-Operationen

---

_Details zur Implementierung finden Sie in den in diesem Abschnitt verlinkten Anwendungs- und Funktionsdokumenten._
