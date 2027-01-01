<!-- nav: Dokumentation -->

# Decabill Dokumentation

Willkommen in der Dokumentation zu **Decabill**, dem Abrechnungsprodukt von ForePath für Abonnements, Rechnungsstellung, Zahlungsabwicklung und die Verwaltung der Kundenabrechnung.

## Was ist Decabill?

Mit Decabill verwalten Betreiber und Kunden die Abrechnung an einem Ort:

- **Abonnements und Tarife** mit konfigurierbaren Providern und Preisen
- **Rechnungen und Zahlungen** einschließlich Stripe-Checkout-Abläufen
- **Self-Service für Kunden** für Profile, Rechnungen und den Lebenszyklus von Abonnements
- **Administration** für manuelle Rechnungen, Abrechnungsprofile von Kunden und betriebliche Dashboards
- **Mandantenfähige Bereitstellungen** mit mandantenbezogenen Daten und konfigurierbaren Frontends
- **Server-Bereitstellung** für gebündelte Produkt-Stacks per cloud-init, wenn Tarife Infrastruktur enthalten
- **Projekte und Projekt-Boards** für kundenbezogene Arbeit, Zeiterfassung und die Abrechnung abrechenbarer Stunden
- **Buchhaltung** mit nationalen Kontenrahmen, Journal, Import von Kontoauszügen, Umsatzsteuer-Voranmeldungen, Abschlüssen sowie DATEV-, GoBD-, FEC- und SAF-T-Exporten
- **Lager** mit Lagerorten, Lagerfächern, Artikeln, nummerierten und signierten Bewegungsbelegen sowie Entnahmeanforderungen

## Aufbau der Dokumentation

### [Erste Schritte](./getting-started.md)

Ihr Einstieg in Decabill mit:

- Voraussetzungen und Installation
- Grundlegender Einrichtung und Konfiguration
- Erster Anmeldung an der Billing Console
- Schneller Prüfung des Stacks

### [Architektur](./architecture/README.md)

So ist das System aufgebaut:

- [Systemübersicht](./architecture/system-overview.md) Architektur im Überblick und Beziehungen zwischen den Komponenten
- [Komponenten](./architecture/components.md) Detaillierte Beschreibung aller Systemkomponenten
- [Datenfluss](./architecture/data-flow.md) Kommunikationsmuster und Datenfluss

### [Anwendungen](./applications/README.md)

Ausführliche Dokumentation der einzelnen Anwendungen:

- [Frontend Billing Console](./applications/frontend-billing-console.md) Angular-SSR-Console für Kunden und Administratoren
- [Backend Billing Manager](./applications/backend-billing-manager.md) NestJS-API, Jobs, Bereitstellung und WebSockets

### [Funktionen](./features/README.md)

Die Funktionen des Produkts, darunter:

- Abonnements, Rechnungen, Zahlungen und Administration
- Mandantenfähigkeit, Umsatzsteuer, Aktionen und automatische Abrechnung
- Projekte, Projekt-Boards und Dashboard-Status in Echtzeit
- Server-Bereitstellung, cloud-init und dynamische Provider-Plugins

### [Bereitstellung](./deployment/README.md)

Anleitungen und Konfiguration für die Bereitstellung:

- [Lokale Entwicklung](./deployment/local-development.md) Einrichtung für die lokale Entwicklung
- [Docker-Bereitstellung](./deployment/docker-deployment.md) Anleitung für die Bereitstellung in Containern
- [Systemanforderungen](./deployment/system-requirements.md) CPU, Arbeitsspeicher und Speicherplatz je Rolle
- [Umgebungskonfiguration](./deployment/environment-configuration.md) Vollständige Referenz der Umgebungsvariablen
- [Produktions-Checkliste](./deployment/production-checklist.md) Anleitung für die Bereitstellung in der Produktion
- [Betriebshandbuch](./deployment/operator-runbook.md) Checklisten für Installation, laufenden Betrieb und Offenlegung
- [Hintergrund-Jobs](./deployment/background-jobs.md) BullMQ-Queue-Rollen, Valkey und Job-Registry

### [Sicherheit](./security/README.md)

Öffentliche Dokumentation zu Sicherheit und Compliance:

- [Compliance und Standards](./security/compliance-and-standards.md) Dokumentationsthemen zu EU CRA und BSI IT-Grundschutz (informativ)
- [Akzeptierte Risiken](./security/accepted-risks.md) Register akzeptierter Risiken mit Gegenmaßnahmen und Prüfterminen
- [Sicherheit der Container-Images](./security/container-images.md) Nicht-Root-Benutzer, Bind-Mounts, eingeschränktes sudo
- [Betriebliche Härtung](./security/operational-hardening.md) Umgesetzte Maßnahmen und Hinweise für Betreiber
- [Schwachstellenmeldung und Artefakte](./security/vulnerability-reporting-and-artifacts.md) Offenlegungsprozess, SBOM-Pfade und Artefakte
- [Sicherheitsscans in der CI](./security/ci-security-scanning.md) Trivy-Prüfungen und Ausnahmeregeln

### [API-Referenz](./api-reference/README.md)

OpenAPI-Spezifikation (HTTP) und AsyncAPI-Spezifikation (WebSocket) des Billing Managers.

### [Fehlerbehebung](./troubleshooting/README.md)

Anleitungen zur Problemlösung:

- [Häufige Probleme](./troubleshooting/common-issues.md) Häufige Probleme und ihre Lösungen
- [Debugging-Leitfaden](./troubleshooting/debugging-guide.md) Strategien und Werkzeuge für das Debugging

## Schnellstart

Neu bei Decabill? Gehen Sie so vor:

1. **[Erste Schritte](./getting-started.md)** für die lokale Einrichtung
2. **[Systemübersicht](./architecture/system-overview.md)** für die Architektur
3. **[Mandantenfähigkeit](./features/multi-tenancy.md)**, wenn Sie mehr als einen Mandanten betreiben
4. **[Umgebungskonfiguration](./deployment/environment-configuration.md)** vor dem Produktivbetrieb

## Systemarchitektur

Decabill folgt einer zweistufigen Architektur:

```mermaid
graph TB
    FE["Frontend Billing Console<br/>(Oberfläche für Kunden und Administratoren)<br/>Angular SSR + Express"]
    BM["Backend Billing Manager<br/>(API, Jobs, Bereitstellung)<br/>NestJS + PostgreSQL + Valkey"]
    FE -->|"HTTP REST + WebSocket"| BM
```

## Externe Ressourcen

- [NestJS-Dokumentation](https://docs.nestjs.com/) Dokumentation des Backend-Frameworks
- [Angular-Dokumentation](https://angular.dev/) Dokumentation des Frontend-Frameworks
- [Stripe-Dokumentation](https://stripe.com/docs) Dokumentation des Zahlungsanbieters

## Lizenzierung

Decabill nutzt ein geteiltes Lizenzmodell, das sich an den [Preisstufen](https://decabill.com/pricing) orientiert:

| Komponente                                          | Pfad                                                                                                                                                             | Lizenz                                                          |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Billing Manager (Backend-API, Jobs, Bereitstellung) | `apps/decabill/backend-billing-manager`, `libs/domains/decabill/backend/feature-billing-manager`, `libs/domains/decabill/shared/util-node-agent-protocol`        | [AGPL-3.0](https://www.gnu.org/licenses/agpl-3.0.html)          |
| Node-Agent (läuft auf Kundenservern)                | `apps/decabill/backend-node-agent`, `libs/domains/decabill/backend/feature-node-agent`                                                                           | [BUSL-1.1](https://mariadb.com/bsl11/) mit Additional Use Grant |
| Billing Console (Angular-Oberfläche)                | `apps/decabill/frontend-billing-console`, `libs/domains/decabill/frontend/feature-billing-console`, `libs/domains/decabill/frontend/data-access-billing-console` | [BUSL-1.1](https://mariadb.com/bsl11/) mit Additional Use Grant |
| Decabill Desktop (Electron-Client)                  | `apps/decabill/native-billing-console`                                                                                                                           | [BUSL-1.1](https://mariadb.com/bsl11/) mit Additional Use Grant |
| Landingpage (Marketing-Website)                     | `apps/decabill/frontend-landingpage`, `libs/domains/decabill/frontend/feature-landingpage`                                                                       | Source-available (LICENSE im Verzeichnis der Landingpage-App)   |

Das AGPL-Backend steht in der Stufe **Open Source** zur Verfügung. Die BUSL-lizenzierte Billing Console ist ab der Stufe **Startup** enthalten, sofern Ihre Organisation die Bedingungen des Additional Use Grant erfüllt. Decabill Desktop und der Node-Agent stehen ebenfalls unter der BUSL-1.1. Die Landingpage ist source-available: Sie dürfen den Quellcode lesen und auf dem eigenen Rechner starten, um einen Beitrag vorzubereiten. Den vollständigen Lizenztext finden Sie in der LICENSE-Datei im Verzeichnis der jeweiligen Komponente.

---

_Den Sicherheitskontakt für das gesamte Repository und die unterstützten Versionen finden Sie in der Datei `SECURITY.md` im Stammverzeichnis des GitHub-Repositorys._
