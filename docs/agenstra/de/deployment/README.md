<!-- nav: Bereitstellung -->

# Dokumentation zur Bereitstellung

Dieser Abschnitt enthält Anleitungen und Konfigurationsinformationen für die Bereitstellung von Agenstra.

## Übersicht

Sie können Agenstra auf mehrere Arten bereitstellen:

- **Lokale Entwicklung** Für Entwicklung und Tests
- **Docker-Bereitstellung** Containerisierte Bereitstellung mit Docker Compose
- **Produktivbereitstellung** Produktionsreife Bereitstellung unter Berücksichtigung von Sicherheit und Performance

## Anleitungen zur Bereitstellung

### [Lokale Entwicklung](./local-development.md)

Agenstra für die lokale Entwicklung einrichten:

- Voraussetzungen und Installation
- Einrichtung der lokalen Datenbank
- Anwendungen lokal ausführen
- Entwicklungsablauf
- Lokal testen

### [Docker-Bereitstellung](./docker-deployment.md)

Containerisierte Bereitstellung mit Docker:

- Einrichtung von Docker Compose
- Container-Konfiguration und Härtung der Images (Nicht-Root-Benutzer, Runtime-Secrets, GID des Docker-Sockets)
- Verwaltung von Volumes
- Netzwerkkonfiguration
- Orchestrierung mehrerer Container

### [Systemanforderungen](./system-requirements.md)

Empfehlungen zu CPU, Arbeitsspeicher und Festplatte je Rolle in der Bereitstellung:

- Dimensionierung von Controller-API, Worker und Scheduler
- Manager-Host und Workload-Container pro Agent (Worker)
- Basiswerte für PostgreSQL (pgvector) und Valkey
- Frontend-Hosts und gemischte Hosts für die lokale Entwicklung

### [Umgebungskonfiguration](./environment-configuration.md)

Vollständige Referenz der Umgebungsvariablen:

- Anwendungsspezifische Variablen
- Datenbankkonfiguration
- Authentifizierungskonfiguration
- CORS und Rate Limiting
- Server-Bereitstellung
- [Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md): optionale Laufzeiterweiterungen für die Agenstra-Backends

### [Produktions-Checkliste](./production-checklist.md)

Anleitung zur Produktivbereitstellung:

- Checkliste vor der Bereitstellung
- Sicherheitsaspekte
- Performance-Optimierung
- Einrichtung des Monitorings
- Backup-Strategien

### [Betriebshandbuch](./operator-runbook.md)

Checklisten für Installation und laufenden Betrieb:

- Kapazität gegen die Systemanforderungen prüfen
- Installation prüfen und Smoke-Checks
- Laufender Betrieb (Queues, Backups, Logging)
- Pflichten zu Offenlegung, SBOM und unterstützten Versionen

### [Hintergrund-Jobs](./background-jobs.md)

Hintergrundverarbeitung mit BullMQ für den Agent Controller:

- Queue-Rollen (API, Scheduler, Worker)
- Job-Register und Zeitpläne des Koordinators
- Konfiguration von Valkey und Bull Board

## Architektur der Bereitstellung

```mermaid
graph TB
    subgraph "Frontend"
        FE[Frontend-Container<br/>Nginx/Apache]
    end

    subgraph "Backend"
        AC[Agent Controller<br/>NestJS-Container]
        AM[Agent Manager<br/>NestJS-Container]
    end

    subgraph "Datenbank"
        DB[(PostgreSQL<br/>Container)]
    end

    subgraph "Infrastruktur"
        DOCKER[Docker-Daemon]
        IDP[OIDC- / SAML-IdP<br/>Optional]
    end

    FE -->|HTTP/WebSocket| AC
    AC -->|HTTP/WebSocket| AM
    AC --> DB
    AM --> DB
    AM --> DOCKER
    AC --> IDP
    AM --> IDP
```

## Schnellstart

### Docker Compose (empfohlen)

```bash
# Start all services
cd apps/agenstra/backend-agent-controller
docker compose up -d

cd ../backend-agent-manager
docker compose up -d

cd ../frontend-agent-console
docker compose up -d
```

### Lokale Entwicklung

```bash
# Install dependencies
npm install

# Start services
nx serve agenstra-backend-agent-controller
nx serve agenstra-backend-agent-manager
nx serve agenstra-frontend-agent-console
```

## Weiterführende Dokumentation

- **[Erste Schritte](../getting-started.md)** Schnellstartanleitung
- **[Architektur](../architecture/README.md)** Systemarchitektur
- **[Anwendungen](../applications/README.md)** Details zu den Anwendungen
- **[Sicherheit](../security/README.md)** Akzeptierte Risiken, Härtung, SBOM und Offenlegung

---

_Detaillierte Informationen zur Bereitstellung finden Sie in den einzelnen Anleitungen._
