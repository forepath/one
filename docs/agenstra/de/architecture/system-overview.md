<!-- nav: Systemübersicht -->

# Systemübersicht

Dieses Dokument gibt einen Überblick über die Systemarchitektur von Agenstra, die Beziehungen zwischen den Komponenten und die Kommunikationsmuster.

## Drei-Schichten-Architektur

Agenstra folgt einer verteilten Drei-Schichten-Architektur:

```mermaid
graph TB
    subgraph "Frontend-Schicht"
        FE[Frontend Agent Console<br/>Angular + NgRx]
    end

    subgraph "Controller-Schicht"
        AC[Agent Controller<br/>NestJS-Backend]
    end

    subgraph "Manager-Schicht"
        AM1[Agent Manager 1<br/>NestJS-Backend]
        AM2[Agent Manager 2<br/>NestJS-Backend]
        AM3[Agent Manager N<br/>NestJS-Backend]
    end

    FE -->|HTTP-REST-API<br/>WebSocket| AC
    AC -->|HTTP-REST-API<br/>WebSocket| AM1
    AC -->|HTTP-REST-API<br/>WebSocket| AM2
    AC -->|HTTP-REST-API<br/>WebSocket| AM3
```

### Zuständigkeiten der Schichten

#### Frontend-Schicht

- **Benutzeroberfläche** Webbasierte IDE mit Monaco Editor
- **State Management** NgRx für den Anwendungszustand
- **Echtzeitkommunikation** WebSocket-Client für Chat und Events
- **Dateiverwaltung** Oberfläche für Dateisystemoperationen
- **Versionsverwaltung** Oberfläche für Git-Operationen

#### Controller-Schicht

- **Client-Verwaltung** CRUD-Operationen für Clients (entfernte Agent-Manager-Instanzen)
- **Event-Weiterleitung** Leitet WebSocket-Events zwischen Frontend und Managern weiter
- **Authentifizierung** Authentifizierung per OIDC, SAML, Users oder API-Schlüssel
- **Verwaltung von Zugangsdaten** Speichert und verwaltet die Zugangsdaten der Agenten
- **Server-Bereitstellung** Automatisierte Bereitstellung von Cloud-Servern

#### Manager-Schicht

- **Agentenverwaltung** CRUD-Operationen für Agenten
- **Container-Verwaltung** Lebenszyklus der Docker-Container
- **WebSocket-Gateway** Echtzeitkommunikation mit Agenten
- **Dateioperationen** Dateisystemoperationen in Containern
- **Versionsverwaltung** Git-Operationen in Containern

## Beziehungen zwischen Komponenten

```mermaid
graph LR
    subgraph "Frontend"
        UI[UI-Komponenten]
        State[NgRx-State]
        WS[WebSocket-Client]
    end

    subgraph "Agent Controller"
        CC[Clients Controller]
        CS[Clients Service]
        CG[Clients Gateway]
        PS[Provisioning Service]
    end

    subgraph "Agent Manager"
        AC[Agents Controller]
        AS[Agents Service]
        AG[Agents Gateway]
        DS[Docker Service]
    end

    UI --> State
    State --> WS
    WS --> CG
    CG --> CS
    CS --> CC
    CC --> AC
    CS --> AS
    AS --> AG
    AG --> DS
```

## Kommunikationsmuster

### Ablauf über die HTTP-REST-API

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant DB as Datenbank

    F->>AC: HTTP-Request (mit Authentifizierung)
    AC->>DB: Abfrage/Aktualisierung
    AC->>AM: HTTP-Request per Proxy
    AM->>DB: Abfrage/Aktualisierung
    AM-->>AC: Antwort
    AC-->>F: Antwort
```

Neben dem Namespace **`clients`**, über den Chat und Tools an den Agent-Manager des jeweiligen Workspaces weitergeleitet werden, stellt der Agent Controller auf demselben Port den Socket.IO-Namespace **`tickets`** für Echtzeit-Updates von Ticket-Board und Automatisierung bereit. Siehe [WebSocket-Kommunikation](../features/websocket-communication.md) und [Tickets und Workspaces](../features/tickets-and-workspaces.md).

### Ablauf der WebSocket-Events

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant A as Agent-Container

    F->>AC: WebSocket-Verbindung aufbauen
    AC->>F: Verbunden
    F->>AC: setClient (clientId)
    AC->>AM: WebSocket-Verbindung aufbauen
    AM->>AC: Verbunden
    F->>AC: forward (Login-Event)
    AC->>AM: forward (Login-Event)
    AM->>A: Authentifizieren
    A-->>AM: Authentifiziert
    AM-->>AC: chatMessage
    AC-->>F: chatMessage
    F->>AC: forward (Chat-Event)
    AC->>AM: forward (Chat-Event)
    AM->>A: Nachricht senden
    A-->>AM: Antwort
    AM-->>AC: chatMessage
    AC-->>F: chatMessage
```

## Datenfluss

### Anlegen eines Clients

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant DB as Datenbank

    U->>F: Client anlegen
    F->>AC: POST /api/clients
    AC->>DB: Client speichern
    AC->>AM: GET /api/config (Verbindung prüfen)
    AM-->>AC: Config-Antwort
    AC-->>F: Client angelegt
    F-->>U: Client-Liste aktualisiert
```

### Anlegen eines Agenten

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant DB as Datenbank
    participant D as Docker

    U->>F: Agent anlegen
    F->>AC: POST /api/clients/:id/agents
    AC->>AM: POST /api/agents (per Proxy)
    AM->>DB: Agent speichern
    AM->>D: Container anlegen
    D-->>AM: Container angelegt
    AM-->>AC: Agent angelegt (mit Passwort)
    AC->>DB: Zugangsdaten speichern
    AC-->>F: Agent angelegt
    F-->>U: Agentenliste aktualisiert
```

## Authentifizierungsablauf

### HTTP-Authentifizierung

```mermaid
sequenceDiagram
    participant C as Client
    participant AC as Agent Controller
    participant K as OIDC-Provider

    C->>AC: HTTP-Request
    AC->>K: Token validieren
    K-->>AC: Gültig/Ungültig
    alt Gültiges Token
        AC-->>C: Antwort
    else Ungültiges Token
        AC-->>C: 401 Unauthorized
    end
```

### WebSocket-Authentifizierung (Agent)

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant DB as Datenbank

    F->>AC: WebSocket-Verbindung aufbauen
    AC->>F: Verbunden
    F->>AC: setClient (clientId)
    F->>AC: forward (login, agentId)
    AC->>DB: Zugangsdaten laden
    DB-->>AC: Zugangsdaten
    AC->>AM: forward (login, Zugangsdaten)
    AM->>DB: Zugangsdaten validieren
    DB-->>AM: Gültig
    AM-->>AC: loginSuccess
    AC-->>F: loginSuccess
```

## State Management

### Frontend-State (NgRx)

```mermaid
graph TB
    subgraph "NgRx-Store"
        Clients[State clients]
        Agents[State agents]
        ContainerSocket[State containerSocket]
        ChatTimeline[State chatTimeline]
        Terminals[State terminals]
        Files[State files]
        VCS[State vcs]
        Auth[State authentication]
    end

    subgraph "Komponenten"
        Chat[Chat-Komponente]
        Editor[Editor-Komponente]
        List[Client-/Agentenliste]
    end

    subgraph "Effects"
        Load[Lade-Effects]
        Socket[Socket-Effects]
        File[Datei-Effects]
    end

    Chat --> Clients
    Chat --> Agents
    Chat --> ContainerSocket
    Chat --> ChatTimeline
    Editor --> Files
    Editor --> Terminals
    Editor --> VCS
    List --> Clients
    List --> Agents
    Load --> Clients
    Load --> Agents
    Socket --> ContainerSocket
    File --> Files
```

## Behandlung von Neuverbindungen

### Neuverbindung im Frontend

```mermaid
sequenceDiagram
    participant F as Frontend
    participant AC as Agent Controller

    F->>AC: WebSocket-Verbindung getrennt
    F->>AC: Neu verbinden
    AC->>F: Verbunden
    F->>AC: setClient (clientId)
    AC->>F: Client-Kontext wiederhergestellt
    F->>AC: forward (login, agentId)
    AC->>F: Chatverlauf wiederhergestellt
```

### Neuverbindung zwischen Controller und Manager

```mermaid
sequenceDiagram
    participant AC as Agent Controller
    participant AM as Agent Manager

    AC->>AM: WebSocket-Verbindung getrennt
    AC->>AM: Neu verbinden
    AM->>AC: Verbunden
    AC->>AM: Automatische Anmeldung (alle angemeldeten Agenten)
    AM-->>AC: Anmeldung erfolgreich
    AM-->>AC: Chatverlauf (pro Agent)
```

## Weiterführende Dokumentation

- **[Komponenten](./components.md)** Detaillierte Aufschlüsselung der Komponenten
- **[Datenfluss](./data-flow.md)** Detaillierte Muster des Datenflusses

---

_Details zur Implementierung finden Sie in der [Anwendungsdokumentation](../applications/backend-agent-controller.md)._
