<!-- nav: Anwendungen -->

# Dokumentation der Anwendungen

Dieser Abschnitt dokumentiert jede Anwendung des Produkts Decabill im Detail.

## Übersicht

Decabill besteht aus drei Hauptanwendungen und einem Desktop-Client:

1. **Frontend Billing Console** Angular-SSR-Oberfläche für Kunden und Administratoren
2. **Backend Billing Manager** NestJS-API, WebSocket-Gateway, Hintergrund-Jobs und Integrationen
3. **Frontend Landing Page** Angular-SSR-Website für Marketing und Preise unter [decabill.com](https://decabill.com)
4. **Decabill Desktop** Electron-Shell um die Billing Console (`native-billing-console`)

Alle Anwendungen liegen unter `apps/decabill/` und überlassen die fachliche Logik den Domänenbibliotheken in `libs/domains/decabill/`.

## Lizenzierung

| Anwendung                                                    | Lizenz               | Hinweise                                                                                          |
| ------------------------------------------------------------ | -------------------- | ------------------------------------------------------------------------------------------------- |
| [Backend Billing Manager](./backend-billing-manager.md)      | **AGPL-3.0**         | Stufe Open Source; die Nutzung über ein Netzwerk löst Pflichten zur Weitergabe des Quellcodes aus |
| [Frontend Billing Console](./frontend-billing-console.md)    | **BUSL-1.1**         | Ab der Stufe Startup mit Additional Use Grant; geht nach dem Change Date in AGPL über             |
| [Decabill Desktop](./native-billing-console.md)              | **BUSL-1.1**         | Electron-Client mit Additional Use Grant; siehe die LICENSE-Datei im Verzeichnis der Desktop-App  |
| [Node-Agent](../features/node-agent.md)                      | **BUSL-1.1**         | Läuft auf Kundenservern; Additional Use Grant                                                     |
| Frontend Landing Page (`apps/decabill/frontend-landingpage`) | **Source-available** | Nur Einsicht; siehe die LICENSE-Datei im Verzeichnis der Landingpage-App                          |

---

## Anwendungen

### [Frontend Billing Console](./frontend-billing-console.md)

Webanwendung für den Self-Service bei Abonnements, für Rechnungen, Zahlungen und die Abrechnungsverwaltung.

**Wichtige Funktionen**:

- Lokalisierte Angular-Oberfläche mit Express-SSR in der Produktion
- Dashboard mit Live-Serverstatus (WebSocket) und Energieaktionen
- Kundenrouten für Pläne, Rechnungen und Profil
- Administrationsrouten für Servicekatalog, manuelle Abrechnung und Kundenprofile
- Identity-Integration (Anmeldung, Registrierung, Benutzerverwaltung)

**Standardport**: **4202**

**Docker-Image**: `ghcr.io/forepath/decabill-billing-console-server:latest`

### [Decabill Desktop](./native-billing-console.md)

Electron-Shell um die Billing Console (`native-billing-console`), veröffentlicht für Windows und Linux (macOS, sobald die Apple-Signatur-Secrets konfiguriert sind).

**Wichtige Funktionen**:

- Dieselbe Console und dieselbe Laufzeitkonfiguration (`CONFIG`-URL) wie die Web-Billing Console, ausgeliefert von einem mitgelieferten lokalen SSR-Server
- Signierte Builds (Authenticode, GPG-signierte deb- und rpm-Repositorys), sobald die Signatur-Secrets für Releases konfiguriert sind
- Updates in der App über die Kanäle stable und beta, geprüft gegen das signierte Release-Manifest, ohne jemals auf eine ältere Version zurückzugehen

### [Backend Billing Manager](./backend-billing-manager.md)

Backend-Dienst für die gesamte Geschäftslogik der Abrechnung, die Persistenz und die asynchrone Verarbeitung.

**Wichtige Funktionen**:

- HTTP-REST-API (OpenAPI)
- Socket.IO-Gateway für den Dashboard-Status (AsyncAPI)
- PostgreSQL mit automatischen Migrationen beim Start der API
- BullMQ-Scheduler und -Worker (getrennte Rollen in Compose)
- Stripe-Checkout und Webhooks
- Cloud-Bereitstellung und erneute Versuche für Nachbestellungen

**Standardports**: HTTP / Socket.IO **3200**

**Docker-Image**: `ghcr.io/forepath/decabill-billing-api:latest`

## Beziehungen zwischen den Anwendungen

```mermaid
graph TB
    FE[Frontend Billing Console]
    BM[Backend Billing Manager]
    PG[(PostgreSQL)]
    RD[(Valkey)]

    FE -->|HTTP /api| BM
    FE -->|WS /billing| BM
    BM --> PG
    BM --> RD
```

Die Console kommuniziert nie direkt mit Stripe oder Cloud-Providern. Alle privilegierten Vorgänge laufen über den Billing Manager.

## Kommunikationsmuster

| Kanal           | Richtung           | Zweck                                              |
| --------------- | ------------------ | -------------------------------------------------- |
| HTTP REST       | Console an Manager | CRUD, Start des Checkouts, Administrationsvorgänge |
| WebSocket       | Console an Manager | Stream des Serverstatus für das Dashboard          |
| BullMQ          | Intern im Manager  | Scheduler, Worker, wiederkehrende Jobs             |
| Stripe-Webhooks | Stripe an Manager  | Ereignisse zum Abschluss von Zahlungen             |
| Provider-APIs   | Manager an Cloud   | Verfügbarkeit, Bereitstellung, DNS                 |

## Befehle für Build und Ausführung

Im Stammverzeichnis des Repositorys:

```bash
# Backend
nx serve decabill-backend-billing-manager
nx build decabill-backend-billing-manager
nx run decabill-backend-billing-manager:api-container-image

# Frontend
nx serve decabill-frontend-billing-console
nx build decabill-frontend-billing-console
nx run decabill-frontend-billing-console:container-image
```

Einstiegspunkte für Docker Compose:

- `apps/decabill/backend-billing-manager/docker-compose.yaml`
- `apps/decabill/frontend-billing-console/docker-compose.yaml`

## Weiterführende Dokumentation

- **[Erste Schritte](../getting-started.md)** Ersteinrichtung
- **[Architekturübersicht](../architecture/system-overview.md)** Systemdesign
- **[Bereitstellungsleitfaden](../deployment/README.md)** Lokale Bereitstellung und Bereitstellung in Containern
- **[Dokumentation der Funktionen](../features/README.md)** Produktfunktionen
- **[API-Referenz](../api-reference/README.md)** Spezifikationen

---

_Implementierungsdetails auf Ebene der Bibliotheken finden Sie in den README-Dateien unter `libs/domains/decabill/`._
