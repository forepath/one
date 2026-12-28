<!-- nav: Bereitstellung -->

# Dokumentation zur Bereitstellung

Dieser Abschnitt enthält Anleitungen und Konfigurationsinformationen für die Bereitstellung von Decabill.

## Übersicht

Sie können Decabill auf verschiedene Arten bereitstellen:

- **Lokale Entwicklung** Für Entwicklung und Tests auf Ihrem Rechner
- **Docker-Bereitstellung** Bereitstellung in Containern mit Docker Compose
- **Produktive Bereitstellung** Bereitstellung für den Produktivbetrieb unter Berücksichtigung von Sicherheit und Performance

## Anleitungen zur Bereitstellung

### [Lokale Entwicklung](./local-development.md)

Decabill für die lokale Entwicklung einrichten:

- Voraussetzungen und Installation
- Lokale Datenbank und Valkey einrichten
- Billing Manager und Frontends lokal ausführen
- Entwicklungsablauf und Tests

### [Docker-Bereitstellung](./docker-deployment.md)

Bereitstellung in Containern mit Docker:

- Einrichtung von Docker Compose für Billing Manager, Billing Console und Dokumentation
- Container-Konfiguration und Härtung der Images
- Verwaltung von Volumes für Rechnungs-PDFs und Provider-Plugins
- Netzwerkkonfiguration und Orchestrierung mehrerer Container

### [Systemanforderungen](./system-requirements.md)

Empfehlungen zu CPU, Arbeitsspeicher und Speicherplatz je Rolle in der Bereitstellung:

- Dimensionierung von API, Worker und Scheduler für den Billing Manager
- Grundwerte für PostgreSQL und Valkey
- Hosts für Frontend-SSR und gemischte Hosts für die lokale Entwicklung
- Beispiele für eine aufgeteilte Produktionsumgebung

### [Umgebungskonfiguration](./environment-configuration.md)

Vollständige Referenz der Umgebungsvariablen:

- Mandantenfähigkeit des Billing Managers
- Konfiguration von Stripe und Zahlungsanbietern
- Express-Variablen der Frontends für Billing Console und Dokumentation
- Einstellungen für Valkey und BullMQ-Queues

### [Produktions-Checkliste](./production-checklist.md)

Anleitung für die produktive Bereitstellung:

- Checkliste vor der Bereitstellung
- Sicherheitsaspekte
- Optimierung der Performance
- Strategien für Monitoring und Backups

### [Betriebshandbuch](./operator-runbook.md)

Checklisten für Installation und laufenden Betrieb:

- Prüfung der Kapazität anhand der Systemanforderungen
- Prüfung der Installation und Smoke-Tests
- Laufender Betrieb (Queues, Backups, Logging)
- Pflichten zu Offenlegung, SBOM und unterstützten Versionen

### [Hintergrund-Jobs](./background-jobs.md)

BullMQ-Hintergrundverarbeitung für den Billing Manager:

- Queue-Rollen (API, Scheduler, Worker)
- Job-Registry und Zeitpläne der Koordinatoren
- Valkey auf Host-Port 6380 und Bull Board auf Port 3200

## Architektur der Bereitstellung

```mermaid
graph TB
    subgraph "Frontend"
        BC[Billing Console<br/>Angular SSR + Express]
        DOCS[Dokumentation<br/>Angular SSR + Express]
    end

    subgraph "Backend"
        BM[Billing Manager<br/>NestJS API]
        SCH[Scheduler]
        WRK[Worker]
    end

    subgraph "Daten"
        DB[(PostgreSQL)]
        RD[(Valkey)]
    end

    subgraph "Extern"
        STRIPE[Stripe]
        CLOUD[Cloud-Provider<br/>Hetzner, DigitalOcean, Vultr,<br/>Linode, AWS, Azure, dataforest]
    end

    BC -->|HTTP REST + WebSocket| BM
    DOCS -->|Statisch / SSR| BC
    BM --> DB
    BM --> RD
    SCH --> RD
    WRK --> RD
    WRK --> DB
    BM --> STRIPE
    WRK --> CLOUD
```

## Schnellstart

### Docker Compose (empfohlen)

```bash
# Billing manager (API, worker, scheduler, Postgres, Valkey, Mailhog)
cd apps/decabill/backend-billing-manager
docker compose up -d

# Billing console frontend
cd ../frontend-billing-console
docker compose up -d

# Docs frontend (optional)
cd ../frontend-docs
docker compose up -d
```

### Lokale Entwicklung

```bash
# Install dependencies (repository root)
npm install

# Start billing manager
nx serve decabill-backend-billing-manager

# Start billing console
nx serve decabill-frontend-billing-console
```

## Weiterführende Dokumentation

- **[Sicherheit](../security/README.md)** Akzeptierte Risiken, Härtung, SBOM und Offenlegung
- **[Fehlerbehebung](../troubleshooting/README.md)** Häufige Probleme und Debugging

---

_Ausführliche Informationen zur Bereitstellung finden Sie in den einzelnen Anleitungen._
