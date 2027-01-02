<!-- nav: Komponenten -->

# Komponenten

Dieses Dokument beschreibt die wichtigsten Laufzeitkomponenten von Decabill, ihre Aufgaben, Abhängigkeiten und Standardports.

## Backend Billing Manager

**Ort**: `apps/decabill/backend-billing-manager`

**Zweck**: NestJS-Anwendung, die die HTTP-API der Abrechnung, das WebSocket-Gateway für das Dashboard, die Persistenz über TypeORM, die BullMQ-Integration, Stripe-Zahlungen und die Cloud-Bereitstellung bereitstellt.

**Docker-Image**: `ghcr.io/forepath/decabill-billing-api:latest`

**Implementierung in der Bibliothek**: `libs/domains/decabill/backend/feature-billing-manager` (importiert als `BillingManagerModule` und zugehörige Provider)

**Lizenz**: **AGPL-3.0** (Stufe Open Source)

### Wichtige Aufgaben

- REST-Controller für Abonnements, Rechnungen, Servicekatalog, Kundenprofil, Abrechnungsverwaltung und öffentliche Angebote
- Socket.IO-Namespace **billing** für den Serverstatus im Dashboard
- TypeORM-Entitäten und -Migrationen (Abrechnungstabellen plus Identity-Migrationen, die beim Start mitgeliefert werden)
- BullMQ-Queues, eine je Art der Arbeit, mit Koordinator- und Einzel-Jobs (siehe [Hintergrund-Jobs](../deployment/background-jobs.md#queues))
- Erstellung von Stripe-Checkout-Sessions und Verarbeitung am Webhook-Endpunkt
- Provider-Integrationen (Hetzner, DigitalOcean, Vultr, Akamai (Linode), AWS, Azure, dataforest) für Verfügbarkeitsprüfungen und Bereitstellung
- Erzeugung von Rechnungs-PDFs (HTML-Vorlage im ZUGFeRD-Stil) und Ablage im Dateisystem
- Optionale Plugins für dynamische Zahlungsanbieter und Metadaten der Abrechnungsoberfläche

### Abhängigkeiten

- PostgreSQL 16 (primärer Datenspeicher)
- Valkey 9 oder Redis 7.2+ (Speicher für BullMQ)
- SMTP oder Mailhog (transaktionale E-Mails)
- Stripe-API (wenn die Zahlungsabwicklung aktiviert ist)
- API-Tokens der Cloud-Provider (wenn Pläne Infrastruktur enthalten)

### Ports und Endpunkte

| Schnittstelle | Standard             | Hinweise                                         |
| ------------- | -------------------- | ------------------------------------------------ |
| HTTP-API      | **3200**             | Globales Präfix `/api`                           |
| Socket.IO     | **3200** (gemeinsam) | Namespaces `/socket/billing`, `/socket/projects` |
| Bull Board    | `/admin/queues`      | Optional in der Rolle API oder `all`             |

### Queue-Rollen (dasselbe Image, unterschiedliche `QUEUE_ROLE`)

- **`api`** Bedient HTTP und WebSocket; führt Migrationen aus; kann Bull Board bereitstellen
- **`worker`** Verarbeitet BullMQ-Einzel-Jobs (Abrechnung, Ablauf, Erinnerungen, erneute Versuche für Nachbestellungen, SSH-Updates, Einzel-Jobs für „Jetzt abrechnen“)
- **`scheduler`** Registriert beim Start wiederkehrende Koordinator-Jobs
- **`all`** Vereint alle Rollen für die lokale Entwicklung

**Dokumentation**: [Anwendung Backend Billing Manager](../applications/backend-billing-manager.md)

## Frontend Billing Console

**Ort**: `apps/decabill/frontend-billing-console`

**Zweck**: Angular-Anwendung mit lokalisierten Builds und einem Express-SSR-Server für das Hosting in der Produktion.

**Docker-Image**: `ghcr.io/forepath/decabill-billing-console-server:latest`

**Feature-Bibliothek**: `libs/domains/decabill/frontend/feature-billing-console`

**Datenzugriff**: `libs/domains/decabill/frontend/data-access-billing-console` (NgRx)

**Lizenz**: **BUSL-1.1** mit Additional Use Grant (ab der Stufe Startup)

### Wichtige Aufgaben

- Oberfläche mit Routing für Dashboard, Abonnements, Rechnungen sowie Katalog- und Abrechnungsseiten der Administration
- Authentifizierungsoberfläche aus `@forepath/identity/frontend` (Anmeldung, Registrierung, Benutzer)
- HTTP-Client für die REST-API des Billing Managers mit Interceptors für Mandant und Authentifizierung
- Socket.IO-Client, der sich mit `WEBSOCKET_URL` verbindet (Standard `http://localhost:3200/socket/billing`)
- Cookie-Einwilligung, Bootstrap-Layout und ApexCharts, wo sie in Administrationsansichten genutzt werden

### Abhängigkeiten

- HTTP- und WebSocket-Endpunkte des Billing Managers (zur Build-Zeit oder zur Laufzeit konfiguriert)
- Identity-Konfiguration, abgestimmt auf `AUTHENTICATION_METHOD` im Backend

### Ports

| Modus                | Standard | Hinweise                                   |
| -------------------- | -------- | ------------------------------------------ |
| `nx serve`           | **4202** | Angular-Entwicklungsserver                 |
| Express SSR / Docker | **4202** | Liefert die Bundles `browser/{locale}` aus |
| `serve-static`       | **4202** | Dateiserver für die gebaute SPA (ohne SSR) |

**Dokumentation**: [Anwendung Frontend Billing Console](../applications/frontend-billing-console.md)

## Frontend Landing Page

**Ort**: `apps/decabill/frontend-landingpage`

**Zweck**: Angular-SSR-Marketing-Website für [decabill.com](https://decabill.com) mit lokalisierten Routen für Startseite, Preise, Wettbewerbsvergleiche und rechtliche Seiten.

**Feature-Bibliothek**: `libs/domains/decabill/frontend/feature-landingpage`

**Lizenz**: **Source-available** (nur Einsicht; siehe die LICENSE-Datei im Verzeichnis der Landingpage-App)

### Wichtige Aufgaben

- Öffentliche Marketingseiten, Preisstufen und Inhalte für Wettbewerbsvergleiche
- Lokalisierte Angular-Builds mit Express-SSR in der Produktion
- Cookie-Einwilligung und Bootstrap-Layout, gemeinsam mit anderen ForePath-Frontends

### Ports

| Modus                | Standard | Hinweise                                   |
| -------------------- | -------- | ------------------------------------------ |
| `nx serve`           | **4200** | Angular-Entwicklungsserver                 |
| Express SSR / Docker | **4200** | Liefert die Bundles `browser/{locale}` aus |

## PostgreSQL

**Rolle**: Maßgeblicher Datenspeicher für Mandanten, Benutzer (Identity), Abonnements, Abonnementpositionen, Rechnungen, offene Posten, Nachbestellungen, Servicekatalog, Abrechnungsprofile von Kunden und revisionsbezogene Administrationsdaten.

**Compose-Dienst**: `postgres` in `apps/decabill/backend-billing-manager/docker-compose.yaml`

**Wichtige Punkte**:

- Migrationen laufen, wenn `QUEUE_ROLE` den Wert `api` oder `all` hat
- Abgrenzung nach Mandant über Spalten `tenant_id` in den Abrechnungsentitäten
- Verschlüsselte Spalten für Snapshots der Provider-Konfiguration und private SSH-Schlüssel, wenn `ENCRYPTION_KEY` gesetzt ist

## Valkey (oder Redis)

Die mitgelieferten Compose-Stacks betreiben **[Valkey](https://valkey.io)**, den quelloffenen, Redis-kompatiblen In-Memory-Speicher. Valkey und Redis (7.2+) sind hier austauschbar. Konfigurieren Sie die Verbindung mit den Variablen `VALKEY_*` oder den älteren Namen `REDIS_*`. Sind beide gesetzt, hat die Familie Vorrang, die zu `CACHE_CLIENT` passt (`glide`: `VALKEY_*`, `ioredis`: `REDIS_*`); die andere dient als Fallback.

**Rolle**: BullMQ-Verbindung, Job-Metadaten und Zeitpläne der wiederkehrenden Koordinatoren.

**Compose-Dienst**: `valkey` mit AOF-Persistenz

**Konfiguration**:

- `VALKEY_HOST`, `VALKEY_PORT`, `VALKEY_PASSWORD`, `VALKEY_DB`
- `VALKEY_KEY_PREFIX` (Standard `decabill-billing`) trennt die Schlüssel, wenn sich mehrere Anwendungen eine Valkey-Instanz teilen
- In der Standard-Compose-Datei ist der Host-Port **6380** auf den Container-Port **6379** abgebildet, um Konflikte mit anderen Stacks zu vermeiden

## Stripe

**Rolle**: Standard-Zahlungsanbieter für den Checkout von Rechnungen.

**Integrationspunkte**:

- `STRIPE_SECRET_KEY` für die serverseitige Erstellung von Checkout-Sessions
- `STRIPE_WEBHOOK_SECRET` für die Prüfung signierter Webhooks
- `STRIPE_CHECKOUT_SUCCESS_URL` und `STRIPE_CHECKOUT_CANCEL_URL` (je Mandant über `TENANT_FRONTEND_URLS` überschreibbar)
- Kunden-IDs, die nach der ersten Zahlung in den Abrechnungsprofilen gespeichert werden

**Alternativen**: Weitere Zahlungsanbieter lassen sich über `DYNAMIC_PAYMENT_PROCESSORS` laden. Siehe **[Dynamische Provider-Plugins](../features/dynamic-provider-plugins.md)**.

## Mailhog (nur lokal)

**Rolle**: Fängt ausgehende SMTP-Nachrichten des Billing Managers bei lokalen Compose-Läufen ab.

**Ports** (Standard-Compose): SMTP **1026**, Oberfläche **8026**

Ersetzen Sie Mailhog in echten Bereitstellungen durch die SMTP-Einstellungen für die Produktion (`SMTP_*`, `EMAIL_FROM`) und optional einen Markenblock (`EMAIL_COMPANY_*`, Fallback `BILLING_ISSUER_*`). Siehe [E-Mail-Benachrichtigungen](../features/email-notifications.md).

## Cloud-Provider

Integrierte Provider für die Bereitstellung:

- **Hetzner** (`HETZNER_API_TOKEN`)
- **DigitalOcean** (`DIGITALOCEAN_API_TOKEN`)
- **Vultr** (`VULTR_API_KEY`)
- **Akamai (Linode)** (`LINODE_API_TOKEN`)
- **AWS** (`AWS_PROVISIONING_ACCESS_KEY_ID`, `AWS_PROVISIONING_SECRET_ACCESS_KEY`)
- **Azure** (`AZURE_PROVISIONING_*`)
- **dataforest** (`DATAFOREST_API_TOKEN`, `DATAFOREST_PROJECT_ID`)
- **Registrare für Domains** OpenSRS, Dynadot, ResellerInterface und Cloudflare Registrar (siehe [Domains](../features/domains.md#registrare))

Sie dienen für Verfügbarkeitsprüfungen, die Erstellung von Servern und Snapshots der Serverinformationen von Abonnementpositionen. Hostnamen von Services entstehen über die DNS-Provider-Schicht (`DnsProvider` / `DnsProviderFactory`, eingebaut Cloudflare, weitere über `DYNAMIC_DNS_PROVIDERS`) in der Hostnamen-Zone des Mandanten; siehe **[DNS](../features/dns-manager.md)**. Bereitgestellte Stacks können Docker-Compose-Pakete enthalten, die per cloud-init bereitgestellt werden. Siehe **[Server-Bereitstellung](../features/server-provisioning.md)**.

## Abhängigkeiten zwischen den Komponenten

```mermaid
graph TB
    subgraph "Frontend"
        APP[frontend-billing-console]
        FEAT[feature-billing-console]
        DATA[data-access-billing-console]
    end

    subgraph "Backend"
        API[backend-billing-manager]
        LIB[feature-billing-manager]
    end

    subgraph "Infrastruktur"
        PG[(PostgreSQL)]
        RD[(Valkey)]
        ST[Stripe]
    end

    APP --> FEAT
    APP --> DATA
    FEAT --> DATA
    API --> LIB
    DATA -.->|HTTP + WS| API
    API --> PG
    API --> RD
    API --> ST
```

## Externe Abhängigkeiten

| Abhängigkeit                       | Zweck                          |
| ---------------------------------- | ------------------------------ |
| [NestJS](https://docs.nestjs.com/) | Backend-Framework              |
| [Angular](https://angular.dev/)    | Oberfläche der Console         |
| [Socket.IO](https://socket.io/)    | Transport des Dashboard-Status |
| [BullMQ](https://docs.bullmq.io/)  | Hintergrund-Jobs               |
| [Stripe](https://stripe.com/docs)  | Zahlungen                      |
| [TypeORM](https://typeorm.io/)     | Datenbankzugriff               |

## Weiterführende Dokumentation

- **[Systemübersicht](./system-overview.md)** Zusammenfassung der Architektur
- **[Datenfluss](./data-flow.md)** Request- und Ereignisabläufe
- **[Hintergrund-Jobs](../deployment/background-jobs.md)** Katalog der Queue-Jobs
- **[API-Referenz](../api-reference/README.md)** Verträge für HTTP und WebSocket

---

_Die Topologie der Bereitstellung finden Sie unter **[Docker-Bereitstellung](../deployment/docker-deployment.md)**._
