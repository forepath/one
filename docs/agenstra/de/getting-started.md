<!-- nav: Erste Schritte -->

# Erste Schritte mit Agenstra

Diese Anleitung hilft Ihnen, Agenstra einzurichten und Ihren ersten Client und Agenten anzulegen.

## Voraussetzungen

Bevor Sie beginnen, stellen Sie sicher, dass Folgendes vorhanden ist:

- **Node.js** 26.13.1 oder höher
- **PostgreSQL**-Datenbank (für die Backend-Anwendungen)
- **Docker** und **Docker Compose** (für die Bereitstellung in Containern)
- **OIDC- oder SAML-Identity-Provider** (optional; alternativ können Sie die Authentifizierung per API-Schlüssel oder Benutzerkonten nutzen; die [Plattform-Authentifizierung](../../../apps/shared/platform-authentication/README.md) betreibt Keycloak lokal)
- **Git**-Repository (optional, für den Workspace des Agenten)

Richtwerte für CPU, Arbeitsspeicher und Festplatte je Rolle (Controller-Stack, Manager-Host, Agent-Container) finden Sie unter **[Systemanforderungen](./deployment/system-requirements.md)**. Checklisten zu Kapazität und Prüfung der Installation finden Sie im **[Betriebshandbuch](./deployment/operator-runbook.md)**.

## Installation

### Option 1: Docker Compose (empfohlen)

Am einfachsten starten Sie mit Docker Compose:

```bash
# Clone the repository (if not already done)
git clone https://github.com/forepath/one.git
cd one

# Start all services
cd apps/agenstra/backend-agent-controller
docker compose up -d

# In another terminal, start agent-manager
cd apps/agenstra/backend-agent-manager
docker compose up -d

# In another terminal, start frontend
cd apps/agenstra/frontend-agent-console
docker compose up -d
```

### Option 2: Lokale Entwicklung

Für die lokale Entwicklung:

```bash
# Install dependencies
npm install

# Start agent-controller
nx serve agenstra-backend-agent-controller

# In another terminal, start agent-manager
nx serve agenstra-backend-agent-manager

# In another terminal, start frontend
nx serve agenstra-frontend-agent-console
```

## Konfiguration

### Backend Agent Controller

Konfigurieren Sie den Agent-Controller über Umgebungsvariablen:

```bash
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_DATABASE=agent_controller

# Authentication (choose one)
AUTHENTICATION_METHOD=users

# Option 1: API Key authentication
STATIC_API_KEY=your-secure-api-key-here

# Option 2: OIDC authentication (AUTHENTICATION_METHOD=oidc)
OIDC_ISSUER=http://localhost:8380/realms/platform
OIDC_CLIENT_ID=agent-controller
OIDC_CLIENT_SECRET=your-client-secret

# Optional: OIDC_TOKEN_VALIDATION=ONLINE (default) or OFFLINE, OIDC_AUDIENCE, OIDC_AUTHORIZED_PARTIES

# Option 2b: SAML authentication (AUTHENTICATION_METHOD=saml) - SAML_* variables, see Authentication docs

# Option 3: Users authentication
JWT_SECRET=your-jwt-secret-key
DISABLE_SIGNUP=false  # Set to true to disable self-registration

# Ports
PORT=3100
WEBSOCKET_NAMESPACE=socket/clients
TICKETS_WEBSOCKET_NAMESPACE=socket/tickets
KNOWLEDGE_WEBSOCKET_NAMESPACE=socket/pages
STATUS_WEBSOCKET_NAMESPACE=socket/status

# CORS (for production)
CORS_ORIGIN=https://your-frontend-domain.com

# Rate Limiting (optional)
RATE_LIMIT_ENABLED=true
RATE_LIMIT_TTL=60
RATE_LIMIT_LIMIT=100
```

### Backend Agent Manager

Konfigurieren Sie den Agent-Manager:

```bash
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_DATABASE=agent_manager

# Authentication
STATIC_API_KEY=your-secure-api-key-here

# OR OIDC (AUTHENTICATION_METHOD=oidc, OIDC_ISSUER / OIDC_CLIENT_ID / OIDC_CLIENT_SECRET); the manager supports api-key and oidc only

# Ports
PORT=3000
WEBSOCKET_NAMESPACE=socket/agents

# Git Repository (for agent workspace)
GIT_REPOSITORY_URL=https://github.com/user/repo.git
GIT_USERNAME=your-username
GIT_TOKEN=your-git-token

# OpenCode Agent
OPENCODE_AGENT_DOCKER_IMAGE=ghcr.io/forepath/agenstra-manager-worker:latest

# CORS
CORS_ORIGIN=http://localhost:4100
```

### Frontend Agent Console

Konfigurieren Sie das Frontend:

```bash
# API Endpoint
API_URL=http://localhost:3100

# WebSocket Endpoint
WEBSOCKET_URL=http://localhost:3100/socket/clients
```

## Ihren ersten Client anlegen

Ein Client steht für eine Verbindung zu einem entfernten Agent-Manager-Dienst. Sie haben zwei Möglichkeiten:

1. **Mit einem vorhandenen Agent-Manager verbinden**: wenn bereits ein Agent-Manager läuft
2. **Einen neuen Server bereitstellen**: automatisch einen Cloud-Server mit Agent-Manager bereitstellen

### Mit einem vorhandenen Agent-Manager verbinden

1. Öffnen Sie die Frontend-Konsole unter `http://localhost:4100`
2. Melden Sie sich an (Benutzerkonto, OIDC oder SAML) oder nutzen Sie die Authentifizierung per API-Schlüssel
3. Wechseln Sie in den Bereich „Workspaces“
4. Klicken Sie auf „Workspace anlegen“ (die Schaltfläche **+** über der Workspace-Liste) und lassen Sie „Vorhandener Workspace“ ausgewählt
5. Geben Sie die Details des Workspace ein:
   - **Name**: ein aussagekräftiger Name für diesen Client
   - **Endpunkt**: der HTTP-API-Endpunkt Ihres Agent-Managers (z. B. `http://localhost:3000`)
   - **Authentifizierungstyp**: Wählen Sie `api_key` oder `oidc`
   - **API key** (bei Authentifizierung per API-Schlüssel): der API-Schlüssel für die Authentifizierung
   - **OIDC-Client-Zugangsdaten** (bei OIDC): Client-ID, Secret, optionaler Issuer (Standard ist `OIDC_ISSUER` des Controllers) und Scope
6. Klicken Sie auf „Erstellen“

### Einen neuen Server bereitstellen

1. Wechseln Sie in den Bereich „Workspaces“
2. Klicken Sie auf „Workspace anlegen“ und wählen Sie „Server bereitstellen“
3. Wählen Sie einen **Anbieter** (aufgeführt sind nur Anbieter mit hinterlegten Zugangsdaten)
4. Konfigurieren Sie die Servereinstellungen:
   - **Servertyp**: Wählen Sie eine Servergröße
   - **Location**: Wählen Sie einen Rechenzentrumsstandort
   - **Name**: Servername (Pflichtfeld)
   - **Authentifizierungstyp**: Konfigurieren Sie die Authentifizierung für den Agent-Manager
   - **Git-Repository-URL**: optionale Git-Repository-URL für den Workspace des Agenten
5. Klicken Sie auf „Bereitstellen“

Das System führt dann folgende Schritte aus:

- Es erstellt eine Cloud-Serverinstanz
- Es installiert Docker automatisch
- Es stellt PostgreSQL- und Agent-Manager-Container bereit
- Es legt eine Client-Entität in der Datenbank an
- Es gibt die Serverinformationen und die Client-Details zurück

## Ihren ersten Agenten anlegen

Sobald ein Client vorhanden ist, können Sie Agenten anlegen:

1. Wählen Sie einen Workspace in der Workspace-Liste aus
2. Klicken Sie auf „Umgebung anlegen“ (die Schaltfläche **+** über der Umgebungsliste)
3. Geben Sie die Details der Umgebung ein:
   - **Name**: ein aussagekräftiger Name für den Agenten
   - **Beschreibung**: optionale Beschreibung
4. Klicken Sie auf „Erstellen“

Das System führt dann folgende Schritte aus:

- Es legt den Agenten im entfernten Agent-Manager an
- Es erzeugt ein sicheres Passwort
- Es speichert die Zugangsdaten für die automatische Anmeldung
- Es gibt die Details des Agenten einschließlich des Passworts zurück

**Wichtig**: Speichern Sie das Passwort! Sie benötigen es, um sich per WebSocket beim Agenten zu authentifizieren.

## Mit einem Agenten verbinden

So arbeiten Sie mit einem Agenten:

1. Wählen Sie einen Workspace in der Workspace-Liste aus
2. Wählen Sie eine Umgebung in der Umgebungsliste aus
3. Das System erledigt automatisch Folgendes:
   - Es verbindet sich mit dem WebSocket des Agent-Controllers
   - Es setzt den Client-Kontext
   - Es meldet sich mit den gespeicherten Zugangsdaten beim Agenten an
   - Es stellt den Chat-Verlauf wieder her (falls vorhanden)

Jetzt können Sie:

- **Mit dem Agenten chatten**: Nachrichten senden und Antworten erhalten
- **Dateien bearbeiten**: Dateien im Agent-Container mit dem integrierten Monaco Editor bearbeiten
- **Git verwalten**: Status und Branches anzeigen, committen, pushen und pullen
- **Logs anzeigen**: Container-Logs in Echtzeit verfolgen

## Kurzer Rundgang durch die Funktionen

### Chat-Oberfläche

- Nachrichten an den Agenten senden
- Chat-Verlauf anzeigen
- Antworten des Agenten in Echtzeit sehen
- Der Chat-Verlauf wird bei einer Neuverbindung automatisch wiederhergestellt

### Datei-Editor

- Das Dateisystem im Agent-Container durchsuchen
- Dateien mit dem Monaco Editor lesen und bearbeiten
- Dateien und Verzeichnisse anlegen, löschen und verschieben
- Syntaxhervorhebung und Codevervollständigung

### Versionsverwaltung

- Git-Status und aktuellen Branch anzeigen
- Alle Branches auflisten (lokal und remote)
- Dateien stagen und aus dem Staging entfernen
- Änderungen mit Commit-Nachricht committen
- Zum Remote pushen und vom Remote pullen
- Rebasen und Branches wechseln
- Merge-Konflikte auflösen

### Container-Verwaltung

- Container-Statistiken anzeigen (CPU, Arbeitsspeicher, Netzwerk)
- Container-Logs überwachen
- Integritätsstatus des Containers sehen

### Tickets und Nutzungsstatistiken

- Öffnen Sie nach der Auswahl eines Workspace **Tickets** in der Navigation (`/tickets`), um Tickets, Automatisierung und die Migration zwischen Clients zu verwalten ([Tickets und Workspaces](./features/tickets-and-workspaces.md))
- Nutzen Sie die **Nutzungsstatistiken** auf Workspace-Ebene in der Konsole (sofern verfügbar), um Chat-Volumen und Filterkennzahlen auszuwerten ([Nutzungsstatistiken](./features/usage-statistics.md)); sie unterscheiden sich von den Live-Statistiken der **Container** in der Chat-Ansicht
- **Globale Administratoren** können **Agent-Konfiguration** (`/agent-config`) für globale Nachrichtenfilter und die Richtlinie für Webzugriffe öffnen sowie **Verbindungen** (`/connections`) für CI/CD-Deployment-Verbindungen und Atlassian-Verbindungen mit Jira-/Confluence-Importkonfigurationen (`/connections/atlassian`, [Atlassian-Verbindungen](./features/atlassian-import.md))

## Nächste Schritte

Nachdem Agenstra eingerichtet ist:

1. **[Architekturübersicht](./architecture/system-overview.md)**: Verstehen Sie, wie das System funktioniert
2. **[Client-Verwaltung](./features/client-management.md)**: Erfahren Sie, wie Sie Clients verwalten
3. **[Agentenverwaltung](./features/agent-management.md)**: Vertiefen Sie den Lebenszyklus von Agenten
4. **[WebSocket-Kommunikation](./features/websocket-communication.md)**: Verstehen Sie die Echtzeitkommunikation
5. **[Tickets und Workspaces](./features/tickets-and-workspaces.md)**: Ticket-Board und Automatisierung
6. **[Bereitstellungsleitfaden](./deployment/production-checklist.md)**: Bereiten Sie den Produktivbetrieb vor

## Fehlerbehebung

Wenn Probleme auftreten:

1. Lesen Sie den Leitfaden [Häufige Probleme](./troubleshooting/common-issues.md)
2. Sehen Sie sich den [Debugging-Leitfaden](./troubleshooting/debugging-guide.md) an
3. Prüfen Sie, ob Ihre Umgebungskonfiguration der Referenz [Umgebungskonfiguration](./deployment/environment-configuration.md) entspricht

## Weitere Ressourcen

- **[API-Referenz](./api-reference/README.md)**: vollständige OpenAPI- und AsyncAPI-Spezifikationen

---

_Detaillierte Informationen zu einzelnen Funktionen finden Sie in der [Dokumentation der Funktionen](./features/README.md)._
