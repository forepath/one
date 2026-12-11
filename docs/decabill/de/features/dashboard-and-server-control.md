<!-- nav: Dashboard und Serversteuerung -->

# Dashboard und Serversteuerung

Übersicht der Abonnements für Kunden mit Live-Serverstatus und Aktionen zum Ein- und Ausschalten der bereitgestellten Infrastruktur.

## Übersicht

Die Seite **Dashboard** der Billing Console (`/dashboard`) listet aktive Abonnements mit bereitgestellten Positionen auf (`active`, `pending_cancel`, `pending_withdrawal`, `pending_instant_cancel` und andere nicht abschließende aktive Status). Instanzen bleiben auf dem Dashboard, bis ihre Bereitstellung aufgehoben ist (`canceled` oder Provider-Referenz entfernt). Für jede Position sehen Benutzer Hostname, FQDN, IP-Adressen, den Status beim Provider sowie Schaltflächen zum Starten, Stoppen oder Neustarten des Cloud-Servers.

Statusaktualisierungen kommen, sofern konfiguriert, über den WebSocket für den [Echtzeitstatus](./real-time-status.md), andernfalls per REST-Polling über `GET .../server-info`.

## Übersichtsseite

### Übersichtsleiste

Der Seitenkopf enthält die Schaltfläche **Bestellung aufgeben** (Warenkorbsymbol, rechts): Sie öffnet auf der Bestellseite die Auswahl der Bestellart (Abonnements oder Waren) und bleibt deaktiviert, bis das Abrechnungsprofil vollständig ist.

Aktive Tarife, aktive Projekte, Rückstände, **Ausstehende Lieferungen**, offene und überfällige Rechnungen, Abrechnungsprofil und Lieferadresse.

**Ausstehende Lieferungen** zählt die noch ausstehenden Lieferungen des Kunden: eigene Warenbestellungen, die noch nicht versendet sind (warten auf Bestätigung, in Nachbestellung oder bestätigt), sowie eigene Sendungen, die unterwegs sind (versendet, aber noch nicht zugestellt). Der Eintrag verlinkt auf den Tab **Sendungen** der Bestellseite; die Zahl stammt aus `GET /api/shipments/summary` (`awaitingDelivery`, Scope `orders:read`, nur eigene Daten).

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
