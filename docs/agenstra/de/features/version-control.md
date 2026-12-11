<!-- nav: Versionsverwaltung -->

# Versionsverwaltung

Vollständige Git-Operationen direkt aus der Weboberfläche: Status anzeigen, Branches verwalten, Commits erstellen, pushen, pullen und Konflikte lösen.

## Übersicht

Mit der Versionsverwaltung führen Sie Git-Operationen direkt in Agent-Containern aus. Alle Operationen laufen im Workspace des Containers, der ein geklontes Git-Repository enthält.

## Git-Operationen

### Status anzeigen

Zeigen Sie den aktuellen Git-Status an:

- Aktueller Branch
- Geänderte Dateien
- Gestagte Dateien
- Nicht versionierte Dateien
- Nicht gepushte Commits

### Branches verwalten

- Alle Branches auflisten (lokal und remote)
- Neue Branches erstellen
- Zwischen Branches wechseln
- Branches löschen
- Branch-Informationen anzeigen

### Dateien stagen und aus dem Staging entfernen

- Einzelne Dateien stagen
- Alle Dateien stagen
- Dateien aus dem Staging entfernen
- Gestagte Änderungen anzeigen

### Änderungen committen

- Gestagte Änderungen committen
- Commit-Nachrichten verfassen
- Commit-Verlauf anzeigen
- Commit-Details ansehen

### Push und Pull

- Änderungen zum Remote pushen
- Änderungen vom Remote pullen
- Änderungen vom Remote abrufen (Fetch)
- Force-Push (mit Lease)

### Erweiterte Operationen

- Aktuellen Branch auf einen anderen Branch rebasen
- Datei-Diffs anzeigen
- Merge-Konflikte lösen
- Branches wechseln

### Hilfsfunktionen für Workspace und Automatisierung

Die HTTP-API stellt außerdem Endpoints für den Betrieb bereit (im Manager, über den Controller weitergeleitet):

- **`POST .../vcs/workspace/prepare-clean`** Bereitet einen sauberen Git-Workspace für automatisierte oder manuelle Abläufe vor (Semantik siehe OpenAPI).
- **`POST .../automation/verify-commands`** Validiert die Befehlskonfiguration, die die Ticket-Automatisierung und verwandte Abläufe verwenden.

Diese ergänzen die oben beschriebenen alltäglichen Commit- und Push-Operationen.

## Ablauf einer Git-Operation

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant F as Frontend
    participant AC as Agent Controller
    participant AM as Agent Manager
    participant C as Container

    U->>F: Git-Status anzeigen
    F->>AC: GET /api/clients/:id/agents/:agentId/vcs/status
    AC->>AM: GET /api/agents/:agentId/vcs/status
    AM->>C: git status
    C-->>AM: Statusausgabe
    AM->>AM: Status parsen
    AM-->>AC: Status-Response
    AC-->>F: Status-Response
    F->>F: Status anzeigen

    U->>F: Änderungen committen
    F->>AC: POST /api/clients/:id/agents/:agentId/vcs/commit
    AC->>AM: POST /api/agents/:agentId/vcs/commit
    AM->>C: git commit -m "message"
    C-->>AM: Commit-Ausgabe
    AM->>AM: Commit parsen
    AM-->>AC: Commit-Response
    AC-->>F: Commit-Response
    F->>F: Status aktualisieren
```

## API-Endpoints

### Operationen der Versionsverwaltung

- `GET /api/clients/:id/agents/:agentId/vcs/status` - Git-Status abrufen
- `GET /api/clients/:id/agents/:agentId/vcs/branches` - Alle Branches auflisten
- `GET /api/clients/:id/agents/:agentId/vcs/diff?path={filePath}` - Datei-Diff abrufen
- `POST /api/clients/:id/agents/:agentId/vcs/stage` - Dateien stagen
- `POST /api/clients/:id/agents/:agentId/vcs/unstage` - Dateien aus dem Staging entfernen
- `POST /api/clients/:id/agents/:agentId/vcs/commit` - Gestagte Änderungen committen
- `POST /api/clients/:id/agents/:agentId/vcs/push` - Änderungen zum Remote pushen
- `POST /api/clients/:id/agents/:agentId/vcs/pull` - Änderungen vom Remote pullen
- `POST /api/clients/:id/agents/:agentId/vcs/fetch` - Änderungen vom Remote abrufen
- `POST /api/clients/:id/agents/:agentId/vcs/rebase` - Aktuellen Branch rebasen
- `POST /api/clients/:id/agents/:agentId/vcs/branches/:branch/switch` - Zu einem Branch wechseln
- `POST /api/clients/:id/agents/:agentId/vcs/branches` - Neuen Branch erstellen
- `DELETE /api/clients/:id/agents/:agentId/vcs/branches/:branch` - Branch löschen
- `POST /api/clients/:id/agents/:agentId/vcs/conflicts/resolve` - Merge-Konflikte lösen
- `POST /api/clients/:id/agents/:agentId/vcs/workspace/prepare-clean` - Sauberen Workspace vorbereiten (über Proxy)
- `POST /api/clients/:id/agents/:agentId/automation/verify-commands` - Automatisierungsbefehle prüfen (über Proxy)

Eine ausführliche API-Dokumentation finden Sie in den unten verlinkten Anwendungs- und API-Referenzdokumenten.

## Weiterführende Dokumentation

- **[Dateiverwaltung](./file-management.md)** Dateioperationen
- **[Agentenverwaltung](./agent-management.md)** Agent-Container

---

_Details zu den VCS-Operationen finden Sie in den unten verlinkten Anwendungsdokumenten._
