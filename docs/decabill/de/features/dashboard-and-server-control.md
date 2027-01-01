<!-- nav: Dashboard und Serversteuerung -->

# Dashboard und Serversteuerung

Übersicht der Abonnements für Kunden mit Live-Serverstatus und Aktionen zum Ein- und Ausschalten der bereitgestellten Infrastruktur.

## Übersicht

Die Seite **Dashboard** der Billing Console (`/dashboard`) hat bis zu drei Tabs: **Übersicht** (Standard), **Dienste** (`?tab=services`, unten beschrieben) und **Module** (`?tab=modules`, nur wenn der Kunde Add-ons mit eigener Seite hat).

Der Tab **Dienste** listet aktive Abonnements mit bereitgestellten Positionen auf (`active`, `pending_cancel`, `pending_withdrawal`, `pending_instant_cancel` und andere nicht abschließende aktive Status). Instanzen bleiben dort, bis ihre Bereitstellung aufgehoben ist (`canceled` oder Provider-Referenz entfernt). Für jede Position sehen Benutzer Hostname, FQDN, IP-Adressen, den Status beim Provider sowie Schaltflächen zum Starten, Stoppen oder Neustarten des Cloud-Servers.

Statusaktualisierungen kommen, sofern konfiguriert, über den WebSocket für den [Echtzeitstatus](./real-time-status.md), andernfalls per REST-Polling über `GET .../server-info`.

## Übersichtsseite

### Übersichtsleiste

Der Seitenkopf enthält die Schaltfläche **Bestellung aufgeben** (Warenkorbsymbol, rechts): Sie öffnet auf der Bestellseite die Auswahl der Bestellart (Abonnements oder Waren) und bleibt deaktiviert, bis das Abrechnungsprofil vollständig ist. Ist eine Statusseite konfiguriert (`cookieConsent.urls.status`), enthält der Seitenkopf zusätzlich die Schaltfläche **Servicestatus**, die sie in einem neuen Tab öffnet.

Aktive Tarife, aktive Projekte, Rückstände, **Ausstehende Lieferungen**, sowie offene und überfällige Rechnungen. Kundenprofil und Lieferadresse stehen im Tab **Übersicht** unter **Ihr Konto**.

**Ausstehende Lieferungen** zählt die noch ausstehenden Lieferungen des Kunden: eigene Warenbestellungen, die noch nicht versendet sind (warten auf Bestätigung, in Nachbestellung oder bestätigt), sowie eigene Sendungen, die unterwegs sind (versendet, aber noch nicht zugestellt). Der Eintrag verlinkt auf den Tab **Sendungen** der Bestellseite; die Zahl stammt aus `GET /api/shipments/summary` (`awaitingDelivery`, Scope `orders:read`, nur eigene Daten).

### Tab „Übersicht“

- **Heutige Aufgaben**: was der Kunde selbst erledigen kann, das Dringendste zuerst. Eine abgehakte Aufgabe ist bis Mitternacht in der Zeitzone des Kunden durchgestrichen. Besteht die Ursache weiter, ist sie am nächsten Tag wieder offen; ist die Ursache behoben, verschwindet sie ganz.
- **Ihr Konto**: eine Anzeige mit der aktuellen Stufe des Kundenkontos und darunter die Prüfungen dahinter, die dringendste zuerst. Jede Prüfung führt dorthin, wo sie geändert wird (siehe [Kontostatus](#kontostatus)).

| Bereich             | Aufgabe, wenn                                                                                                                                                                                                                    |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Rechnungen          | Überfällig oder in den nächsten sieben Tagen fällig (nicht, solange die automatische Abrechnung sie noch einzieht)                                                                                                               |
| Angebote, Dokumente | Ein Angebot wartet auf eine Entscheidung, ein Dokument auf die Unterschrift des Kunden                                                                                                                                           |
| Domains             | Der Inhaber ist noch nicht bestätigt, Nameserver fehlen                                                                                                                                                                          |
| Provider-Konten     | Die Zugangsdaten eines Cloud- oder DNS-Kontos des Kunden wurden abgelehnt                                                                                                                                                        |
| Dienste             | Malware-Funde, gestoppter Scanner, alte Signaturen, ausstehender Neustart oder Sicherheitsupdates, unterbrochene Interconnect-Verbindungen, nicht laufende Anwendungen, Backups fehlgeschlagen, überfällig oder ohne Speicherort |

Gesperrte Dienste erzeugen keine Dienstaufgaben. Die Aufgaben werden aus gespeicherten Daten berechnet; beim Öffnen des Dashboards wird weder ein Provider noch ein Server angefragt.

**Wer sieht was.** Die Aufgaben gehören immer zum eigenen Kundenkonto des angemeldeten Benutzers, unabhängig von seiner Rolle. Administratoren und Manager sehen die Aufgaben des Mandanten nur im [Aktionszentrum](./action-center.md), und was Kunden abhaken, erscheint dort nie.

API: `GET /api/customer-tasks`, `PUT` und `DELETE /api/customer-tasks/{type}/{itemId}/check` (Scopes `notifications:read` / `notifications:write`; Zugriffstoken sehen nur Aufgaben aus Daten, die ihre übrigen Scopes abdecken; Dienstaufgaben erfordern `subscriptions:read` und den Lese-Scope des Add-ons, z. B. `backups:read`).

**Aufgaben von Add-ons.** Ein Modul kann `getCustomerTasks` (`BillingAddonModule`) implementieren. Es erhält die eigenen Dienste des Benutzers mit aktivem Add-on und liefert Aufgaben, deren Typ mit dem Modulschlüssel beginnt, jeweils mit dem Lese-Scope (`scope`), den ein Zugriffstoken dafür braucht. Die Texte liefert der Contributor der Console über `customerTaskPresenters`.

### Kontostatus

Die Stufe ist der schlechteste Zustand unter den Prüfungen: **Handlungsbedarf**, **Bitte prüfen**, **Gut** (nur Empfehlungen) oder **Sehr gut** (alles in Ordnung). Nichts anderes beeinflusst sie; auch ein neuer Kunde ohne Vorgeschichte erreicht die beste Stufe.

| Prüfung                       | Empfohlen                                         | Bitte prüfen              | Handlungsbedarf                                                      |
| ----------------------------- | ------------------------------------------------- | ------------------------- | -------------------------------------------------------------------- |
| Kundenprofil                  |                                                   | Nicht vollständig         |                                                                      |
| Lieferadresse                 | Keine hinterlegt                                  |                           |                                                                      |
| Zwei-Faktor-Authentifizierung | Nur Codes per E-Mail oder keine Backup-Codes mehr | Aus                       |                                                                      |
| E-Mail-Adresse                |                                                   | Nicht bestätigt           |                                                                      |
| USt-IdNr.                     | Wird noch geprüft                                 | Ungültig                  |                                                                      |
| Rechnungen                    |                                                   | Überfällig                | Eine Mahnung wurde verschickt oder ein Inkassofall ist offen         |
| Automatische Abrechnung       | Aus                                               | Ein, ohne Zahlungsmethode | Der automatische Einzug einer noch offenen Rechnung wurde aufgegeben |

Offene Rechnungen, die noch nicht fällig sind, gelten als in Ordnung. Zwei-Faktor-Authentifizierung und E-Mail-Adresse werden nur bei Konten geprüft, die sich hier anmelden (nicht über OIDC oder SAML), die USt-IdNr. nur bei Geschäftskunden, die eine angegeben haben, und die automatische Abrechnung nur bei vollständigem Kundenprofil und einem Zahlungsanbieter, der sie unterstützt.

API: `GET /api/customer-account-standing` (Scopes `customer_profile:read` und `invoices:read` zusammen) liefert die Stufe und die Prüfungen des eigenen Kundenkontos des angemeldeten Benutzers, unabhängig von seiner Rolle. Der interne [Vertrauensscore](./customer-trust-score.md) wird weder verwendet noch angezeigt.

### Angezeigte Informationen

Pro Abonnementposition mit aktiver Bereitstellung:

- Titel von Abonnement und Tarif
- Bereitstellungsstatus
- Servername, öffentliche IP, Hostname und FQDN
- Name des Servicetyps aus dem Katalog (`serviceTypeName` aus den Abonnementpositionen bzw. dem Dashboard-Status)
- Vom Provider gemeldeter Betriebszustand (läuft, aus usw.)
- Schnelllinks zu Rechnungen und Abonnementdetails

### Schaltflächen für Serveraktionen

| Aktion        | Angezeigt, wenn                               | API                                 |
| ------------- | --------------------------------------------- | ----------------------------------- |
| Starten       | Der Server ist stoppbar oder aus              | `POST .../actions/start`            |
| Stoppen       | Der Server ist online                         | `POST .../actions/stop`             |
| Neu starten   | Der Server ist online                         | `POST .../actions/restart`          |
| SSH-Schlüssel | Instanz bereit; nach dem Anzeigen deaktiviert | `GET .../ssh-access-key` (einmalig) |

Während eine Aktion läuft, sind die Schaltflächen deaktiviert. Nach einer erfolgreichen Aktion lädt die Oberfläche die Serverinformationen per REST neu (oder wartet bei verbundenem Socket auf das nächste WebSocket-Update).

### Anzeigen des SSH-Zugangsschlüssels

1. Der Benutzer klickt in der Gruppe der Serveraktionen auf die Schlüssel-Schaltfläche.
2. Ein Bestätigungsdialog weist darauf hin, dass das Anzeigen den technischen Support für diesen Service einschränken kann und der Schlüssel nur einmal abgerufen werden kann.
3. Nach der Bestätigung liefert die API den privaten Schlüssel einmalig und setzt `sshAccessGranted` an der Abonnementposition.
4. Der Bestätigungsdialog schließt sich, und ein Anzeigedialog zeigt den Schlüssel (kopierbar). Die Schaltfläche bleibt danach dauerhaft deaktiviert, und die Liste zeigt das Badge „SSH-Zugang gewährt“.
5. Ein zweiter Abruf liefert `409 Conflict`.

`GET /subscriptions/{subscriptionId}/items` und die Positionen im WebSocket für den Dashboard-Status enthalten `sshAccessGranted` und `serviceTypeName`. So kann die Oberfläche frühere Abrufe berücksichtigen und den Namen des Servicetyps aus dem Katalog anzeigen, ohne Admin-Katalog-Endpoints aufzurufen.

## Laden der Daten

### Mit WebSocket

Ist `billing.urls.websocket` in der Runtime-Konfiguration des Frontends gesetzt:

1. NgRx-Effects verbinden sich mit dem Status-Gateway von Billing
2. Nach dem Verbindungsaufbau sendet der Client `subscribeDashboardStatus`
3. Der Server sendet bei jedem Polling-Durchlauf `dashboardStatusUpdate`
4. Die Übersicht bindet sich an den zusammengeführten Zustand aus Abonnements und Serverinformationen

Siehe [Echtzeitstatus](./real-time-status.md).

### Ohne WebSocket

Ist keine WebSocket-URL konfiguriert:

1. Die Übersicht löst `loadOverviewServerInfo` aus
2. Der Client ruft Abonnements und Serverinformationen für jede Position per REST ab
3. Serveraktionen lösen nach Abschluss sofort eine Aktualisierung per REST aus

## Autorisierung

Benutzer sehen nur ihre eigenen Abonnements und Positionen. Serversteuerungsaktionen prüfen bei jeder Anfrage, ob das Abonnement dem Benutzer gehört, und werden mit 403 abgelehnt, solange der Service [gesperrt](./service-details.md#sperrung) ist (Administratoren behalten über die Admin-Routen den vollen Zugriff). Administratoren sehen in der Kundenübersicht ebenfalls nur ihre persönlichen Abonnements, sofern sie nicht die Admin-Routen verwenden.

Die Authentifizierung per API-Schlüssel stellt im WebSocket-Pfad der Übersicht keine Endbenutzer-Identität bereit; verwenden Sie für den Dashboard-Stream die Authentifizierung über oidc, saml oder users.

## Ablauf der Serversteuerung

```mermaid
sequenceDiagram
    participant User as Benutzer
    participant UI as Billing Console
    participant API as Billing Manager
    participant Cloud as Cloud-Provider

    User->>UI: Klick auf „Neu starten“
    UI->>API: POST .../actions/restart
    API->>Cloud: Server neu starten
    Cloud-->>API: Erfolg
    API-->>UI: 200 success
    UI->>API: GET .../server-info
    API->>Cloud: Status abrufen
    API-->>UI: Aktualisierte Serverinformationen
```

## Fehlerbehandlung

- Fehlgeschlagene Aktionen zeigen einen Fehlerzustand in der Übersichtskarte
- Fehlende oder fehlgeschlagene Serverinformationen werden durch einen Lade- oder Fehlerplatzhalter ersetzt
- Bei Fehlern in der Bereitstellung wird gegebenenfalls auf die Abonnementdetails und auf [Nachbestellungen](./backorders.md) verlinkt

## Weiterführende Dokumentation

- **[Echtzeitstatus](./real-time-status.md)** WebSocket-Stream für das Dashboard
- **[Abonnements](./subscriptions.md)** Abonnementpositionen und server-info-Endpoint
- **[Server-Bereitstellung](./server-provisioning.md)** Was bereitgestellt wird
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Schemas der Aktions-Endpoints

---

_Konfigurieren Sie `billing.urls.websocket` in der Runtime-Konfiguration der Billing Console, um den Live-Status ohne manuelles Neuladen zu erhalten._
