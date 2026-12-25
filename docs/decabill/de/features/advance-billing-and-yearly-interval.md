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

## Länge des Intervalls

`billingIntervalValue` ist die Anzahl der Stunden, Tage, Monate oder Jahre zwischen zwei Belastungen, und der Tarifpreis ist der Preis für dieses ganze Intervall: Ein Tarif mit `month` und `3` berechnet seinen Preis alle drei Monate. Das optionale `billingDayOfMonth` legt den Abrechnungstag monatlicher und jährlicher Tarife fest und wird auf die Länge des Monats begrenzt.

Belastungen, die fällig wurden, während der Job nicht lief, werden nachgeholt, Zeitraum für Zeitraum von Grenze zu Grenze. Ein verspäteter Lauf verschiebt das Abrechnungsdatum nicht.

## Im Voraus und nachträglich

|                              | Nachträglich (`billInAdvance: false`)              | Im Voraus (`billInAdvance: true`)                                                                                                                           |
| ---------------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Erste Belastung              | Sobald das erste `nextBillingAt` fällig ist        | Sofort beim Abschluss des Abonnements bzw. bei Erfüllung der Nachbestellung                                                                                 |
| Wiederkehrend                | Offene Position am Ende der Periode                | Offene Position an der Periodengrenze für die **nächste** Periode                                                                                           |
| Kündigung                    | Gemäß `cancelAtPeriodEnd` und Kündigungsfrist      | Immer auf `currentPeriodEnd` verschoben (bereits bezahlt); kann nach Ablauf der Mindestlaufzeit jederzeit beantragt werden (die Kündigungsfrist gilt nicht) |
| Offene Position beim Rückbau | Abschließende anteilige offene Position wie bisher | Entfällt (Periode bereits berechnet)                                                                                                                        |

## Erster Zeitraum

Monatliche Tarife werden an einem festen Tag abgerechnet (am 1. oder am `billingDayOfMonth` des Tarifs), der erste Zeitraum ist daher meist kürzer als ein voller. Er wird **taggenau** berechnet: Preis × Tage bis zum ersten Abrechnungsdatum ÷ Tage des vollen Zeitraums. Eine Bestellung am 25. Dezember zahlt für die Zeit bis zum 1. Januar 7 von 31 Tagen, danach den vollen Preis für den Januar. Das gilt für nachträglich und im Voraus abgerechnete Tarife, für Add-ons und für jährliche Tarife mit `billingDayOfMonth`. Stündliche, tägliche und einmalige Tarife zahlen immer den vollen Preis.

- Bestellungen, die bestätigt werden müssen, beginnen mit der Bestätigung, nicht mit der Bestellung.
- Ein erster Zeitraum, der länger als ein voller ist (Abrechnungstag später im Folgemonat), kostet einen vollen Periodenpreis.
- Zeiträume, die noch nicht in Rechnung gestellt sind, wenn der nächste fällig wird (z. B. weil der Betrag unter `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` liegt), werden zusammen mit ihm berechnet.
- `POST /pricing/preview` und der Warenkorb liefern den Betrag als `firstPeriod`; das Feld fehlt (Warenkorb: `null`), wenn der erste Zeitraum den vollen Preis kostet.

Im Voraus abgerechnete Tarife berechnen den kommenden Zeitraum immer bis zu seinem Ende, unabhängig vom Tag der Rechnungsstellung. `POST /invoices/{subscriptionId}` wird für sie abgelehnt (400): Ihr offener Posten deckt den Zeitraum bereits ab, mit **Jetzt abrechnen** wird er vorzeitig in Rechnung gestellt. Bei nachträglicher Abrechnung berechnet eine manuelle Rechnung die Zeit seit der letzten Belastung einschließlich noch wartender Posten, und die nächste Belastung setzt dort fort.

## Nutzungsbasierte Abrechnung

**Nicht verfügbar**, wenn `billInAdvance` den Wert true hat. `POST /admin/usage/record` liefert 400 für im Voraus abgerechnete Abonnements; bei der Rechnungserstellung werden für diese Tarife Zählerpositionen und ältere Nutzungskosten übersprungen. Siehe [Nutzungszähler](./usage-meters.md).

## Widerruf (im Voraus)

Es gelten dieselben Voraussetzungen wie bei nachträglicher Abrechnung. Buchhaltung:

1. **Aktuelle vorausbezahlte Periode in Rechnung gestellt**: Teilgutschrift und E-Rechnung für den ungenutzten Zeitraum `withdrawnAt → currentPeriodEnd`, einschließlich Add-ons und abzüglich der Rabattaktionen dieser Rechnung; keine zusätzliche offene Position.
2. **Aktuelle vorausbezahlte Periode noch nicht in Rechnung gestellt**: Ihre offene Position endet mit `withdrawnAt`; keine Gutschrift (auch wenn ältere Rechnungen existieren); keine zusätzliche offene Position.
3. **Keines von beiden**: offene Position beim Rückbau mit `billUntil = withdrawnAt`, wie bei nachträglicher Abrechnung.
4. **Leistung nie bereitgestellt**: Es wird nichts berechnet, und ein bereits in Rechnung gestellter Preis wird vollständig erstattet.

Eine Gutschrift übersteigt nie den Betrag, der von einer Rechnung noch übrig ist. Wurde der Preis erhöht, nachdem die Periode in Rechnung gestellt war, wird der Rest zu den Rechnungen gutgeschrieben, die die Erhöhung berechnet haben, und danach von Korrekturen abgezogen, die noch auf ihre Rechnung warten.

Die Belastungen eines Kunden werden nacheinander verarbeitet: Abrechnungsläufe, **Jetzt abrechnen**, manuelle Rechnungen, Preiskorrekturen und das Ende eines Abonnements warten aufeinander. Zwei gleichzeitige Läufe berechnen eine Periode daher nie doppelt.

## Sofortkündigung durch Admins (im Voraus)

Admin-`POST /admin/billing/subscriptions/{id}/instant-cancel` nutzt **dieselben Abrechnungszweige für vorausbezahlte Perioden** wie der Widerruf oben (Stichtag = `instantCanceledAt`) und baut das Abonnement anschließend über den Pfad mit Kündigungs-E-Mail und -Webhook ab (`withdrawn: false`). Bei nachträglicher Abrechnung berechnet die Sofortkündigung die genutzte Zeit nur über die offene Position beim Rückbau (keine Gutschrift für die ungenutzte Periode). Siehe [Abonnements – Sofortkündigung durch Admins](./subscriptions.md#sofortkündigung-durch-admins).

Eine [Konfigurationsänderung](./subscription-config-change.md) während der Laufzeit und die [automatische Preisneuberechnung](./automatic-price-recalculation.md) verwenden denselben Begriff einer **noch nicht in Rechnung gestellten Periodenbelastung** für vorausbezahlte Perioden, wenn sie zwischen einer Korrektur der offenen Position und einem Teilgutschriftsbeleg wählen. Offene Positionen für andere Anpassungen ändern diesen Zweig nicht.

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
