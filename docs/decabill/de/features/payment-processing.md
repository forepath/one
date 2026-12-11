<!-- nav: Zahlungsabwicklung -->

# Zahlungsabwicklung

Stripe-Checkout-Integration und Webhook-gesteuerter Zahlungsabgleich für Decabill-Rechnungen.

## Übersicht

Decabill nutzt eine Abstraktion für Zahlungsanbieter mit **Stripe** als integrierter Implementierung. Kunden lösen die Zahlung in der Billing Console aus; das Backend erstellt eine Stripe-Checkout-Session und erfasst den Versuch. Stripe-Webhooks markieren Rechnungen idempotent als bezahlt.

Weitere Zahlungsanbieter lassen sich über [dynamische Provider-Plugins](./dynamic-provider-plugins.md) registrieren.

## Standard-Zahlungsanbieter

Legen Sie den Typ des aktiven Zahlungsanbieters fest:

```bash
BILLING_DEFAULT_PAYMENT_PROCESSOR=stripe
```

Die `PaymentProcessorFactory` ermittelt Zahlungsanbieter zur Laufzeit anhand ihres Typ-Strings.

## Stripe-Konfiguration

| Variable                              | Zweck                                                                                                                     |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `STRIPE_SECRET_KEY`                   | Geheimer Schlüssel der Stripe-API                                                                                         |
| `STRIPE_WEBHOOK_SECRET`               | Signierschlüssel für Webhooks                                                                                             |
| `STRIPE_CHECKOUT_SUCCESS_URL`         | Ältere vollständige URL oder Pfad, der mit der Frontend-Basis-URL des Mandanten kombiniert wird                           |
| `STRIPE_CHECKOUT_CANCEL_URL`          | Pfad für die Weiterleitung nach einem Abbruch                                                                             |
| `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` | Mindestsaldo für Checkout und Abbuchungen über Zahlungsmethoden in EUR (Standard `1`; andere Währungen zum heutigen Kurs) |

Die Basis-URLs für Weiterleitungen pro Mandant stammen aus der [Mandantenfähigkeit](./multi-tenancy.md):

- `BILLING_FRONTEND_URL` für `default`
- `TENANT_FRONTEND_URLS` für andere Mandanten

Die URLs für erfolgreichen und abgebrochenen Checkout setzen sich aus der Frontend-Basis-URL des Mandanten und den konfigurierten Pfadsegmenten zusammen.

## Zahlungsablauf für Kunden

```mermaid
sequenceDiagram
    participant User as Benutzer
    participant API as Billing Manager
    participant Stripe
    participant DB as PostgreSQL

    User->>API: POST /invoices/ref/{invoiceRefId}/pay
    API->>DB: Rechnung und Kundenprofil laden
    API->>Stripe: Checkout-Session erstellen
    Stripe-->>API: checkoutUrl
    API->>DB: Zahlungsversuch erfassen
    API-->>User: InitiatePaymentResponse mit URL

    User->>Stripe: Checkout abschließen
    Stripe->>API: POST /webhooks/payments/stripe
    API->>DB: Idempotentes Ereignis und als bezahlt markieren
    API-->>Stripe: 200
```

### Zahlung auslösen

`POST /invoices/ref/{invoiceRefId}/pay` (und die abonnementbezogene Variante) liefert eine Checkout-URL. Der Benutzer wird zum gehosteten Stripe Checkout weitergeleitet.

Die Metadaten der Session enthalten die Mandanten-ID, damit Webhooks die Zahlung auf die Rechnung des richtigen Mandanten anwenden.

### Verarbeitung von Webhooks

`POST /webhooks/payments/stripe` ist ein öffentlicher Endpunkt, der durch die Prüfung der Stripe-Signatur abgesichert ist.

Verhalten:

- Webhook-Signatur mit `STRIPE_WEBHOOK_SECRET` prüfen
- Ereignisse idempotent verarbeiten (doppelte Zustellungen sind unbedenklich)
- Zahlungsstatus der Rechnung bei erfolgreichem Checkout auf `paid` setzen
- Stripe-Kunden-ID beim Anlegen im [Kundenprofil](./customer-profiles.md) speichern
- Eine Zahlung nur anwenden, wenn ihre Währung (`currency` der Checkout-Session bzw. des Payment Intents) der Rechnungswährung entspricht; eine abweichende Zahlung wird mit einer Warnung protokolliert (Audit-Log) und zur manuellen Prüfung nicht angewendet

### Beträge und Währungen

Stripe-Beträge sind Ganzzahlen in der kleinsten Währungseinheit. Decabill rechnet mit den ISO-4217-Nachkommastellen der Währung um: ×100 für Währungen mit zwei Nachkommastellen (EUR, USD usw.), ×1 für Währungen ohne Nachkommastellen (JPY, KRW usw.), ×1000 für Währungen mit drei Nachkommastellen (BHD, KWD, JOD, OMR, TND, IQD, LYD). Stripe verlangt, dass die letzte Ziffer von Beträgen mit drei Nachkommastellen 0 ist; sie werden daher auf die nächsten 10 Untereinheiten gerundet (5.124 KWD werden als 5.120 abgebucht). ISK und UGX werden als ganze Einheiten mit zwei Nachkommastellen gesendet (Stripes abwärtskompatible Darstellung). Eingehende Beträge (Checkout-Sessions, Payment Intents, Saldotransaktionen in ihrer eigenen Währung) werden entsprechend geteilt. Checkout, Abbuchungen ohne Anwesenheit des Kunden (off-session) und Erstattungen verwenden die Rechnungswährung. Sessions zur Einrichtung von Zahlungsmethoden für die automatische Abbuchung verwenden die Abrechnungswährung des Kunden (`BILLING_DEFAULT_CURRENCY` für Kunden ohne eigene, EUR, wenn nicht gesetzt).

### Mindestbeträge für Abbuchungen

Neben der EUR-Regel `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` (andere Währungen werden zum heutigen Kurs verglichen) müssen Stripe-Checkouts und Off-Session-Abbuchungen Stripes Mindestbetrag der Rechnungswährung erreichen (`STRIPE_MINIMUM_CHARGE_AMOUNTS`: z. B. EUR / USD 0.50, GBP 0.30, CHF 0.50, JPY 50, HUF 175). Ein Checkout darunter wird mit dem Mindestbetrag in der Rechnungswährung und mit deren Nachkommastellen abgelehnt („Payment is only available for amounts of 50 JPY or more“); die automatische Abbuchung plant solche Abbuchungen nicht (bzw. bricht sie ab). Währungen ohne aufgeführten Mindestbetrag werden nur gegen die EUR-Regel geprüft. Banküberweisungen (und der EPC- bzw. GiroCode-QR-Code, nur EUR) sind nicht betroffen.

## Manueller Zahlungsstatus durch Admins

Admins können den Zahlungsstatus ohne Stripe überschreiben:

- `POST /admin/billing/invoices/{invoiceRefId}/mark-paid`
- `POST /admin/billing/invoices/{invoiceRefId}/mark-unpaid`

Verwenden Sie das für Offline-Zahlungen oder Korrekturen beim Abgleich. Audit-Logs erfassen die Admin-Aktionen.

## Schnittstelle für Zahlungsanbieter

Integrierte und dynamische Zahlungsanbieter implementieren:

- Erstellung von Checkout-Sessions mit Betrag, Währung und Metadaten
- Registrierung von Webhook-Routen (Stripe verwendet einen festen Pfad)
- Hilfsfunktionen zum Anlegen oder Aktualisieren von Kunden
- **Fähigkeit zur automatischen Zahlung:** `supportsAutoPayment()`, `createSetupSession`, `chargeOffSession`

Stripe-Implementierung: `StripePaymentProcessor` im Feature-Modul des Billing Managers.

Zu Off-Session-Abbuchungen, Wiederholungen und dem Sperren manueller Zahlungen siehe [Automatische Abrechnung](./auto-billing.md).

## Sicherheit

- Geben Sie `STRIPE_SECRET_KEY` oder `STRIPE_WEBHOOK_SECRET` nie an das Frontend weiter
- Der Webhook-Endpunkt prüft Stripe-Signaturen vor jeder Statusänderung
- Checkout-Sessions enthalten Mandanten- und Rechnungsreferenzen für gezielte Aktualisierungen
- Verwenden Sie für Webhook-URLs in Produktion HTTPS

## Weiterführende Dokumentation

- **[Rechnungen](./invoices.md)** Rechnungsstatus und Zahlungs-Endpunkte
- **[Mandantenfähigkeit](./multi-tenancy.md)** mandantenabhängige Weiterleitungs-URLs
- **[Dynamische Provider-Plugins](./dynamic-provider-plugins.md)** `DYNAMIC_PAYMENT_PROCESSORS`
- **[Kundenprofile](./customer-profiles.md)** Speicherung der Stripe-Kunden-ID
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** Pfade für Zahlung und Webhooks

## Externe Ressourcen

- **[Stripe-Dokumentation](https://stripe.com/docs)** Externe Stripe-Referenz

_Konfigurieren Sie die Stripe-Schlüssel in der Umgebung des Billing Managers, bevor Sie den Checkout für Kunden aktivieren._
