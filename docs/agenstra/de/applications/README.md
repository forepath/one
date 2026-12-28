<!-- nav: Anwendungen -->

# Dokumentation der Anwendungen

Dieser Abschnitt dokumentiert jede Anwendung des Agenstra-Systems im Detail.

## Übersicht

Agenstra besteht aus drei Hauptanwendungen:

1. **Backend Agent Controller** Zentrale Steuerungsebene für mehrere Agent-Manager-Instanzen
2. **Backend Agent Manager** Agentenverwaltung mit HTTP-REST-API und WebSocket-Gateway
3. **Frontend Agent Console** Webbasierte IDE mit Chat-Oberfläche für die Arbeit mit Agenten

## Anwendungen

### [Backend Agent Controller](./backend-agent-controller.md)

Zentrale Steuerungsebene, mit der Sie mehrere verteilte Agent-Manager-Instanzen über eine einzige Konsole verwalten.

**Wichtige Funktionen**:

- Client-Verwaltung (CRUD-Operationen)
- Weitergeleitete Agentenoperationen
- Weiterleitung von WebSocket-Events
- Server-Bereitstellung (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest)
- Verwaltung des Atlassian-Imports (Jira/Confluence; Admin-API)
- Authentifizierung (OIDC, SAML, Benutzer oder API-Schlüssel)

**Ports**:

- HTTP-API: `3100` (Standard)
- Socket.IO / VNC: wie HTTP `3100` (`/socket/clients`, `/socket/vnc`, …)

### [Backend Agent Manager](./backend-agent-manager.md)

Agentenverwaltung, die den Lebenszyklus der Agenten, die Container-Verwaltung und die Echtzeitkommunikation übernimmt.

**Wichtige Funktionen**:

- Agentenverwaltung (CRUD-Operationen)
- Container-Verwaltung (Docker)
- WebSocket-Gateway für die Kommunikation mit Agenten
- Dateisystemoperationen
- Operationen der Versionsverwaltung (Git)
- Plugin-basiertes System für Agent-Provider

**Ports**:

- HTTP-API: `3000` (Standard)
- Socket.IO / VNC: wie HTTP `3000` (`/socket/agents`, `/socket/vnc`)

### [Frontend Agent Console](./frontend-agent-console.md)

Webbasierte IDE mit Chat-Oberfläche, entwickelt mit Angular und NgRx.

**Wichtige Funktionen**:

- Chat-Oberfläche für KI-Agenten
- Monaco Editor zur Code-Bearbeitung
- Dateisystem-Browser
- Oberfläche für Git-Operationen
- Container-Statistiken
- Aktualisierungen in Echtzeit per WebSocket

**Ports**:

- Entwicklung: `4100` (Standard)
- Produktion: konfigurierbar

### [Agenstra Desktop](./native-agent-console.md)

Electron-Hülle um die Agent Console (`native-agent-console`), veröffentlicht für Windows und Linux (macOS, sobald die Apple-Signatur-Secrets konfiguriert sind).

**Wichtige Funktionen**:

- Signierte Builds (Developer ID plus Notarisierung, Authenticode, GPG-signierte deb- bzw. rpm-Repositorys), sobald die Secrets für die Release-Signatur konfiguriert sind
- Updates in der App über die Kanäle stable / beta, geprüft gegen das signierte Release-Manifest, ohne jemals auf eine ältere Version zurückzugehen

## Beziehungen zwischen den Anwendungen

```mermaid
graph TB
    FE[Frontend Agent Console]
    AC[Backend Agent Controller]
    AM1[Backend Agent Manager 1]
    AM2[Backend Agent Manager 2]
    AM3[Backend Agent Manager N]

    FE -->|HTTP/WebSocket| AC
    AC -->|HTTP/WebSocket| AM1
    AC -->|HTTP/WebSocket| AM2
    AC -->|HTTP/WebSocket| AM3
```

## Kommunikationsmuster

- **Frontend ↔ Controller**: HTTP-REST-API und WebSocket für Echtzeit-Events
- **Controller ↔ Manager**: HTTP-REST-API (weitergeleitet) und WebSocket (Weiterleitung von Events)
- **Manager ↔ Agent-Container**: Docker-API und stdin/stdout der Container

## Weiterführende Dokumentation

- **[Architekturübersicht](../architecture/system-overview.md)** Systemarchitektur
- **[Erste Schritte](../getting-started.md)** Einrichtung und Konfiguration
- **[Bereitstellungsleitfaden](../deployment/README.md)** Dokumentation zur Bereitstellung
- **[Dokumentation der Funktionen](../features/README.md)** Details zu den Funktionen

---

_Ausführliche anwendungsspezifische Informationen finden Sie auf den Dokumentationsseiten der einzelnen Anwendungen._
