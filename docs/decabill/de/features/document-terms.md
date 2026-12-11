<!-- nav: Zahlungs- und Lieferbedingungen -->

# Zahlungs- und Lieferbedingungen

Decabill druckt **Zahlungsbedingungen** und **Lieferbedingungen** auf Rechnungen und Angebote, bettet sie in das ZUGFeRD-/Factur-X-XML ein und zeigt sie in der Billing Console an (Administrations- und Kundenansichten).

## Was die Bedingungen umfassen

| Bedingungen         | Form                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zahlungsbedingungen | `paymentDueDays`: zahlbar innerhalb von N Tagen nach Rechnungsdatum ohne Abzug (`0` = sofort, max. `365`). Das Fälligkeitsdatum der Rechnung ist das Ausstellungsdatum plus N Tage.                                                                                                                                                                              |
| Lieferbedingungen   | `deliveryTermsCode`: eine der elf Incoterms®-2020-Klauseln (`EXW`, `FCA`, `CPT`, `CIP`, `DAP`, `DPU`, `DDP`, `FAS`, `FOB`, `CFR`, `CIF`) mit optional benanntem Ort (`deliveryTermsPlace`) oder `CUSTOM` mit Freitext (`deliveryTermsText`, max. 1000 Zeichen). Verwenden Sie `CUSTOM` für digitale Waren und Dienstleistungen, für die Incoterms nicht gelten. |

## Wo sie festgelegt werden (Kaskade)

Jeder Aspekt (Zahlung, Lieferung) wird unabhängig aufgelöst; die erste Ebene, die einen Wert setzt, gewinnt:

```mermaid
flowchart LR
    Doc["Überschreibung am Dokument<br/>(Ausstellungsdialog der manuellen Rechnung / Angebotseditor)"] --> Plan["Tarif<br/>(/administration/service-plans)"]
    Plan --> Global["Globaler Standard<br/>(BILLING_DEFAULT_* env)"]
```

| Dokument                                | Berücksichtigte Ebenen                                                               |
| --------------------------------------- | ------------------------------------------------------------------------------------ |
| Abonnement- / Abrechnungstag-Rechnung   | Tarif des Abonnements der Rechnung → globaler Standard                               |
| Manuelle Rechnung                       | Ausstellungsdialog (`dueInDays`, Lieferbedingungen) → Tarif des Abonnements → global |
| Angebot                                 | Angebotseditor → globaler Standard                                                   |
| Rechnung aus einem angenommenen Angebot | Die Bedingungen des Angebots (wie archiviert) → globaler Standard                    |
| Rechnung über Projektzeiten             | Globaler Standard                                                                    |

Die globalen Standardwerte stammen aus `BILLING_DEFAULT_PAYMENT_DUE_DAYS` (Standard `14`, der bisherige feste Wert) und `BILLING_DEFAULT_DELIVERY_TERMS_CODE` / `_PLACE` / `_TEXT` (nicht gesetzt = keine Lieferbedingungen). Ungültige Werte werden mit einer Warnung beim Start ignoriert. Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md).

PAT-Scopes: Um die globalen Standardwerte auf der Einstellungsseite zu ändern, ist `settings:admin` erforderlich; zum Lesen (`GET /admin/billing/document-terms/defaults`) `billing:admin`. Bedingungen am Tarif erfordern `catalog:admin`, am Angebot `offers:admin` und an der Rechnung beim Ausstellen `invoices:admin`.

## Festschreiben

Die Bedingungen werden aufgelöst und **am Dokument gespeichert**, sobald es endgültig wird:

- **Rechnungen**: beim Ausstellen (`InvoiceIssuanceService.issueDraft`), zusammen mit dem Fälligkeitsdatum. Eine vollständig über Aktionen beglichene Rechnung (Saldo null) gilt beim Ausstellen als bezahlt und trägt keine Zahlungsbedingungen.
- **Angebote**: beim Archivieren. Bei der Annahme gehen die archivierten Bedingungen auf die daraus entstehende Rechnung über.

Spätere Änderungen am Tarif oder an der Umgebung ändern bereits ausgestellte oder archivierte Dokumente nicht; neu erzeugte PDFs zeigen die gespeicherten Bedingungen. Dokumente, die vor dieser Funktion ausgestellt wurden, haben keine gespeicherten Bedingungen und werden wie bisher dargestellt.

## Dokumente

| Ausgabe                         | Zahlungsbedingungen                                                                                                                                                     | Lieferbedingungen                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| PDF von Rechnung / Angebot      | Abschnitt „Terms“ („Payable within 14 days of the invoice date without deduction.“)                                                                                     | Derselbe Abschnitt, z. B. `DAP – Delivered at Place, Berlin (Incoterms® 2020)` oder der Freitext       |
| E-Rechnungs-XML (CII, EN 16931) | `SpecifiedTradePaymentTerms/Description` (BT-20) und bei Rechnungen `DueDateDateTime` (BT-9)                                                                            | `ExchangedDocument/IncludedNote` mit `SubjectCode` `AAR` (UNTDID 4451 „terms of delivery“; BT-21/BT-22) |
| Vollgutschriften (Storno)       | – (kein fälliger Betrag)                                                                                                                                                | –                                                                                                       |
| Teilgutschriften                | BT-20-Verrechnungstext („Offset against the open balance of invoice …; any amount already paid is refunded or credited to future invoices.“), auch auf dem PDF gedruckt | –                                                                                                       |

EN 16931 kennt keinen eigenen Business Term für Lieferbedingungen (`ApplicableTradeDeliveryTerms` gibt es nur im Profil EXTENDED). Die Notiz hält das XML daher für das Profil EN 16931 gültig. Die Ausgabe von BT-20 / BT-9 erfüllt außerdem Regel BR-CO-25 (Fälligkeitsdatum oder Zahlungsbedingungen erforderlich, wenn ein Betrag fällig ist).

PDFs von Kundenrechnungen drucken außerdem den **Leistungszeitraum** (`Service period` / `Service date`), also denselben Zeitraum, der als `BillingSpecifiedPeriod` (BG-14) eingebettet ist.

## API

| Endpoint                                                      | Felder                                                                                                                                       |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST /service-plans`, `POST /service-plans/:id`              | `paymentDueDays`, `deliveryTermsCode`, `deliveryTermsPlace`, `deliveryTermsText` (Aktualisierung: weggelassen = unverändert, `null` = erben) |
| `GET /service-plans`, `GET /public/service-plan-offerings`    | Gespeicherte Überschreibungen plus `effectiveDocumentTerms` (gegen den globalen Standard aufgelöst)                                          |
| `POST /admin/billing/offers`, `PUT /admin/billing/offers/:id` | Dieselben vier Felder (`null` = globaler Standard)                                                                                           |
| `GET /admin/billing/offers/:id`                               | Gespeicherte Bedingungen plus `effectiveDocumentTerms`                                                                                       |
| `GET /offers/:id` (Kunde)                                     | Effektive Bedingungen des Angebots                                                                                                           |
| `POST /admin/billing/invoices/:invoiceRefId/issue`            | `dueInDays` (Zahlungsbedingungen), `deliveryTermsCode`, `deliveryTermsPlace`, `deliveryTermsText`                                            |
| Rechnungsdetails (Kunde und Administrator)                    | Gespeicherte Bedingungen (`null` bei Entwürfen und älteren Rechnungen)                                                                       |

Validierung: `CUSTOM` erfordert `deliveryTermsText`; bei einer Incoterms-Klausel wird ein Text verworfen, bei einem `CUSTOM`-Code ein Ort. Steuerzeichen und in XML 1.0 ungültige Code Units (einzelne Surrogates, U+FFFE / U+FFFF) werden entfernt, auch aus früher gespeicherten Werten, wenn diese gedruckt oder eingebettet werden; Leerraum im Ort wird zusammengefasst.

## Billing Console

- **Administration → Tarife:** Zahlungs- und Lieferbedingungen pro Tarif; leere Felder zeigen den effektiven globalen Standard.
- **Administration → Angebote:** Bedingungen pro Angebotsentwurf; die Angebotsdetails zeigen die effektiven Bedingungen.
- **Administration → Abrechnung → Rechnungen → Ausstellen:** Zahlungsziel in Tagen und Lieferbedingungen für die manuelle Rechnung.
- **Kundenansichten:** Rechnungs- und Angebotsdetails zeigen die Bedingungen; bei der Tarifbestellung erscheinen die effektiven Bedingungen des Tarifs.
