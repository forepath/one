<!-- nav: Datenfluss -->

# Datenfluss

Dieses Dokument beschreibt die Kommunikationsmuster und die durchgängigen Datenflüsse zwischen der Decabill Billing Console und dem Billing Manager.

## Ablauf über die HTTP-REST-API

### Authentifizierter Lesezugriff (Beispiel: Abonnements auflisten)

```mermaid
sequenceDiagram
    participant B as Browser
    participant C as Billing Console
    participant A as Billing Manager API
    participant DB as PostgreSQL

    B->>C: Zu /subscriptions navigieren
    C->>A: GET /api/subscriptions (Bearer JWT, X-Tenant)
    A->>A: Authentifizierung und Mandant prüfen
    A->>DB: Abonnements des Benutzers abfragen
    DB-->>A: Zeilen
    A-->>C: JSON-Array
    C->>C: NgRx loadSubscriptionsSuccess
    C-->>B: Liste der Tarife rendern
```

Administrationsrouten unter `/api/admin/billing/*` folgen demselben Muster mit zusätzlicher Rollenprüfung. Die Authentifizierung per API-Schlüssel umgeht die Benutzeridentität, gewährt aber, sofern konfiguriert, administrativen REST-Zugriff.

### Abonnementbestellung mit Verfügbarkeitsprüfung

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant C as Billing Console
    participant A as Billing Manager API
    participant P as Cloud-Provider-API
    participant DB as PostgreSQL

    U->>C: Tarif auswählen und Bestellung absenden
    C->>A: POST /api/availability/check
    A->>P: Kapazität beim Provider abfragen
    P-->>A: Verfügbar / nicht verfügbar
    A-->>C: Ergebnis der Verfügbarkeitsprüfung
    alt Verfügbar
        C->>A: POST /api/subscriptions
        A->>DB: Abonnement und Positionen anlegen
        A->>P: Server bereitstellen (falls der Tarif es erfordert)
        P-->>A: Serverreferenz
        A->>DB: Status und Snapshot der Position aktualisieren
        A-->>C: Abonnement angelegt
    else Nicht verfügbar mit autoBackorder
        C->>A: POST /api/subscriptions (autoBackorder)
        A->>DB: Nachbestellung anlegen
        A-->>C: Nachbestellung eingereiht
    end
    C-->>U: Bestätigung oder Hinweis auf Nachbestellung
```

Siehe **[Abonnements](../features/subscriptions.md)** und **[Nachbestellungen](../features/backorders.md)**.

## Ablauf über den Dashboard-WebSocket

Die Übersichtsseite verbindet sich mit dem Namespace `billing` und abonniert den regelmäßig abgefragten Serverstatus der bereitgestellten Abonnementpositionen des angemeldeten Benutzers.

```mermaid
sequenceDiagram
    participant C as Billing Console
    participant W as Status-Gateway :3200/socket/billing
    participant S as Domänendienste
    participant DB as PostgreSQL
    participant H as Bereitgestellter Host

    C->>W: Verbinden (Auth-Handshake, X-Tenant)
    W->>W: JWT- bzw. OIDC-Benutzer prüfen
    C->>W: subscribeDashboardStatus
    loop Jedes Abfrageintervall
        W->>S: Abonnements des Benutzers ermitteln
        S->>DB: Aktive Positionen laden
        S->>H: Status per SSH oder Provider (je nach Konfiguration)
        H-->>S: Läuft / gestoppt / Metriken
        S-->>W: Serverinfo-DTOs
        W-->>C: dashboardStatusUpdate (Unicast)
    end
    C->>W: unsubscribeDashboardStatus (beim Verlassen)
```

Das Abfrageintervall ist auf 10 s bis 120 s begrenzt. Das Standardintervall des Servers stammt aus `STATUS_POLL_INTERVAL` (15000 ms).

REST-Fallback: `GET /api/subscriptions/.../server-info`, wenn der WebSocket deaktiviert oder nicht verfügbar ist. Siehe **[Dashboard und Serversteuerung](../features/dashboard-and-server-control.md)**.

## Ablauf von Stripe-Weiterleitung und Webhook

Der Checkout wird per HTTP gestartet. Den Zahlungsstatus schließen Stripe-Webhooks asynchron ab.

```mermaid
sequenceDiagram
    participant U as Benutzer
    participant C as Billing Console
    participant A as Billing Manager API
    participant ST as Stripe
    participant DB as PostgreSQL

    U->>C: Rechnung bezahlen
    C->>A: POST /api/invoices/{id}/pay
    A->>DB: Rechnung und Profil laden
    A->>ST: Checkout Session erstellen
    ST-->>A: session.url
    A-->>C: Weiterleitungs-URL
    C->>ST: Browser leitet zum Checkout weiter
    U->>ST: Zahlung abschließen oder abbrechen
    ST->>U: Weiterleitung zur Erfolgs- oder Abbruch-URL
    Note over ST,A: Asynchroner Webhook
    ST->>A: POST /api/stripe/webhook (signiert)
    A->>A: Signatur und Mandantenmetadaten prüfen
    A->>DB: Rechnung als bezahlt markieren / Fehler erfassen
    U->>C: Ankunft auf /invoices?payment=success
    C->>A: GET /api/invoices (aktualisieren)
    A-->>C: Aktualisierter Zahlungsstatus
```

mandantenspezifische Rücksprung-URLs ergeben sich aus `TENANT_FRONTEND_URLS` oder `BILLING_FRONTEND_URL`. Siehe **[Zahlungsabwicklung](../features/payment-processing.md)** und **[Rechnungen](../features/invoices.md)**.

## Ablauf von offenen Posten und Abrechnungstag

Wiederkehrende Gebühren sammeln sich als offene Posten, bis der Scheduler für den Abrechnungstag des Benutzers eine zusammengefasste Rechnung erstellt.

```mermaid
sequenceDiagram
    participant SCH as Rolle scheduler
    participant Q as BullMQ-Queue billing
    participant W as Rolle worker
    participant DB as PostgreSQL

    SCH->>Q: subscription-billing.coordinator einreihen (wiederkehrend)
    Q->>W: Koordinator-Job
    W->>DB: Fällige Abonnementabrechnungen suchen
    W->>Q: subscription-billing.unit je Position einreihen
    Q->>W: Einzel-Jobs
    W->>DB: Offene Posten anlegen

    SCH->>Q: open-position-invoice.coordinator einreihen
    Q->>W: Koordinator
    W->>DB: Benutzer, deren Abrechnungstag heute ist
    W->>Q: open-position-invoice.unit je Benutzer
    Q->>W: Einzel-Job
    W->>DB: Rechnung aus offenen Posten erstellen
    W->>DB: PDF-Metadaten erzeugen
```

**„Jetzt abrechnen“** durch Administratoren folgt außerhalb des regulären Zeitplans einem ähnlichen Muster aus Koordinator- und Einzel-Jobs. Siehe **[Abrechnungsverwaltung](../features/billing-administration.md)**.

## Ablauf der Server-Bereitstellung

Enthält ein Tarif Infrastruktur, stellt der Manager einen Cloud-Server bereit und hinterlegt die Verbindungsdaten an der Abonnementposition.

Bei **benutzerdefinierten** Plänen lädt der Manager die verknüpfte CloudInit-Konfiguration, führt `requestedConfig.env` mit den entschlüsselten Standardwerten der Administration zusammen und übergibt das Ergebnis an den Builder für benutzerdefiniertes cloud-init, bevor er den Provider aufruft. Siehe **[CloudInit-Konfigurationen](../features/cloud-init-configs.md)**.

```mermaid
sequenceDiagram
    participant A as Billing Manager
    participant P as Cloud-Provider
    participant S as Neuer Server
    participant DNS as DNS-Provider (optional)
    participant DB as PostgreSQL

    A->>P: Server mit cloud-init erstellen
    P->>S: Instanz starten
    S->>S: cloud-init installiert den Docker-Stack
    S->>S: postgres, API und Console hinter nginx starten
    P-->>A: Server-ID und IP
    A->>DNS: A-Record in der Hostnamen-Zone anlegen (falls konfiguriert)
    A->>DB: Snapshot der Serverinfo an der Position speichern
    A->>DB: Hostnamen reservieren (falls zutreffend)
```

Später verbindet sich der Scheduler **subscription-item-update** per SSH mit dem Host und führt `docker compose up -d --pull=always` aus, um die gebündelten Stacks zu aktualisieren. Benutzerdefinierte Servicepositionen werden übersprungen. Siehe **[Server-Bereitstellung](../features/server-provisioning.md)**.

## Ablauf der erneuten Versuche für Nachbestellungen

```mermaid
sequenceDiagram
    participant SCH as Scheduler
    participant W as Worker
    participant A as Billing Manager
    participant P as Provider
    participant DB as PostgreSQL

    SCH->>W: backorder-retry.coordinator
    W->>DB: Ausstehende oder erneut versuchte Nachbestellungen laden
    loop Jede Nachbestellung
        W->>A: Verfügbarkeits- und Bestelllogik erneut ausführen
        A->>P: Kapazitätsprüfung
        alt Kapazität verfügbar
            A->>DB: In ein Abonnement umwandeln
        else Weiterhin nicht verfügbar
            A->>DB: Versuchszähler erhöhen, eingereiht lassen
        end
    end
```

Benutzer können in der Console auch manuell einen erneuten Versuch oder eine Stornierung auslösen, sofern die Effects der Oberfläche dies anbieten.

## Ablauf manueller Rechnungen in der Administration

```mermaid
sequenceDiagram
    participant Admin as Administrator
    participant C as Billing Console
    participant A as Billing Manager API
    participant DB as PostgreSQL

    Admin->>C: Entwurf einer manuellen Rechnung anlegen
    C->>A: POST /api/admin/billing/invoices
    A->>DB: Entwurf einfügen
    Admin->>C: Positionen bearbeiten und ausstellen
    C->>A: POST .../issue
    A->>DB: Rechnung abschließen, PDF-Pfad
    A-->>C: Ausgestellte Rechnung
```

Stornieren sowie das Markieren als bezahlt oder unbezahlt ändern den Rechnungsstatus ohne Stripe, wenn offline bezahlt wurde. Siehe **[Abrechnungsverwaltung](../features/billing-administration.md)**.

## Ablauf mandantenfähiger Requests

Jeder HTTP- und WebSocket-Aufruf trägt den Mandantenkontext:

1. Der Client sendet `X-Tenant` (HTTP-Header oder Auth-Metadaten des Sockets)
2. Die API prüft den Wert gegen die Erlaubnisliste `TENANTS`
3. Die Dienste grenzen Abfragen über `tenant_id` ein
4. Stripe-Webhooks gewinnen die Mandanten-ID aus den Metadaten der Checkout Session zurück

Siehe **[Mandantenfähigkeit](../features/multi-tenancy.md)**.

## Ablauf der Zustandsverwaltung (NgRx)

```mermaid
graph TB
    A[Komponentenaktion] --> B[Facade]
    B --> C[Effect]
    C --> D[HTTP- oder Socket-Dienst der Abrechnung]
    D --> E[Erfolgs- oder Fehleraktion]
    E --> F[Reducer]
    F --> G[Store]
    G --> H[Selector]
    H --> I[Komponenten-Template]
```

Die Effects des Dashboard-Sockets (`connectBillingDashboardSocket$`, `billingDashboardSocketApplicationErrorFallback$`) leiten Socket.IO-Ereignisse in den Slice `billingDashboardSocket` weiter, den die Übersichtsseite nutzt.

## Weiterführende Dokumentation

- **[Systemübersicht](./system-overview.md)** Schichtenarchitektur
- **[Komponenten](./components.md)** Laufzeitkomponenten
- **[Echtzeitstatus](../features/real-time-status.md)** Details zum WebSocket-Vertrag
- **[API-Referenz](../api-reference/README.md)** Spezifikationen für OpenAPI und AsyncAPI

---

_Namen und Intervalle der Queue-Jobs finden Sie unter **[Hintergrund-Jobs](../deployment/background-jobs.md)**._
