<!-- nav: E-Rechnungsformate -->

# E-Rechnungsformate

Jede ausgestellte Rechnung ist ein hybrides **Factur-X-/ZUGFeRD**-PDF (PDF/A-3 mit eingebettetem CII-XML). Zusätzlich kann Decabill die strukturierte Rechnung in weiteren international anerkannten EN-16931-Formaten erzeugen. Das Format wird pro Rechnung aus der **Überschreibung beim Kunden** oder dem **Standard des Ausstellers** gewählt und beim Ausstellen an der Rechnung gespeichert.

| Format-ID           | Standard                                    | Syntax  | Im PDF eingebettet    | Hinweise                                                |
| ------------------- | ------------------------------------------- | ------- | --------------------- | ------------------------------------------------------- |
| `factur-x-en16931`  | Factur-X 1.0 / ZUGFeRD 2.x, Profil EN 16931 | CII     | ja (EN 16931)         | Standard                                                |
| `factur-x-basic`    | Factur-X / ZUGFeRD BASIC                    | CII     | ja (BASIC)            |                                                         |
| `factur-x-extended` | Factur-X / ZUGFeRD EXTENDED                 | CII     | ja (EXTENDED)         |                                                         |
| `xrechnung-cii`     | XRechnung 3.0 (deutsche CIUS)               | CII     | ja (Profil XRECHNUNG) | Erfordert eine Käuferreferenz (BT-10, z. B. Leitweg-ID) |
| `xrechnung-ubl`     | XRechnung 3.0                               | UBL 2.1 | EN-16931-CII          | Erfordert eine Käuferreferenz                           |
| `peppol-bis-3`      | Peppol BIS Billing 3.0                      | UBL 2.1 | EN-16931-CII          | Erfordert elektronische Adressen (EndpointID)           |
| `ubl-en16931`       | EN 16931                                    | UBL 2.1 | EN-16931-CII          |                                                         |

- **Standard des Ausstellers**: `BILLING_EINVOICE_FORMAT`; ist der Wert nicht gesetzt, gilt Peppol BIS für Aussteller in BE, NL, LU, NO, SE, DK, FI, IE, sonst Factur-X EN 16931.
- **Überschreibung beim Kunden** (Kundenprofil in der Administration): `einvoiceFormat`, `buyerReference` (BT-10, Leitweg-ID für deutsche öffentliche Auftraggeber) und `einvoiceEndpoint` als `scheme:id` mit einem Peppol-EAS-Code (z. B. `0088:4012345000009`, `0204:991-12345-67`). Ohne expliziten Endpoint wird die USt-IdNr. mit dem EAS-Schema des Landes verwendet, danach die E-Mail-Adresse (`EM`, nur XRechnung). Kunden können ihre Käuferreferenz und ihren Endpoint selbst pflegen.
- **Kontakt des Verkäufers** (BG-6): `BILLING_ISSUER_CONTACT_NAME` (BT-41, Person oder Abteilung) und `BILLING_ISSUER_CONTACT_PHONE` (BT-42), dazu `BILLING_ISSUER_EMAIL` als BT-43. **XRechnung erfordert alle drei** (BR-DE-2/5/6/7); ohne sie bestehen XRechnung-Dateien die Validierung nicht. CII schreibt den Kontakt nur, wenn ein Name oder eine Telefonnummer gesetzt ist; UBL schreibt die gesetzten Werte in der Reihenfolge Name, Telefon, E-Mail. Aussteller ohne Kontakt erhalten daher dieselben Dateien wie bisher.
- **Download**: Kunden über `GET /invoices/ref/:invoiceRefId/einvoice`, Administratoren über `GET /admin/billing/invoices/:id/einvoice`. Geliefert wird das XML im Format der Rechnung, erzeugt aus den festgeschriebenen Rechnungsdaten. Gutschriften verwenden das UBL-Dokument `CreditNote`.
- Jedes Format enthält die Umsatzsteueraufschlüsselung der Rechnung pro Steuersatz, die **Zahlungsreferenz** nach ISO 11649 (CII BT-83 `PaymentReference`, UBL `PaymentID`) und das SEPA-Empfängerkonto.
- Decabill erzeugt die Dateien, übermittelt sie aber nicht über das Peppol-Netzwerk oder nationale Plattformen (SDI, KSeF, Chorus Pro / PA).

## Umsatzsteuer-Buchungswährung (BT-6 / BT-111)

Weicht die Währung einer Rechnung (BT-5) von der Umsatzsteuer-Buchungswährung des Ausstellers ab, gibt jedes Format die Umsatzsteuer-Buchungswährung (BT-6) und den Gesamtbetrag der Umsatzsteuer der Rechnung in dieser Währung (BT-111) an:

- **Umsatzsteuer-Buchungswährung** abhängig vom Land des Ausstellers (`BILLING_ISSUER_COUNTRY`): EUR in Euroländern (DE, AT, FR, NL, BE, ES, … und seit 2026 BG), die Landeswährung für CH/LI (CHF), GB (GBP), NO (NOK), IS (ISK) und die EU-Mitglieder außerhalb des Euroraums (CZ, DK, HU, PL, RO, SE). Für andere Länder des Ausstellers wird kein BT-6 geschrieben.
- **BT-111** ist die gesamte Umsatzsteuer der Rechnung, umgerechnet zum Kurs des Rechnungsdatums (Ausstellungsdatum; Gutschriften verwenden das Datum der ursprünglichen Rechnung, damit sie diese spiegeln). Es gilt der neueste EZB- oder manuelle Kurs, höchstens 14 Tage alt, auf Cent gerundet.
- **CII**: `ram:TaxCurrencyCode` vor `ram:InvoiceCurrencyCode` und ein zweites `ram:TaxTotalAmount currencyID="<BT-6>"` direkt nach dem ersten in der Summenaufstellung. **UBL**: `cbc:TaxCurrencyCode` nach `cbc:DocumentCurrencyCode` und ein zweites `cac:TaxTotal`, das nur `cbc:TaxAmount` in der Umsatzsteuer-Buchungswährung enthält (keine Zwischensummen).
- **Fehlt beim Ausstellen ein Kurs**, wird das Dokument trotzdem ausgestellt, allerdings ohne BT-6/BT-111 (beide sind in EN 16931 optional), und eine Warnung wird protokolliert. Erfassen Sie den Kurs (Buchhaltung, Wechselkurse) und laden Sie die E-Rechnung erneut herunter, um beide Angaben zu erhalten: Das eigenständige XML wird beim Download aus der festgeschriebenen Rechnung erzeugt, während das im archivierten PDF eingebettete XML so bleibt, wie es ausgestellt wurde.
- Rechnungen in der Umsatzsteuer-Buchungswährung (EUR-Rechnungen von Ausstellern aus Euroländern) bleiben unverändert.

## Kundenreferenzen (BT-10 / BT-11 / BT-12 / BT-13)

| Geschäftsbegriff       | Quelle                                                                                          | CII                                | UBL                                     |
| ---------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------- | --------------------------------------- |
| BT-10 Käuferreferenz   | Dokumenteigener Wert, sonst `buyerReference` des Profils (XRechnung: sonst die Bestellreferenz) | `ram:BuyerReference`               | `cbc:BuyerReference`                    |
| BT-11 Projektreferenz  | `projectReference` des Dokuments                                                                | `ram:SpecifiedProcuringProject`    | `cac:ProjectReference` (nur Rechnungen) |
| BT-12 Vertragsreferenz | `contractReference` des Dokuments                                                               | `ram:ContractReferencedDocument`   | `cac:ContractDocumentReference`         |
| BT-13 Bestellreferenz  | `orderReference` des Dokuments, sonst die Abonnementnummer (Angebote: die Dokumentnummer)       | `ram:BuyerOrderReferencedDocument` | `cac:OrderReference`                    |

Siehe [Kundenreferenzen](./customer-references.md).

## Weiterführende Dokumentation

- [Rechnungen](./invoices.md)
- [Kundenprofile](./customer-profiles.md)
- [Buchhaltung](./accounting.md)
