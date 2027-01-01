<!-- nav: Backend Billing Manager -->

# Backend Billing Manager

NestJS-Backend-Anwendung für Abonnementabrechnung, Rechnungsstellung, Zahlungen, Bereitstellung und Hintergrundverarbeitung.

## Zweck

Der Billing Manager ist der maßgebliche Dienst von Decabill. Er stellt HTTP- und WebSocket-Schnittstellen bereit, speichert Daten in PostgreSQL, stellt Arbeit in BullMQ-Queues auf Basis von Valkey ein, ist an Stripe angebunden und stellt bei Bedarf Cloud-Infrastruktur bereit, wenn Tarife dies erfordern.

Das App-Modul in `apps/decabill/backend-billing-manager` initialisiert die gemeinsame Logik für Queue-Rollen, führt in der Rolle als API die Migrationen aus und importiert das Domänenmodul **`BillingManagerModule`** aus `@forepath/decabill/backend`.

## Funktionen

Diese Anwendung bietet:

- **HTTP-REST-API** Abonnements, Rechnungen, Katalog, Kundenprofil, Abrechnungsverwaltung, öffentliche Angebote
- **WebSocket-Gateway** Serverstatus für das Dashboard im Namespace **`socket/billing`**; Projekt-Board im Namespace **`socket/projects`** (gemeinsamer HTTP-`PORT`)
- **Hintergrund-Jobs** Abrechnungszyklen, Ablauf, Erinnerungen, Behandlung überfälliger Rechnungen, erneute Versuche für Nachbestellungen, Updates von Stacks per SSH
- **Stripe-Integration** Checkout-Sessions und signierte Webhooks
- **Rechnungs-PDFs** Erzeugung im ZUGFeRD-Stil und Ablage im Dateisystem
- **Mandantenfähigkeit** Erlaubnisliste für Mandanten und Isolation auf Zeilenebene
- **Authentifizierung** API-Schlüssel, OIDC, SAML 2.0 oder integrierte Benutzer (JWT)
- **Dynamische Plugins** Optionale Zahlungsanbieter und Metadaten für die Abrechnungsoberfläche
- **E-Mail** Versand von Rechnungen und Erinnerungen per SMTP
- **Rate Limiting und CORS** Für die Produktion sichere HTTP-Standardwerte

## Architektur

Aufgebaut mit:

- **NestJS** Module, Controller, Guards und Gateways
- **TypeORM** Entitäten und Migrationen (App-Migrationen plus Identity-Migrationen)
- **BullMQ** Queue-Name **`billing`** mit Koordinator- und Einzel-Jobs
- **Socket.IO** Teilt sich den HTTP-`PORT` (Namespaces unter `/socket/`)
- **PostgreSQL** Primärer Datenspeicher
- **Valkey** Verbindung für BullMQ

Fachlogik, OpenAPI-Quelle und AsyncAPI-Quelle liegen in `libs/domains/decabill/backend/feature-billing-manager`.

## Ports und Netzwerkschnittstellen

| Variable                       | Standard          | Beschreibung                                          |
| ------------------------------ | ----------------- | ----------------------------------------------------- |
| `PORT`                         | **3200**          | HTTP + Socket.IO (`/api/`, `/socket/`, `/socket.io/`) |
| `WEBSOCKET_NAMESPACE`          | `socket/billing`  | Namespace für den Dashboard-Status                    |
| `PROJECTS_WEBSOCKET_NAMESPACE` | `socket/projects` | Namespace für das Projekt-Board                       |
| `HOST`                         | `0.0.0.0`         | Bind-Adresse                                          |

Endpunkte für Health-Checks und Monitoring stellen gemeinsame Backend-Hilfsfunktionen bereit, sofern sie aktiviert sind.

## Queue-Rollen

Dasselbe Container-Image übernimmt je nach `QUEUE_ROLE` unterschiedliche Aufgaben:

### `api`

- Bedient HTTP REST und WebSocket
- Führt beim Start die TypeORM-Migrationen aus
- Kann Bull Board unter `QUEUE_BULL_BOARD_PATH` bereitstellen (Standard `/admin/queues`)
- Verarbeitet keine BullMQ-Einzel-Jobs und registriert keine wiederkehrenden Koordinatoren

### `worker`

- Verarbeitet BullMQ-Jobs aus allen Queues (siehe [Hintergrund-Jobs](../deployment/background-jobs.md#queues))
- Führt Einzel-Jobs aus, die Koordinatoren eingestellt haben (Abrechnung, Ablauf, Rechnungen, Erinnerungen, erneute Versuche für Nachbestellungen, Aktualisierung von Abonnementpositionen, „Jetzt abrechnen“ durch Administratoren)
- Führt je Queue eine eigene Anzahl gleichzeitiger Jobs aus (`QUEUE_WORKER_CONCURRENCY_<QUEUE>`)

### `scheduler`

- Registriert beim Start wiederkehrende **Koordinator**-Jobs (Abonnementabrechnung, Ablauf, überfällige Rechnungen, Rechnung für offene Posten, Verlängerungserinnerung, Aktualisierung von Abonnementpositionen, erneute Versuche für Nachbestellungen)
- Bedient kein HTTP und führt Einzel-Jobs nicht selbst aus

### `all`

- Vereint API, Scheduler und Worker für die lokale Entwicklung
- Kann Bull Board bereitstellen, wenn es aktiviert ist

Docker Compose betreibt drei Container (`backend-billing-manager`, `backend-billing-manager-worker`, `backend-billing-manager-scheduler`), die sich **`decabill-billing-api`** teilen.

Job-Namen und Intervalle finden Sie unter **[Hintergrund-Jobs](../deployment/background-jobs.md)**.

## Docker-Image

**Image**: `ghcr.io/forepath/decabill-billing-api:latest`

**Dockerfile**: `apps/decabill/backend-billing-manager/Dockerfile.api`

Lokal bauen:

```bash
nx run decabill-backend-billing-manager:api-container-image
```

Den vollständigen Stack starten:

```bash
cd apps/decabill/backend-billing-manager
docker compose up -d
```

Compose-Dienste: `postgres`, `valkey`, `backend-billing-manager`, `backend-billing-manager-worker`, `backend-billing-manager-scheduler`, `mailhog`.

Zu den Volumes gehören `billing_file_data`, eingehängt unter `/data` (mit der Struktur `customer/`, `supplier/` und `export/datev/`), sowie optional `./provider-plugins` für dynamische Provider.

## Authentifizierung

Konfigurieren Sie eine Methode über `AUTHENTICATION_METHOD`:

| Methode   | Wichtige Variablen                                                        | Gegenstück in der Console                                                                                   |
| --------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `api-key` | `STATIC_API_KEY`                                                          | Automatisierung; kein benutzerbezogener WebSocket-Stream für das Dashboard                                  |
| `oidc`    | `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `JWT_SECRET`       | OIDC-Anmeldung in der Console (Authorization Code + PKCE)                                                   |
| `saml`    | `SAML_IDP_SSO_URL`, `SAML_IDP_CERT`, `SAML_SP_ACS_URL`, `JWT_SECRET`      | SAML-2.0-Anmeldung in der Console (Sitzungs-JWT nach dem Austausch der Assertion)                           |
| `users`   | `JWT_SECRET`, `DISABLE_SIGNUP`, `DISABLE_FORCE_LOGIN_2FA`, `PRODUCT_NAME` | Integrierte Registrierung und Anmeldung; `PRODUCT_NAME` legt den TOTP-Aussteller fest (Standard `Forepath`) |

Optional bindet `STATIC_API_KEY_TENANT_ID` die Authentifizierung per API-Schlüssel an einen Mandanten.

Siehe **[Authentifizierung](../features/authentication.md)**.

## Wichtige API-Bereiche

Vollständige Pfade und Schemas finden Sie in der **[API-Referenz](../api-reference/README.md)** und in `/spec/billing-manager/openapi.yaml`.

| Bereich               | Beispielpfade                          | Hinweise                                                            |
| --------------------- | -------------------------------------- | ------------------------------------------------------------------- |
| Öffentliche Angebote  | `GET /public/service-plan-offerings`   | Marketingdaten ohne Authentifizierung                               |
| Öffentlicher Widerruf | `GET/POST /public/withdrawal/*`        | Gesetzlicher Widerruf ohne Anmeldung                                |
| Katalog               | `/service-types`, `/service-plans`     | CRUD für Administratoren                                            |
| Abonnements           | `/subscriptions`, `/backorders`        | Bestellen, kündigen, fortsetzen                                     |
| Rechnungen            | `/invoices`, offene Posten             | PDF-Download, Stornieren, Bezahlen                                  |
| Kunde                 | `/customer-profile`                    | Vor einer Bestellung erforderlich                                   |
| Abrechnungsverwaltung | `/admin/billing/*`                     | Manuelle Rechnungen, Profile, Statistiken, „Jetzt abrechnen“        |
| Projekte              | `/projects`, `/admin/billing/projects` | Lesezugriff für Kunden; CRUD und Zeitabrechnung für Administratoren |
| Zahlungen             | `/invoices/{id}/pay`, Stripe-Webhook   | Weiterleitung zum Checkout                                          |
| Verfügbarkeit         | `/availability/check`                  | Kapazität beim Provider                                             |

Senden Sie bei Mandantenfähigkeit `X-Tenant` mit jedem Request.

## WebSocket-Gateways

Beide Gateways teilen sich den HTTP-**`PORT`** (Standard **3200**) als getrennte Socket.IO-Namespaces.

### Dashboard-Status (`billing`)

AsyncAPI dokumentiert den Namespace **`billing`**:

- Client: `subscribeDashboardStatus`, `unsubscribeDashboardStatus`
- Server: `dashboardStatusUpdate`, `error`

Erfordert dasselbe Benutzer-JWT (users / SAML) oder dasselbe OIDC-Access-Token wie interaktive REST-Aufrufe. Verbinden Sie sich mit `http://<host>:3200/socket/billing` und übergeben Sie die Autorisierung im Handshake.

Siehe **[Echtzeitstatus](../features/real-time-status.md)**.

### Projekt-Board (`projects`)

AsyncAPI dokumentiert den Namespace **`socket/projects`** (Umgebungsvariable: `PROJECTS_WEBSOCKET_NAMESPACE`):

- Client: `setProject` mit `{ projectId }`
- Server: `setProjectSuccess`, Ereignisse zu Änderungen am Board (`ticketUpsert`, `milestoneUpsert`, `timeEntryUpsert`, `projectSummaryChanged`, …), `error`

Clients treten nach der Zugriffsprüfung dem Raum `project:{projectId}` bei. Die Authentifizierung per API-Schlüssel wird abgelehnt.

Siehe **[Projekt-Board](../features/project-board.md)**.

Spezifikation: `/spec/billing-manager/asyncapi.yaml`

## Stripe und Bereitstellung

- **Stripe** `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, Rücksprung-URLs des Checkouts, `BILLING_DEFAULT_PAYMENT_PROCESSOR`
- **Cloud-Provider** `HETZNER_API_TOKEN`, `DIGITALOCEAN_API_TOKEN`, `VULTR_API_KEY`, `LINODE_API_TOKEN`, `AWS_PROVISIONING_*`, `AZURE_PROVISIONING_*`, `DATAFOREST_*`
- **DNS** Austauschbare DNS-Provider (eingebaut Cloudflare: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`; weitere über `DYNAMIC_DNS_PROVIDERS`, Standard `BILLING_DEFAULT_DNS_PROVIDER`). DNS-Zonen werden in der Console verwaltet; die bisherigen `CLOUDFLARE_ZONE_ID` / `DNS_BASE_DOMAIN` funktionieren ohne Hostnamen-Zone weiter. Siehe **[DNS](../features/dns-manager.md)**

Siehe **[Zahlungsabwicklung](../features/payment-processing.md)** und **[Server-Bereitstellung](../features/server-provisioning.md)**.

## Befehle für die Entwicklung

```bash
# Run locally (set QUEUE_ROLE=all in .env)
nx serve decabill-backend-billing-manager

# Build
nx build decabill-backend-billing-manager

# Tests
nx test decabill-backend-billing-manager

# Generate TypeScript client from OpenAPI
nx run decabill-backend-billing-manager:openapi-client-js
```

Veröffentlichtes Client-Paket: `@forepath/decabill-billing-manager-client` (aus derselben OpenAPI-Spezifikation erzeugt).

## Bull Board (lokal)

Wenn es in einem Prozess mit der Rolle API oder `all` aktiviert ist:

- URL: `http://localhost:3200/admin/queues`
- Zugangsdaten: `QUEUE_BULL_BOARD_USERNAME` (Standard `admin`) und Ihr `QUEUE_BULL_BOARD_PASSWORD`

Deaktivieren Sie Bull Board in der Produktion, sofern der Zugriff nicht streng kontrolliert wird.

## Weiterführende Dokumentation

- **[Frontend Billing Console](./frontend-billing-console.md)** Routen der Oberfläche und SSR
- **[Komponenten der Architektur](../architecture/components.md)** Infrastrukturabhängigkeiten
- **[Datenfluss](../architecture/data-flow.md)** Sequenzdiagramme
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)** Vollständige Liste der Umgebungsvariablen
- **[Abrechnungsverwaltung](../features/billing-administration.md)** Funktionen für Administratoren
- **[API-Referenz](../api-reference/README.md)** OpenAPI und AsyncAPI

## Lizenz

Diese Anwendung steht unter der **GNU Affero General Public License v3.0 (AGPL-3.0)**.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

Dieses Programm ist freie Software: Sie können es unter den Bedingungen der GNU Affero General Public License, wie von der Free Software Foundation veröffentlicht, weitergeben und/oder verändern, entweder gemäß Version 3 der Lizenz oder (nach Ihrer Wahl) jeder späteren Version.

Dieses Programm wird in der Hoffnung verbreitet, dass es nützlich ist, jedoch OHNE JEDE GEWÄHRLEISTUNG, sogar ohne die implizite Gewährleistung der MARKTGÄNGIGKEIT oder EIGNUNG FÜR EINEN BESTIMMTEN ZWECK. Weitere Einzelheiten finden Sie in der [GNU Affero General Public License](https://www.gnu.org/licenses/agpl-3.0.html).

**Hinweis**: Diese Komponente ist unter der AGPL-3.0 unterlizenziert, während andere Decabill-Komponenten (etwa die Billing Console) andere Lizenzen verwenden können. Änderungen und abgeleitete Werke dieses Backends müssen unter der AGPL-3.0 bleiben und den Benutzern zugänglich gemacht werden, auch wenn der Zugriff über ein Netzwerk erfolgt.

---

_Maßgebliche OpenAPI-Quelle: `libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml`_
