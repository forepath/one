<!-- nav: Dokumentation -->

# Agenstra Dokumentation

Willkommen in der Dokumentation zu **Agenstra**, einer zentralen Steuerungsebene (Control Plane) für verteilte KI-Agenten-Infrastruktur. Diese Anleitungen behandeln Architektur, Anwendungen, Funktionen, Bereitstellung und Betrieb.

## Was ist Agenstra?

Agenstra ist eine Full-Stack-Plattform für die Agentenverwaltung. Damit können Sie:

- **Mehrere Agent-Manager-Instanzen verwalten** Verbinden und steuern Sie mehrere entfernte Agent-Manager-Dienste über eine einzige Konsole
- **In Echtzeit mit KI interagieren** Kommunizieren Sie bidirektional per WebSocket mit KI-Agenten und erhalten Sie sofort Antworten
- **Den integrierten Code-Editor nutzen** Bearbeiten Sie Dateien direkt in Agent-Containern mit dem Monaco Editor: Code in Echtzeit lesen, schreiben und verwalten
- **Server automatisiert bereitstellen** Stellen Sie Cloud-Server (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) bereit, inklusive automatischer Installation von Docker und Agent-Manager
- **Versionsverwaltung integrieren** Führen Sie alle Git-Operationen (Status, Branches, Commit, Push, Pull, Rebase) direkt in der Weboberfläche aus
- **Container verwalten** Überwachen Sie Agent-Container, interagieren Sie mit ihnen, sehen Sie Logs ein und steuern Sie den Container-Lebenszyklus

## Aufbau der Dokumentation

### [Erste Schritte](./getting-started.md)

Ihr Einstieg in Agenstra:

- Voraussetzungen und Installation
- Grundlegende Einrichtung und Konfiguration
- Den ersten Client und Agenten anlegen
- Kurzer Rundgang durch die Funktionen

### [Architektur](./architecture/README.md)

Die Systemarchitektur verstehen:

- [Systemübersicht](./architecture/system-overview.md) Architektur im Überblick und Beziehungen zwischen den Komponenten
- [Komponenten](./architecture/components.md) Alle Systemkomponenten im Detail
- [Datenfluss](./architecture/data-flow.md) Kommunikationsmuster und Datenfluss

### [Anwendungen](./applications/README.md)

Ausführliche Dokumentation der einzelnen Anwendungen:

- [Backend Agent Controller](./applications/backend-agent-controller.md) Zentrale Steuerungsebene für mehrere Agent-Manager-Instanzen
- [Backend Agent Manager](./applications/backend-agent-manager.md) Agentenverwaltung mit HTTP-REST-API und WebSocket-Gateway
- [Frontend Agent Console](./applications/frontend-agent-console.md) Webbasierte IDE mit Chat-Oberfläche

### [Funktionen](./features/README.md)

Dokumentation der Funktionen:

- [Client-Verwaltung](./features/client-management.md) Clients (entfernte Agent-Manager-Dienste) anlegen und verwalten
- [Agentenverwaltung](./features/agent-management.md) Lebenszyklus und Typen von Agenten sowie Container-Verwaltung
- [Server-Bereitstellung](./features/server-provisioning.md) Automatisierte Bereitstellung von Cloud-Servern (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest)
- [WebSocket-Kommunikation](./features/websocket-communication.md) Bidirektionale Weiterleitung von Events und Chat in Echtzeit
- [Dateiverwaltung](./features/file-management.md) Dateisystemoperationen in Agent-Containern
- [Versionsverwaltung](./features/version-control.md) Git-/VCS-Operationen (Status, Branches, Commit, Push, Pull)
- [Web-IDE](./features/web-ide.md) Integration des Monaco Editors zur Code-Bearbeitung
- [Chat-Oberfläche](./features/chat-interface.md) KI-Chat-Funktionen und Nachrichtenfluss
- [Authentifizierung](./features/authentication.md) Mehrere Authentifizierungsmethoden mit konfigurierbarer Benutzerregistrierung
- [OpenAI-kompatible API](./features/openai-compatible-api.md) Agenten mit OpenAI-SDKs und -Tools aufrufen (Chat Completions, Responses, Conversations)
- [MCP-Server](./features/mcp-server.md) KI-Clients wie Claude oder Cursor mit Agenstra verbinden
- [Agent-Harness-Bibliotheken](./features/agent-harness.md) Agenten mit eigenen Tools, eigenem Kontext und eigenen Chat-Sitzungen in Produkte einbetten (Node, NestJS, Angular)
- [Atlassian-Import](./features/atlassian-import.md) Jira- und Confluence-Importe in Tickets und Wissen des Controllers (Admin)
- [Deployments](./features/deployment.md) Deployment-Workflows für Workspaces über CI/CD-Verbindungen (GitHub Actions, GitLab CI, Jenkins)
- [Dynamische Provider-Plugins](./features/dynamic-provider-plugins.md) Provider-Erweiterungen zur Laufzeit für Controller und Manager (fest eingebaut oder eingehängt)

### [Bereitstellung](./deployment/README.md)

Anleitungen und Konfiguration für die Bereitstellung:

- [Lokale Entwicklung](./deployment/local-development.md) Einrichtung für die lokale Entwicklung
- [Docker-Bereitstellung](./deployment/docker-deployment.md) Anleitung für die Bereitstellung in Containern
- [Systemanforderungen](./deployment/system-requirements.md) CPU, Arbeitsspeicher und Speicherplatz je Rolle
- [Umgebungskonfiguration](./deployment/environment-configuration.md) Vollständige Referenz der Umgebungsvariablen
- [Produktions-Checkliste](./deployment/production-checklist.md) Anleitung für die Bereitstellung in Produktion
- [Betriebshandbuch](./deployment/operator-runbook.md) Checklisten für Installation, laufenden Betrieb und Offenlegung
- [Hintergrund-Jobs](./deployment/background-jobs.md) Rollen der BullMQ-Queues, Valkey und Job-Registry

### [Sicherheit](./security/README.md)

Öffentliche Dokumentation zu Sicherheit und Compliance:

- [Compliance und Standards](./security/compliance-and-standards.md) Dokumentationsthemen zu EU CRA und BSI IT-Grundschutz (informativ)
- [Akzeptierte Risiken](./security/accepted-risks.md) Register AR-001 bis AR-005 mit Gegenmaßnahmen und Prüfterminen
- [Sicherheit der Container-Images](./security/container-images.md) Benutzer ohne Root-Rechte, Bind Mounts, Entrypoints mit Rechteabgabe
- [Betriebliche Härtung](./security/operational-hardening.md) Umgesetzte Maßnahmen (einschließlich Härtung der Container-Images) und Hinweise für Betreiber
- [Schwachstellenmeldung und Artefakte](./security/vulnerability-reporting-and-artifacts.md) Offenlegungsprozess (kein Bug-Bounty-Programm), SBOM-Pfade, Integrität der Desktop-App

Die Datei `SECURITY.md` im Wurzelverzeichnis des Repositorys enthält ebenfalls den Kontakt für Schwachstellenmeldungen und die Übersicht der unterstützten Versionen, damit Hosting-Plattformen, die diese Datei hervorheben, sie anzeigen können. Die Fassung in der Dokumentation finden Sie oben unter [Sicherheit](./security/README.md).

### [API-Referenz](./api-reference/README.md)

API-Spezifikationen:

- [Agent-Controller-API](./api-reference/README.md) Spezifikationen der HTTP-REST-API und des WebSocket-Gateways
- [Agent-Manager-API](./api-reference/README.md) Spezifikationen der HTTP-REST-API und des WebSocket-Gateways

### [KI-Agenten-Kontext](./ai-agents/README.md)

Konfiguration für KI-Programmierassistenten (Cursor, OpenCode, GitHub Copilot) aus einer einzigen, werkzeugunabhängigen Quelle:

- [Übersicht](./ai-agents/README.md) Zentrale Quelle für Rules, Befehle, Skills und Agenten; Umwandlung in werkzeugspezifische Konfigurationen
- [Regeln](./ai-agents/rules.md) Projektweite Anweisungen (Coding-Standards, Architektur, Tests, Sicherheit)
- [Befehle](./ai-agents/commands.md) Wiederverwendbare Slash-Befehle und Prompts
- [Skills](./ai-agents/skills.md) Domänenspezifisches Wissen und Muster
- [Agenten](./ai-agents/agents.md) Konfiguration von primären Agenten und Subagenten
- [MCP-Definitionen](./ai-agents/mcp-definitions.md) Serverdefinitionen für das Model Context Protocol
- [agentctx](./ai-agents/agentctx.md) CLI zum Validieren und Umwandeln von `.agenstra/` ohne Nx
- [Knowledge Graph](./ai-agents/knowledge-graph.md) Strukturelle Karte des Monorepos und MCP-Tools

### [Fehlerbehebung](./troubleshooting/README.md)

Anleitungen zur Problemlösung:

- [Häufige Probleme](./troubleshooting/common-issues.md) Häufige Probleme und ihre Lösungen
- [Debugging-Leitfaden](./troubleshooting/debugging-guide.md) Strategien und Werkzeuge für das Debugging

## Schnellstart

Neu bei Agenstra? Folgen Sie diesem Lernpfad:

1. **[Erste Schritte](./getting-started.md)** Richten Sie Ihre Umgebung ein und legen Sie Ihren ersten Agenten an
2. **[Systemübersicht](./architecture/system-overview.md)** Verstehen Sie die Architektur
3. **[Client-Verwaltung](./features/client-management.md)** Erfahren Sie, wie Sie entfernte Agent-Manager-Instanzen verwalten
4. **[Agentenverwaltung](./features/agent-management.md)** Legen Sie Agenten an und interagieren Sie mit ihnen
5. **[WebSocket-Kommunikation](./features/websocket-communication.md)** Verstehen Sie die Kommunikation in Echtzeit

## Systemarchitektur

Agenstra folgt einer dreistufigen Architektur:

```mermaid
graph TB
    FE["Frontend-Konsole<br/>(webbasierte IDE)<br/>Angular, Monaco Editor, Chat, Dateiverwaltung"]
    AC["Agent Controller<br/>(Backend)<br/>Client-Verwaltung, Event-Weiterleitung"]
    AM["Agent Manager<br/>(Backend)<br/>Container-Verwaltung, Docker-Integration"]
    FE -->|"HTTP-REST-API<br/>WebSocket (Socket.IO)"| AC
    AC -->|"HTTP-REST-API<br/>WebSocket (Socket.IO)"| AM
```

Ausführliche Informationen zur Architektur finden Sie in der [Architekturdokumentation](./architecture/README.md).

## Wichtige Funktionen

### Verteilte Agentenverwaltung

Verbinden und verwalten Sie mehrere entfernte Agent-Manager-Dienste über eine einzige Konsole. Jeder Client steht für eine entfernte Agent-Manager-Instanz, die Sie automatisch bereitstellen oder manuell verbinden können.

### KI-Chat in Echtzeit

Kommunizieren Sie bidirektional per WebSocket mit KI-Agenten. Senden Sie Nachrichten, erhalten Sie sofort Antworten und behalten Sie den Chatverlauf auch nach einem erneuten Verbindungsaufbau.

### Integrierter Code-Editor

Dank der Integration des Monaco Editors bearbeiten Sie Dateien direkt in Agent-Containern. Lesen, schreiben und verwalten Sie Code in Echtzeit, mit Syntaxhervorhebung und Code-Vervollständigung.

### Automatisierte Server-Bereitstellung

Stellen Sie Cloud-Server (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) bereit; Docker und Agent-Manager werden dabei automatisch installiert. Authentifizierung, Git-Repositorys und Agenteneinstellungen konfigurieren Sie direkt bei der Bereitstellung.

### Integration der Versionsverwaltung

Alle Git-Operationen direkt in der Weboberfläche:

- Git-Status und Branches anzeigen
- Änderungen stagen, committen und pushen
- Pull- und Rebase-Operationen
- Merge-Konflikte lösen

### Container-Verwaltung

Überwachen Sie Agent-Container, sehen Sie Logs ein und steuern Sie den Container-Lebenszyklus. Container-Statistiken und Zustandsüberwachung stehen in Echtzeit zur Verfügung.

### Atlassian-Import

Administratoren konfigurieren Verbindungen zu Atlassian-Sites und Importregeln. So werden Jira-Issues und Confluence-Seiten als **Tickets** und **Wissen** des Workspaces im Agent Controller synchronisiert, optional nach Zeitplan oder per manuellem Lauf. Siehe [Atlassian-Import](./features/atlassian-import.md).

### Workspace-Deployments

Administratoren verbinden GitHub Actions, GitLab CI oder Jenkins einmalig. Workspace-Admins definieren auf diesen Verbindungen Deployment-Workflows für den gesamten Workspace oder für ausgewählte Umgebungen. Läufe starten Sie aus der Konsole oder, sofern erlaubt, durch die Umgebungen selbst; Verlauf, Live-Status und Logs bleiben in Agenstra. Siehe [Deployments](./features/deployment.md).

## Weiterführende Dokumentation

- **[Anwendung Backend Agent Controller](./applications/backend-agent-controller.md)** Bereitstellung und Konfiguration der Anwendung
- **[Anwendung Backend Agent Manager](./applications/backend-agent-manager.md)** Bereitstellung und Konfiguration der Anwendung

## Externe Ressourcen

- [Nx-Dokumentation](https://nx.dev) Monorepo-Werkzeuge und Best Practices
- [NestJS-Dokumentation](https://nestjs.com) Dokumentation des Backend-Frameworks
- [Angular-Dokumentation](https://angular.io) Dokumentation des Frontend-Frameworks
- [Socket.IO-Dokumentation](https://socket.io) Dokumentation der WebSocket-Bibliothek
- [Monaco Editor](https://microsoft.github.io/monaco-editor/) Dokumentation des Code-Editors

---

_Diese Dokumentation enthält Informationen für Betrieb und Anwendung von Agenstra. Technische Details zur Implementierung finden Sie in den README-Dateien der Bibliotheken und Anwendungen._
