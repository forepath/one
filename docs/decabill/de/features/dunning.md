<!-- nav: Mahnwesen -->

# Mahnwesen und Inkasso

Decabill erinnert Kunden mit nummerierten Mahnungen an überfällige Rechnungen, berechnet die gesetzlichen Verzugszinsen (und optional die Pauschale für Unternehmensschuldner sowie belegte Mahnkosten), bucht diese Forderungen bei Zahlungseingang und übergibt Rechnungen, die unbezahlt bleiben, an ein Inkassounternehmen. Kunden, deren Rechnungen eine festgelegte Mahnstufe erreichen, können für Bestellungen gesperrt und ihre Services gesperrt werden. Alles wird pro Mandant konfiguriert.

## Übersicht

- Jede überfällige Rechnung erhält einen **Mahnfall**. Der Fall folgt den **Mahnstufen** des Mandanten: Jede Stufe wird als nummerierte **Mahnung** (`DUN-{year}-{nnnnn}`, PDF) ausgestellt und wie eine Rechnung zugestellt (per E-Mail mit PDF im Anhang, als Brief über den [Postdienstleister](./postal-delivery.md) oder als versendet markiert).
- Der Hintergrund-Job (`dunning.coordinator`, stündlich; `DUNNING_SCHEDULER_INTERVAL`) eröffnet Fälle, aktualisiert die aufgelaufenen Zinsen und führt fällige Schritte aus. Mit `DUNNING_MODE=proposal` (Standard) erscheinen fällige Mahnungen als **Vorschläge**, die Administratoren freigeben; mit `automatic` stellt der Job sie aus und versendet sie per E-Mail; `off` eröffnet keine neuen Fälle.
- Ist die Frist der letzten Stufe abgelaufen (zuzüglich `COLLECTION_HANDOVER_GRACE_DAYS`), ist die Rechnung **bereit für das Inkasso**. Administratoren übergeben sie (`COLLECTION_MODE=manual`, Standard), oder der Job übernimmt das (`automatic`).
- Der Rechnungsstatus bleibt unberührt: Er bleibt `overdue` (oder `partially_paid`), solange das Mahnverfahren läuft. Der Mahnstatus wird daneben angezeigt (`dunningLevel`, `dunningStatus` in den Rechnungsantworten: `active`, `paused`, `in_collection`, `closed`).

## Mahnstufen

Unter Administration → Mahnwesen → Mahnstufen liegen die Stufen des Mandanten (1 bis 9). Solange ein Mandant keine eigenen hat, gelten drei eingebaute Stufen:

| Stufe | Name               | Fällig                                  | Zahlungsfrist | Kosten |
| ----- | ------------------ | --------------------------------------- | ------------- | ------ |
| 1     | Zahlungserinnerung | 7 Tage nach Fälligkeit der Rechnung     | 10 Tage       | keine  |
| 2     | Mahnung            | 3 Tage nach Ablauf der vorherigen Frist | 10 Tage       | keine  |
| 3     | Letzte Mahnung     | 3 Tage nach Ablauf der vorherigen Frist | 7 Tage        | keine  |

Jede Stufe hat einen Namen (den Titel der Mahnung), die Tage nach dem vorherigen Schritt (Stufe 1: nach Fälligkeit der Rechnung; spätere Stufen: nach der Zahlungsfrist der vorherigen Mahnung; mindestens 1), die auf der Mahnung gedruckte Zahlungsfrist, eine optionale **belegte Kostenerstattung** sowie einen Einleitungs- und einen Schlusstext. Die Texte der Stufe werden in jeder ausgestellten Mahnung festgeschrieben, ebenso deren Beträge.

Das Speichern oder Zurücksetzen der Stufen löst einen `dunning_level.updated`-Webhook aus (Stufennummern, Tage, Fristen und Kosten; Namen und Texte sind nicht enthalten).

## Forderungen (Deutschland und EU)

Deutsches und europäisches Recht erlaubt keine pauschalen „Mahngebühren“. Decabill berechnet daher nur, was tatsächlich geltend gemacht werden darf:

| Forderung                           | Einstellung                                    | Regel                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Verzugszinsen                       | `DUNNING_INTEREST_RULE`                        | `de_bgb_288`: Basiszinssatz (§ 247 BGB) + 5 Prozentpunkte (Verbraucher) / + 9 (Unternehmen); `eu_late_payment`: EZB-Referenzzinssatz + 8 Prozentpunkte, nur Unternehmensschuldner; `fixed`: vereinbarter Satz (`DUNNING_INTEREST_FIXED_RATE_PERCENT`); `off` (Standard) |
| Pauschale für Unternehmensschuldner | `DUNNING_FLAT_FEE_BUSINESS` (Standard `false`) | 40 EUR einmalig pro Rechnung (§ 288 Abs. 5 BGB, Richtlinie 2011/7/EU Art. 6), nur für Unternehmensschuldner im Verzug; wird auf spätere Inkassokosten angerechnet                                                                                                       |
| Belegte Mahnkosten                  | Pro Stufe (`costReimbursement`, 0 bis 5 EUR)   | Nur tatsächlich entstandene Material- und Portokosten; Stufe 1 kann nie Kosten tragen (die Mahnung, die den Kunden in Verzug setzt, ist nicht erstattungsfähig)                                                                                                         |

Die Pauschale und die Kosten der Stufen sind EUR-Beträge. Bei einer Rechnung in einer anderen Währung werden sie mit ihrem Gegenwert in der Rechnungswährung zum Datum der Mahnung berechnet (neuester EZB- oder manueller Kurs, höchstens 14 Tage alt, auf Cent gerundet); die Fallakte nennt die EUR-Basis. Fehlt ein Kurs, entfällt die Forderung in dieser Mahnung und wird protokolliert; die Pauschale folgt dann mit der nächsten Mahnung, für die ein Kurs vorliegt.

- Der **Verzug** beginnt vorsichtig am Tag nach Ablauf der Zahlungsfrist der ersten Mahnung: Ab diesem Tag laufen Zinsen auf die offene Hauptforderung auf (tatsächliche Tage / 365); Teilzahlungen verringern sie ab dem Tag ihres Eingangs. Die Zinsregel wird bei Verzugsbeginn am Fall festgeschrieben.
- Die **Zinssätze** stammen aus einer datierten Tabelle im Code (Basiszinssätze nach § 247 BGB, EZB-Hauptrefinanzierungssätze; die Richtlinie verwendet den am 1. Januar bzw. 1. Juli des jeweiligen Halbjahres geltenden Satz). Bis ein Release einen neueren Satz mitbringt, kann er pro Mandant erfasst werden: `DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT` mit `DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM` (ein Datum am 1. Januar oder 1. Juli).
- Die Käuferart stammt aus der Rechnung (`buyerCustomerType`, sonst aus dem Kundenprofil); unbekannte Käufer werden als Verbraucher behandelt (niedrigerer Satz).
- Jede Mahnung führt den offenen Rechnungsbetrag, die Zinsen (mit Zeiträumen und Sätzen), die bisher berechnete Pauschale und die Kosten, bereits bezahlte oder erlassene Forderungen und den fälligen Gesamtbetrag auf, dazu Zahlungsdaten und einen GiroCode.
- Administratoren können die Forderungen einer Rechnung **erlassen**: Offene Forderungen entfallen, und es läuft nichts weiter auf.

## Zahlungen und Buchung

Übersteigt eine Zahlung die offene Hauptforderung einer angemahnten Rechnung, begleicht der Überschuss die offenen Forderungen: zuerst belegte Kosten und Pauschale, dann Zinsen (§ 367 BGB). Der Überschuss wird als Ausgleich `dunning_charge` / `default_interest` erfasst (Quelle `dunning`); was über die Forderungen hinausgeht, bleibt Guthaben des Kunden. Die Rechnung ist dann `paid`, und ihr Mahnfall wird geschlossen. Forderungen, die bei Begleichung der Hauptforderung noch offen sind, werden nicht weiter verfolgt (erlassen Sie sie oder lassen Sie sie verfallen).

Eingezogene Forderungen übersteigen nie das Geld, das über die Hauptforderung hinaus eingegangen ist: Wird eine Zahlung rückgängig gemacht (Rückbuchung, „Als unbezahlt markieren“), erstattet oder ihr Guthaben auf eine andere Rechnung übertragen, werden die damit bezahlten Forderungen zurückgenommen (zuerst `interest_reversal`, dann `dunning_charge_reversal`; deren Erträge werden im Hauptbuch storniert). Die Hauptforderung ist dann wieder offen, und ein geschlossener Fall nimmt das Mahnverfahren wieder auf.

- **Onlinezahlung** („Bezahlen“ in der Kundenkonsole) zieht die offene Hauptforderung plus die offenen Forderungen ein. Automatische Abbuchungen über eine gespeicherte Zahlungsmethode bleiben beim Rechnungssaldo.
- Der **Bankabgleich** wertet eine Überweisung als exakten Treffer, wenn sie dem Saldo, dem Saldo plus den offenen Forderungen oder dem fälligen Betrag der letzten Mahnung entspricht.
- Die **Buchhaltung** (sofern aktiviert) bucht eingezogene Forderungen als umsatzsteuerfreien Ertrag (Schadensersatz, kein Entgelt für eine Leistung): Verzugszinsen auf die Rolle `default_interest_income`, Pauschale und Kosten auf `dunning_charges_income`. Forderungen werden erst bei Eingang gebucht (beim Ausstellen wird nichts gebucht, daher erfordern Erlasse keine Stornobuchung). Bei Gewinnermittlung nach Zufluss (EÜR) zählen sie bei Eingang; die Ist-Versteuerung der Umsatzsteuer ist nicht betroffen. Inkassoprovisionen werden auf `collection_costs` gebucht. Kontenpläne, die vor diesen Rollen angelegt wurden, erhalten die Konten bei der ersten Verwendung aus ihrer Vorlage (SKR03 2650 / 2700 / 4950, SKR04 7100 / 4830 / 6825; andere Länder siehe deren Kontenplanvorlagen).

Das Freigeben von Vorschlägen (wie auch der automatische Modus) stellt nur fällige Mahnungen aus; eine wiederholte Freigabe überspringt daher nie die Wartezeit einer Stufe. „Nächste Mahnung erstellen“ akzeptiert `expectedLevel` (die Konsole sendet es mit) und antwortet mit 409, wenn diese Stufe inzwischen ausgestellt wurde.

## Pausieren und Ausschließen

- **Pausieren** Sie einen Fall (optional bis zu einem Datum und mit Begründung), z. B. bei einem Streitfall oder einer Ratenzahlung. Ein pausierter Fall stellt nichts aus; er wird zum angegebenen Datum automatisch oder manuell fortgesetzt. Das Pausieren hebt auch Service-Sperren durch das Mahnwesen auf (sofern kein anderer fortschreitender Fall des Kunden die Sperrschwelle weiterhin erreicht); pausierte Fälle sperren nie.
- **Schließen Sie einen Kunden** vom Mahnwesen **aus** (`PUT /admin/billing/dunning/customers/{userId}/block`): keine neuen Fälle und keine Schritte für offene Fälle.
- Rechnungen unter `DUNNING_MIN_AMOUNT` (EUR) erhalten keinen Fall. Offene Salden in anderen Währungen werden zum heutigen Kurs verglichen; ohne Kurs wird der nicht umgerechnete Saldo verglichen (ein fehlender Kurs verhindert das Mahnverfahren nie).

## Übergabe an das Inkasso

Eine Rechnung kann übergeben werden, sobald eine Mahnung ausgestellt und deren Zahlungsfrist abgelaufen ist. Die Übergabe legt einen **Inkassofall** (`COL-{year}-{nnnnn}`) mit der offenen Hauptforderung und den Forderungen an, markiert den Mahnfall als `in_collection` (keine weiteren Mahnungen) und übermittelt ihn an den Inkasso-Provider des Mandanten:

- `BILLING_DEFAULT_COLLECTION_PROVIDER` wählt den Provider. Der eingebaute Provider `manual` funktioniert mit jedem Inkassounternehmen: Er erstellt eine **Fallakte** (Übersichts-PDF mit Gläubiger, Schuldner, Forderung, Mahnhistorie und Zahlungen, gefolgt von der Rechnung und allen Mahnungen) sowie einen JSON-Export, speichert beides im signierten Dateiarchiv (`customer/collections`) und sendet es per E-Mail an das Inkassounternehmen, wenn `COLLECTION_AGENCY_EMAIL` gesetzt ist (`COLLECTION_AGENCY_NAME` erscheint in der E-Mail und am Fall). Ohne E-Mail-Adresse des Inkassounternehmens laden Administratoren die Fallakte herunter.
- Weitere Provider mit API sind Plugins (`DYNAMIC_COLLECTION_PROVIDERS`, Interface `CollectionProvider`): Sie übermitteln den Fall, können optional das Zurückziehen und das Melden direkter Zahlungen unterstützen und melden Auszahlungen und Ergebnisse über signierte Webhooks an `POST /api/webhooks/collection/{type}` (Fall und Mandant werden über die Fall-ID des Providers ermittelt, danach wird die Signatur mit dem Secret dieses Mandanten geprüft). Siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md).
- Schlägt die Übermittlung fehl, wird der Fall als `failed` markiert (in der Aufgabenzentrale aufgeführt); wiederholen Sie die Übermittlung am Fall.

| Fallstatus  | Bedeutung                                                 |
| ----------- | --------------------------------------------------------- |
| `pending`   | Angelegt, wird übermittelt                                |
| `submitted` | Beim Inkassounternehmen                                   |
| `failed`    | Der Provider konnte den Fall nicht annehmen (siehe Grund) |
| `closed`    | Abgeschlossen; `outcome` gibt das Ergebnis an             |

**Auszahlungen.** Erfassen Sie, was das Inkassounternehmen beim Schuldner eingezogen hat (Bruttobetrag, der auf die Rechnung angerechnet wird), und die einbehaltene Provision. Der Betrag wird zu einer Zahlung auf die Rechnung (Quelle `collection`; ein Überschuss begleicht die Mahnforderungen), die Provision wird als Inkassokosten gegen das Bankkonto gebucht. Eine Auszahlungsreferenz macht die Erfassung idempotent. Ist die Rechnung beglichen, wird der Fall als `recovered` geschlossen.

**Abschließen.** `uncollectible` (oder `partially_recovered` nach Auszahlungen) schreibt den Restsaldo ab (Forderungsausfall); `withdrawn` zieht den Fall zurück (beim Provider, sofern unterstützt) und pausiert das Mahnverfahren, während die Rechnung offen bleibt; `recovered` setzt eine beglichene Rechnung voraus. Eine Auszahlung nach dem Abschluss nimmt die Abschreibung um ihren Betrag zurück, statt zu Kundenguthaben zu werden. Rechnungen, die während des Inkassos direkt bezahlt werden, erscheinen in der Aufgabenzentrale (`decabill.collection.settled`), damit der Fall geschlossen werden kann.

## Bestellsperre und Service-Sperre

| Einstellung                     | Werte                        | Wirkung                                                                                                                                                          |
| ------------------------------- | ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DUNNING_ORDER_BLOCK_THRESHOLD` | `off`, `1`-`9`, `collection` | Kunden mit einer Rechnung auf dieser oder einer höheren Stufe (oder im Inkasso) können nicht bestellen, keine Angebote annehmen und keine Konfigurationen ändern |
| `DUNNING_SUSPENSION_THRESHOLD`  | `off`, `1`-`9`, `collection` | Erreicht eine Rechnung diesen Wert, werden die bereitgestellten Services des Kunden **gesperrt** (Quelle `dunning`)                                              |

Sperren durch das Mahnwesen werden automatisch aufgehoben, sobald kein offener Fall des Kunden die Schwelle mehr erreicht (bezahlt, abgeschrieben, zurückgezogen). Was eine Sperre bewirkt, lesen Sie unter [Service-Sperre](./service-details.md#sperrung). Administratoren können Services auch unabhängig vom Mahnwesen selbst sperren (solche Sperren werden nie automatisch aufgehoben).

## In der Konsole

- **Administration → Mahnwesen**: Alle drei Listen sind durchsuchbar (Rechnungsnummer, Kundenname oder E-Mail; Inkassofälle zusätzlich nach Fallnummer, Inkassounternehmen und Fall-ID des Providers). Vorschläge (Auswahl freigeben, per E-Mail versendet oder ohne Versand ausgestellt), Fälle (nächste Mahnung ausstellen, pausieren, fortsetzen, Forderungen erlassen, übergeben), Inkassofälle (Auszahlungen, Abschließen, Notizen, Fallakten) und der Stufeneditor. Die Übersicht zeigt die Modi, die Zinsregel und die Schwellen des Mandanten; die Einstellungen selbst liegen unter Administration → Einstellungen → Mahnwesen / Inkasso.
- **Administration → Abrechnung → Statistiken**: „Mahnwesen und Inkasso“ (eingezogene Verzugszinsen und Mahnforderungen, durch Inkasso eingezogene und nach dem Inkasso abgeschriebene Beträge, pro Tag oder Monat des gewählten Zeitraums) und „Offene Forderungen nach Mahnstufe“ (heute offene Beträge: überfällig ohne Mahnung, jede Stufe, pausiert, im Inkasso; `GET /admin/billing/statistics/dunning`, Scope `billing:admin`).
- **Administration → Abrechnung → Rechnungen**: Mahnstufe / Mahnstatus pro Rechnung und der Mahndialog (Mahnungen, Forderungen, Aktionen).
- **Rechnungen des Kunden**: Mahnstufe, Forderungen und fälliger Betrag, Download der Mahnungen und nach der Übergabe das Inkassounternehmen.
- **Aufgabenzentrale**: `decabill.dunning.due` (Vorschläge), `decabill.dunning.ready_for_collection`, `decabill.dunning.notices_unsent`, `decabill.collection.failed`, `decabill.collection.settled`, `decabill.subscriptions.services_suspended`.

## API

| Endpoint                                                                                        | Scopes                              |
| ----------------------------------------------------------------------------------------------- | ----------------------------------- |
| `GET /admin/billing/dunning/overview`                                                           | `dunning:admin`                     |
| `GET` / `PUT` / `DELETE /admin/billing/dunning/levels`                                          | `dunning:admin`                     |
| `GET /admin/billing/dunning/cases?view=due\|active\|paused\|in_collection\|closed\|all&search=` | `dunning:admin`                     |
| `POST /admin/billing/dunning/release` `{ invoiceIds, channel }`                                 | `dunning:admin`                     |
| `GET /admin/billing/invoices/{id}/dunning`                                                      | `dunning:admin`                     |
| `POST /admin/billing/invoices/{id}/dunning/notices` `{ channel: email\|none }`                  | `dunning:admin`                     |
| `POST /admin/billing/invoices/{id}/dunning/pause` `{ until?, reason? }`, `/resume`, `/waive`    | `dunning:admin`                     |
| `POST /admin/billing/dunning/notices/{noticeId}/send`                                           | `dunning:admin`                     |
| `POST /admin/billing/dunning/notices/{noticeId}/send-letter`                                    | `dunning:admin`, `letters:admin`    |
| `POST /admin/billing/dunning/notices/{noticeId}/mark-sent` `{ sentAt? }`                        | `dunning:admin`                     |
| `GET /admin/billing/dunning/notices/{noticeId}/pdf`                                             | `dunning:admin`                     |
| `PUT /admin/billing/dunning/customers/{userId}/block` `{ blocked }`                             | `dunning:admin`                     |
| `GET /admin/billing/collection/cases?view=&search=&userId=`, `GET .../cases/{caseId}`           | `collection:admin`                  |
| `POST /admin/billing/invoices/{id}/collection/handover`                                         | `collection:admin`                  |
| `POST /admin/billing/collection/cases/{caseId}/retry`, `/payouts`, `/close`, `/notes`           | `collection:admin`                  |
| `GET /admin/billing/collection/cases/{caseId}/file?kind=pdf\|json`                              | `collection:admin`                  |
| `GET /invoices/ref/{id}/dunning`                                                                | `invoices:read` (eigene Rechnungen) |
| `GET /invoices/ref/{id}/dunning-notices/{noticeId}/pdf`                                         | `invoices:read` (eigene Rechnungen) |

Webhook-Events: `dunning_notice.issued`, `dunning_notice.sent` (per E-Mail, als Brief versendet oder als versendet markiert; `channel`, `sentAt`), `dunning_case.paused`, `dunning_case.resumed`, `dunning_case.charges_waived`, `dunning_case.closed`, `collection_case.created`, `collection_case.submitted`, `collection_case.failed`, `collection_case.payout_recorded`, `collection_case.closed`, `subscription.service.suspended`, `subscription.service.unsuspended`. Prozesse im Audit-Log: `invoice.dunning_*`, `invoice.collection_handover`, `collection_case.*`, `subscription.service.suspend` / `unsuspend`.

## Einstellungen

Alles Mandanteneinstellungen (Administration → Einstellungen → Mahnwesen / Inkasso; Auflösung Mandant → alle Mandanten → Umgebung):

| Einstellung                                  | Standard   | Beschreibung                                                      |
| -------------------------------------------- | ---------- | ----------------------------------------------------------------- |
| `DUNNING_MODE`                               | `proposal` | `off`, `proposal`, `automatic`                                    |
| `DUNNING_MIN_AMOUNT`                         | `0`        | Rechnungen mit kleinerem offenem Saldo (EUR) erhalten keinen Fall |
| `DUNNING_INTEREST_RULE`                      | `off`      | `off`, `de_bgb_288`, `eu_late_payment`, `fixed`                   |
| `DUNNING_INTEREST_FIXED_RATE_PERCENT`        |            | Vereinbarter Satz für `fixed`                                     |
| `DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT`    |            | Neuerer Basis- bzw. Referenzzinssatz                              |
| `DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM` |            | Dessen Beginn (1. Januar oder 1. Juli)                            |
| `DUNNING_FLAT_FEE_BUSINESS`                  | `false`    | Pauschale von 40 EUR für Unternehmensschuldner                    |
| `DUNNING_ORDER_BLOCK_THRESHOLD`              | `off`      | Siehe oben                                                        |
| `DUNNING_SUSPENSION_THRESHOLD`               | `off`      | Siehe oben                                                        |
| `COLLECTION_MODE`                            | `manual`   | Übergabe `manual` oder `automatic`                                |
| `COLLECTION_HANDOVER_GRACE_DAYS`             | `0`        | Tage nach der letzten Frist, bis eine Rechnung bereit ist         |
| `BILLING_DEFAULT_COLLECTION_PROVIDER`        | `manual`   | Provider-Typ                                                      |
| `COLLECTION_AGENCY_NAME`                     |            | Name des Inkassounternehmens (Fallakte, E-Mail)                   |
| `COLLECTION_AGENCY_EMAIL`                    |            | Fallakten werden an diese Adresse gesendet (Provider `manual`)    |

Für die gesamte Bereitstellung: `DUNNING_SCHEDULER_INTERVAL` (Standard 1 Stunde), `DUNNING_SCHEDULER_BATCH_SIZE` (100), `DYNAMIC_COLLECTION_PROVIDERS`.

## Weiterführende Dokumentation

- **[Rechnungen](./invoices.md)**, **[Postversand](./postal-delivery.md)**, **[Spooler](./spooler.md)**
- **[Buchhaltung](./accounting.md)** Rollen und Buchungen
- **[Servicedetails](./service-details.md#sperrung)** Service-Sperre
- **[Aufgabenzentrale](./action-center.md)**, **[Webhooks](./webhooks.md)**, **[Authentifizierung](./authentication.md)** (PAT-Scopes)
