<!-- nav: Automatische Preisneuberechnung -->

# Automatische tägliche Preisneuberechnung

Optionale nächtliche Aktualisierung der Paketpreise von Tarifen aus dem Katalog des Cloud-Providers, mit anteiliger Abrechnung der Abonnements, Neustart der gesetzlichen Widerrufsfrist und einer zusammengefassten E-Mail an den Kunden.

## Übersicht

Ist für einen Tarif **`autoRecalculatePriceDaily`** aktiviert, berechnet Decabill den kommerziellen Grundpreis aus dem aktuellen `priceMonthly` des Providers für den Servertyp, der dem Tarif als Preisbasis dient (zuzüglich der gespeicherten Margen), neu. Berechtigte Abonnements dieses Tarifs werden mit denselben Abrechnungsregeln wie bei einer [Konfigurationsänderung des Abonnements](./subscription-config-change.md) auf den neuen Preis umgestellt.

**Standardmäßig deaktiviert** für jeden Tarif. Preisanpassungen sind in der EU streng reguliert; Betreiber müssen das Risiko für jedes Produkt ausdrücklich akzeptieren. Bereitstellungen können den Job zusätzlich vollständig über eine Umgebungsvariable deaktivieren.

## Schalter

| Ebene                         | Schlüssel / Feld                                                                       | Standard        | Zweck                                                                    |
| ----------------------------- | -------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------ |
| Hauptschalter für den Betrieb | `BILLING_PRICE_RECALC_ENABLED`                                                         | `true`          | Bei `false` wird der wiederkehrende BullMQ-Koordinator nicht registriert |
| Opt-in pro Produkt            | `billing_service_plans.auto_recalculate_price_daily` / API `autoRecalculatePriceDaily` | `false`         | Ausdrückliche Zustimmung des Admins beim Anlegen/Bearbeiten              |
| Admin-UI                      | Checkbox auf der Seite der Tarife                                                      | nicht aktiviert | Einzige Stelle, an der Betreiber die Funktion pro Paket aktivieren       |

Zeitplan (wenn aktiviert): Cron `BILLING_PRICE_RECALC_CRON` (Standard `0 0 * * *`) in der Zeitzone `BILLING_PRICE_RECALC_TIMEZONE` (Standard `Europe/Berlin`).

## Was neu berechnet wird

- `basePrice` des Tarifs aus dem aktuellen Provider-Katalog für den Standard- bzw. konfigurierten Servertyp des Tarifs
- Die effektive Infrastrukturbasis jedes berechtigten Abonnements (`configSnapshot.billingBasePrice`) für dessen Servertyp
- Der Paketpreis bleibt `base + base×(marginPercent/100) + marginFixed` über `PricingService`
- **Add-ons sind nicht betroffen** (die Snapshots der Stückpreise bleiben unverändert)
- Tarife ohne ermittelbaren Katalogpreis werden übersprungen (mit Log-Eintrag)
- Kataloge in einer anderen Währung (DigitalOcean: USD) werden zum heutigen Kurs in EUR umgerechnet (siehe [Währung des Provider-Katalogs](./service-types-and-plans.md#katalogwährung-des-providers)). Ohne Kurs wird der Tarif mit einer Warnung übersprungen und behält seinen letzten EUR-Grundpreis. Da sich der umgerechnete Preis täglich mit dem Wechselkurs verschiebt, ändern sich solche Tarife nur, wenn der umgerechnete Grundpreis um **2 %** oder mehr vom aktuellen abweicht (`FX_CONVERTED_PRICE_RECALC_TOLERANCE`); EUR-Kataloge folgen wie bisher jeder Änderung.

## Abonnements in anderen Währungen

Abonnements in einer anderen Währung als EUR (siehe [Währung des Abonnements](./subscriptions.md#währung-des-abonnements)) werden in ihrer eigenen Währung neu berechnet:

- Änderungen der Provider-Basis und kommerzielle Tarifänderungen durch Admins werden zum **eingefrorenen** Kurs des Abonnements umgerechnet (alter und neuer Periodenpreis in der Währung des Abonnements). Eine Preismigration des Tarifs (die auch eingeplant wird, wenn Sie die expliziten Währungspreise des Tarifs bearbeiten, mit der unveränderten EUR-Preisgestaltung als vorheriger Preisgestaltung) wendet einen hinzugefügten, geänderten oder entfernten expliziten Preis auf die Abonnements in dieser Währung an.
- Der tägliche Job aktualisiert außerdem deren Währungsbasis (für jeden Mandanten, solange `BILLING_PRICE_RECALC_ENABLED` aktiv ist, unabhängig von `autoRecalculatePriceDaily`; Mandanten nur mit EUR führen eine einzige Abfrage aus und sonst nichts). **Abgeleitete** Preise gehen auf den heutigen EZB-Kurs über, sobald dieser um **2 %** oder mehr vom eingefrorenen Kurs abweicht (`FX_CONVERTED_PRICE_RECALC_TOLERANCE`; kleinere Abweichungen sind Wechselkursrauschen). **Explizite** Preise folgen einer Änderung (oder Entfernung) des Tarifpreises in dieser Währung durch einen Admin. Ausgehandelte Angebotspreise werden nie aktualisiert. Ohne Kurs ändert sich nichts. Ein Abonnement ohne eingefrorene Basis erhält stillschweigend die heutige Basis (ohne Preisänderung).
- Eine Aktualisierung, die den Periodenpreis ändert, wird abgerechnet, startet die Widerrufsfrist neu und wird wie jede andere Preisänderung mitgeteilt (Quellreferenzen `price_recalc:currency:{runDate}:{subscriptionId}`); Abweichungen unterhalb einer kleinsten Währungseinheit aktualisieren nur die Basis.

## Berechtigte Abonnements

| Status                  | Umgestellt?                                            |
| ----------------------- | ------------------------------------------------------ |
| `active`                | Ja                                                     |
| `pending_cancel`        | Ja (noch in der aktuellen Periode)                     |
| `pending_config_change` | Nein (keine Überschneidung mit technischen Änderungen) |
| `pending_backorder`     | Nein                                                   |
| `pending_withdrawal`    | Nein                                                   |
| `canceled`              | Nein                                                   |

Ist der berechnete Nettobetrag der Periode unverändert, finden für dieses Abonnement weder Abrechnung noch E-Mail noch Neustart der Widerrufsfrist statt.

## Abrechnung

Nutzt denselben gemeinsamen Abrechnungspfad für Periodenpreisänderungen wie Konfigurationsänderungen:

1. Verzweigung nach `plan.billInAdvance`
2. Vorauszahlung: `OpenPositionsRepository.hasUnbilledPeriodChargeForSubscription` (`invoice_ref_id IS NULL` **und** `adjustment_net IS NULL`) entscheidet zwischen nicht abgerechneter Periodenbelastung und bereits in Rechnung gestellter. Verbleibende offene Positionen für Anpassungen allein zählen nicht als nicht abgerechnete Periode.
3. Nachträglich: der verstrichene Anteil des alten Periodennettobetrags als offene Position; `currentPeriodStart` wird auf den Zeitpunkt der Änderung verschoben
4. Vorauszahlung + nicht abgerechnete Periodenbelastung: vorzeichenbehaftete Korrektur als offene Position (`-delta × elapsed`), sodass die ausstehende Neubepreisung der Periode plus Korrektur `old×elapsed + new×remaining` ergibt
5. Vorauszahlung + bereits abgerechnet + negatives Delta: Teilgutschriftsbeleg (PDF + E-Rechnung) zu der Rechnung, die die abgerechnete Periodenbelastung des Abonnements abdeckt (`invoice_ref_id`), nicht nur zu Rechnungen, die mit dieser `subscription_id` gekennzeichnet sind; DATEV übernimmt Gutschriften beim Export

Quellreferenzen für die Idempotenz: `price_recalc:{runDate}:{subscriptionId}` (+ `:carry`). Anpassungsarten: `price_recalc_arrear` / `price_recalc_charge` / `price_recalc_credit`. Gutschriftsgrund: `price_recalc`.

## DATEV

Es gibt keinen neuen Mapper. Teilgutschriftsbelege werden über `findWithdrawnInPeriod` einbezogen (ohne Filter nach Grund). Offene Positionen für Belastungen und Gutschriften gelangen nach DATEV, sobald sie später über den normalen Exportpfad für Rechnungen abgerechnet werden.

## Gesetzlicher Widerruf

- Dauer der Frist: globale Umgebungsvariable `BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS` (Standard `14`) über `getStatutoryWithdrawalPeriodDays()`
- Bei einer tatsächlichen Preismigration wird `subscriptions.statutory_withdrawal_restarted_at` gesetzt; `WithdrawalPolicyService` verwendet diesen Wert, falls vorhanden, als Beginn der Frist
- Servicetypen mit `disallowStatutoryWithdrawal` sperren den Widerruf nach der Bereitstellung weiterhin (es wird kein Recht erfunden)

## Benachrichtigungen

| Ereignis                          | Webhook             | E-Mail                                                                                      |
| --------------------------------- | ------------------- | ------------------------------------------------------------------------------------------- |
| `service_plan.price_recalculated` | Ja                  | Nein                                                                                        |
| `subscription.price_changed`      | Ja (pro Abonnement) | Ja (**eine zusammengefasste E-Mail pro `userId`** je Mandantenlauf, Vorlage `price-change`) |

`correlationId` der E-Mail bzw. Deduplizierungsschlüssel des Ereignisses: `price-recalc:{tenantId}:{userId}:{runDate}` (für `email_deliveries.event_id` zu einer UUID gehasht).

Die E-Mails führen Abonnementnummer, Produktname, alten/neuen Nettobetrag, Steuer und Gesamtbetrag (USt. gemäß steuerlicher Behandlung im Kundenprofil) in der Währung des Abonnements mit deren Nachkommastellen auf, dazu einen Hinweis mit der konfigurierten Anzahl an Widerrufstagen. Der Webhook `subscription.price_changed` enthält die `currency` des Abonnements (standardmäßig EUR).

## Kommerzielle Tarifänderungen durch Admins

Manuelle Änderungen an `basePrice`, `marginPercent`, `marginFixed` oder `taxCategory` stellen bestehende Abonnements standardmäßig **nicht** um (nur der Katalog ändert sich). Enthält `POST /service-plans/{id}` das Request-Feld **`migrateExistingSubscriptions: true`** und hat sich eines dieser kommerziellen Felder gegenüber dem gespeicherten Tarif tatsächlich geändert, stellt die API `plan-price-migrate.unit` mit einem Snapshot der bisherigen Preisgestaltung in die Queue. Der Worker stellt berechtigte Abonnements (`active` / `pending_cancel`) über denselben Pfad für Abrechnung, Neustart der Widerrufsfrist und zusammengefasste `price-change`-E-Mail um wie der nächtliche Job (eigene Quellreferenzen `plan_price_migrate:{changeId}:…`).

## Job-Fehler und Wiederholungen

- Unit-Jobs: 3 Versuche, exponentielles Backoff ab 5 s (gemeinsame Queue-Standardwerte); fehlgeschlagene Jobs bleiben für Bull Board erhalten
- Innerhalb einer Mandanten-Unit wird jedes Abonnement unabhängig verarbeitet; ein Fehler blockiert die anderen nicht
- Betrieb: Beobachten Sie die Worker-Logs und die fehlgeschlagenen Jobs in Bull Board (es gibt keine eigene DLQ oder Alarmierung)

## Information der Kunden

Öffentliche und authentifizierte Tarif-Antworten enthalten `autoRecalculatePriceDaily`. Das Bestell-Modal und das Modal für Konfigurationsänderungen in der Billing Console zeigen einen Hinweis, wenn das Kennzeichen gesetzt ist (E-Mail bei Änderung; danach `withdrawalPolicy.periodDays`, um ohne Nachteile zu widerrufen).

## Weiterführende Dokumentation

- **[Konfigurationsänderung des Abonnements](./subscription-config-change.md)**: Abrechnungsregeln, die die tägliche Preismigration wiederverwendet
- **[Servicetypen und Tarife](./service-types-and-plans.md)**: `autoRecalculatePriceDaily` und kommerzielle Tariffelder
- **[Hintergrund-Jobs](../deployment/background-jobs.md)**: BullMQ-Koordinator und Unit-Jobs (`price-recalc.coordinator` / `price-recalc.unit`)
