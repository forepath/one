<!-- nav: Automatische Abrechnung -->

# Automatische Abrechnung

Automatische Bezahlung von Rechnungen je Kundenprofil, mit Unterstützung mehrerer Zahlungsanbieter.

## Übersicht

Kunden können die automatische Abrechnung in ihrem Profil aktivieren, nachdem sie eine Standard-Zahlungsmethode hinterlegt haben. Bei aktiver automatischer Abrechnung werden neu ausgestellte Rechnungen off-session belastet. Eine manuelle Zahlung per Checkout ist gesperrt, solange eine automatische Zahlung **läuft** (`in_progress`) oder **wiederholt wird** (`retrying`), nicht aber, wenn sie nur geplant ist. Wenn Sie die automatische Abrechnung deaktivieren, werden geplante bzw. wiederholte automatische Zahlungen abgebrochen; bereits laufende Belastungen (`in_progress`) bleiben unberührt, damit kein zweiter Checkout mit dem Stripe-PaymentIntent konkurriert.

## Fähigkeiten des Zahlungsanbieters

Zahlungsanbieter implementieren:

- `supportsAutoPayment()`: Kennzeichen; Stripe liefert `true`
- `createSetupSession(...)`: gehostete Einrichtung zum Erfassen einer Standard-Zahlungsmethode
- `chargeOffSession(...)`: Off-Session-Belastung der gespeicherten Zahlungsmethode
- Webhook-Zuordnung für den Abschluss der Einrichtung und die Ergebnisse von PaymentIntents

Dynamische Zahlungsanbieter ohne Unterstützung für automatische Zahlungen müssen `supportsAutoPayment(): false` liefern. Die APIs zum Aktivieren lehnen mit einer eindeutigen Fehlermeldung ab, wenn dem Standard-Zahlungsanbieter diese Fähigkeit fehlt.

## Felder im Kundenprofil

| Feld                             | Zweck                                           |
| -------------------------------- | ----------------------------------------------- |
| `autoBillingEnabled`             | Schalter                                        |
| `defaultPaymentMethodExternalId` | ID der Zahlungsmethode beim Zahlungsanbieter    |
| `stripeCustomerId`               | Verknüpfung mit einem bestehenden Stripe-Kunden |

## Ablauf von Einrichtung und Aktivierung

1. Das Kundenprofil muss **vollständig** sein (dieselben Pflichtfelder wie für Bestellungen und Rechnungen)
2. `POST /customer-profile/auto-billing/setup` → URL der gehosteten Einrichtung (Setup-Session in der Abrechnungswährung des Kunden)
3. Der Kunde schließt die Einrichtung ab und kehrt zu `/subscriptions?profile=true&autoBilling=setup_success` zurück; die Oberfläche zeigt einen Wartehinweis, bis der eingehende Webhook die Standard-Zahlungsmethode speichert und `payment_method.attached` sendet (für diesen Schritt ist lokal die Weiterleitung über die Stripe CLI erforderlich)
4. `POST /customer-profile/auto-billing/enable` (erfordert ein vollständiges Profil und eine hinterlegte Zahlungsmethode)
5. Offene Rechnungen werden für die automatische Zahlung eingeplant; neue Rechnungen bei ihrer Ausstellung

Entsprechende Admin-Endpunkte: `/admin/billing/customer-profiles/{id}/auto-billing/*`

Bleibt die automatische Abrechnung aktiv, wird das Profil aber später unvollständig, verschieben die geplanten Jobs die Belastung, indem sie ein zukünftiges `autoPaymentNextRetryAt` setzen (standardmäßig 15 Minuten über `BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS`), bis das Profil wieder vollständig ist.

Checkout-Zahlungen setzen ebenfalls `setup_future_usage=off_session`, sodass ein erfolgreicher Checkout die Standard-Zahlungsmethode auch bei deaktivierter automatischer Abrechnung aktualisieren kann.

## Lebenszyklus der automatischen Rechnungszahlung

| Status                                                        | Manuelles `canPay`                             |
| ------------------------------------------------------------- | ---------------------------------------------- |
| `in_progress` / `retrying`                                    | Gesperrt                                       |
| `scheduled` / `exhausted` / `canceled` / `idle` / `succeeded` | Erlaubt, sofern die Rechnung sonst zahlbar ist |

**Wiederholungen:** höchstens 3 Versuche: sofort, dann nach +1 Tag, dann nach +3 Tagen (`BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS`, `BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS`). Ausstehende Off-Session-Ergebnisse bzw. solche mit SCA bleiben `in_progress` mit einem Sicherheits-`autoPaymentNextRetryAt` (`BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS`, standardmäßig 15 Minuten); nach Ablauf dieses Zeitfensters gibt der Koordinator sie an `retrying` frei. Sind alle Versuche ausgeschöpft, wird `payment.auto_exhausted` veröffentlicht und die manuelle Zahlung freigegeben.

Off-Session-Belastungen erfolgen in der Rechnungswährung. Rechnungen unter dem zahlbaren EUR-Mindestbetrag (andere Währungen zum heutigen Kurs) oder, bei Stripe, unter dem Stripe-Mindestbetrag der Rechnungswährung werden nicht eingeplant (bereits geplante werden abgebrochen); siehe [Zahlungsabwicklung](./payment-processing.md#mindestbeträge-für-abbuchungen).

**Jobs:** `invoice-auto-payment.coordinator` / `.unit` (Intervall `INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL`, standardmäßig 60 s). Die Übernahme erfolgt über ein optimistisches `UPDATE … WHERE status IN (scheduled, retrying)`.

„Als bezahlt markieren“ und „Als unbezahlt markieren“ stehen Admins weiterhin als betriebliche Übersteuerung zur Verfügung.

## Benachrichtigungen

| Ereignis                                         | Zeitpunkt                                              |
| ------------------------------------------------ | ------------------------------------------------------ |
| `auto_billing.enabled` / `auto_billing.disabled` | Umschalten                                             |
| `payment_method.attached`                        | Einrichtung oder Checkout erfasst eine Zahlungsmethode |
| `payment.auto_initiated`                         | Off-Session-Belastung gestartet                        |
| `payment.succeeded` / `payment.failed`           | Mit `mode: auto\|checkout`                             |
| `payment.auto_retry_scheduled`                   | Wiederholung eingeplant                                |
| `payment.auto_exhausted`                         | Endgültiger Fehlschlag; manuelle Zahlung freigegeben   |

Doppelte Erfolgspfade aus Checkout bzw. Synchronisierung brechen vorzeitig ab, wenn die Rechnung bereits bezahlt ist (keine zweite E-Mail). Checkout-Webhooks `payment_intent.*` werden ignoriert; nur PaymentIntents mit `mode: auto` nutzen diesen Pfad.

## Weiterführende Dokumentation

- [Zahlungsabwicklung](./payment-processing.md): Einrichtung der Zahlungsanbieter und Off-Session-Belastungen
- [Kundenprofile](./customer-profiles.md): Kennzeichen für automatische Abrechnung und Standard-Zahlungsmethode
- [Rechnungen](./invoices.md): Lebenszyklus der automatischen Rechnungszahlung
- [Webhooks](./webhooks.md): Ereignisse zu Zahlungsmethoden und automatischen Zahlungen
- [Hintergrund-Jobs](../deployment/background-jobs.md): Koordinatoren und Einheiten `invoice-auto-payment.*`
