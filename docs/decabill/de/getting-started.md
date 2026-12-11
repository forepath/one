<!-- nav: Erste Schritte -->

# Erste Schritte mit Decabill

Diese Anleitung zeigt Ihnen, wie Sie Decabill lokal ausführen, die Billing Console mit dem Billing Manager verbinden und sich zum ersten Mal anmelden.

## Voraussetzungen

Bevor Sie beginnen, benötigen Sie:

- **Node.js** 26.13.1 oder höher
- **Docker** und **Docker Compose** (empfohlen für Postgres, Valkey und Mailhog)
- **Git** (zum Klonen des Monorepos)
- **OIDC- oder SAML-Identity-Provider** (optional, für SSO in der Billing Console; [Plattform-Authentifizierung](../../../apps/shared/platform-authentication/README.md) betreibt Keycloak lokal)
- **Stripe-Testschlüssel** (optional, für Checkout- und Zahlungsabläufe)

Richtwerte für CPU, Arbeitsspeicher und Festplatte je Komponente (API, Worker, Scheduler, Frontends) finden Sie unter **[Systemanforderungen](./deployment/system-requirements.md)**. Checklisten zur Installationskapazität und Verifizierung enthält das **[Betriebshandbuch](./deployment/operator-runbook.md)**.

> **Lizenzierung**: Das Billing-Manager-Backend steht unter **AGPL-3.0**. Die Oberfläche der Billing Console steht unter **BUSL-1.1** mit einem Additional Use Grant. Details finden Sie unter [Anwendungen](./applications/README.md#lizenzierung).

## Installation

### Option 1: Docker Compose (empfohlen)

Am schnellsten starten Sie den vollständigen Backend-Stack und die SSR-Billing Console mit Docker Compose im jeweiligen Anwendungsverzeichnis.

#### Backend Billing Manager

```bash
git clone https://github.com/forepath/one.git
cd one/apps/decabill/backend-billing-manager

cp .start-containers.env.example .start-containers.env

# Local placeholder credentials are included; replace them before exposing the stack.

docker compose --env-file .start-containers.env up -d
```

Damit starten:

- PostgreSQL 16
- Valkey 9 oder Redis 7.2+ (standardmäßig Host-Port **6380**)
- Billing API (`QUEUE_ROLE=api`, HTTP **3200** einschließlich Socket.IO `/socket/billing` und `/socket/projects`)
- Billing Worker (`QUEUE_ROLE=worker`)
- Billing Scheduler (`QUEUE_ROLE=scheduler`)
- Mailhog zum lokalen Abfangen von E-Mails

Wenn Sie Backend-Code geändert haben, bauen Sie das API-Image vor dem ersten Compose-Lauf lokal:

```bash
cd one
nx run decabill-backend-billing-manager:api-container-image
```

#### Frontend Billing Console

In einem weiteren Terminal:

```bash
cd one/apps/decabill/frontend-billing-console
docker compose up -d
```

Der Console-Server lauscht standardmäßig auf **4202**. Setzen Sie `CSP_CONNECT_SRC_EXTRA` in der Compose-Datei, wenn der Browser die API nicht unter der Standard-URL des Billing Managers erreicht.

Hinweise für den produktionsnahen Einsatz von Compose finden Sie unter **[Docker-Bereitstellung](./deployment/docker-deployment.md)**.

### Option 2: Lokale Entwicklung mit Nx

Verwenden Sie Nx, wenn Sie beim Bearbeiten von TypeScript- oder Angular-Code Hot Reload nutzen möchten.

```bash
git clone https://github.com/forepath/one.git
cd one
npm install
```

Starten Sie Postgres und Valkey (per Docker-Einzeiler oder mit dem Compose-Stack des Billing Managers ohne die API-Container). Führen Sie anschließend aus:

```bash
# Terminal 1: billing manager (QUEUE_ROLE=all runs API, worker, and scheduler in one process)
cd apps/decabill/backend-billing-manager
cp .start-containers.env.example .env

# Set QUEUE_ROLE=all, VALKEY_PORT=6380 if Valkey is published on the host, and auth variables

nx serve decabill-backend-billing-manager

# Terminal 2: billing console (Angular dev server on port 4202)
cd apps/decabill/frontend-billing-console
nx serve decabill-frontend-billing-console
```

Für SSR-Parität mit der Produktion bauen Sie die Console und starten den Express-Server:

```bash
nx build decabill-frontend-billing-console
nx run decabill-frontend-billing-console:serve-server
```

Bull Board, Tests und Fehlerbehebung beschreibt **[Lokale Entwicklung](./deployment/local-development.md)**.

## Konfiguration

### Backend Billing Manager

Legen Sie die Datei `.env` in `apps/decabill/backend-billing-manager` an oder bearbeiten Sie sie. Mindesteinstellungen für den lokalen Betrieb:

```bash
# Database
DB_HOST=localhost
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=postgres
DB_DATABASE=postgres

# Valkey (6380 when using compose host mapping)
VALKEY_HOST=localhost
VALKEY_PORT=6380
VALKEY_KEY_PREFIX=decabill-billing

# Process role (local all-in-one)
QUEUE_ROLE=all

# Authentication (choose one method)
AUTHENTICATION_METHOD=api-key
STATIC_API_KEY=dev-api-key-123

# Or OIDC (any provider, e.g. local Keycloak):

# AUTHENTICATION_METHOD=oidc

# OIDC_ISSUER=http://localhost:8380/realms/platform

# OIDC_CLIENT_ID=billing-manager

# OIDC_CLIENT_SECRET=your-client-secret

# JWT_SECRET=your-jwt-secret-key

# Or SAML: AUTHENTICATION_METHOD=saml plus SAML_* (see Authentication docs)

# Or built-in users (default in local Angular environment):

# AUTHENTICATION_METHOD=users

# JWT_SECRET=your-jwt-secret

# DISABLE_SIGNUP=false

# Ports
PORT=3200
WEBSOCKET_NAMESPACE=socket/billing
PROJECTS_WEBSOCKET_NAMESPACE=socket/projects

# Multi-tenancy and console URL
TENANTS=decabill
BILLING_FRONTEND_URL=http://localhost:4202
CORS_ORIGIN=*

# Encryption (set before storing sensitive provider or SSH fields)
ENCRYPTION_KEY=

# Stripe (optional)
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
STRIPE_CHECKOUT_SUCCESS_URL=http://localhost:4202/invoices?payment=success
STRIPE_CHECKOUT_CANCEL_URL=http://localhost:4202/invoices?payment=cancel
```

Die vollständige Liste der Variablen finden Sie unter **[Umgebungskonfiguration](./deployment/environment-configuration.md)**.

### Frontend Billing Console

Lokale Angular-Builds verwenden `environment.billing-console.ts` in `@forepath/decabill/frontend/util-configuration`. Diese Datei verbindet die Console mit:

- REST-API: `http://localhost:3200/api`
- WebSocket: `http://localhost:3200/socket/billing`
- Frontend-URL: `http://localhost:4202`
- Standardmandanten-ID: `decabill`

Stimmen Sie `authentication.type` in der Environment-Datei auf `AUTHENTICATION_METHOD` im Backend ab. Das Docker-SSR-Image stellt die Laufzeitkonfiguration über den Express-Endpoint `/config` bereit. Siehe **[Frontend Billing Console](./applications/frontend-billing-console.md)**.

## Erste Anmeldung

Wählen Sie eine Authentifizierungsmethode, die zu Ihrer `.env` und zur Environment-Datei der Console passt.

### Option A: Statischer API-Schlüssel (`STATIC_API_KEY`)

Setzen Sie `AUTHENTICATION_METHOD=api-key` und einen nicht leeren `STATIC_API_KEY`. Der Billing Manager akzeptiert den Schlüssel bei jedem HTTP-Request:

```bash
curl -s -H "Authorization: Bearer dev-api-key-123" \
  -H "X-Tenant: decabill" \
  http://localhost:3200/api/config
```

Die Authentifizierung per API-Schlüssel gewährt Administratorzugriff auf die REST-Routen der Abrechnungsverwaltung. Sie liefert jedoch keine Endbenutzeridentität in der Oberfläche der Billing Console oder im WebSocket-Stream des Dashboards. Nutzen Sie diesen Weg, um die API zu prüfen, Automatisierungen auszuführen oder Skripte anzubinden, bevor Sie die interaktive Anmeldung konfigurieren.

Optional: Setzen Sie `STATIC_API_KEY_TENANT_ID`, um den Schlüssel an einen Mandanten zu binden. Siehe **[Mandantenfähigkeit](./features/multi-tenancy.md)**.

### Option B: OIDC oder SAML

1. Betreiben Sie einen Identity-Provider oder verbinden Sie sich mit einem (z. B. dem lokalen Keycloak aus der [Plattform-Authentifizierung](../../../apps/shared/platform-authentication/README.md)).
2. Setzen Sie im Billing Manager `AUTHENTICATION_METHOD=oidc` mit `OIDC_*` (oder `saml` mit `SAML_*`); siehe [Authentifizierung](./features/authentication.md).
3. Konfigurieren Sie die Laufzeitkonfiguration der Billing Console: `{ "type": "oidc", "issuer", "clientId" }` oder `{ "type": "saml" }`.
4. Öffnen Sie `http://localhost:4202/login` und schließen Sie die Anmeldung ab.

Der erste in einen Mandanten synchronisierte Benutzer erhält die Administratorrolle. Alle weiteren synchronisierten Benutzer erhalten die Standardrolle „Benutzer“.

### Option C: Integrierte Benutzerverwaltung (üblicher lokaler Standard)

Wenn `AUTHENTICATION_METHOD=users` gesetzt ist und `authentication.type` der Console `users` lautet:

1. Öffnen Sie `http://localhost:4202/register` und legen Sie ein Konto an (sofern nicht `DISABLE_SIGNUP=true` gesetzt ist).
2. Bestätigen Sie Ihre E-Mail-Adresse, wenn Sie dazu aufgefordert werden (die Mailhog-Oberfläche läuft beim Compose-Stack des Billing Managers auf Port **8026**).
3. Melden Sie sich unter `http://localhost:4202/login` an.

Der erste registrierte Benutzer jedes Mandanten wird automatisch bestätigt und erhält die Administratorrolle. Spätere Benutzer müssen ihre E-Mail-Adresse ggf. bestätigen.

Abläufe, Rollen und Sicherheitshinweise beschreibt **[Authentifizierung](./features/authentication.md)**.

## Stack überprüfen

Nach der Anmeldung (Benutzer, OIDC oder SAML) oder der Prüfung per API-Schlüssel:

1. Öffnen Sie **Dashboard** unter `/dashboard`, um Abonnements und Serverstatus zu sehen.
2. Öffnen Sie **Bestellungen** unter `/orders`, um Tarife (Tab **Abonnements**) oder Shop-Artikel (Tab **Waren**) zu bestellen; Administratoren verwalten Katalog und Lagerbestand unter **Administration**.
3. Öffnen Sie **Abrechnung** unter `/invoices` für den Abrechnungsverlauf und, falls konfiguriert, den Stripe-Checkout.
4. Administratoren öffnen die Routen unter **Administration** für Servicetypen, Tarife, manuelle Abrechnung und Kundenprofile.

Prüfen Sie die WebSocket-Aktualisierungen des Dashboards auf der Übersichtsseite, während Sie als Endbenutzer angemeldet sind (nicht bei reiner Authentifizierung per API-Schlüssel).

## Nächste Schritte

1. **[Systemübersicht](./architecture/system-overview.md)** zur zweistufigen Architektur
2. **[Mandantenfähigkeit](./features/multi-tenancy.md)**, wenn Sie mehr als einen Mandanten betreiben
3. **[Abonnements](./features/subscriptions.md)**, um einen Tarif zu bestellen
4. **[Abrechnungsverwaltung](./features/billing-administration.md)** für manuelle Rechnungen und Betreiber-Dashboards
5. **[API-Referenz](./api-reference/README.md)** für die OpenAPI- und AsyncAPI-Spezifikationen

## Fehlerbehebung

- Datenbank- oder Valkey-Fehler: siehe **[Lokale Entwicklung](./deployment/local-development.md)**.
- Portkonflikte: Billing API **3200**, Console **4202**, Valkey-Host **6380**.
- Migrationen laufen nur, wenn `QUEUE_ROLE` den Wert `api` oder `all` hat. Stellen Sie sicher, dass mindestens ein Prozess mit API-Rolle gestartet ist.

---

_Für Bereitstellungen über die lokale Entwicklung hinaus siehe **[Produktions-Checkliste](./deployment/production-checklist.md)**._
