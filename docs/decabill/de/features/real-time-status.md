<!-- nav: Echtzeitstatus -->

# Echtzeitstatus

Socket.IO-Statusstream für das Dashboard mit den bereitgestellten Abonnementpositionen in der Billing Console.

## Übersicht

Der Billing Manager stellt Socket.IO auf demselben HTTP-Port wie REST bereit (Standard **3200**, Namespace **`socket/billing`**). Authentifizierte Benutzer abonnieren regelmäßige Status-Snapshots der Server für alle aktiven Abonnementpositionen, die ihnen gehören.

Spezifikation: [Billing Manager AsyncAPI](/spec/billing-manager/asyncapi.yaml).

## Verbindung

### URL und Namespace

Konfigurieren Sie die Laufzeitkonfiguration der Billing Console:

```json
{
  "billing": {
    "tenantId": "default",
    "urls": {
      "websocket": "http://localhost:3200/socket/billing"
    }
  }
}
```

Umgebungsvariablen im Backend:

| Variable                | Standard              | Zweck                                            |
| ----------------------- | --------------------- | ------------------------------------------------ |
| `PORT`                  | `3200`                | Port für HTTP und Socket.IO                      |
| `WEBSOCKET_NAMESPACE`   | `socket/billing`      | Pfadsegment des Namespace                        |
| `WEBSOCKET_CORS_ORIGIN` | → `CORS_ORIGIN` → `*` | CORS-Origin für Browser-Clients (Fallback-Kette) |
| `STATUS_POLL_INTERVAL`  | `15000`               | Standard-Abfrageintervall in ms                  |

### Authentifizierung

Übergeben Sie im Socket.IO-Handshake dieselben Zugangsdaten wie bei HTTP:

- **OIDC:** `Bearer <oidc-access-token>` in `auth.Authorization` oder in den Handshake-Headern
- **Benutzer:** `Bearer <jwt>` in `auth.Authorization` oder in den Handshake-Headern
- **API-Schlüssel / mTLS-Client-Zertifikat:** Für den Dashboard-Status **nicht unterstützt**. `subscribeDashboardStatus` sendet `error` mit der Meldung „User not authenticated“. Das entspricht dem REST-Verhalten bei Requests, die nur einen API-Schlüssel verwenden.

### Mandantenfähigkeit

Übergeben Sie den Mandanten im Handshake:

- **Browser-Clients:** `auth.tenantId` und `auth.Authorization`
- **Node-Clients:** `extraHeaders: { 'X-Tenant': 'default', Authorization: '...' }`

Die `tenant_id` des authentifizierten Benutzers muss mit dem Mandanten des Sockets übereinstimmen.

## Events

### Client an Server

| Event                        | Payload                       | Zweck                                                                                      |
| ---------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------ |
| `subscribeDashboardStatus`   | `{ pollIntervalMs?: number }` | Abfragen starten                                                                           |
| `unsubscribeDashboardStatus` | keine                         | Abfragen beenden                                                                           |
| `subscribeCart`              | keine                         | Dem Warenkorb-Raum des Aufrufers beitreten ([Warenkorb und Kasse](./cart-and-checkout.md)) |

Der Server begrenzt `pollIntervalMs` auf 10 bis 120 Sekunden. Fehlt der Wert, verwendet der Server `STATUS_POLL_INTERVAL`.

### Server an Client

| Event                   | Zweck                                                                                                    |
| ----------------------- | -------------------------------------------------------------------------------------------------------- |
| `dashboardStatusUpdate` | Snapshot pro Abfragezyklus                                                                               |
| `cartUpdated`           | `{ revision, count }` nach jeder Änderung am Warenkorb des Aufrufers (in jedem Tab oder auf jedem Gerät) |
| `error`                 | Anwendungsfehler nur für diesen Socket                                                                   |

## Sicherheitsmodell

- Der Server **verwendet für diese Funktion nie Socket.IO-Räume**
- Abonnement-IDs werden in jedem Abfragezyklus **ausschließlich** aus den Abonnements des authentifizierten Benutzers ermittelt
- Vom Client gelieferten Abonnementlisten wird **nicht** vertraut
- `dashboardStatusUpdate` und `error` werden **nur** an den abonnierenden Socket gesendet

Das entspricht den Besitzprüfungen für Abonnements bei REST unter `GET .../server-info`.

## Struktur des Payloads

Jedes `dashboardStatusUpdate` enthält Elemente, die der REST-Antwort von server-info entsprechen, und zwar für jedes live bereitgestellte Element aller Abonnements, auf die der Benutzer zugreifen kann (`active`, ausstehende Kündigung, ausstehender Widerruf, ausstehende Sofortkündigung und andere nicht endgültige Live-Status): Abonnement-ID, Element-ID, Hostname, FQDN, IP-Adressen, Provider-Status und Metadaten.

## Verbindungsablauf

```mermaid
sequenceDiagram
    participant UI as Billing Console
    participant GW as Billing-Status-Gateway
    participant Svc as Abonnement-Services

    UI->>GW: Verbinden (Bearer JWT, tenantId)
    GW->>GW: Authentifizierung und Mandant prüfen
    UI->>GW: subscribeDashboardStatus
    GW->>Svc: listSubscriptions(userId)
    loop Jedes Abfrageintervall
        GW->>Svc: getServerInfo pro aktiver Position
        GW-->>UI: dashboardStatusUpdate
    end
    UI->>GW: unsubscribeDashboardStatus
    GW->>GW: clearPollTimer
```

## Frontend-Integration

NgRx-Effects in `data-access-billing-console`:

- Verbinden beim Aufruf der Übersicht, wenn `websocketUrl` konfiguriert ist
- Bei `connect` automatisch `subscribeDashboardStatus` senden
- Bei jeder Aktualisierung `billingDashboardStatusPush` auslösen
- Trennen beim Verlassen der Übersicht oder beim Abmelden

Ist kein WebSocket verfügbar, greift [Dashboard und Serversteuerung](./dashboard-and-server-control.md) auf REST zurück.

## Weiterführende Dokumentation

- **[Dashboard und Serversteuerung](./dashboard-and-server-control.md)** Übersichtsoberfläche und Serveraktionen
- **[Authentifizierung](./authentication.md)** JWT- und OIDC-Handshake
- **[Mandantenfähigkeit](./multi-tenancy.md)** Mandant im Handshake
- **[Billing Manager AsyncAPI](/spec/billing-manager/asyncapi.yaml)** Vollständige Nachrichtenschemas

---

_Statische API-Schlüssel-Authentifizierung kann den Dashboard-Status nicht abonnieren; verwenden Sie für die Übersicht der Billing Console die interaktive Anmeldung._
