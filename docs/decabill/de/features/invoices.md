<!-- nav: Rechnungen -->

# Rechnungen

Rechnungsstellung, Erzeugung von ZUGFeRD-PDFs, Sammeln offener Posten und Auslösen von Zahlungen für Kunden und Administratoren von Decabill.

## Übersicht

Decabill speichert Rechnungen in PostgreSQL; ausgestellte Zustände sind unveränderlich. Die PDFs folgen den ZUGFeRD-Konventionen und enthalten eingebettetes EN-16931-XML. Kunden bezahlen über Stripe Checkout oder, falls aktiviert, per automatischer Abbuchung; Admins können manuelle Rechnungen anlegen und den Zahlungsstatus anpassen.

### Währungen

Jede Rechnung hat eine `currency` (ISO 4217, in Listen- und Detailantworten enthalten). Rechnungen zu Abonnements und offenen Posten lauten auf die **Abonnementwährung** (die Abrechnungswährung des Kunden zum Zeitpunkt der Abonnementbestellung, standardmäßig EUR); manuelle Rechnungen, Rechnungen aus Angeboten und Projektrechnungen verwenden die Währung ihrer Quelle. Wo keine Währung angegeben ist, gilt **EUR**; bestehende reine EUR-Installationen verhalten sich daher wie bisher.

Neue Eingaben akzeptieren **nur bekannte Währungen**: die aktiven ISO-4217-Codes (keine Fonds, Edelmetalle, SZR oder Testcodes). Diese Liste teilen sich die Backend-Validierung (`IsKnownCurrency`, getrimmt und in Großbuchstaben umgewandelt, sodass `usd` funktioniert) und die Währungsauswahl der Console (Typeahead nach Code oder Name). Das gilt für manuelle Rechnungen, Lieferantenrechnungen, Angebote, Projekte, Lagerartikel, Wechselkurse, Finanzkonten und die Währungseinstellungen (`BILLING_DEFAULT_CURRENCY`, `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`). Eingehende E-Rechnungen mit unbekannter `currencyID` werden abgelehnt; fehlt `currencyID`, gilt EUR. Früher gespeicherte Dokumente behalten ihren Code. Beträge werden mit den Nachkommastellen der jeweiligen Währung angezeigt (JPY ohne, KWD mit drei). Berichte, Dashboards und Buchhaltung rechnen andere Währungen in die funktionale Währung um (siehe [Buchhaltung: Fremdwährung](./accounting.md#fremdwährung)).

## Rechnungsstatus

| Status           | Beschreibung                                                     |
| ---------------- | ---------------------------------------------------------------- |
| `draft`          | Bearbeitbar; nur bei manuellen Rechnungen von Admins             |
| `issued`         | Abgeschlossen; Positionen und Beträge sind unveränderlich        |
| `paid`           | Beglichen, zumindest teilweise durch Geld (Zahlungen)            |
| `partially_paid` | Ein Teil des Saldos ist beglichen                                |
| `overdue`        | Fälligkeitsdatum überschritten, ohne vollständige Begleichung    |
| `credited`       | Nur durch Gutschriften bzw. Kundenguthaben beglichen (kein Geld) |
| `written_off`    | Restsaldo als uneinbringlich ausgebucht                          |
| `void`           | Storniert; Stornobeleg als PDF verfügbar                         |

Das Mahnwesen ändert den Status nicht: Eine gemahnte Rechnung bleibt `overdue` (bzw. `partially_paid`), solange ihr Mahnfall läuft. Rechnungsantworten führen den Mahnstatus daneben: `dunningLevel` (höchste ausgestellte Mahnstufe, `0` = keine) und `dunningStatus` (`active`, `paused`, `in_collection`, `closed` oder `null` ohne Mahnung). Einträge der Admin-Liste enthalten zusätzlich `collectionCaseId` (offener oder letzter Inkassofall). Siehe [Mahnwesen und Inkasso](./dunning.md).

**Unveränderlichkeit:** Nur Rechnungen im Status `draft` lassen sich bearbeiten oder löschen. Ausgestellte Rechnungen können storniert werden, solange nichts bezahlt, gutgeschrieben oder ausgebucht wurde; andernfalls gleichen Sie stattdessen den Saldo aus.

**Stornierte Abonnementperioden:** Eine Periode, deren Rechnung storniert wurde, wird nicht automatisch erneut abgerechnet. Um sie erneut abzurechnen, erstellen Sie eine Rechnung für das Abonnement. Bis dahin kostet die Periode nichts: Eine Kündigung erstattet dafür nichts, eine Preisänderung wird weder berechnet noch gutgeschrieben, und Rechnungen früherer Perioden bleiben unberührt. Gibt es eine Ersatzrechnung, gehen Erstattungen auf diese.

## Ausgleichsbuchungen

Offener Saldo und Status ergeben sich aus dem Rechnungsbetrag und seinen **Ausgleichsbuchungen** (`billing_document_settlements`, auch für Lieferantenrechnungen verwendet):

| Ausgleichsbuchung                               | Wirkung auf den Saldo | Erzeugt durch                                                                                                                                                                                                                                           |
| ----------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `payment`                                       | −                     | Stripe-Webhook / automatische Abbuchung (tatsächlicher Betrag und Ereigniszeitpunkt), Admin-Aktion _Als bezahlt markieren_ (optional anteiliger `amount`, `paidAt`), Bankabgleich, Synchronisierung mit dem Zahlungsanbieter                            |
| `payment_reversal`                              | +                     | Admin-Aktion _Als unbezahlt markieren_ (macht alle Geldeingänge rückgängig; Gutschriften bleiben angerechnet, denn eine nur durch Gutschriften beglichene Rechnung hat keinen Geldeingang, der sich rückgängig machen ließe), aufgehobene Bankzuordnung |
| `credit`                                        | −                     | Teilgutschriften (Widerruf, Konfigurationsänderung, Neuberechnung des Preises)                                                                                                                                                                          |
| `refund`                                        | +                     | Erstattung eines Kundenguthabens durch den Zahlungsanbieter, Admin-Aktion _Erstattung_ (`POST /admin/billing/invoices/:id/refund`)                                                                                                                      |
| `write_off`                                     | −                     | Admin-Aktion _Ausbuchen_ (`POST /admin/billing/invoices/:id/write-off`)                                                                                                                                                                                 |
| `write_off_reversal`                            | −                     | Nach einer Ausbuchung geht eine Zahlung oder Gutschrift ein: Die Ausbuchung wird zuerst um diesen Betrag zurückgenommen, nur der Rest wird Kundenguthaben                                                                                               |
| `credit_transfer_in` / `credit_transfer_out`    | − / +                 | Kundenguthaben (negativer Saldo), das bei der Ausstellung automatisch auf die nächste Rechnung des Kunden angerechnet wird                                                                                                                              |
| `default_interest` / `dunning_charge`           | +                     | Teil einer Zahlung auf eine gemahnte Rechnung, der die offene Hauptforderung überstieg und Verzugszinsen bzw. Pauschale und belegte Kosten beglichen hat (Quelle `dunning`)                                                                             |
| `interest_reversal` / `dunning_charge_reversal` | −                     | Nimmt eingezogene Gebühren zurück, wenn die Zahlung, die sie beglichen hat, rückgängig gemacht, erstattet oder ihr Guthaben verschoben wird (Quelle `dunning`)                                                                                          |

Übersteigt eine Gutschrift den offenen Saldo, verbleibt das **Kundenguthaben** auf der Rechnung (negativer Saldo); es wird auf die nächste Rechnung angerechnet oder erstattet. Eine negative Vortragszeile beim Umsatz gibt es nicht, sodass Umsatz und Umsatzsteuer genau einmal gemindert werden. Gutschriften übernehmen die Steuer der gutgeschriebenen Rechnung (`credit_tax`, `tax_rate`) und übersteigen nie den in Rechnung gestellten Nettobetrag. Auszahlungen, die für einen Inkassofall erfasst werden, sind `payment`-Ausgleichsbuchungen mit der Quelle `collection`; ihr Überschuss begleicht die Mahngebühren auf dieselbe Weise (siehe [Mahnwesen und Inkasso](./dunning.md#zahlungen-und-buchung)). Ausgleichsbuchungen sind pro Quelle idempotent (ein Webhook und die synchrone automatische Abbuchung derselben Zahlung werden einmal erfasst) und laufen unter einer Zeilensperre in derselben Transaktion wie die Buchung. Verlauf: `GET /admin/billing/invoices/:id/settlements`.

## Zahlungsreferenz

Jede ausgestellte Rechnung trägt eine Gläubigerreferenz nach ISO 11649 (`RF…`, `paymentReference`), die auf dem PDF steht und in der E-Rechnung als BT-83 dient; bei aktivierter Buchhaltung ist sie auch die strukturierte Referenz des SEPA-GiroCodes (andernfalls enthält der GiroCode die Rechnungsnummer als Verwendungszweck). Die Referenz ist mandantenübergreifend eindeutig. Der Bankabgleich ordnet sie deterministisch zu. Siehe [Buchhaltung](./accounting.md#bank) und [E-Rechnungsformate](./e-invoice-formats.md).

Rechnungsnummern (`INV-{year}-{nnnnn}`) werden standardmäßig aus einem gemeinsamen Pool vergeben; siehe [Nummernkreise](./numbering.md) und `TENANTS_SHARED_NUMBERS`.

## Offene Posten und Abrechnungstag

Wiederkehrende und abschließende Abonnementbeträge werden als **offene Posten** erfasst, statt sofort eine Rechnung zu erzeugen.

Ein Scheduler läuft am **Abrechnungstag** jedes Benutzers (im Benutzerdatensatz gespeichert; standardmäßig der Tag des Monats der Registrierung, höchstens der 28.). An diesem Tag entsteht pro Benutzer eine Sammelrechnung, die alle nicht abgerechneten offenen Posten als Positionen enthält.

Jeder Periodenposten speichert die Zeit, die er abdeckt (`bill_from` bis `bill_until`), und der nächste beginnt dort, wo der letzte endete. Zeiträume, die auf ihre Rechnung warten, z. B. weil der Betrag zu klein ist, werden in einem Posten gesammelt und gemeinsam berechnet; keiner geht verloren oder wird doppelt berechnet. Diese Zeit steht auch als Abrechnungszeitraum auf der Rechnung.

Offene Posten tragen die Währung ihres Abonnements. Ein Kunde mit Posten in mehr als einer Währung (z. B. EUR-Abonnements aus der Zeit vor einem Wechsel der Abrechnungswährung und neuere in USD) erhält **eine Sammelrechnung pro Währung**; jede wird für sich zurückgehalten oder ausgestellt, und ein Fehler in einer Währung (z. B. kein Wechselkurs für einen Nutzungspreis) hält die anderen nicht auf. Beträge werden auf die kleinste Einheit der Währung gerundet; der kleinste abrechenbare Betrag ist eine Einheit ihrer kleinsten Münze (EUR 0.01, JPY 1).

Ist der zu zahlende Betrag (Bruttosumme der Rechnung nach Rabattaktionen und Steuern) größer als null, aber kleiner als **`BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`** (Standard `1.00`, EUR; andere Währungen werden zum heutigen Kurs verglichen), wird die Rechnung **nicht** erzeugt. Die offenen Posten bleiben unberechnet und werden am nächsten Abrechnungstag (oder beim nächsten „Jetzt abrechnen“ durch einen Admin) erneut berücksichtigt. Vollständig rabattierte Rechnungen mit null Brutto werden trotzdem ausgestellt.

Davon getrennt ist `billing_day_of_month` des Tarifs, das die Ausrichtung der Abonnementzeiträume steuert.

```mermaid
sequenceDiagram
    participant Sched as "Scheduler für den Abrechnungstag"
    participant API as InvoiceCreationService
    participant DB as PostgreSQL

    Sched->>DB: Benutzer suchen, deren Abrechnungstag heute ist
    loop Jeder Benutzer mit offenen Posten
        Sched->>API: Sammelrechnung erstellen
        alt Zahlbetrag unter dem Checkout-Minimum
            API-->>Sched: "Posten zurückhalten (keine Rechnung)"
        else Betrag erreicht das Minimum oder ist null (Rabattaktion)
            API->>DB: Rechnung und Positionen aus offenen Posten einfügen
            API->>DB: Posten als abgerechnet markieren
        end
    end
```

Das Scheduler-Intervall legen Sie mit `OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL` fest (Standard: täglich).

## Rechnungszugriff für Kunden

### Zusammenfassung und Listen

- `GET /invoices/summary` – Zusammengefasste Anzahlen und Beträge für den angemeldeten Benutzer
- `GET /invoices/open-overdue` – Offene und überfällige Rechnungen des Benutzers (`issued`, `partially_paid`, `overdue`)
- `GET /invoices/history` – Bezahlte und stornierte Rechnungen des Benutzers (Entwürfe sehen Kunden nie)

Die Rechnungsseite für Kunden zeigt diese in zwei Spalten: **Offene und überfällige Rechnungen** und **Rechnungsverlauf**. Beide Listen sind auf den Benutzer bezogen (nicht nach Abonnement gefiltert). Das abonnementbezogene `GET /invoices/{subscriptionId}` steht für andere Abläufe weiterhin zur Verfügung und schließt Entwürfe ebenfalls aus.

Listen- und Detail-Endpunkte für Kunden (einschließlich der Pfade nach Referenz und pro Abonnement) liefern nie Rechnungen im Status `draft`. Entwürfe sehen bis zur Ausstellung nur Admins.

### Nach Referenz

Rechnungen werden über die stabile `invoiceRefId` angesprochen:

- `GET /invoices/ref/{invoiceRefId}` – Rechnungsdetails
- `GET /invoices/ref/{invoiceRefId}/pdf` – ZUGFeRD-PDF herunterladen
- `GET /invoices/ref/{invoiceRefId}/void-document/pdf` – PDF des Stornobelegs, falls storniert
- `POST /invoices/ref/{invoiceRefId}/pay` – Stripe Checkout starten
- `GET /invoices/ref/{invoiceRefId}/dunning` – Mahnstufe, Gebühren, fälliger Betrag, ausgestellte Mahnungen und nach der Übergabe das Inkassounternehmen
- `GET /invoices/ref/{invoiceRefId}/dunning-notices/{noticeId}/pdf` – Eine Mahnung herunterladen

Abonnementbezogene Pfade bilden dieselben Vorgänge unter `/invoices/{subscriptionId}/ref/{invoiceRefId}` ab.

### Stornieren (Kundenkontext)

Kunden können berechtigte Rechnungen über den abonnementbezogenen Storno-Endpunkt stornieren, sofern die Richtlinie es zulässt.

## Rechnungsvorgänge für Admins

Admin-Routen unter `/admin/billing/invoices`:

- Alle Rechnungen mit Filtern auflisten
- Listen offener und überfälliger Rechnungen über Mandanten hinweg (eingeschränkt durch `X-Tenant`)
- Ablauf für manuelle Rechnungen (siehe [Abrechnungsverwaltung](./billing-administration.md))
- Als bezahlt oder unbezahlt markieren
- Audit-Logs pro Rechnung
- Download von PDF und Stornobeleg
- Eine Rechnung oder Gutschrift senden, die ohne Benachrichtigung abgeschlossen wurde: per E-Mail, als physischer Brief oder als außerhalb von Decabill versendet markieren (siehe unten)
- Mahnwesen (Mahnungen, Pausieren, Fortsetzen, Gebühren erlassen) und Übergabe an das Inkasso pro Rechnung: `GET …/{invoiceRefId}/dunning`, `POST …/{invoiceRefId}/dunning/*`, `POST …/{invoiceRefId}/collection/handover` (Scopes `dunning:admin` / `collection:admin`, siehe [Mahnwesen und Inkasso](./dunning.md))

### Abschließen und senden

Das Ausstellen einer Rechnung und ihre Stornierung (Gutschrift) senden dem Kunden normalerweise im selben Schritt eine E-Mail. Die Console fragt vorher nach: Der Ausstellungsdialog, der Stornodialog, die Bestätigung der Massenstornierung und der Dialog zur Projektabrechnung enthalten jeweils ein Kontrollkästchen **… per E-Mail an den Kunden senden** (standardmäßig aktiviert; bei einer Stornierung nur dann, wenn die Rechnung selbst versendet wurde). Ist es deaktiviert, wird das Dokument wie bisher abgeschlossen, gebucht und im Kundenkonto angezeigt, aber nichts versendet; die Liste zeigt es als **… (nicht gesendet)**, und das Zeilenmenü bietet die unten beschriebenen Versandaktionen an.

Hat der Mandant einen Postdienstleister konfiguriert, zeigen der Ausstellungsdialog, der Dialog für die Einzelstornierung und der Abrechnungsdialog statt des Kontrollkästchens die Auswahl **An den Kunden senden**: **Per E-Mail**, **Als Brief** oder **Noch nicht senden** (eine Gutschrift übernimmt standardmäßig den Kanal, über den die Rechnung versendet wurde). Wählen Sie den Brief, wird das Dokument ohne E-Mail abgeschlossen und der Brief direkt danach gespoolt. Im Zeilenmenü fragen **An Kunden senden** / **Gutschrift senden** ebenso nach dem Kanal, und **Als versendet markieren** / **Gutschrift als versendet markieren** erfassen eine außerhalb von Decabill erfolgte Zustellung mit ihrem Datum.

Eine nicht versendete Rechnung oder Gutschrift lässt sich über einen von drei Kanälen zustellen:

| Kanal    | Endpunkt für Rechnungen             | Endpunkt für Gutschriften                       | Was passiert                                                                                                                                                                    |
| -------- | ----------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `email`  | `POST …/{invoiceRefId}/send`        | `POST …/{invoiceRefId}/send-credit-note`        | Gespoolt: Das PDF wird per E-Mail versendet (Projektrechnungen mit angehängtem Aufwandsbericht)                                                                                 |
| `letter` | `POST …/{invoiceRefId}/send-letter` | `POST …/{invoiceRefId}/send-credit-note-letter` | Gespoolt: Der Postdienstleister des Mandanten druckt und verschickt das PDF (siehe [Postversand](./postal-delivery.md)); zusätzlich PAT-Scope `letters:admin`                   |
| `manual` | `POST …/{invoiceRefId}/mark-sent`   | `POST …/{invoiceRefId}/mark-credit-note-sent`   | Es wird nichts gesendet: Erfasst, dass das Dokument auf anderem Weg versendet wurde (von Hand gedruckt und verschickt, übergeben); optionaler Body `{ "sentAt": "<ISO date>" }` |

Alle Pfade liegen unter `/admin/billing/invoices`; Scope `invoices:admin`.

| Endpunkt                                             | Body                                         |
| ---------------------------------------------------- | -------------------------------------------- |
| `POST /admin/billing/invoices/{invoiceRefId}/issue`  | `notifyCustomer?` (Standard `true`)          |
| `POST /admin/billing/invoices/{invoiceRefId}/void`   | `note?`, `notifyCustomer?` (Standard `true`) |
| `POST /admin/billing/projects/{projectId}/bill-time` | `…`, `notifyCustomer?` (Standard `true`)     |

**Gespoolter Versand.** E-Mail- und Briefversand laufen als `document.send`-Jobs des [Spoolers](./spooler.md) statt innerhalb des Requests. Das Dokument gilt als versendet, sobald der Request zurückkehrt: `sentAt` (bzw. `voidDocumentSentAt`) und der Kanal werden atomar gesetzt, sodass ein zweiter Versand über einen beliebigen Kanal abgelehnt wird und gleichzeitige Requests nur einmal senden. Die Antwort ist der Eintrag der Admin-Liste mit `spoolJobId`. Der Spool-Job versendet das Dokument anschließend per E-Mail oder übergibt es dem Postdienstleister, mit bis zu 3 Versuchen. Schlägt der Job endgültig fehl oder wird er auf der Spooler-Seite abgebrochen, wird die Reservierung aufgehoben: Das Dokument erscheint wieder als nicht versendet und kann auf anderem Weg versendet (oder der Job erneut ausgeführt) werden. Bei Briefen kann auch der spätere Status des Dienstleisters die Reservierung wieder aufheben (siehe [Postversand](./postal-delivery.md#lebenszyklus-eines-briefs)).

**Prüfungen, bevor etwas reserviert wird** (400, nichts versendet): Abgelehnt werden Entwürfe, stornierte Rechnungen (bei `send` / `send-letter`), nicht stornierte Rechnungen (bei Gutschriftaktionen) und bereits versendete Dokumente. Für E-Mails ist eine Rechnungs-E-Mail-Adresse des Kunden nötig. Für einen Brief sind ein konfigurierter Postdienstleister (`GET /admin/billing/capabilities` → `postalDelivery.available`), ein vollständiger Aussteller und eine vollständige Postanschrift im Abrechnungsprofil des Kunden nötig (Name oder Firma, Straße, Postleitzahl, Ort, zweistelliges Länderkürzel).

**Als versendet markieren.** `sentAt` ist standardmäßig der aktuelle Zeitpunkt; er darf nicht in der Zukunft liegen (5 Minuten Uhrenabweichung werden toleriert) und nicht vor dem Tag, an dem die Rechnung ausgestellt (Gutschrift: storniert) wurde. Das Audit-Log erfasst `invoice.mark_sent` / `invoice.void_document_mark_sent`; gespoolte Versendungen erfassen `invoice.send` / `invoice.send_letter` (Gutschrift: `invoice.void_document_send` / `invoice.void_document_send_letter`), sobald der Versand tatsächlich stattgefunden hat.

`sentAt` / `voidDocumentSentAt` erfassen, wann die Rechnung bzw. Gutschrift versendet wurde, `sentVia` / `voidDocumentSentVia` auf welchem Weg (`email`, `letter`, `manual`; null, solange nicht versendet). Einträge der Admin-Liste enthalten sie zusammen mit `canSend` / `canSendCreditNote`. Abonnementrechnungen aus dem Abrechnungslauf und Rechnungen, die bei der Annahme eines Angebots entstehen, werden weiterhin automatisch per E-Mail versendet (direkt, nicht gespoolt; `sentVia: email`). Angebote mit Abrechnung `delayed` oder `manual` halten ihre Rechnung stattdessen als gesperrten Entwurf zurück (Listenstatus **Für Angebot zurückgehalten**, `heldForOffer`, `offerId`, `scheduledIssueAt`); er kann weder bearbeitet noch gelöscht werden und wird mit den Bedingungen des Angebots ausgestellt, am Ausstellungsdatum oder über **Ausstellen** (siehe [Angebote](./offers.md#abrechnung-angenommener-angebote)). Dokumente, die vor Einführung dieser Option abgeschlossen wurden, gelten als versendet; Dokumente, die vor der Erfassung des Kanals versendet wurden, melden `email`.

**Jetzt abrechnen:** `POST /admin/billing/bill-now` erzwingt die Rechnungserzeugung für ausgewählte Benutzer außerhalb des Schedulers.

## PDF-Erzeugung

Rechnungs-, Gutschrifts- und Angebots-PDFs sind **hybride Dokumente nach Factur-X 1.0 / ZUGFeRD 2.x** (Profil EN 16931): PDF/A-3b mit XMP-Identifikation und dem Factur-X-Erweiterungsschema, einem sRGB-Output-Intent (ICC-Profil im Code erzeugt) und dem CII-XML als Anhang `factur-x.xml` (`text/xml`, AFRelationship `Alternative`). Prüfen Sie die Dokumente mit einem Factur-X-Validator wie Mustang (`--action validate`).

Offene EUR-Rechnungen enthalten neben der Bankverbindung zusätzlich einen **SEPA-Zahlungs-QR-Code** (EPC069-12 „GiroCode“, Version 002, Fehlerkorrektur M): Empfänger `BILLING_ISSUER_NAME`, `BILLING_ISSUER_IBAN` (mod-97-geprüft) und optional `BILLING_ISSUER_BIC`, der offene Saldo und die Rechnungsnummer als Verwendungszweck. Er entfällt bei anderen Währungen, fehlenden oder ungültigen IBANs, Nullsalden, Gutschriften, Angeboten und Kopien von Lieferantenrechnungen.

Mit dem lokalen Provider werden PDFs unter `{FILE_STORAGE_ROOT}/customer/invoices` gespeichert (Compose-Standard `/data/customer/invoices`), bei `FILE_STORAGE_PROVIDER=s3` als S3-Objektschlüssel `customer/invoices/...`. Die Angaben zum Aussteller stammen aus Umgebungsvariablen:

- `BILLING_ISSUER_*` (Name, USt-IdNr., Adresse, E-Mail, IBAN)
- `BILLING_TAX_RATE_STANDARD` und `BILLING_TAX_RATE_REDUCED`

Ausgestellte Rechnungen (und Gutschriften) stellen außerdem Kunden-E-Mails über BullMQ in die Queue; siehe [E-Mail-Benachrichtigungen](./email-notifications.md).

Rechnungs-PDFs enthalten den Leistungszeitraum sowie die Zahlungs- und Lieferbedingungen der Rechnung; das XML bettet sie als BG-14, BT-20 / BT-9 und als `AAR`-Hinweis ein. Die Bedingungen stammen aus dem Dokument, dem Tarif des Abonnements oder den Umgebungsvariablen `BILLING_DEFAULT_*` und werden bei der Ausstellung eingefroren. Siehe [Zahlungs- und Lieferbedingungen](./document-terms.md).

Manuelle Rechnungen, Projektrechnungen und Gutschriften aus einer Admin-Stornierung können einen optionalen Freitext-Hinweis enthalten: Er wird im Abschnitt „Notes“ gedruckt und als Rechnungshinweis (BT-22) eingebettet. Siehe [Dokumentnotizen](./document-notes.md).

## Kundenreferenzen

Rechnungen tragen die Referenzen des Kunden (siehe [Kundenreferenzen](./customer-references.md)): aus dem angenommenen Angebot, dem Abonnement, dem Projekt, der Artikelbestellung oder der Eingabe bei manuellen Rechnungen, mit der Dauerbestellreferenz des Profils als Rückfall, und werden bei der Ausstellung eingefroren. Das PDF druckt sie als Kopfkarten; die E-Rechnung trägt die Bestellreferenz als BT-13 (sonst wie bisher die Abonnementnummer), den Vertrag als BT-12, das Projekt als BT-11 und eine dokumenteigene Käuferreferenz als BT-10. Gutschriften, Teilgutschriften und Mahnungen verwenden die Referenzen ihrer Rechnung. Offene Posten mit unterschiedlichen Referenzsätzen werden auf getrennten Rechnungen abgerechnet (je Währung und Referenzsatz). `customerReferences` steht in Rechnungslisten und -details sowie in den Payloads der `invoice.*`-Webhooks; Entwürfe manueller Rechnungen nehmen `customerReferences` bei Anlage und Änderung an.

## Nutzung auf Rechnungen

Haben der Tarif oder die abrechenbaren Add-ons des Abonnements Zähler-Zuordnungen, erzeugt die Rechnungserstellung **pro Zuordnung eine eigene Zeile** (Tarif und jedes Add-on getrennt). Jede Zeile berechnet `max(0, aggregatedValue - effectiveIncludedUsage) × effectiveUnitPriceNet`. Derselbe Katalogzähler an Tarif und Add-ons wird nicht zu einer Zeile zusammengeführt. Siehe [Nutzungszähler](./usage-meters.md).

Altverhalten: Gibt es keine Zähler-Zuordnungen, werden die Nutzungskosten aus dem neuesten `usagePayload` (`totalCost` / `usageCost` / `units`×`unitPrice`) in der Basiszeile des Abonnements übernommen.

Nutzung wird über `POST /admin/usage/record` gemeldet (nur Admin oder API-Schlüssel). Kunden können die Nutzung über `GET /usage/summary/{subscriptionId}` und die Zählerübersichten des Abonnements abrufen, aber keine Datensätze übermitteln. Prepaid-Tarife überspringen Zähler- und Altnutzungskosten.

## Zahlung

Zahlungsablauf für Kunden:

1. `POST .../pay` erstellt eine Stripe-Checkout-Session
2. Der Benutzer schließt den Checkout bei Stripe ab und kehrt zu `/invoices?payment=success` zurück (die Oberfläche zeigt bis zur Bestätigung einen Wartezustand)
3. Der Stripe-Webhook setzt die Rechnung auf bezahlt (idempotent); die Rechnungsseite zeigt anschließend die bestätigte Zahlung

Checkout und Abbuchungen über gespeicherte Zahlungsmethoden setzen einen offenen Saldo von mindestens **`BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`** voraus (Standard **1.00**). Darunter ist `canPay` false, die Bezahlen-Schaltfläche ist mit einer Erklärung deaktiviert, und die API lehnt die Zahlung ab.

Das Minimum ist ein EUR-Betrag. Salden von Rechnungen in einer anderen Währung werden zum heutigen EZB- bzw. manuellen Kurs verglichen (die Ablehnung nennt das Minimum in der Rechnungswährung); EUR-Rechnungen werden wie bisher verglichen. Stripe-Zahlungen müssen außerdem Stripes eigenen Mindestbetrag der Rechnungswährung erreichen (siehe [Zahlungsabwicklung](./payment-processing.md#mindestbeträge-für-abbuchungen)). Ohne Kurs wird der nicht umgerechnete Saldo verglichen und eine Warnung protokolliert, sodass ein fehlender Kurs nie eine Zahlung blockiert. Dieselbe Regel gilt für die automatische Abbuchung und die Projektabrechnung. Rechnungsantworten enthalten `belowMinimumPayment` (das serverseitige Ergebnis; Listen laden vorher die Kurse ihrer Währungen, damit sie mit der Detailansicht übereinstimmen); `GET /invoices/summary` liefert `minCheckoutPaymentAmount` mit `minCheckoutPaymentCurrency` (`EUR`), und die Console zeigt das Minimum in dieser Währung an.

Bei einer gemahnten Rechnung belastet der Checkout die offene Hauptforderung zuzüglich der offenen Mahngebühren (Verzugszinsen, Pauschale, belegte Kosten); automatische Abbuchungen über eine gespeicherte Zahlungsmethode bleiben beim Rechnungssaldo. Siehe [Mahnwesen und Inkasso](./dunning.md#zahlungen-und-buchung).

Siehe [Zahlungsabwicklung](./payment-processing.md) und [Automatische Abrechnung](./auto-billing.md). Ist die automatische Abbuchung für eine Rechnung **in Bearbeitung** oder **im erneuten Versuch**, ist `canPay` false, bis der Versuch abgeschlossen ist, die Wiederholungen erschöpft sind oder die automatische Abbuchung deaktiviert wird (eine reine Planung blockiert nicht).

## Abrechnung von Projektzeiten

Admins rechnen erfasste Projektstunden über `POST /admin/billing/projects/{projectId}/bill-time` mit einem Body `{ from, to }` ab. Das Modal der Billing Console übernimmt diesen Zeitraum standardmäßig aus `GET .../unbilled-time-bounds`. Der Vorgang:

1. Prüft, ob das Abrechnungsprofil des zugeordneten Kunden vollständig ist
2. Fasst nicht abgerechnete Zeiteinträge zusammen, die vollständig im angefragten Zeitraum liegen
3. Erstellt einen Rechnungsentwurf mit einer Position (Projektname, Menge = abgerechnete Stunden, Netto-Einzelpreis = Stundensatz) und stellt ihn sofort aus
4. Versieht diese Zeiteinträge mit `invoiceId` und `billedAt`

Das ist unabhängig vom Sammeln offener Posten am Abrechnungstag des Benutzers. Projektrechnungen sind über `projectId` im Rechnungsdatensatz mit dem Projekt verknüpft.

Siehe **[Projekte](./projects.md)** für Kennzahlen, Regeln zur Neuzuordnung und den Mindestabrechnungsbetrag.

## Ablauf für manuelle Rechnungen (Admin)

1. `POST /admin/billing/invoices/manual` – Entwurf mit Benutzer, optionalem Abonnement, eigenen Positionen und optionalem `note` anlegen
2. `POST /admin/billing/invoices/{invoiceRefId}` – Positionen des Entwurfs aktualisieren (und `note`; fehlt es, bleibt es erhalten)
3. `POST /admin/billing/invoices/{invoiceRefId}/issue` – Entwurf ausstellen (erfordert ein vollständiges Kundenprofil); optionale `dueInDays` und Lieferbedingungen überschreiben die Standardwerte des Tarifs bzw. die globalen Standards; `notifyCustomer: false` stellt ohne E-Mail aus (später über `…/send` senden)
4. `DELETE /admin/billing/invoices/{invoiceRefId}` – Nur Entwürfe löschen

## API-Endpunkte im Überblick

| Zielgruppe | Wichtige Pfade                                                                                                                                                                                                                                      |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kunde      | `/invoices/summary`, `/invoices/open-overdue`, `/invoices/history`, `/invoices/ref/{invoiceRefId}`, `/invoices/ref/{invoiceRefId}/pdf`, `/invoices/ref/{invoiceRefId}/pay`, `/invoices/ref/{invoiceRefId}/dunning`                                  |
| Admin      | `/admin/billing/invoices`, `/admin/billing/invoices/manual`, `/admin/billing/invoices/{invoiceRefId}/issue`, `/admin/billing/bill-now`, `/admin/billing/invoices/{invoiceRefId}/dunning`, `/admin/billing/dunning/*`, `/admin/billing/collection/*` |

Vollständige Schemas: [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Webhooks

Das Senden einer Rechnung oder der Gutschrift einer stornierten Rechnung (per E-Mail, als Brief oder als versendet markiert) veröffentlicht `invoice.sent` mit `documentKind`, `channel`, `sentAt`, `spoolJobId` und `supplementary`. Bankabgleich und Synchronisierung mit dem Zahlungsanbieter veröffentlichen `payment.succeeded`, `invoice.paid` / `invoice.credited` und `invoice.unpaid` (aufgehobene Zuordnung) mit `source`, `bankTransactionId` und `matchMode`. Siehe [Webhooks](./webhooks.md).

## Weiterführende Dokumentation

- **[Zahlungsabwicklung](./payment-processing.md)** Stripe Checkout und Webhooks
- **[Abrechnungsverwaltung](./billing-administration.md)** Manuelle Rechnungen und Kennzahlen
- **[Kundenprofile](./customer-profiles.md)** Für die Ausstellung erforderlich
- **[Projekte](./projects.md)** Abrechnung aus erfassten Stunden
- **[Postversand](./postal-delivery.md)** Rechnungen und Gutschriften als physische Briefe versenden
- **[Spooler](./spooler.md)** Versand und Ausdrucke im Hintergrund, Wiederholen und Abbrechen
- **[Mahnwesen und Inkasso](./dunning.md)** Mahnungen, Verzugszinsen und Übergabe an das Inkasso bei überfälligen Rechnungen
- **[Abonnements](./subscriptions.md)** Quelle der offenen Posten
- **[Mandantenfähigkeit](./multi-tenancy.md)** mandantenbezogene Rechnungsdaten

---

_Details zum Ablauf der Rechnungszahlung finden Sie unter [Zahlungsabwicklung](./payment-processing.md)._
