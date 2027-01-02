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

- Ein Preis je Provider, Region und Servertyp, die der Tarif erlaubt (siehe [unten](#preise-je-provider-region-und-servertyp))
- `basePrice` des Tarifs aus dem aktuellen Provider-Katalog für den Standard- bzw. konfigurierten Servertyp des Tarifs
- Die effektive Infrastrukturbasis jedes berechtigten Abonnements (`configSnapshot.billingBasePrice`) für dessen Servertyp
- Der Paketpreis bleibt `base + base×(marginPercent/100) + marginFixed` über `PricingService`
- **Add-ons sind nicht betroffen** (die Snapshots der Stückpreise bleiben unverändert)
- Tarife ohne ermittelbaren Katalogpreis werden übersprungen (mit Log-Eintrag)
- Kataloge in einer anderen Währung (DigitalOcean, Vultr, Akamai (Linode) und AWS: USD) werden zum heutigen Kurs in EUR umgerechnet (siehe [Währung des Provider-Katalogs](./service-types-and-plans.md#katalogwährung-des-providers)). Ohne Kurs wird der Tarif mit einer Warnung übersprungen und behält seinen letzten EUR-Grundpreis. Da sich der umgerechnete Preis täglich mit dem Wechselkurs verschiebt, ändern sich solche Tarife nur, wenn der umgerechnete Grundpreis um **2 %** oder mehr vom aktuellen abweicht (`FX_CONVERTED_PRICE_RECALC_TOLERANCE`); EUR-Kataloge folgen wie bisher jeder Änderung.

## Preise je Provider, Region und Servertyp

Tarife, bei denen Kunden Provider, Region oder Servertyp wählen, brauchen mehr als einen Preis. Ist `autoRecalculatePriceDaily` aktiv, speichert der nächtliche Lauf einen Grundpreis für **jede Kombination aus Provider, Region und Servertyp**, die der Tarif erlaubt (Tabelle `billing_service_plan_price_variants`). Die Aufschläge bleiben am Tarif und gelten für jede Kombination. Tarife, die jeden Servertyp erlauben (leere `allowedServerTypes`), speichern alle Typen für die Standardregion jedes Providers, für andere Regionen nur den Standardtyp, und alles, was in Verwendung ist; andere Kombinationen verwenden bei der Bestellung den aktuellen Preis des Providers.

- Bestellungen, Preisvorschauen und Konfigurationsänderungen verwenden den gespeicherten Preis der gewählten Kombination. Bestehende Abonnements folgen dem Preis ihrer eigenen Kombination, auch wenn der Tarif sie nicht mehr anbietet.
- Preise ändern sich nur, wenn der Lauf ausgeführt wird. Vor dem ersten Lauf und für seit dem letzten Lauf neu erlaubte Kombinationen gilt der aktuelle Provider-Preis.
- Der „ab“-Preis eines Tarifs ist seine günstigste bestellbare Kombination.
- Lässt sich ein Provider-Katalog nicht lesen, bleiben die letzten Preise bestehen. Eine Kombination ohne Preis kann nicht bestellt werden; ein Katalogpreis von 0 zählt als kein Preis.
- Die Preise von AWS und Azure enthalten die Systemfestplatte (`diskSizeGb`) und die öffentliche IPv4-Adresse, aber keinen Traffic. Die Preise von dataforest enthalten die öffentliche IPv4-Adresse.
- Services im eigenen Cloud-Konto des Kunden verwenden stattdessen die [Kunden-Cloud-Preise](./customer-cloud-accounts.md#preise) des Tarifs.

**Tarife ohne Neuberechnung bleiben unverändert:** Dort gibt es keinen Preis je Provider oder Region. Der gewählte Provider oder die gewählte Region ändert den Preis nicht; der Tarifeditor weist darauf hin.

### Preise prüfen

Unter **Administration → Tarife**:

- Die Zeilenaktion **Anbieterpreise** zeigt die gespeicherten Preise eines Tarifs, den Zeitpunkt des letzten Laufs, die Preise nach dem nächsten Lauf und die Abonnements, die einen neuen Preis erhalten würden. Sie funktioniert auch, bevor die Neuberechnung aktiviert ist.
- Die Aktion **Nächste Preisneuberechnung prüfen** in der Kopfzeile zeigt dieselbe Vorschau für alle Tarife mit Neuberechnung.

| Endpoint                                   | Zweck                                                                                   |
| ------------------------------------------ | --------------------------------------------------------------------------------------- |
| `GET /service-plan-prices/{planId}`        | Vom letzten Lauf gespeicherte Preise                                                    |
| `GET /service-plan-prices/changes?planId=` | Probelauf mit aktuellen Provider-Preisen (ohne `planId`: alle Tarife mit Neuberechnung) |

Beide erfordern den Scope `catalog:admin` und die Rolle Admin oder Manager. Der Probelauf speichert, berechnet und versendet nichts.

## Abonnements in anderen Währungen

Abonnements in einer anderen Währung als EUR (siehe [Währung des Abonnements](./subscriptions.md#währung-des-abonnements)) werden in ihrer eigenen Währung neu berechnet:

- Änderungen der Provider-Basis und kommerzielle Tarifänderungen durch Admins werden zum **eingefrorenen** Kurs des Abonnements umgerechnet (alter und neuer Periodenpreis in der Währung des Abonnements). Eine Preismigration des Tarifs (die auch eingeplant wird, wenn Sie die expliziten Währungspreise des Tarifs bearbeiten, mit der unveränderten EUR-Preisgestaltung als vorheriger Preisgestaltung) wendet einen hinzugefügten, geänderten oder entfernten expliziten Preis auf die Abonnements in dieser Währung an.
- Der tägliche Job aktualisiert außerdem deren Währungsbasis (für jeden Mandanten, solange `BILLING_PRICE_RECALC_ENABLED` aktiv ist, unabhängig von `autoRecalculatePriceDaily`; Mandanten nur mit EUR führen eine einzige Abfrage aus und sonst nichts). **Abgeleitete** Preise gehen auf den heutigen EZB-Kurs über, sobald dieser um **2 %** oder mehr vom eingefrorenen Kurs abweicht (`FX_CONVERTED_PRICE_RECALC_TOLERANCE`; kleinere Abweichungen sind Wechselkursrauschen). **Explizite** Preise folgen einer Änderung (oder Entfernung) des Tarifpreises in dieser Währung durch einen Admin, außer bei Abonnements, die frühere Bedingungen des Tarifs behalten. Ausgehandelte Angebotspreise werden nie aktualisiert. Ohne Kurs ändert sich nichts. Ein Abonnement ohne eingefrorene Basis erhält stillschweigend die heutige Basis (ohne Preisänderung).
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

1. Entscheidend ist die Belastung der laufenden Periode: in Rechnung gestellt (nur bei Abrechnung im Voraus) oder noch nicht (bei nachträglicher Abrechnung immer)
2. Nicht in Rechnung gestellt: offene Position mit der Korrektur (`-delta × genutzter Anteil`). Die Periode wird später zum neuen Preis berechnet, zusammen ergibt das `old×elapsed + new×remaining`
3. In Rechnung gestellt + positives Delta: offene Position über `delta × verbleibender Anteil`
4. In Rechnung gestellt + negatives Delta: Teilgutschriftsbeleg (PDF + E-Rechnung) zu der Rechnung, die die abgerechnete Periodenbelastung des Abonnements abdeckt (`invoice_ref_id`), nicht nur zu Rechnungen, die mit dieser `subscription_id` gekennzeichnet sind; was diese Rechnung nicht mehr abdeckt, folgt den [Regeln für den Rest einer Gutschrift](./advance-billing-and-yearly-interval.md#widerruf-im-voraus); DATEV übernimmt Gutschriften beim Export

Quellreferenzen für die Idempotenz: `price_recalc:{runDate}:{subscriptionId}` (+ `:carry`). Anpassungsarten: `price_recalc_charge` / `price_recalc_credit`. Gutschriftsgrund: `price_recalc`.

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

Manuelle Änderungen an `basePrice`, `marginPercent`, `marginFixed` oder `taxCategory` stellen bestehende Abonnements standardmäßig **nicht** um (nur der Katalog ändert sich): Abonnements behalten Basispreis, Margen und Steuerkategorie (`frozen_pricing`), und Rechnungen, Erstattungen, Konfigurationsänderungen und der nächtliche Lauf verwenden diese Bedingungen. Den Basispreis des Providers passt der nächtliche Lauf weiterhin an. Enthält `POST /service-plans/{id}` das Request-Feld **`migrateExistingSubscriptions: true`** und hat sich eines dieser kommerziellen Felder gegenüber dem gespeicherten Tarif tatsächlich geändert, stellt die API `plan-price-migrate.unit` mit einem Snapshot der bisherigen Preisgestaltung in die Queue (auch ohne Änderung, solange Abonnements noch frühere Bedingungen behalten). Der Worker stellt berechtigte Abonnements (`active` / `pending_cancel`) über denselben Pfad für Abrechnung, Neustart der Widerrufsfrist und zusammengefasste `price-change`-E-Mail um wie der nächtliche Job (eigene Quellreferenzen `plan_price_migrate:{changeId}:…`).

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
