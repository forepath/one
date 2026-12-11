<!-- nav: Architektur -->

# Dokumentation der Architektur

Dieser Abschnitt behandelt die Architekturprinzipien, Muster und strukturellen Entscheidungen, die dem Abrechnungsprodukt Decabill zugrunde liegen. Wenn Sie diese Konzepte kennen, fällt es Ihnen leichter, Abonnements, Rechnungsstellung und die optionale Bereitstellung von Infrastruktur bereitzustellen, zu integrieren und zu betreiben.

## Übersicht

Decabill folgt einer **zweistufigen Architektur**, die die Oberfläche für Kunden und Administratoren von den Backend-Diensten der Abrechnung trennt:

- **Frontend Billing Console** für Self-Service und Administration
- **Backend Billing Manager** für HTTP-API, Hintergrund-Jobs, Zahlungen und Bereitstellung

Der Stack baut auf Folgendem auf:

- **Domänengetriebene Module** in `@forepath/decabill/backend` und `@forepath/decabill/frontend`
- **REST-basierte HTTP-APIs** für synchrone Abrechnungsvorgänge
- **Socket.IO** für das Streaming des Serverstatus im Dashboard und des Projekt-Boards
- **PostgreSQL** für dauerhafte Abrechnungs- und Identitätsdaten
- **Valkey und BullMQ** für Scheduler, Worker und wiederkehrende Jobs
- **Stripe** (und optionale dynamische Zahlungs-Plugins) für Checkout und Webhooks

## Aufbau der Dokumentation

### [Systemübersicht](./system-overview.md)

Architektur im Überblick und Beziehungen zwischen den Komponenten:

- Zweistufiger Aufbau aus Console und Manager
- Kommunikationsmuster zwischen Browser, API und Datenspeichern
- Visuelle Architekturdiagramme

### [Komponenten](./components.md)

Detaillierte Beschreibung der Laufzeitkomponenten:

- Frontend Billing Console (Angular SSR und Express)
- Backend Billing Manager (NestJS, Queue-Rollen, Gateways)
- PostgreSQL, Valkey, Stripe und externe Cloud-Provider

### [Datenfluss](./data-flow.md)

Kommunikationsmuster und durchgängige Abläufe:

- HTTP REST für CRUD, Start des Checkouts und Administrationsvorgänge
- Regelmäßige Abfrage des Dashboard-Status per WebSocket (Namespace `billing`)
- Broadcasts des Projekt-Boards per WebSocket (Namespace `projects`)
- Stripe-Weiterleitung und Abgleich per Webhook
- Bereitstellung von Abonnements und erneute Versuche für Nachbestellungen

## Zentrale Architekturkonzepte

### Zweistufige Architektur

1. **Präsentationsschicht** Angular Billing Console mit NgRx-State, lokalisiertem SSR und statischem Hosting über Express
2. **Anwendungsschicht** NestJS Billing Manager mit TypeORM, BullMQ-Workern und Provider-Integrationen

Einen separaten Billing Controller gibt es nicht. Die Console kommuniziert direkt mit der API und dem WebSocket-Gateway des Billing Managers.

### Prozessrollen der Queue

Das Programm des Billing Managers läuft in einem von vier **QUEUE_ROLE**-Modi:

| Rolle       | HTTP-API | Migrationen | Wiederkehrende Scheduler | BullMQ-Worker | Bull Board       |
| ----------- | -------- | ----------- | ------------------------ | ------------- | ---------------- |
| `api`       | Ja       | Ja          | Nein                     | Nein          | Optional         |
| `worker`    | Nein     | Nein        | Nein                     | Ja            | Nein             |
| `scheduler` | Nein     | Nein        | Ja                       | Nein          | Nein             |
| `all`       | Ja       | Ja          | Ja                       | Ja            | Optional (lokal) |

Docker Compose für die Produktion teilt `api`, `worker` und `scheduler` auf getrennte Container auf, die sich ein Image teilen (`decabill-billing-api`).

### Authentifizierung und Mandantenfähigkeit

- HTTP und WebSocket akzeptieren je nach `AUTHENTICATION_METHOD` JWT (Sitzungen aus users / SAML), OIDC-Access-Tokens oder einen statischen API-Schlüssel
- Der optionale Header `X-Tenant` grenzt die Daten je Mandant ab (Erlaubnisliste `TENANTS`)
- Der Dashboard-WebSocket erfordert eine Abrechnungsidentität eines Endbenutzers (ein API-Schlüssel allein genügt nicht)

Siehe **[Authentifizierung](../features/authentication.md)** und **[Mandantenfähigkeit](../features/multi-tenancy.md)**.

### Zustandsverwaltung

- **Frontend** NgRx-Facades und -Effects für Abonnements, Rechnungen, Abrechnungsverwaltung, Projekte sowie den State des Dashboard-Sockets und des Projekt-Board-Sockets
- **Backend** PostgreSQL als maßgebliche Datenquelle; Valkey für Job-Queues; Timer für Socket-Abonnements im Arbeitsspeicher für die regelmäßige Abfrage des Dashboards; Broadcasts in Räume des Projekt-Boards

## Weiterführende Dokumentation

### Erste Schritte

- **[Erste Schritte](../getting-started.md)** Lokale Einrichtung und erste Anmeldung

### Funktionen

- **[Abonnements](../features/subscriptions.md)** Bestellung und Lebenszyklus
- **[Rechnungen](../features/invoices.md)** Offene Posten, PDFs und Zahlung
- **[Zahlungsabwicklung](../features/payment-processing.md)** Stripe-Checkout und Webhooks
- **[Server-Bereitstellung](../features/server-provisioning.md)** Cloud-init-Stacks für geeignete Pläne
- **[Echtzeitstatus](../features/real-time-status.md)** Verhalten des Dashboard-WebSockets
- **[Projekte](../features/projects.md)** Kunden zugewiesene Arbeit und Zeitabrechnung
- **[Projekt-Board](../features/project-board.md)** Verhalten des WebSockets für das Live-Board

### Bereitstellung

- **[Lokale Entwicklung](../deployment/local-development.md)** Einrichtung mit Nx und Compose
- **[Docker-Bereitstellung](../deployment/docker-deployment.md)** Container-Images und Dienste
- **[Hintergrund-Jobs](../deployment/background-jobs.md)** BullMQ-Koordinatoren und Einzel-Jobs
- **[Umgebungskonfiguration](../deployment/environment-configuration.md)** Vollständige Referenz der Umgebungsvariablen

### Anwendungen

- **[Frontend Billing Console](../applications/frontend-billing-console.md)** Angular-SSR-Console für Kunden und Administratoren
- **[Backend Billing Manager](../applications/backend-billing-manager.md)** NestJS-API, Jobs, Bereitstellung und WebSockets

## Architekturprinzipien

### Skalierbarkeit

- Skalieren Sie **worker**-Container horizontal, um den Job-Durchsatz zu erhöhen
- Betreiben Sie je Valkey-Namespace genau einen **scheduler**, der die wiederkehrenden Koordinatoren registriert
- Skalieren Sie **api**-Container hinter einem Load Balancer; der WebSocket-Port erfordert ggf. Sticky Sessions oder ein eigenes Gateway

### Wartbarkeit

- Die fachliche Logik liegt in `libs/domains/decabill/backend/feature-billing-manager` und in Frontend-Bibliotheken, die die Apps einbinden
- Die Spezifikationen für OpenAPI und AsyncAPI bilden den Vertrag für HTTP und WebSocket-Ereignisse (Namespaces `billing` und `projects`)

### Sicherheit

- Serverseitige Validierung aller Eingaben zur Abrechnung
- Verschlüsselung ruhender Daten für sensible Snapshots von Abonnements und Nachbestellungen (`ENCRYPTION_KEY`)
- Rate Limiting und CORS für HTTP; CSP für die SSR-Console

Dokumentation mit Blick auf Compliance finden Sie unter **[Sicherheit](../security/README.md)**.

### Zuverlässigkeit

- Das Muster aus Koordinator- und Einzel-Jobs verhindert, dass aufwendige Arbeit über Mandanten hinweg doppelt ausgeführt wird
- Die Scheduler für erneute Versuche bei Nachbestellungen und für die Abonnementabrechnung fangen vorübergehende Fehler bei Providern ab
- Stripe-Webhooks werden idempotent und mit Mandantenmetadaten verarbeitet

---

_Die API-Verträge finden Sie in der **[API-Referenz](../api-reference/README.md)**._
