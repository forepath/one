<!-- nav: Dokumentnotizen -->

# Dokumentnotizen

Administratoren können Rechnungen, Gutschriften und Angeboten eine optionale **Notiz** als Freitext hinzufügen. Die Notiz wird auf das PDF gedruckt und überall dort, wo das Dokument strukturierte Daten enthält, in das E-Rechnungs-XML eingebettet. Dokumente ohne Notiz sehen genauso aus wie bisher.

## Wo eine Notiz gesetzt wird

| Dokument                    | Gesetzt in                                                                 | API-Feld                                                                                |
| --------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Manuelle Rechnung           | Administration → Abrechnung → Rechnungen → Anlegen / Bearbeiten (Entwurf)  | `note` bei `POST /admin/billing/invoices/manual` und `POST /admin/billing/invoices/:id` |
| Rechnung über Projektzeiten | Projekt → Dialog „Aufwand abrechnen“                                       | `note` bei `POST /admin/billing/projects/:projectId/bill-time`                          |
| Gutschrift (Stornobeleg)    | Administration → Abrechnung → Rechnungen → Stornieren (Bestätigungsdialog) | `note` bei `POST /admin/billing/invoices/:id/void`                                      |
| Angebot                     | Administration → Angebote → Anlegen / Bearbeiten (Entwurf)                 | `note` bei `POST` / `PUT /admin/billing/offers(/:id)`                                   |

Automatisch erzeugte Dokumente tragen keine Notiz: Rechnungen zum Abrechnungstag und aus „Jetzt abrechnen“, Rechnungen, die bei der Annahme eines Angebots durch den Kunden entstehen, sowie Teilgutschriften (Widerrufe, Konfigurationsänderungen). Die Notiz eines Angebots bleibt am Angebot und wird **nicht** in die Rechnung übernommen, die bei der Annahme entsteht. Beim Stornieren einer Rechnung wird deren Notiz nie in die Gutschrift kopiert; dort steht nur die Notiz, die im Stornodialog eingegeben wurde.

Entwürfe manueller Rechnungen: Eine Aktualisierung ohne `note` behält die gespeicherte Notiz; `null` oder ein leerer Wert entfernt sie. Angebotsentwürfe werden als Ganzes gespeichert, daher löscht eine fehlende Notiz die vorhandene.

PAT-Scopes: Notizen sind Teil der Dokument-Routen und benötigen daher den Scope der jeweiligen Route: `invoices:admin` (manuelle Rechnungen, Stornieren), `projects:admin` (Zeitabrechnung) und `offers:admin` (Angebote).

## Festschreiben

Die Notiz wird am Dokument gespeichert (`billing_invoices.note`, `billing_offers.note`, `billing_invoice_void_documents.note`). Bei Rechnungen und Angeboten lässt sie sich nur im Entwurfsstatus ändern. Nach dem Ausstellen oder Archivieren ist die Notiz Teil des Dokuments, und neu erzeugte PDFs zeigen die gespeicherte Notiz. Die Gutschrift behält die Notiz, mit der sie ausgestellt wurde.

## Validierung

- Optional; höchstens **2000** Zeichen (`note must be at most 2000 characters`), nur Strings.
- Zeilenumbrüche bleiben erhalten (CR/LF wird zu LF normalisiert), Leerraum am Anfang und Ende jeder Zeile wird entfernt, mehrere Leerzeilen werden zu einer zusammengefasst, und Steuerzeichen, einzelne Surrogates sowie U+FFFE / U+FFFF werden entfernt (sie sind in XML 1.0 ungültig). Eine leere Notiz wird als `null` gespeichert.
- Die PDF-Vorlage maskiert die Notiz für HTML; der XML-Builder maskiert Markup-Zeichen.

## Ausgabe

| Ausgabe                                 | Darstellung                                                                                                                                                                   |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PDF von Rechnung / Gutschrift / Angebot | Abschnitt „Notes“ unterhalb der Summen, Zeilenumbrüche bleiben erhalten                                                                                                       |
| E-Rechnungs-XML (CII, EN 16931)         | Rechnungsnotiz BG-1: `rsm:ExchangedDocument/ram:IncludedNote/ram:Content` (BT-22) ohne `ram:SubjectCode` (BT-21 ist optional), vor der Notiz zu den Lieferbedingungen (`AAR`) |

EN 16931 erlaubt beliebig viele Rechnungsnotizen, daher können die Dokumentnotiz und die Notiz zu den Lieferbedingungen (siehe [Zahlungs- und Lieferbedingungen](./document-terms.md)) nebeneinander bestehen. Das XML bleibt für das Profil EN 16931 / Factur-X EN 16931 gültig; prüfen Sie es mit Mustang (`--action validate`).

Notizen auf Positionsebene (BT-127) werden nicht unterstützt.

## API-Antworten

`note` (String oder `null`) wird in den Rechnungsdetails (Kunde und Administrator), den Admin-Angebotsdetails und den Angebotsdetails für Kunden zurückgegeben. Die Billing Console zeigt die Notiz in den Detailansichten von Rechnungen und Angeboten.
