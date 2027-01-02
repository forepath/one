<!-- nav: API-Referenz -->

# API-Referenz

Vollständige API-Spezifikationen für den Decabill Billing Manager. Die Spezifikationen werden als OpenAPI 3.1.0 (HTTP REST) und AsyncAPI 3.0.0 (WebSocket-Gateways) veröffentlicht.

## HTTP-API des Billing Managers

Der Billing Manager stellt alle Vorgänge zu Abrechnung, Abonnements, Rechnungen, Katalog und Administration per HTTP auf Port **3200** mit dem globalen Präfix **`/api`** bereit.

### OpenAPI-Spezifikation

**Spezifikationsdatei**: [openapi.yaml](/spec/billing-manager/openapi.yaml)

- **Im Swagger Editor ansehen**: [Im Swagger Editor öffnen](https://editor.swagger.io/?url=https://docs.decabill.com/spec/billing-manager/openapi.yaml)
- **Herunterladen**: [openapi.yaml](/spec/billing-manager/openapi.yaml)

Maßgebliche Quelle im Monorepo: `libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml`. Bereiche und Contributors ergänzen eigene Dateien in `src/spec/`, der Build führt sie zusammen.

Die HTTP-API umfasst:

- **Öffentliche Angebote** Planlisten ohne Authentifizierung für Marketingseiten
- **Servicekatalog** Servicetypen, Tarife und Skripte (Administration)
- **Abonnements und Nachbestellungen** Bestellen, kündigen, fortsetzen, erneut versuchen und Verfügbarkeit prüfen
- **Kundenprofil** Abrechnungsdaten im Self-Service
- **Rechnungen und offene Posten** Ausstellen, Vorschau, Herunterladen, Stornieren, Bezahlen und Sammeln bis zum Abrechnungstag
- **Abrechnungsverwaltung** Manuelle Rechnungen, Kundenprofile, Statistiken, Audit-Logs, „Jetzt abrechnen“
- **Projekte** Lesezugriff für Kunden auf Projekte, CRUD für Administratoren, Tickets, Meilensteine und Zeiteinträge im Board, Abrechnung von Zeiten
- **Authentifizierung und Benutzer** Anmeldung, Registrierung und Benutzerverwaltung bei `AUTHENTICATION_METHOD=users`
- **Stripe-Webhook** Verarbeitung signierter Zahlungsereignisse
- **Konfiguration** `GET /config` für Einstellungen, die für Betreiber sichtbar sind

### Authentifizierung

Sofern ein Vorgang nicht als öffentlich dokumentiert ist, ist eine Authentifizierung erforderlich:

- **Bearer-JWT** bei integrierten Benutzern
- **Bearer-OIDC-Access-Token** bei `oidc` (eine SAML-Anmeldung liefert ein JWT für die App-Sitzung, das wie im Modus `users` verwendet wird)
- **Statischer Schlüssel als Bearer oder ApiKey** bei `AUTHENTICATION_METHOD=api-key`

Senden Sie in mandantenfähigen Bereitstellungen bei jedem Request den Header **`X-Tenant`** mit. Ungültige Mandanten-IDs führen zu **400**.

Siehe **[Authentifizierung](../features/authentication.md)**.

### Schutz vor Überschreiben

Einträge, die Sie bearbeiten können, enthalten eine `version`. Bei Dokumenten, Dokumentvorlagen und Bausteinen heißt sie `entryVersion`, weil deren `version` die veröffentlichte ist. Senden Sie diese beim Ändern oder Löschen im Header **`X-Entry-Version`** zurück. Hat inzwischen jemand anderes den Eintrag geändert, wird nichts gespeichert. Die Antwort ist dann **409** mit dem Code `ENTRY_CHANGED` und dem aktuellen Eintrag. Ohne den Header wird nichts verglichen, bestehende Integrationen funktionieren also weiter. Welche Routen den Header unterstützen, steht in der OpenAPI-Spezifikation.

Der Code `ENTRY_BUSY` bedeutet, dass eine andere Änderung am selben Eintrag ungewöhnlich lange dauert. Versuchen Sie es kurz danach erneut.

### Manuelle Rechnungen und Kundenprofile in der Administration

CRUD-Vorgänge für manuelle Rechnungen und Abrechnungsprofile von Kunden sind in OpenAPI unter den Pfaden **`/admin/billing/*`** dokumentiert.

Produktbezogene Anleitung: **[Abrechnungsverwaltung](../features/billing-administration.md)**

### Shop und Bestellungen

Shop-Katalog für Kunden (`/shop/articles`, `/shop/plan-articles/{planId}`, `catalog:read`), Artikelbestellungen (`/article-orders`, `orders:read` / `orders:write`), Lieferadressen (`/customer-profile/delivery-addresses`, `customer_profile:*`), Artikelbestellungen in der Administration (`/admin/billing/article-orders`, `orders:admin`), Bestätigung von Planbestellungen (`/admin/billing/subscriptions/{id}/confirm|decline`, `subscriptions:admin`) und Artikelbilder (`/admin/billing/inventory/articles/{articleId}/images`, `inventory:admin`). Siehe [Shop und Bestellungen](../features/shop-and-orders.md).

Warenkorb und Checkout (`/cart`, `/cart/summary`, `/cart/items[/{id}]`, `/cart/promotion-code`, `/cart/items/{id}/promotion-code`, `cart:read` / `cart:write`; `POST /cart/checkout` benötigt bei Aufruf mit einem Token zusätzlich `orders:write` für Artikel und `subscriptions:write` für Pläne). Siehe [Warenkorb und Kasse](../features/cart-and-checkout.md).

Sendungen (`/shipments`, `orders:read`; Administration `/admin/billing/shipments`, `inventory:admin`): Offene Sendungen fassen angenommene Entnahmeanforderungen eines Kunden und Ziels zusammen. Beim Versand werden Versanddienstleister und Sendungsnummer erfasst und der Kunde benachrichtigt. Siehe [Sendungen](../features/shipments.md).

Nachbestellungen in der Administration (`/admin/billing/backorders`, `subscriptions:admin` + `orders:admin`; erneuter Versuch für Artikel per `POST /admin/billing/article-orders/{id}/retry`, `orders:admin`): offene Tarif-Nachbestellungen und zurückgestellte Artikelbestellungen aller Kunden. Siehe [Nachbestellungen](../features/backorders.md#admin-api).

Anbieterpreise (`GET /service-plan-prices/{planId}`, `GET /service-plan-prices/changes?planId=`, Scope `catalog:admin`, Administratoren und Manager): gespeicherte Preise je Provider, Region und Servertyp sowie ein Probelauf der nächsten Neuberechnung. Siehe [Automatische Preisneuberechnung](../features/automatic-price-recalculation.md#preise-prüfen). Servertypen und Betriebssystem-Images nehmen optional `region` entgegen (`GET /service-types/providers/{providerId}/server-types`, `/os-images`), nötig bei Vultr, Akamai (Linode), AWS, Azure und dataforest.

### REST-API für Projekte

Projekt-Endpunkte tragen in OpenAPI die Tags **`Projects`**, **`Project Board`** und **`Admin Billing`**:

| Zielgruppe     | Beispielpfade                                                            | Hinweise                                             |
| -------------- | ------------------------------------------------------------------------ | ---------------------------------------------------- |
| Kunde          | `GET /projects`, `GET /projects/{projectId}/summary`                     | Nur zugewiesene Projekte; nur Lesezugriff            |
| Board          | `GET/POST /projects/{projectId}/tickets`, `/milestones`, `/time-entries` | Schreiben durch Administratoren; Kunden kommentieren |
| Administration | `GET/POST/DELETE /admin/billing/projects`, `POST .../bill-time`          | CRUD und Abrechnung von Zeiten                       |

#### Zeiteinträge

| Methode | Pfad                                               | `operationId`            | Authentifizierung                                               |
| ------- | -------------------------------------------------- | ------------------------ | --------------------------------------------------------------- |
| GET     | `/projects/{projectId}/time-entries`               | `listProjectTimeEntries` | `time_entries:read` (zugewiesene Kunden und Administratoren)    |
| POST    | `/projects/{projectId}/time-entries`               | `createProjectTimeEntry` | `time_entries:admin`                                            |
| POST    | `/projects/{projectId}/time-entries/{timeEntryId}` | `updateProjectTimeEntry` | `time_entries:admin`; abgerechnete Einträge sind unveränderlich |
| DELETE  | `/projects/{projectId}/time-entries/{timeEntryId}` | `deleteProjectTimeEntry` | `time_entries:admin`; abgerechnete Einträge sind unveränderlich |

Die Liste unterstützt die Query-Parameter `limit`, `offset` und optional `ticketId`.

#### Vertragspflege (zurückgestellte Lücken, P0.1)

In Nest umgesetzt, in OpenAPI aber bewusst **noch nicht** ausgeführt (intern oder nicht für Partner bestimmt):

| Methode | Pfad                                                          | Grund                                |
| ------- | ------------------------------------------------------------- | ------------------------------------ |
| GET     | `/service-plans/{id}/order-provisioning-options`              | Interne Bereitstellungsoberfläche    |
| POST    | `/admin/billing/customer-profiles/{id}/vat-id/revalidate`     | Betriebswerkzeug für Administratoren |
| POST    | `/admin/billing/customer-profiles/{id}/vat-id/mark-validated` | Betriebswerkzeug für Administratoren |

OpenAPI dokumentiert außerdem zusammengesetzte Schnittstellen ohne Controller in `feature-billing-manager` (Authentifizierung und Benutzer aus Identity, wenn gebündelt; CRUD für Webhooks in der Administration; OTel-Metriken). Diese Vorgänge bleiben veröffentlicht; löschen Sie sie nicht ohne Hinweis auf die Abkündigung. Kosmetische Unterschiede bei Parameternamen, etwa `:id` in Nest gegenüber `{projectId}`/`{ticketId}` in OpenAPI, sind zurückgestellt.

Produktbezogene Anleitungen: **[Projekte](../features/projects.md)** und **[Projekt-Board](../features/project-board.md)**

### Inkompatible Änderung: Cloud-Init-Konfigurationen heißen jetzt Skripte

- `/cloud-init-configs` und `/cloud-init-configs/{id}` heißen jetzt `/scripts` und `/scripts/{id}` (die alten Routen entfallen).
- `/service-plans/{id}/cloud-init-configs/{configId}/order-fields` heißt jetzt `/service-plans/{id}/scripts/{scriptId}/order-fields`.
- Bestell-, Warenkorb- und Tarifkonfigurationen verwenden `scriptId` / `scriptIds` statt `cloudInitConfigId` / `cloudInitConfigIds`; Add-ons verwenden `implementationType: script` statt `cloud_init_script`; Service-Tabs verwenden `source: script` statt `cloud-init`; Servicedetails liefern `scriptDelivery` statt `cloudInitDelivery`.
- Die öffentliche Payload-Route ist `/public/scripts/payloads/{payloadId}`; `/public/cloud-init/payloads/{payloadId}` bleibt als veralteter Alias für Server bestehen, die noch mit einem älteren Startskript booten.

## WebSocket-Gateways des Billing Managers

Der Billing Manager betreibt Socket.IO auf dem gemeinsamen HTTP-Port **3200** (Standard) mit zwei Namespaces (`/socket/billing`, `/socket/projects`). Engine.IO-Pfad `/socket.io/`; REST `/api/`.

Eine Authentifizierung mit statischem API-Schlüssel reicht für die Streams von Dashboard und Projekt-Board **nicht** aus. Verbindungen erfordern ein JWT eines Endbenutzers (users / SAML) oder eine OIDC-Identität, entsprechend den REST-Regeln für die Abrechnung.

### AsyncAPI-Spezifikation

**Spezifikationsdatei**: [asyncapi.yaml](/spec/billing-manager/asyncapi.yaml)

- **In AsyncAPI Studio ansehen**: [In AsyncAPI Studio öffnen](https://studio.asyncapi.com/?url=https://docs.decabill.com/spec/billing-manager/asyncapi.yaml)
- **Herunterladen**: [asyncapi.yaml](/spec/billing-manager/asyncapi.yaml)

Maßgebliche Quelle im Monorepo: `libs/domains/decabill/backend/feature-billing-manager/spec/asyncapi.yaml`. Bereiche und Contributors ergänzen eigene Dateien in `src/spec/`, der Build führt sie zusammen.

### Dashboard-Status (`billing`)

| Richtung         | Ereignis                     | Beschreibung                                                                                     |
| ---------------- | ---------------------------- | ------------------------------------------------------------------------------------------------ |
| Client an Server | `subscribeDashboardStatus`   | Startet die regelmäßige Abfrage des Status bereitgestellter Server für den angemeldeten Benutzer |
| Client an Server | `unsubscribeDashboardStatus` | Beendet die regelmäßige Abfrage für diesen Socket                                                |
| Server an Client | `dashboardStatusUpdate`      | Regelmäßiger Status-Payload (gleiche Struktur wie REST server-info)                              |
| Server an Client | `error`                      | Anwendungsfehler, die nur den auslösenden Socket betreffen                                       |

Namespace: **`socket/billing`** (Umgebungsvariable: `WEBSOCKET_NAMESPACE`).

Übergeben Sie **`X-Tenant`** in den Handshake-Metadaten (`auth.tenantId` in Browser-Clients, `extraHeaders` in Node-Clients).

Siehe **[Echtzeitstatus](../features/real-time-status.md)**.

### Namespace für das Projekt-Board (`projects`)

| Richtung         | Ereignis                                                                                                                                                                                | Beschreibung                                                      |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Client an Server | `setProject`                                                                                                                                                                            | Tritt nach der Zugriffsprüfung dem Raum `project:{projectId}` bei |
| Server an Client | `setProjectSuccess`                                                                                                                                                                     | Bestätigung für den auslösenden Socket                            |
| Server an Client | `ticketUpsert`, `ticketRemoved`, `ticketCommentCreated`, `ticketActivityCreated`, `milestoneUpsert`, `milestoneRemoved`, `timeEntryUpsert`, `timeEntryRemoved`, `projectSummaryChanged` | Broadcasts an den Raum nach Änderungen per REST                   |
| Server an Client | `error`                                                                                                                                                                                 | Anwendungsfehler, die nur den auslösenden Socket betreffen        |

Namespace: **`socket/projects`** (Umgebungsvariable: `PROJECTS_WEBSOCKET_NAMESPACE`).

Siehe **[Projekt-Board](../features/project-board.md)**.

### Namespace für Live-Benachrichtigungen (`notifications`)

| Richtung          | Ereignis            | Beschreibung                                                                                                                       |
| ----------------- | ------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Server zum Client | `notification`      | Eine Live-Benachrichtigung (`type`, `severity`, `params` mit IDs, Namen und Anzahlen, `defaultMessage`)                            |
| Server zum Client | `notificationState` | Eine Änderung der gespeicherten Benachrichtigungen der Person (`{ action: 'read' \| 'read_all' \| 'removed' \| 'cleared', ids? }`) |

Namespace: **`socket/notifications`** (Umgebungsvariable: `NOTIFICATIONS_WEBSOCKET_NAMESPACE`). Nur interaktive Konsolensitzungen (persönliche Zugriffstoken, App-Token und der statische API-Schlüssel werden abgelehnt); die Räume werden serverseitig zugewiesen. Admins und Manager schalten Kundenereignisse mit `GET` / `PATCH /notification-preferences`. Den gespeicherten Verlauf (30 Tage, höchstens 500 pro Person) liefern `GET /in-app-notifications`, `POST /in-app-notifications/read` und `DELETE /in-app-notifications[/{id}]` (Scopes `notifications:read` / `notifications:write`); siehe [Benachrichtigungen](../features/notifications.md#gespeicherter-verlauf).

### Namespace für Live-Updates (`live`)

Die Konsole öffnet pro Browser-Tab eine Socket.IO-Verbindung zu **`socket/live`**. Ändert sich ein Eintrag, egal ob durch eine Person, einen Hintergrund-Job oder einen Webhook, bekommt die Konsole einen Hinweis und lädt den Eintrag über die REST-API neu. Inhalte laufen nie über diese Verbindung.

- **Client zu Server**: `watch` mit `{ watches: [{ area, id? }] }` ist die vollständige Liste dessen, was die offene Seite zeigt. Die Antwort nennt die Bereiche, die das Konto beobachten darf.
- **Server zu Client**: `changed` mit `{ changes: [{ area, id?, action }] }`, wobei `action` `created`, `updated` oder `deleted` ist. Ohne `id` haben sich mehrere Einträge des Bereichs geändert.
- **Zugriff**: Ein Konto erfährt nur von Einträgen, die es lesen darf. Zugriffstoken brauchen `websocket:live:read` und den Lese-Scope des Bereichs. Die Sitzung wird alle 30 Sekunden und direkt nach einer Rollenänderung oder Sperre geprüft.
- **Ohne Verbindung** laden offene Seiten alle 60 Sekunden neu.
- **Mehrere API-Prozesse** teilen die Hinweise über den Key-Value-Store.

## Die Spezifikationen verwenden

### Swagger Editor

Mit dem [Swagger Editor](https://editor.swagger.io/) können Sie:

- Endpunkte und Schemas interaktiv durchsuchen
- Request- und Response-Modelle validieren
- Client-Stubs oder Dokumentation exportieren

Laden Sie die Spezifikation über die oben genannte URL auf docs.decabill.com oder über den lokalen Pfad `/spec/billing-manager/openapi.yaml`, den der Build der Dokumentationsseite bereitstellt.

### AsyncAPI Studio

Mit [AsyncAPI Studio](https://studio.asyncapi.com/) können Sie:

- Nachrichtenflüsse des Dashboard-Sockets visualisieren
- Payload-Schemas von `dashboardStatusUpdate` untersuchen
- Das AsyncAPI-Dokument validieren

## Generiertes Client-Paket

Das Repository erzeugt aus der OpenAPI-Spezifikation einen TypeScript-Client auf Basis von Axios:

```bash
nx run decabill-backend-billing-manager:openapi-client-js
```

Veröffentlichtes npm-Paket (GitHub Packages): **`@forepath/decabill-billing-manager-client`**

Konfigurieren Sie den Scope `@forepath` in der `.npmrc`, um aus GitHub Packages zu installieren. Die Clients werden bei jedem Release neu erzeugt, damit sie zur Spezifikation passen. Die Ausgabe landet unter `dist/clients/billing-manager/js` (in `.gitignore` ausgeschlossen).

## Weiterführende Dokumentation

- **[Backend Billing Manager](../applications/backend-billing-manager.md)** Ports, Queue-Rollen und Bereitstellung
- **[Frontend Billing Console](../applications/frontend-billing-console.md)** So ruft die Oberfläche die API auf
- **[Datenfluss der Architektur](../architecture/data-flow.md)** Abläufe für HTTP, WebSocket, Stripe und Bereitstellung
- **[Funktionsübersicht](../features/README.md)** Verzeichnis der Produktfunktionen

---

_Die Variablen für die betriebliche Bereitstellung finden Sie unter **[Umgebungskonfiguration](../deployment/environment-configuration.md)**._
