<!-- nav: Postversand -->

# Postversand

Rechnungen, Gutschriften, Angebote, Auftragsbestätigungen und Mahnungen lassen sich dem Kunden als physische Briefe zusenden. Decabill erstellt ein druckfertiges PDF und übergibt es einem Postdienstleister, der es druckt, kuvertiert und verschickt. Der integrierte Dienstleister ist [Pingen](https://www.pingen.com); weitere Dienstleister lassen sich als Plugins ergänzen.

## Übersicht

- **Als Brief senden** ist neben E-Mail und **Als versendet markieren** (außerhalb von Decabill versendet) ein dritter Versandkanal. Er gilt für Dokumente, die ohne Benachrichtigung abgeschlossen und noch nicht versendet wurden: Rechnungen, Gutschriften stornierter Rechnungen, archivierte Angebote, noch nicht versendete Auftragsbestätigungen angenommener Angebote und ohne Versand ausgestellte Mahnungen. Siehe [Rechnungen](./invoices.md#abschließen-und-senden), [Angebote](./offers.md#abschließen-und-senden) und [Mahnwesen und Inkasso](./dunning.md).
- Briefe laufen über den [Spooler](./spooler.md): Das Dokument gilt als versendet (`sentVia: letter`), sobald der Request zurückkehrt, und der Spool-Job übermittelt den Brief im Hintergrund.
- Der Dienstleister meldet den Fortschritt des Briefs über signierte Webhooks. Kann der Dienstleister einen Brief nicht verarbeiten, wird das Dokument wieder freigegeben; Briefe, die Aufmerksamkeit erfordern, erscheinen in der [Aufgabenzentrale](./action-center.md).
- Alles wird pro Mandant konfiguriert (Console **Administration → Einstellungen**: **Postversand** für die allgemeinen Optionen, **Anbieter → Post** für die Zugangsdaten des Dienstleisters), sodass jeder Mandant ein eigenes Konto beim Dienstleister nutzen kann.

`GET /admin/billing/capabilities` liefert `postalDelivery: { available, provider, providerName }`; `available` ist `true`, wenn der Standard-Dienstleister des Mandanten registriert und konfiguriert ist.

## Voraussetzungen pro Brief

Geprüft, bevor das Dokument reserviert wird (400, nichts versendet):

- Postversand für den Mandanten konfiguriert (siehe [Einrichtung von Pingen](#einrichtung-von-pingen))
- Vollständiger Aussteller (`BILLING_ISSUER_*`): Name und Adresse bilden die Absenderadresse
- Das Abrechnungsprofil des Kunden enthält eine vollständige Postanschrift: Firma und / oder Vor- und Nachname, Adresszeile 1, Postleitzahl, Ort und ein zweistelliges Länderkürzel (Adresszeile 2 ist optional)
- Das Dokument ist versendbar: abgeschlossen, noch nicht versendet, Angebote nicht abgelaufen, Mahnungen nur, solange ihre Rechnung noch offen ist (eine Mahnung, deren Rechnung inzwischen beglichen wurde, wird abgelehnt, auch wenn der Spool-Job läuft)

Briefe kosten Geld; persönliche Zugriffstoken benötigen daher für die Endpunkte zum Briefversand den Scope `letters:admin` zusätzlich zu `invoices:admin` / `offers:admin` / `dunning:admin`:

| Endpunkt                                                              | Scopes                            |
| --------------------------------------------------------------------- | --------------------------------- |
| `POST /admin/billing/invoices/{invoiceRefId}/send-letter`             | `invoices:admin`, `letters:admin` |
| `POST /admin/billing/invoices/{invoiceRefId}/send-credit-note-letter` | `invoices:admin`, `letters:admin` |
| `POST /admin/billing/offers/{id}/send-letter`                         | `offers:admin`, `letters:admin`   |
| `POST /admin/billing/offers/{id}/confirmation/send-letter`            | `offers:admin`, `letters:admin`   |
| `POST /admin/billing/dunning/notices/{noticeId}/send-letter`          | `dunning:admin`, `letters:admin`  |

## Der Brief

Das Brief-PDF besteht aus:

1. **Deckblatt** (sofern nicht `BILLING_POSTAL_COVER_PAGE=false`): das Dokumentlogo (falls konfiguriert, siehe [Dokument-Branding](./document-branding.md)), die Empfängeradresse genau im Sichtfenster des Umschlags (darüber eine Zeile mit der Absenderadresse, außer bei Dienstleistern, die dort ihren eigenen Frankier- und Absenderblock drucken, wie Pingen), Dokumenttyp, Nummer und Datum, ein kurzer Hinweis („Please find the invoice … enclosed.“) und eine Fußzeile mit Name, USt-IdNr. und E-Mail des Ausstellers. Die Markenfarbe wird nur für den Dokumenttitel verwendet.
2. **Das gespeicherte Dokument**, unverändert (einschließlich der eingebetteten E-Rechnungsdaten).
3. **Anlagen**: der Aufwandsbericht einer Projektrechnung.

Die Position des Fensters richtet sich nach `BILLING_POSTAL_ADDRESS_POSITION`:

| Wert              | Umschlag                                | Adressfenster                                |
| ----------------- | --------------------------------------- | -------------------------------------------- |
| `left` (Standard) | DIN 5008 Form B (EU)                    | 20 mm von links, 45 mm von oben, 85 x 45 mm  |
| `right`           | Schweizer Fensterumschlag (C5/4 rechts) | 118 mm von links, 50 mm von oben, 85 x 40 mm |

Im linken Fenster beginnt die Adresse 61 mm von oben und umfasst bis zu sechs Zeilen (etwa 24 mm), innerhalb des von Pingen geprüften Adressbereichs (22 mm von links, 60 mm von oben, 85,5 x 25,3 mm). Pingen reserviert den Bereich darüber (Frankierbereich 20/40 mm, 89,5 x 47,5 mm) für seinen Frankiervermerk und die Absenderzeile; alles andere, was dort gedruckt wird, fällt bei Pingens Prüfung mit `protected_stamp_area` durch.

Die Dokumente von Decabill drucken Aussteller und Kunde nebeneinander; ohne Deckblatt fände der Dienstleister die Adresse daher nicht im Fenster. Lassen Sie das Deckblatt aktiviert, es sei denn, Ihr Dienstleister liest die Adresse auf andere Weise.

Der Adressblock enthält die Namenszeilen, die Straßenzeilen sowie Postleitzahl und Ort; das Land wird in Großbuchstaben ergänzt, wenn der Brief das Land des Ausstellers verlässt. Zeilen werden auf die Breite des Fensters gekürzt.

**Duplexdruck** (`PINGEN_PRINT_MODE=duplex`): Jeder Teil beginnt auf einem neuen Blatt. Nach dem Deckblatt und nach einem Dokument mit ungerader Seitenzahl wird vor dessen Anlagen eine leere Rückseite eingefügt, sodass das Dokument nie auf der Rückseite des Deckblatts beginnt.

## Lebenszyklus eines Briefs

Jeder übermittelte Brief wird mit der Brief-ID des Dienstleisters erfasst (`billing_postal_letters`), und sein Status folgt den Webhooks des Dienstleisters. Status bewegen sich nur vorwärts; verspätete oder wiederholte Ereignisse werden ignoriert.

| Status            | Bedeutung                                                                    | Wirkung auf das Dokument                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `submitted`       | Vom Dienstleister angenommen (anschließend geprüft, gedruckt und verschickt) | Gilt als versendet (`sentVia: letter`)                                                                                          |
| `action_required` | Der Dienstleister konnte ihn nicht verarbeiten (z. B. Adresse nicht erkannt) | Freigegeben: erscheint wieder als nicht versendet und kann auf anderem Weg versendet werden; in der Aufgabenzentrale aufgeführt |
| `sent`            | An den Postdienst übergeben                                                  | Versendet; wurde es nach `action_required` freigegeben, wird es erneut reserviert (sofern noch nicht versendet)                 |
| `delivered`       | Zustellung bestätigt (nur einige Versandprodukte melden sie)                 | Versendet (erneut reserviert wie bei `sent`)                                                                                    |
| `undeliverable`   | Zurückgesendet oder nicht zustellbar                                         | Bleibt versendet; in der Aufgabenzentrale aufgeführt                                                                            |
| `cancelled`       | Beim Dienstleister storniert                                                 | Freigegeben: erscheint wieder als nicht versendet                                                                               |

Eine Freigabe greift nur, solange das Dokument noch von diesem Brief reserviert ist: Wurde es inzwischen auf anderem Weg versendet, lässt der Brief es unberührt. Jede Statusänderung wird in das Audit-Log des Dokuments geschrieben (`postal_letter.status`, Stufe `warn` bei `action_required` und `undeliverable`); die Übermittlung wird als `postal_letter.submit` protokolliert, der Versand als `invoice.send_letter`, `invoice.void_document_send_letter`, `offer.send_letter`, `offer.confirmation_send_letter` oder `invoice.dunning_notice_send_letter`.

**Fehler bei der Übermittlung.** Netzwerkfehler, Timeouts, Rate Limits und Fehler des Dienstleisters (HTTP 5xx) wiederholt der Spooler (3 Versuche). Eine Ablehnung durch den Dienstleister (z. B. ungültige Zugangsdaten oder ein Dokument, das der Dienstleister zurückweist) lässt den Spool-Job sofort mit der Begründung des Dienstleisters fehlschlagen; das Dokument wird freigegeben. Beheben Sie die Ursache und wiederholen Sie den Job auf der Spooler-Seite, oder versenden Sie das Dokument auf anderem Weg.

Die Aufgabenzentrale führt Briefe im Status `action_required` oder `undeliverable` als `decabill.letters.attention` auf (Forderungen, PAT-Scope `letters:admin`).

## Einrichtung von Pingen

1. **Legen Sie in Pingen eine API-App an** (Organisationseinstellungen, API) mit dem Grant-Typ **client credentials** und dem Scope `letter`. Der Scope `webhook` ist optional: Decabill verwaltet Webhooks nicht über die API; er ist daher nur nötig, wenn Sie Webhooks selbst mit diesen Zugangsdaten verwalten möchten. Notieren Sie **Client-ID** und **Client-Secret**.
2. Notieren Sie die **Organisations-ID** (eine UUID) der Pingen-Organisation, der die Briefe in Rechnung gestellt werden sollen.
3. **Wählen Sie die Umgebung.** Das Staging-System von Pingen hat eigene Konten und Zugangsdaten; dort versendete Briefe werden geprüft, aber nie gedruckt oder verschickt. Verwenden Sie zum Testen `PINGEN_ENVIRONMENT=staging` mit Staging-Zugangsdaten, für echte Briefe `production`.
4. **Registrieren Sie den Webhook** in Pingen für die Ereigniskategorien **issues**, **sent**, **undeliverable** und **delivered** mit der URL `https://<billing-host>/api/webhooks/postal/pingen` und einem Signierschlüssel aus 20 bis 32 Buchstaben und Ziffern.
5. Tragen Sie die Werte für den Mandanten unter **Administration → Einstellungen** ein: die `PINGEN_*`-Einstellungen unter **Anbieter → Post** (Gruppe **Pingen**), die übrigen unter **Postversand**:

| Einstellung                       | Wert                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `BILLING_DEFAULT_POSTAL_PROVIDER` | `pingen` (Standard)                                                                                                 |
| `PINGEN_ENVIRONMENT`              | `production` (Standard) oder `staging`                                                                              |
| `PINGEN_CLIENT_ID`                | Client-ID der API-App                                                                                               |
| `PINGEN_CLIENT_SECRET`            | Client-Secret der API-App                                                                                           |
| `PINGEN_ORGANISATION_ID`          | UUID der Organisation                                                                                               |
| `PINGEN_WEBHOOK_SIGNING_KEY`      | Der Signierschlüssel des Webhooks                                                                                   |
| `PINGEN_DELIVERY_PRODUCT`         | `cheap` (Standard), `fast`, `bulk`, `premium` oder `registered`; Pingen wählt das passende Produkt für das Zielland |
| `PINGEN_PRINT_MODE`               | `simplex` (Standard) oder `duplex`                                                                                  |
| `PINGEN_PRINT_SPECTRUM`           | `grayscale` (Standard) oder `color`                                                                                 |
| `BILLING_POSTAL_COVER_PAGE`       | `true` (Standard)                                                                                                   |
| `BILLING_POSTAL_ADDRESS_POSITION` | `left` (Standard) oder `right`                                                                                      |

Briefe stehen zur Verfügung, sobald Client-ID, Client-Secret und eine gültige Organisations-ID gesetzt sind. Briefe werden mit automatischem Versand angelegt, sodass Pingen sie ohne manuelle Freigabe in der Pingen-App prüft, druckt und verschickt. Die Kosten stellt Pingen der Organisation in Rechnung.

**Webhooks.** Der Webhook-Endpunkt ist öffentlich. Decabill ermittelt den Brief (und damit den Mandanten) anhand der Brief-ID im Ereignis und prüft dann den Header `Signature` (HMAC-SHA256 des unveränderten Bodys, hexadezimal) mit dem `PINGEN_WEBHOOK_SIGNING_KEY` dieses Mandanten, bevor irgendetwas angewendet wird. Eine falsche oder fehlende Signatur oder ein Mandant ohne Signierschlüssel wird mit 401 beantwortet. Ereignisse zu Briefen, die Decabill nicht kennt (Testereignisse, in der Pingen-App erstellte Briefe), werden ohne Wirkung bestätigt. Ohne funktionierenden Webhook bleiben Briefe `submitted` und das Dokument versendet; von Pingen gemeldete Probleme erreichen Decabill dann nicht.

Da der Endpunkt gemeinsam genutzt wird, können mehrere Mandanten ihre Pingen-Webhooks auf dieselbe URL richten; jedes Ereignis wird mit dem Schlüssel des Mandanten geprüft, der den Brief versendet hat.

## Präferenz des Kunden

Jedes Abrechnungsprofil hat die Einstellung **Bevorzugter Versand** (`preferredDeliveryChannel`): `email` (Standard) oder `letter` („E-Mail und Brief per Post“). Kunden legen sie in ihrem eigenen Abrechnungsprofil fest, Admins unter **Kundenprofile**. Die Auswahl wird nur angeboten, solange der Mandant einen konfigurierten Postdienstleister hat (`postalDeliveryAvailable` in der Profilantwort, `postalDelivery.available` in den Abrechnungsfähigkeiten für Admins); andernfalls wird `letter` abgelehnt, und die Option setzt eine vollständige Postanschrift voraus (auch bei jedem späteren Speichern, solange sie gewählt ist). Eine früher gesetzte Präferenz bleibt sichtbar, wenn der Dienstleister später entfernt wird; Dokumente werden dann nur noch per E-Mail versendet.

Mit `letter` wird jedes Dokument, das Decabill dem Kunden per E-Mail sendet, **zusätzlich** per Post verschickt: Rechnungen bei der Ausstellung (manuell, automatische Abrechnung, „Jetzt abrechnen“, angenommene Angebote, Projektzeit), Gutschriften beim Stornieren, Angebote beim Archivieren, Auftragsbestätigungen bei der Annahme, Mahnungen (automatisch ausgestellt oder von einem Admin freigegeben) und die E-Mail-Versendungen aus den Zeilenmenüs. Die E-Mail wird weiterhin gesendet. Der Brief ist ein ergänzender Spool-Job (`… by letter (customer preference)`):

- Er übernimmt nie den Versandstatus des Dokuments, der zur E-Mail gehört; ein Brief, den der Dienstleister nicht verarbeiten oder zustellen kann, macht das Dokument nicht wieder unversendet, wird aber in der Aufgabenzentrale aufgeführt.
- Dokumente, die ohne Benachrichtigung abgeschlossen wurden („Noch nicht senden“), erhalten ebenfalls keinen Brief; ein ausdrücklicher Versand **Als Brief** bleibt eine reine Briefzustellung.
- Sind Briefe in dem Moment nicht verfügbar (Dienstleister entfernt, Adresse unvollständig), wird der Brief übersprungen und das Überspringen im Audit-Log erfasst (`postal_letter.preferred`).
- Teilgutschriften (Konfigurationsänderungen, Widerrufe) werden nur per E-Mail versendet.

## In der Console

- **Administration → Einstellungen → Postversand** enthält die allgemeinen Briefoptionen des Mandanten, **Anbieter → Post** die Zugangsdaten des Dienstleisters (Secrets sind nur schreibbar).
- Sobald der Standard-Dienstleister konfiguriert ist, bietet jeder Versanddialog (Rechnung, Gutschrift, Angebot, Mahnung) **Per E-Mail** oder **Als Brief** an, und die abschließenden Dialoge (Ausstellen, Stornieren, Angebot archivieren, Aufwand abrechnen) bieten zusätzlich **Noch nicht senden** an. Ohne Dienstleister sehen die Dialoge aus wie bisher (nur E-Mail).
- **Als versendet markieren** in den Zeilenmenüs von Rechnungen und Angeboten erfasst eine außerhalb von Decabill erfolgte Zustellung (Versanddatum, nicht in der Zukunft und nicht vor dem Abschluss des Dokuments); es wird nichts gesendet.
- Briefe laufen über den [Spooler](./spooler.md); fehlgeschlagene Jobs und Briefe, die der Dienstleister nicht verarbeiten oder zustellen konnte, erscheinen in der [Aufgabenzentrale](./action-center.md).

## Webhooks

Jeder Brief veröffentlicht `letter.submitted`, wenn er an den Dienstleister übergeben wird, und pro späterem Status ein Ereignis (`letter.sent`, `letter.delivered`, `letter.undeliverable`, `letter.action_required`, `letter.canceled`) mit `previousStatus` und `documentEffect`. Empfängeradresse, Land und die Begründung des Dienstleisters sind nie enthalten. Siehe [Webhooks](./webhooks.md#briefe-und-spooler).

## Eigene Dienstleister

Weitere Dienstleister werden aus Paketen geladen, die in `DYNAMIC_POSTAL_PROVIDERS` aufgeführt sind, und pro Mandant über `BILLING_DEFAULT_POSTAL_PROVIDER` (den Dienstleistertyp) ausgewählt. Ihre Webhooks gehen unter `POST /api/webhooks/postal/{type}` ein. Siehe [Dynamische Provider-Plugins](./dynamic-provider-plugins.md#postdienstleister).

## Weiterführende Dokumentation

- **[Rechnungen](./invoices.md)** und **[Angebote](./offers.md)** Versandkanäle
- **[Mahnwesen und Inkasso](./dunning.md)** Als Brief versendete Mahnungen
- **[Spooler](./spooler.md)** Versand im Hintergrund, Wiederholen und Abbrechen
- **[Aufgabenzentrale](./action-center.md)** Briefe, die Aufmerksamkeit erfordern
- **[Umgebungskonfiguration](../deployment/environment-configuration.md#postversand)** Alle Einstellungen zum Postversand
- **[Kundenprofile](./customer-profiles.md)** Postanschrift des Kunden
