<!-- nav: Systemübersicht -->

# Systemübersicht

Dieses Dokument gibt einen Überblick über die Systemarchitektur von Decabill, die Beziehungen zwischen den Komponenten und die Kommunikationsmuster.

## Zweistufige Architektur

Decabill trennt die Billing Console vom Billing Manager. Die gesamte Produktlogik für Abonnements, Rechnungen, Zahlungen und Bereitstellung läuft im Manager. Die Console rendert die Oberfläche, hält den Client-State und ruft den Manager über HTTP und WebSocket auf.

```mermaid
graph TB
    subgraph "Präsentationsschicht"
        FE[Frontend Billing Console<br/>Angular + NgRx + Express SSR]
    end

    subgraph "Anwendungsschicht"
        BM[Backend Billing Manager<br/>NestJS API + Socket.IO]
        PG[(PostgreSQL)]
        RD[(Valkey / BullMQ)]
        ST[Stripe]
        CP[Cloud-Provider<br/>Hetzner, DigitalOcean, Vultr,<br/>Linode, AWS, Azure, dataforest]
    end

    FE -->|HTTP REST /api| BM
    FE -->|WebSocket /socket/billing| BM
    BM --> PG
    BM --> RD
    BM --> ST
    BM --> CP
```

### Aufgaben der Schichten

#### Präsentationsschicht (Frontend Billing Console)

- Oberfläche für Kunden und Administratoren mit Dashboard, Tarifen, Rechnungen und Administration
- Identity-Routen (Anmeldung, Registrierung, Zurücksetzen des Passworts, Benutzerverwaltung)
- NgRx-Datenzugriff und -Effects für Aufrufe der Abrechnungs-API
- Socket.IO-Client für den Live-Serverstatus im Übersichts-Dashboard
- Express-SSR-Server für lokalisierte statische Assets, CSP und Laufzeitkonfiguration

#### Anwendungsschicht (Backend Billing Manager)

- HTTP-REST-API unter `/api` (mit OpenAPI dokumentiert)
- Socket.IO auf dem gemeinsamen HTTP-Port **3200**, Namespaces **`socket/billing`** und **`socket/projects`**. Persistenz in PostgreSQL mit TypeORM-Migrationen beim Start der API
- BullMQ-Scheduler und -Worker für Abrechnungszyklen, Erinnerungen, Nachbestellungen und Aktualisierungen bereitgestellter Server
- Erstellung von Stripe-Checkout-Sessions und Verarbeitung von Webhooks
- Optionale Bereitstellung von Cloud-Servern über Provider-APIs und cloud-init

## Beziehungen zwischen den Komponenten

```mermaid
graph LR
    subgraph "Billing Console"
        UI[Feature-Komponenten]
        NGX[NgRx Store]
        HTTP[HTTP-Client]
        WS[Socket.IO-Client]
    end

    subgraph "Billing Manager"
        CTRL[REST-Controller]
        SVC[Domänendienste]
        GW[Status-Gateway]
        Q[Queue-Prozessoren]
        REPO[TypeORM-Repositorys]
    end

    UI --> NGX
    NGX --> HTTP
    NGX --> WS
    HTTP --> CTRL
    WS --> GW
    CTRL --> SVC
    GW --> SVC
    SVC --> REPO
    SVC --> Q
    Q --> REPO
```

## Kommunikationsmuster

### HTTP-REST-API

Die Console und externe Integrationen rufen den Billing Manager synchron auf: für CRUD, den Start des Checkouts, Verfügbarkeitsprüfungen und Administrationsvorgänge. Alle authentifizierten Routen erwarten je nach Konfiguration der Bereitstellung ein Bearer-Token (Sitzungs-JWT aus users / SAML oder OIDC-Access-Token) oder einen API-Schlüssel. Der Mandantenbezug wird im Header `X-Tenant` übertragen.

Typische Bereiche der API sind:

- Öffentliche Planangebote (Marketing-Endpunkte ohne Authentifizierung)
- Servicetypen und Tarife (Katalog der Administration)
- Abonnements, Nachbestellungen und Kundenprofil
- Rechnungen, offene Posten und Start der Zahlung
- Abrechnungsverwaltung, manuelle Rechnungen, Statistiken und Audit

Siehe **[API-Referenz](../api-reference/README.md)**.

### Dashboard-Status per WebSocket

Der Billing Manager stellt Socket.IO-Namespaces auf demselben HTTP-Port wie REST bereit. Angemeldete Benutzer abonnieren den Status mit `subscribeDashboardStatus`. Der Server fragt die bereitgestellten Abonnementpositionen in einem festen Intervall ab und sendet `dashboardStatusUpdate`-Ereignisse ausschließlich an den verbundenen Socket.

Clients mit statischem API-Schlüssel können diesen Stream nicht nutzen, weil ihnen der Bezug zu den Abonnements eines Endbenutzers fehlt. Siehe **[Echtzeitstatus](../features/real-time-status.md)**.

### Hintergrundverarbeitung

Wiederkehrende Koordinator-Jobs stellen Einzel-Jobs in die BullMQ-Queue ihrer Arbeitsart ein. Worker verarbeiten Abonnementabrechnung, Ablauf, das Markieren überfälliger Rechnungen, die Rechnungsstellung für offene Posten, Verlängerungserinnerungen, Aktualisierungen von Abonnementpositionen (SSH/docker compose pull), erneute Versuche für Nachbestellungen und „Jetzt abrechnen“ durch Administratoren.

Scheduler registrieren die Koordinatoren, Worker führen die Einzel-Jobs aus, und der API-Prozess bedient HTTP sowie optional Bull Board.

## Topologie der Bereitstellung

### Lokale Entwicklung

Ein einzelner Prozess mit `QUEUE_ROLE=all` oder Docker Compose mit drei Manager-Containern plus Postgres, Valkey und Mailhog.

### Produktion

- Eine oder mehrere **api**-Repliken hinter der TLS-Terminierung
- Eigene **worker**-Repliken, dimensioniert nach dem Job-Aufkommen
- Genau eine **scheduler**-Replik je Valkey-Schlüsselpräfix
- Verwaltetes PostgreSQL und Valkey (oder Redis)
- SSR-Container der Billing Console (`decabill-billing-console-server`), dessen CSP `connect-src` die öffentliche API-Origin erlaubt

```mermaid
graph TB
    U[Benutzer / Browser]
    CDN[TLS / Reverse Proxy]
    CON[decabill-billing-console-server]
    API[decabill-billing-api Rolle api]
    W1[decabill-billing-api worker]
    SCH[decabill-billing-api scheduler]
    PG[(PostgreSQL)]
    RD[(Valkey)]

    U --> CDN
    CDN --> CON
    CDN --> API
    CON -->|API + WS| API
    API --> PG
    API --> RD
    W1 --> PG
    W1 --> RD
    SCH --> RD
```

## Datengrenzen

- **Mandantenisolation** Zeilen tragen `tenant_id`; Requests mit ungültigen oder fehlenden Mandanten-IDs werden abgelehnt, sofern sie nicht zulässig sind
- **Benutzerbezug** Kunden sehen ihre eigenen Abonnements und Rechnungen; Administratoren greifen auf die Routen `/admin/billing/*` und die Administrationsoberfläche zu
- **Provider-Secrets** Cloud-API-Tokens und SSH-Schlüssel werden verschlüsselt gespeichert; Stripe-Secrets verbleiben ausschließlich auf dem Server

## Weiterführende Dokumentation

- **[Komponenten](./components.md)** Detaillierte Beschreibung der Komponenten
- **[Datenfluss](./data-flow.md)** Sequenzdiagramme der wichtigsten Abläufe
- **[Anwendungen](../applications/README.md)** Referenz je Anwendung
- **[Erste Schritte](../getting-started.md)** Den Stack lokal ausführen

---

_Umgebungsvariablen und Ports finden Sie unter **[Umgebungskonfiguration](../deployment/environment-configuration.md)**._
