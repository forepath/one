<!-- nav: Frontend Billing Console -->

# Frontend Billing Console

Angular-Webanwendung mit lokalisierten Builds und einem Express-SSR-Server für den Self-Service der Kunden und die Abrechnungsverwaltung.

## Zweck

Die Billing Console ist die zentrale Benutzeroberfläche von Decabill. Sie verbindet sich mit der REST-API des Billing Managers und mit dem WebSocket-Gateway für das Dashboard. Geschäftsregeln für Rechnungsstellung oder Bereitstellung enthält sie nicht; diese bleiben auf dem Server.

Kunden verwalten darin ihre Abonnements, bezahlen Rechnungen und sehen den Status bereitgestellter Server. Administratoren verwalten Servicetypen, Tarife, manuelle Rechnungen, Abrechnungsprofile von Kunden und Benutzer.

## Funktionen

Diese Anwendung bietet:

- **Übersichts-Dashboard** Abonnementkarten, Serverstatus, Aktionen zum Starten, Stoppen und Neustarten
- **Bestellungen** Angebotene Tarife durchsuchen und bestellen, Lebenszyklus von Abonnements verwalten
- **Rechnungen** Zweispaltige Kundenansicht (offen/überfällig und Rechnungsverlauf), Details, Download und Weiterleitung zum Stripe-Checkout
- **Kundenprofil** Abrechnungsdaten, die vor einer Bestellung erforderlich sind
- **Administration** Servicetypen, Skripte, Tarife, Abrechnungskennzahlen, manuelle Rechnungen, Abrechnungsprofile (nur für Administratoren)
- **Identity-Oberfläche** Anmeldung, Registrierung, Zurücksetzen des Passworts, Bestätigung der E-Mail-Adresse, Benutzerverwaltung
- **Echtzeitstatus** Socket.IO-Abonnement auf der Übersichtsseite
- **Projekte** Liste der zugewiesenen Projekte, Board mit Lesezugriff und Kommentare zu Tickets
- **WebSocket für das Projekt-Board** Live-Aktualisierung von Tickets im Namespace `projects`
- **Lokalisierung** Englische und deutsche Builds mit SSR-Pfaden, denen die Sprache vorangestellt ist
- **Laufzeitkonfiguration** Express-Endpunkt `/config` für bereitgestellte Umgebungen

## Architektur

Aufgebaut mit:

- **Angular** Komponenten, Routing und i18n
- **NgRx** State, Effects und Facades aus `@forepath/decabill/frontend/data-access-billing-console`
- **Express** SSR-Server für statische Dateien (`src/server.ts`)
- **Bootstrap 5** Layout und Komponenten
- **Socket.IO-Client** Namespace für den Dashboard-Status
- **Identity-Paket** `@forepath/identity/frontend` für Authentifizierungsrouten und Guards

Die Feature-Komponenten liegen in `@forepath/decabill/frontend/feature-billing-console` und werden über `billingConsoleRoutes` eingebunden.

## Übersicht der Routen

Sofern nicht anders angegeben, werden alle Routen innerhalb von `ConsoleFrameComponent` gerendert. Die Pfade unten lassen das optionale Sprachpräfix (`/en`, `/de`) weg, das der Express-Server im SSR-Modus einfügt.

### Standard- und Kundenrouten

| Pfad                   | Guard       | Komponente     | Beschreibung                                          |
| ---------------------- | ----------- | -------------- | ----------------------------------------------------- |
| `/`                    | keiner      | Weiterleitung  | Leitet zu `dashboard` weiter                          |
| `/dashboard`           | `authGuard` | Übersicht      | Aufgaben, Kontostatus, Dienste und Module             |
| `/subscriptions`       | `authGuard` | Abonnements    | Liste der Tarife und Bestellung                       |
| `/invoices`            | `authGuard` | Rechnungen     | Listen offen/überfällig und Verlauf, Zahlung, Details |
| `/projects`            | `authGuard` | Projekte       | Liste der zugewiesenen Projekte                       |
| `/projects/:projectId` | `authGuard` | Projektdetails | Board mit Lesezugriff und Kennzahlenübersicht         |

Die Rücksprung-URLs von Stripe führen in der Regel zu `/invoices?payment=success` oder `?payment=cancel`. Die Rechnungsseite zeigt eine Wartemeldung, bis der Webhook die Rechnung als bezahlt markiert (bei einem Abbruch eine Abbruchmeldung).

### Identity-Routen (aus `identityAuthRoutes`)

| Pfad                                   | Guard                               | Beschreibung                                                                                            |
| -------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `/login`                               | `loginGuard`                        | Einstieg per E-Mail und Passwort, OIDC oder SAML                                                        |
| `/register`                            | `signupDisabledGuard`, `loginGuard` | Registrierung im Self-Service                                                                           |
| `/request-password-reset`              | `loginGuard`                        | Code zum Zurücksetzen anfordern                                                                         |
| `/request-password-reset-confirmation` | `loginGuard`                        | Bestätigungsmeldung                                                                                     |
| `/reset-password`                      | `loginGuard`                        | Code zum Zurücksetzen und neues Passwort absenden                                                       |
| `/confirm-email`                       | `loginGuard`                        | Code zur Bestätigung der E-Mail-Adresse                                                                 |
| `/withdrawal`                          | `publicWithdrawalAccessGuard`       | Öffentliches Formular für den gesetzlichen Widerruf (angemeldete Benutzer gelangen zu `/subscriptions`) |
| `/users`                               | `authGuard`, `adminGuard`           | Benutzerverwaltung für Administratoren                                                                  |

### Administrationsrouten (`billingAdminGuard` plus `authGuard`)

| Pfad                                                             | Komponente                | Beschreibung                                                          |
| ---------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------- |
| `/administration/service-types`                                  | ServiceTypesPage          | Katalog der Provider und Servicetypen                                 |
| `/administration/scripts`                                        | ScriptsPage               | Vorlagen für Skripte                                                  |
| `/administration/service-plans`                                  | ServicePlansPage          | Bepreiste Pläne und Hervorhebungen für die Bestellung                 |
| `/administration/billing`                                        | AdminBillingPage          | Kennzahlen, „Jetzt abrechnen“, Listen offen/überfällig                |
| `/administration/customer-profiles`                              | AdminCustomerProfilesPage | CRUD für Abrechnungsprofile von Kunden                                |
| `/administration/subscriptions`                                  | AdminSubscriptionsPage    | Vertragsliste, verschachtelte Services, Zähler                        |
| `/administration/subscriptions/:subscriptionId/services/:itemId` | ServiceDetailPage         | Servicedetails für Administratoren (Metadaten, Umbenennen, Diagramme) |
| `/administration/projects`                                       | AdminProjectsPage         | CRUD für Projekte, Zeitabrechnung, Board                              |

Unbekannte Pfade leiten zum Stamm der Shell weiter (`**` zu ``).

## Express-SSR-Server

Bereitstellungen in der Produktion und mit Docker führen den kompilierten Express-Server aus `src/server.ts` aus.

### Aufgaben

- Sicherheits-Header über `createSecurityHeadersMiddleware()`: erzwungene CSP mit einer Script-Nonce pro Response, die in `index.html` eingefügt wird, `connect-src` beschränkt auf die Origins aus der Laufzeit-`CONFIG` und `CSP_CONNECT_SRC_EXTRA`, `X-Powered-By` deaktiviert, Fehler als Klartext ohne Stack-Traces
- Registrierung der Laufzeitkonfiguration über `registerRuntimeConfigEndpoint(app)` (`/config`)
- Erkennung der Sprache aus dem URL-Präfix, aus `Accept-Language` oder aus `DEFAULT_LOCALE`
- Auslieferung der Angular-Browser-Bundles je Sprache als statische Dateien
- SPA-Fallback: Routen, die keine Dateien sind, erhalten `index.html` für das clientseitige Routing
- Monaco-Assets unter `assets/monaco`: Der Browser fordert den gebündelten Editor (`min/vs`) an, wenn der erste Code-Editor angezeigt wird, nie beim Laden der Seite. Ebenso wird ApexCharts erst mit dem ersten Diagramm geladen.

### Umgebungsvariablen (Server)

| Variable                | Standard                                                 | Zweck                                              |
| ----------------------- | -------------------------------------------------------- | -------------------------------------------------- |
| `HOST`                  | `127.0.0.1` (Image: `0.0.0.0`)                           | Bind-Adresse                                       |
| `PORT`                  | `4202` im generischen Server; **4202** in Docker Compose | Port, auf dem der Server lauscht                   |
| `DEFAULT_LOCALE`        | `en`                                                     | Ersatzsprache                                      |
| `CSP_ENFORCE`           | `true`                                                   | `false` sendet die CSP nur im Report-only-Modus    |
| `CSP_CONNECT_SRC_EXTRA` | API-Origin                                               | Erlaubt API und WebSocket in `connect-src` der CSP |

Lokal nutzt `nx serve` den Angular-Entwicklungsserver auf Port **4202** ohne Express, sofern Sie nicht bauen und `serve-server` ausführen.

## Konfiguration

### Umgebung zur Build-Zeit

Entwicklungs-Builds ersetzen `environment.ts` durch `environment.billing-console.ts` in `@forepath/decabill/frontend/util-configuration`:

```typescript
billing: {
  tenantId: 'decabill',
  urls: {
    restApi: 'http://localhost:3200/api',
    frontend: 'http://localhost:4202',
    websocket: 'http://localhost:3200/socket/billing', // or { default, projects }
  },
},
authentication: {
  config: { type: 'users', disableSignup: false },
  marketing: /* brand copy */,
},
```

In der Produktion wird `environment.billing-console.production.ts` verwendet. Stimmen Sie `authentication.config.type` auf `AUTHENTICATION_METHOD` im Backend ab. Verwenden Sie für `mtls` die Angabe `config: { type: 'mtls' }` (optional `assertionLifetimeSeconds`, `audience`): Die Anmeldeseite fragt dann statt eines API-Schlüssels nach einer PEM-Datei mit dem Client-Zertifikat (siehe [Authentifizierung](../features/authentication.md#mtls-authentifizierung-client-zertifikat)).

Fehlt `billing.urls.websocket.projects`, leitet die Console den Wert über `resolveApiWebsocketUrl` aus der primären WebSocket-URL ab (dabei wird `/socket/billing` durch `/socket/projects` ersetzt).

### Docker-Image

**Image**: `ghcr.io/forepath/decabill-billing-console-server:latest`

Lokal bauen:

```bash
nx run decabill-frontend-billing-console:container-image
```

Compose-Datei: `apps/decabill/frontend-billing-console/docker-compose.yaml`

## NgRx-State-Slices

Die Routen-Provider registrieren Facades und Reducer für:

- `subscriptions`, `subscriptionServerInfo`, `servicePlans`, `serviceTypes`
- `invoices`, `customerProfile`, `backorders`, `availability`
- `adminBilling`, `adminInvoiceManager`, `adminCustomerProfiles`, `adminProjects`
- `projects`, `projectTickets`, `projectMilestones`, `projectTimeEntries`
- `billingDashboardSocket` (Lebenszyklus der WebSocket-Verbindung und Status-Payloads)
- `projectBoardSocket` (Lebenszyklus des Namespace `projects` und Board-Ereignisse)

Die Effects rufen den HTTP-Client und den Socket-Dienst des Billing Managers auf; die vollständige Liste der Effects finden Sie in `billing-console.routes.ts` und im Ordner `parts`.

## Befehle für die Entwicklung

```bash
# Dev server (port 4202)
nx serve decabill-frontend-billing-console

# Production build (localized)
nx build decabill-frontend-billing-console

# SSR server after build
nx run decabill-frontend-billing-console:serve-server

# Unit tests
nx test decabill-frontend-billing-console
```

## Docker Compose

```bash
cd apps/decabill/frontend-billing-console
docker compose up -d
```

Stellen Sie sicher, dass `CSP_CONNECT_SRC_EXTRA` die vom Browser erreichbare Origin des Billing Managers enthält (z. B. `http://host.docker.internal:3200` unter Docker Desktop).

## Weiterführende Dokumentation

- **[Backend Billing Manager](./backend-billing-manager.md)** API- und WebSocket-Endpunkte
- **[Authentifizierung](../features/authentication.md)** Anmeldemethoden
- **[Dashboard und Serversteuerung](../features/dashboard-and-server-control.md)** Verhalten der Übersicht
- **[Echtzeitstatus](../features/real-time-status.md)** WebSocket-Ereignisse
- **[Projekte](../features/projects.md)** Zuweisung, CRUD und Zeitabrechnung
- **[Projekt-Board](../features/project-board.md)** Live-Board und WebSocket `projects`
- **[Erste Schritte](../getting-started.md)** Lokale Einrichtung
- **[Docker-Bereitstellung](../deployment/docker-deployment.md)** Bereitstellung in Containern

---

_Die Schemas der HTTP-Requests finden Sie in der **[API-Referenz](../api-reference/README.md)**._

## Lizenz

Diese Anwendung steht unter der **Business Source License 1.1 (BUSL-1.1)** mit einem Additional Use Grant.

Copyright (c) 2025 IPvX UG (haftungsbeschränkt)

Die BUSL erlaubt die nicht produktive Nutzung sowie eine eingeschränkte produktive Nutzung gemäß dem Additional Use Grant (in der Regel für Organisationen unterhalb der Schwelle „Total Finances“ auf der [Preisseite von Decabill](https://decabill.com/pricing)). Nach dem Change Date (drei Jahre nach dem Veröffentlichungsdatum) geht die Lizenz in die **AGPL-3.0** über.

Den vollständigen Text finden Sie in der LICENSE-Datei im Verzeichnis der Billing-Console-App; die Aufteilung der Lizenzen im Produkt beschreibt [Lizenzierung](../README.md#lizenzierung). Alternative kommerzielle Lizenzen: [decabill.com](https://decabill.com).
