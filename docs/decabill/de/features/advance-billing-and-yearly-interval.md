<!-- nav: Vorauszahlung und Jahresintervall -->

# Vorauszahlung und jährliches Intervall

Abrechnung im Voraus (Vorauszahlung) und das Abrechnungsintervall `year` für Decabill-Tarife.

## Übersicht

Tarife unterstützen:

| Feld                  | Bedeutung                                                                                                                                                                               |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `billingIntervalType` | `hour`, `day`, `month` oder **`year`**                                                                                                                                                  |
| `billInAdvance`       | `false` (Standard): nachträglich, die Forderung entsteht am **Ende** der Periode. `true`: im Voraus, die Forderung entsteht zu **Beginn** der Periode und deckt die kommende Periode ab |

Bestehende Tarife werden auf `billInAdvance = false` migriert und verhalten sich wie bisher.

Die Forderung durchläuft weiterhin den Weg **Abonnement → offene Position → am Abrechnungstag gesammelte Rechnung**. Nur der **Zeitpunkt**, zu dem die offene Position entsteht, ändert sich.

## Jährliches Intervall

`BillingScheduleService` rückt um `billingIntervalValue` Kalenderjahre vor. Mit dem optionalen `billingDayOfMonth` wird der Jahrestag begrenzt (dieselbe Begrenzung wie bei monatlicher Abrechnung). Bilden Sie eine jährliche Abrechnung nicht als `month` + `12` ab, denn der Monatszweig ignoriert `billingIntervalValue`.

## Im Voraus und nachträglich

|                              | Nachträglich (`billInAdvance: false`)              | Im Voraus (`billInAdvance: true`)                                                                                                                           |
| ---------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Erste Belastung              | Sobald das erste `nextBillingAt` fällig ist        | Sofort beim Abschluss des Abonnements bzw. bei Erfüllung der Nachbestellung                                                                                 |
| Wiederkehrend                | Offene Position am Ende der Periode                | Offene Position an der Periodengrenze für die **nächste** Periode                                                                                           |
| Kündigung                    | Gemäß `cancelAtPeriodEnd` und Kündigungsfrist      | Immer auf `currentPeriodEnd` verschoben (bereits bezahlt); kann nach Ablauf der Mindestlaufzeit jederzeit beantragt werden (die Kündigungsfrist gilt nicht) |
| Offene Position beim Rückbau | Abschließende anteilige offene Position wie bisher | Entfällt (Periode bereits berechnet)                                                                                                                        |

## Nutzungsbasierte Abrechnung

**Nicht verfügbar**, wenn `billInAdvance` den Wert true hat. `POST /admin/usage/record` liefert 400 für im Voraus abgerechnete Abonnements; bei der Rechnungserstellung werden für diese Tarife Zählerpositionen und ältere Nutzungskosten übersprungen. Siehe [Nutzungszähler](./usage-meters.md).

## Widerruf (im Voraus)

Es gelten dieselben Voraussetzungen wie bei nachträglicher Abrechnung. Buchhaltung:

1. **Abrechenbare Rechnung für die aktuelle vorausbezahlte Periode** (keine nicht abgerechnete offene Position): bestehende Teilgutschrift und E-Rechnung für den ungenutzten Zeitraum `withdrawnAt → currentPeriodEnd`; keine zusätzliche offene Position.
2. **Nicht abgerechnete offene Position für die aktuelle vorausbezahlte Periode** (einschließlich eines Widerrufs vor der Bereitstellung nach einer sofortigen Vorausbelastung): `billUntil = withdrawnAt` wird für nicht abgerechnete Zeilen gesetzt; keine Gutschrift (auch wenn ältere Rechnungen existieren); keine zusätzliche offene Position.
3. **Keines von beiden**: Rückfall auf die offene Position beim Rückbau wie bei nachträglicher Abrechnung, mit `billUntil = withdrawnAt`.

## Sofortkündigung durch Admins (im Voraus)

Admin-`POST /admin/billing/subscriptions/{id}/instant-cancel` nutzt **dieselben Abrechnungszweige für vorausbezahlte Perioden** wie der Widerruf oben (Stichtag = `instantCanceledAt`) und baut das Abonnement anschließend über den Pfad mit Kündigungs-E-Mail und -Webhook ab (`withdrawn: false`). Bei nachträglicher Abrechnung berechnet die Sofortkündigung die genutzte Zeit nur über die offene Position beim Rückbau (keine Gutschrift für die ungenutzte Periode). Siehe [Abonnements – Sofortkündigung durch Admins](./subscriptions.md#sofortkündigung-durch-admins).

Eine [Konfigurationsänderung](./subscription-config-change.md) während der Laufzeit und die [automatische Preisneuberechnung](./automatic-price-recalculation.md) verwenden denselben Begriff einer **nicht abgerechneten wiederkehrenden Periodenbelastung** (`adjustment_net IS NULL`) für vorausbezahlte Perioden, wenn sie zwischen einer Korrektur der offenen Position und einem Teilgutschriftsbeleg wählen. Offene Positionen für andere Anpassungen ändern diesen Zweig nicht.

## Benachrichtigungen

| Ereignis                        | Zeitpunkt                                                                                                       |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `subscription.created`          | Bestellbestätigung beim Abschluss, Webhook + E-Mail                                                             |
| `subscription.cancel_scheduled` | Kündigungsanfrage (`pending_cancel`), Webhook + E-Mail                                                          |
| `subscription.canceled`         | Abschließender Rückbau nach Kündigung, Webhook + E-Mail (nicht für Widerrufs-E-Mails verwendet)                 |
| `subscription.resumed`          | Fortsetzung nach ausstehender Kündigung, Webhook + E-Mail                                                       |
| `subscription.withdrawn`        | Rückbau nach gesetzlichem Widerruf abgeschlossen, E-Mail (der Webhook sendet weiterhin `subscription.canceled`) |
| `subscription.period_charged`   | Offene Position erstellt (erste Vorausbelastung oder fälliger Takt), nur Webhook                                |

Alle Webhook-Payloads für Abonnements enthalten `billInAdvance` und `billingIntervalType`. Bei Tarifen mit Vorauszahlung ist `nextBillingAt` die nächste Belastung bzw. Periodengrenze.

**Hinweis zu einer inkompatiblen Änderung:** Kündigungsanfragen senden nicht mehr `subscription.canceled`, sondern `subscription.cancel_scheduled`. Integrationen sollten beide Ereignisse abonnieren oder umgestellt werden.

## Weiterführende Dokumentation

- [Servicetypen und Tarife](./service-types-and-plans.md): Tariffelder für Intervall und Vorauszahlung
- [Abonnements](./subscriptions.md): Verhalten bei Bestellung und im Lebenszyklus
- [Rechnungen](./invoices.md): Für Intervalle erzeugte Abrechnungsbelege
- [Webhooks](./webhooks.md): Zugehörige Benachrichtigungen zu Abrechnungsereignissen
- [E-Mail-Benachrichtigungen](./email-notifications.md): Abrechnungs-E-Mails an Kunden
- [Öffentlicher gesetzlicher Widerruf](./public-withdrawal.md): Widerrufsabläufe, die vorausbezahlte Perioden betreffen
