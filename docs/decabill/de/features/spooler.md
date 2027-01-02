<!-- nav: Spooler -->

# Spooler

Dokumentversände, Ausdrucke und Downloads, die ein Admin auslöst, laufen als nachverfolgte Hintergrund-Jobs (BullMQ) statt innerhalb des Console-Requests. Die Console erhält sofort einen Job zurück, der Worker erledigt die Arbeit, und Admins sehen jeden Job des Mandanten auf der Seite **Spooler** mit Status, Fehler, Datei sowie den Aktionen Wiederholen und Abbrechen.

## Was über den Spooler läuft

| Art                               | Ausgelöst durch                                                                                                                                                          | Ergebnis                                                                 |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| `document.send`                   | Versand einer noch nicht versendeten Rechnung, Gutschrift, eines Angebots, einer Mahnung oder eines abgeschlossenen unterschriebenen Dokuments per E-Mail oder als Brief | E-Mail an den Kunden oder Brief beim Postdienstleister                   |
| `print.inventory_labels`          | Drucken von Lageretiketten / Eigentumsaufklebern in der Console                                                                                                          | PDF zum Herunterladen                                                    |
| `print.inventory_movement`        | Herunterladen eines Lagerbewegungsbelegs (Einlagerung, Umlagerung, Entnahme, Verleih) in der Console                                                                     | PDF zum Herunterladen                                                    |
| `print.project_effort_report`     | Erstellen eines Projekt-Aufwandsberichts in der Console                                                                                                                  | PDF zum Herunterladen                                                    |
| `print.invoice_document`          | Herunterladen eines Rechnungs-PDFs, einer Gutschrift, eines Aufwandsberichts oder einer E-Rechnungs-XML in der Console                                                   | Datei zum Herunterladen                                                  |
| `print.dunning_notice`            | Herunterladen eines Mahnungs-PDFs in der Console                                                                                                                         | PDF zum Herunterladen                                                    |
| `print.collection_case_file`      | Herunterladen einer Inkasso-Fallakte (PDF oder JSON) in der Console                                                                                                      | Datei zum Herunterladen                                                  |
| `print.offer_document`            | Herunterladen eines Angebots-PDFs in der Console                                                                                                                         | PDF zum Herunterladen                                                    |
| `print.signed_document`           | Herunterladen des endgültigen unterschriebenen PDFs (oder des Inhalts-PDFs) eines zu unterzeichnenden Dokuments in der Console                                           | PDF zum Herunterladen                                                    |
| `print.supplier_invoice_document` | Herunterladen eines Lieferantenrechnungsdokuments in der Console                                                                                                         | Datei zum Herunterladen                                                  |
| `export.datev_download`           | Herunterladen eines DATEV-Export-ZIPs in der Console                                                                                                                     | ZIP zum Herunterladen                                                    |
| `export.accounting`               | Buchhaltungsexporte in der Console (Journal / Summen- und Saldenliste als CSV, GDPdU, FEC, SAF-T, XAF)                                                                   | Datei zum Herunterladen, archiviert unter `export/accounting`            |
| `export.accounting_vat_return`    | Herunterladen einer Umsatzsteuervoranmeldung als CSV in der Console                                                                                                      | CSV zum Herunterladen, archiviert unter `export/accounting`              |
| `print.accounting_receipt`        | Herunterladen eines Buchungsbelegs in der Console                                                                                                                        | Datei zum Herunterladen                                                  |
| `print.accounting_import_file`    | Herunterladen der Original-Auszugsdatei eines Bank- / Zahlungsanbieter-Imports in der Console                                                                            | Datei zum Herunterladen                                                  |
| `export.cost_center_journal`      | Export des Kostenstellenjournals als CSV in der Console                                                                                                                  | CSV zum Herunterladen, archiviert unter `export/cost-centers`            |
| `print.vehicle_logbook`           | Herunterladen des Jahresfahrtenbuchs eines Fahrzeugs als PDF in der Console                                                                                              | PDF zum Herunterladen, archiviert unter `vehicles/reports`               |
| `print.vehicle_accident_report`   | Herunterladen eines Unfallberichts zu einem Fahrzeug als PDF in der Console                                                                                              | PDF zum Herunterladen, archiviert unter `vehicles/reports`               |
| `print.vehicle_attachment`        | Herunterladen eines Fuhrpark-Fotos oder -Dokuments in der Console                                                                                                        | Datei zum Herunterladen (bereits unter `vehicles/documents` gespeichert) |

Nicht über den Spooler laufen:

- **Kunden-Downloads** (Rechnungs-, Gutschrift- und Angebots-PDFs im Kundenkonto / Kundenportal) bleiben sofort verfügbar.
- **Ticket-Anhänge** und die eigenen Downloads des **Datei-Explorers** bleiben direkt.
- **E-Mails beim Abschließen** (Ausstellen, Stornieren, Archivieren oder Abrechnen von Projektzeit mit aktivierter Option „Kunden benachrichtigen“) und automatische E-Mails (Abrechnungslauf, Angebotsannahme) werden wie bisher versendet. Mahnungen sind die Ausnahme: Ausgestellte Mahnungen werden immer über einen `document.send`-Job per E-Mail versendet, auch wenn der Mahn-Job sie automatisch ausstellt.
- **Als versendet markieren** erfasst eine manuelle Zustellung sofort; dabei wird nichts versendet.

Die synchronen Druck- und Download-Endpunkte bleiben für API-Clients und PATs verfügbar: `POST /admin/billing/inventory/labels`, `GET /admin/billing/inventory/movements/{id}/pdf`, `POST /admin/billing/projects/{projectId}/effort-report` und die Admin-`GET`-Download-Routen (Rechnungs-PDF / Gutschrift / Aufwandsbericht / E-Rechnung, Mahnungs-PDF, Inkasso-Fallakte, Angebots-PDF, Lieferantenrechnungsdokument, DATEV-Export-ZIP, Buchhaltungsexporte, Belege, Auszugsdateien, Umsatzsteuervoranmeldung als CSV, Kostenstellenjournal als CSV, Fahrtenbuch- und Unfallbericht-PDFs, Fuhrpark-Dateien) liefern die Datei weiterhin direkt in der Response. Nur die Console verwendet die Spool-Routen. Synchron heruntergeladene Dateien werden nicht archiviert.

## Spool-Endpunkte

| Endpunkt                                                                                                                           | Scope                                            | Response                   |
| ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | -------------------------- |
| `POST /admin/billing/invoices/{invoiceRefId}/send`                                                                                 | `invoices:admin`                                 | Rechnung mit `spoolJobId`  |
| `POST /admin/billing/invoices/{invoiceRefId}/send-credit-note`                                                                     | `invoices:admin`                                 | Rechnung mit `spoolJobId`  |
| `POST /admin/billing/invoices/{invoiceRefId}/send-letter`                                                                          | `invoices:admin` + `letters:admin`               | Rechnung mit `spoolJobId`  |
| `POST /admin/billing/invoices/{invoiceRefId}/send-credit-note-letter`                                                              | `invoices:admin` + `letters:admin`               | Rechnung mit `spoolJobId`  |
| `POST /admin/billing/offers/{id}/send`                                                                                             | `offers:admin`                                   | Angebot mit `spoolJobId`   |
| `POST /admin/billing/offers/{id}/send-letter`                                                                                      | `offers:admin` + `letters:admin`                 | Angebot mit `spoolJobId`   |
| `POST /admin/billing/dunning/notices/{noticeId}/send`                                                                              | `dunning:admin`                                  | `{ noticeId, spoolJobId }` |
| `POST /admin/billing/dunning/notices/{noticeId}/send-letter`                                                                       | `dunning:admin` + `letters:admin`                | `{ noticeId, spoolJobId }` |
| `POST /admin/billing/inventory/labels/spool`                                                                                       | `inventory:admin` + `spooler:admin`              | `202` Spool-Job            |
| `POST /admin/billing/inventory/movements/{id}/pdf/spool`                                                                           | `inventory:admin` + `spooler:admin`              | `202` Spool-Job            |
| `POST /admin/billing/projects/{projectId}/effort-report/spool`                                                                     | `projects:admin` + `spooler:admin`               | `202` Spool-Job            |
| `POST /admin/billing/invoices/{invoiceRefId}/documents/spool` (Body `{ variant }`: `invoice`, `void`, `effort_report`, `einvoice`) | `invoices:admin` + `spooler:admin`               | `202` Spool-Job            |
| `POST /admin/billing/dunning/notices/{noticeId}/pdf/spool`                                                                         | `dunning:admin` + `spooler:admin`                | `202` Spool-Job            |
| `POST /admin/billing/collection/cases/{caseId}/file/spool` (Body `{ kind? }`: `pdf` (Standard), `json`)                            | `collection:admin` + `spooler:admin`             | `202` Spool-Job            |
| `POST /admin/billing/offers/{id}/pdf/spool`                                                                                        | `offers:admin` + `spooler:admin`                 | `202` Spool-Job            |
| `POST /admin/billing/documents/{id}/deliver` (Body `{ channel }`: `email` (Standard), `letter`)                                    | `documents:admin` (+ `letters:admin` für Briefe) | `202` Spool-Job            |
| `POST /admin/billing/documents/{id}/pdf/spool` (Body `{ document? }`: `final` (Standard), `content`)                               | `documents:admin` + `spooler:admin`              | `202` Spool-Job            |
| `POST /admin/billing/supplier-invoices/{id}/document/spool`                                                                        | `supplier_invoices:admin` + `spooler:admin`      | `202` Spool-Job            |
| `POST /admin/billing/datev-exports/{exportId}/download/spool` (Body `{ viewTenantId? }`)                                           | `datev:admin` + `spooler:admin`                  | `202` Spool-Job            |
| `POST /admin/billing/accounting/receipts/{storedFileId}/spool` (Body `{ viewTenantId? }`)                                          | `accounting_audit:admin` + `spooler:admin`       | `202` Spool-Job            |
| `POST /admin/billing/accounting/exports/spool` (Body `{ kind, from, to, viewTenantId? }`)                                          | `accounting_audit:admin` + `spooler:admin`       | `202` Spool-Job            |
| `POST /admin/billing/accounting/vat-returns/{id}/csv/spool`                                                                        | `accounting_audit:admin` + `spooler:admin`       | `202` Spool-Job            |
| `POST /admin/billing/accounting/banking/imports/{id}/file/spool`                                                                   | `accounting_audit:admin` + `spooler:admin`       | `202` Spool-Job            |
| `POST /admin/billing/cost-centers/bookings/export/spool` (Body: Journalfilter)                                                     | `cost_centers:admin` + `spooler:admin`           | `202` Spool-Job            |
| `POST /admin/billing/vehicles/{id}/logbook/spool` (Body `{ year, viewTenantId? }`)                                                 | `vehicle_trips:admin` + `spooler:admin`          | `202` Spool-Job            |
| `POST /admin/billing/vehicles/accidents/{id}/report/spool` (Body `{ viewTenantId? }`)                                              | `vehicles:admin` + `spooler:admin`               | `202` Spool-Job            |
| `POST /admin/billing/vehicles/attachments/{id}/spool` (Body `{ viewTenantId? }`)                                                   | `vehicles:admin` + `spooler:admin`               | `202` Spool-Job            |

Der Request prüft vor dem Anlegen eines Jobs alles, was er prüfen kann (das Dokument kann über diesen Kanal versendet werden; Bewegung, Projekt, Rechnung, Angebot, Lieferantenrechnung, DATEV-Export, Import, Fahrzeug, Unfall oder Fuhrpark-Datei existiert im Mandanten; der angeforderte Ansichtsmandant ist erlaubt; gesetzliche Buchhaltungsexporte verwenden `viewTenantId=all`; der Datumsbereich ist gültig). Der Job prüft den Zugriff bei der Ausführung erneut, da globale Ansichten inzwischen entzogen worden sein können. Den Inhalt der Etiketten selbst (nichts zu drucken, zu viele Etiketten, fehlender Firmenname) prüft der Job, der dann mit genau diesem Grund fehlschlägt.

### Im Datei-Explorer archivierte Exporte

Über den Spooler erzeugte Buchhaltungsexporte (`export.accounting`: Journal / Summen- und Saldenliste als CSV, GDPdU, FEC, SAF-T, XAF), Umsatzsteuervoranmeldungen als CSV (`export.accounting_vat_return`), Kostenstellenjournale als CSV (`export.cost_center_journal`) sowie Fahrtenbuch- und Unfallbericht-PDFs (`print.vehicle_logbook`, `print.vehicle_accident_report`) werden bei der Ausführung des Jobs zusätzlich im [Datei-Explorer](./file-explorer.md) archiviert: `export/accounting` für Buchhaltungsexporte und Umsatzsteuervoranmeldungen, `export/cost-centers` für das Kostenstellenjournal, `vehicles/reports` für die Fuhrpark-PDFs (unter dem Mandanten des Fahrzeugs bzw. Unfalls). Jede Datei wird in der signierten Dateiregistrierung mit dem Speicherschlüssel `{tenant}/{year}/{timestamp}-{hash}-{name}` unter dem exportierten Mandanten registriert; Exporte über alle Mandanten (`viewTenantId=all`, gesetzliche Exporte, Umsatzsteuervoranmeldungen) werden unter dem anfragenden Mandanten archiviert. Der abgeschlossene Job enthält den Verweis auf das Archiv. Die Datei des Spool-Jobs selbst entfernt die Aufbewahrungsregel wie jede andere Job-Datei; die archivierte Kopie bleibt erhalten.

### Dokumentversand

Ein Versand beansprucht das Dokument bereits beim Request: `sentAt` und `sentVia` (bei Gutschriften `voidDocumentSentAt` / `voidDocumentSentVia`) werden atomar gesetzt. Das Dokument gilt damit sofort als versendet, ein zweiter Versand über einen beliebigen Kanal wird abgelehnt, und parallele Requests versenden nur einmal. Der Job versendet das Dokument anschließend per E-Mail oder übergibt den Brief, aber nur, solange das Dokument noch von ihm beansprucht ist. Schlägt der Job endgültig fehl oder wird er abgebrochen, wird die Beanspruchung aufgehoben: Das Dokument erscheint wieder als nicht versendet (mit seiner Aufgabe in der [Aufgabenzentrale](./action-center.md)) und kann auf anderem Weg versendet werden. Eine Mahnung wird nur versendet, solange ihre Rechnung noch offen ist: Wurde die Rechnung beglichen, während der Job wartete, schlägt der Job endgültig fehl, und der Kunde erhält keine Mahnung. Siehe [Rechnungen](./invoices.md#abschließen-und-senden), [Angebote](./offers.md#abschließen-und-senden), [Mahnwesen und Inkasso](./dunning.md) und [Postversand](./postal-delivery.md).

**Unterschriebene Dokumente** (`documentType: signed_document`): Die endgültige Kopie eines abgeschlossenen [zu unterzeichnenden Dokuments](./documents-and-signatures.md#zustellung-und-druck) wird einmalig an seinen Kunden gesendet (die Kunden-Partei, sonst den verknüpften Kunden). Die Beanspruchung erfolgt über `deliveredAt` / `deliveredVia` am Dokument und wird wie bei den anderen Dokumenten aufgehoben, wenn der Job endgültig fehlschlägt oder abgebrochen wird. Die E-Mail ist die E-Mail `document-completed` mit dem endgültigen PDF, weitergeleitet über die Benachrichtigungsgruppe `documents` des Kunden; der Brief geht mit dem Deckblatttitel „Unterschriebenes Dokument“ über den Postdienstleister. Die E-Mails, die der Abschluss automatisch an alle Parteien sendet, laufen nicht über den Spooler.

## Lebenszyklus eines Jobs

| Status       | Bedeutung                                                                                                                 |
| ------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `queued`     | Wartet auf einen Worker oder nach einem vorübergehenden Fehler auf den nächsten Versuch (`error` zeigt den letzten Grund) |
| `processing` | Ein Worker führt den Job aus                                                                                              |
| `completed`  | Erledigt; Ausdrucke stellen eine Datei zum Herunterladen bereit (`hasFile`)                                               |
| `failed`     | Endgültig fehlgeschlagen; `error` enthält den Grund. Dokumentversände haben ihr Dokument freigegeben                      |
| `cancelled`  | Vor dem Start abgebrochen. Dokumentversände haben ihr Dokument freigegeben                                                |

**Versuche.** Jeder Job erhält 3 Versuche mit exponentiellem Backoff (10 s, dann 20 s). Vorübergehende Fehler (Netzwerk, Timeouts, Rate Limits, Ausfälle des Providers, HTTP 408 / 429 / 5xx) werden wiederholt; dauerhafte Fehler beenden den Job beim ersten Versuch: Ablehnungen vom Typ 4xx (z. B. „Customer has no billing email address“, ein vom Postdienstleister abgelehnter Brief, ungültige Etiketteneingaben), ein Dokument, das nicht mehr auf diese Zustellung wartet, oder eine Ausgabe über 50 MB. Fehler werden mit höchstens 500 Zeichen gespeichert.

**Wiederholen** (nur `failed`) stellt den Job erneut mit einem frischen Kontingent von 3 Versuchen in die Queue. Ein Dokumentversand wird nur wiederholt, solange das Dokument noch nicht versendet ist und der Kanal weiterhin bereit ist (Rechnungs-E-Mail-Adresse, konfigurierter Postdienstleister, vollständige Postanschrift); für den neuen Versuch beansprucht er das Dokument erneut. Andernfalls wird die Wiederholung abgelehnt (400), und der Job bleibt fehlgeschlagen.

**Abbrechen** (nur `queued`) stoppt einen Job, der noch nicht gestartet ist, auch einen Job, der auf seinen nächsten Versuch wartet. Ein laufender Job lässt sich nicht abbrechen.

## Koordinator und Aufbewahrung

Der wiederkehrende Job `spooler.coordinator` (`SPOOLER_COORDINATOR_INTERVAL`, Standard 60 s, Neustart erforderlich) läuft mandantenübergreifend:

- stellt Jobs erneut in die Queue, deren Queue-Eintrag verloren gegangen ist: `queued` seit mehr als 2 Minuten oder `processing` seit mehr als 15 Minuten (abgestürzter Worker; die Stall-Erkennung von BullMQ erfasst diese Fälle meist zuerst)
- entfernt beendete Jobs (`completed`, `failed`, `cancelled`) und ihre Dateien nach `BILLING_SPOOLER_RETENTION_DAYS` (Standard `7`, `1` bis `365`)

Einzel-Jobs (`spooler.unit`) laufen im Worker innerhalb des Mandanten des Jobs. Dateien werden in der Datenbank gespeichert (`billing_spool_job_outputs`) und mit ihrem Job gelöscht. Siehe [Hintergrund-Jobs](../deployment/background-jobs.md).

## Seite „Spooler“

Die Seite **Spooler** in der Administration listet die Jobs des Mandanten auf, die neuesten zuerst. Dort lassen sich abgeschlossene Ausdrucke herunterladen, fehlgeschlagene Jobs wiederholen und wartende Jobs abbrechen.

Die Liste folgt den Jobs von selbst: Neue Jobs und jede Änderung eines Status erscheinen etwa eine Sekunde später, ohne Aktualisieren. Ansicht, Seite und geöffnete Menüs bleiben, wie sie sind.

Seiten, die Admin-Dokumente und -Exporte drucken oder herunterladen (Etiketten, Bewegungsbelege, Aufwandsberichte, Rechnungsdokumente, Mahnungen, Inkasso-Fallakten, Angebote, Lieferantenrechnungsdokumente, DATEV-Exporte, Buchhaltungsexporte, Belege, Auszugsdateien, Umsatzsteuervoranmeldungen als CSV, Kostenstellenjournale als CSV, Fahrtenbücher, Unfallberichte, Fuhrpark-Dateien), übergeben die Datei an den Spooler und laden sie automatisch herunter, sobald der Job abgeschlossen ist: Die Seite fragt den Job bis zu 5 Minuten lang ab (zunächst jede Sekunde, danach alle 3 Sekunden). Dauert der Job länger, hört die Seite auf zu warten, und die Datei bleibt auf der Seite „Spooler“ verfügbar; ein fehlgeschlagener oder abgebrochener Ausdruck zeigt seinen Fehler an.

Fehlgeschlagene Jobs erscheinen in der Aufgabenzentrale als `decabill.spooler.failed` (Plattform), bis sie wiederholt oder durch die Aufbewahrungsregel entfernt werden.

## API

Basispfad `/admin/billing/spooler/jobs`, für Admins und Manager, PAT-Scope `spooler:admin`. Tokens sehen nur die Jobs (und Statuszähler) der Bereiche, für die sie Scopes besitzen; zum Lesen, Herunterladen, Wiederholen oder Abbrechen eines Jobs mit einem Token sind zusätzlich die Scopes des jeweiligen Bereichs nötig (derselbe Scope wie bei der Route, die den Job angelegt hat; unbekannte Arten werden abgelehnt):

| Art                                                                                                             | Bereichs-Scope                                                                                                              |
| --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `document.send`                                                                                                 | `invoices:admin`, `offers:admin`, `dunning:admin` oder `documents:admin` je nach Dokument (plus `letters:admin` für Briefe) |
| `print.inventory_labels`, `print.inventory_movement`                                                            | `inventory:admin`                                                                                                           |
| `print.project_effort_report`                                                                                   | `projects:admin`                                                                                                            |
| `print.invoice_document`                                                                                        | `invoices:admin`                                                                                                            |
| `print.dunning_notice`                                                                                          | `dunning:admin`                                                                                                             |
| `print.collection_case_file`                                                                                    | `collection:admin`                                                                                                          |
| `print.offer_document`                                                                                          | `offers:admin`                                                                                                              |
| `print.signed_document`                                                                                         | `documents:admin`                                                                                                           |
| `print.supplier_invoice_document`                                                                               | `supplier_invoices:admin`                                                                                                   |
| `export.datev_download`                                                                                         | `datev:admin`                                                                                                               |
| `export.accounting`, `export.accounting_vat_return`, `print.accounting_receipt`, `print.accounting_import_file` | `accounting_audit:admin`                                                                                                    |
| `export.cost_center_journal`                                                                                    | `cost_centers:admin`                                                                                                        |
| `print.vehicle_logbook`                                                                                         | `vehicle_trips:admin`                                                                                                       |
| `print.vehicle_accident_report`, `print.vehicle_attachment`                                                     | `vehicles:admin`                                                                                                            |

Endpunkte:

| Endpunkt            | Beschreibung                                                                                                                                                                           |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /`             | Liste (`status`, `kind`, `documentType` (`invoice`, `credit_note`, `offer`, `dunning_notice`, `signed_document`), `documentId`, `limit` 1 bis 100, Standard 25, `offset`) mit `counts` |
| `GET /{id}`         | Ein Job                                                                                                                                                                                |
| `GET /{id}/file`    | Datei eines abgeschlossenen Ausdrucks oder Downloads (404, wenn keine vorhanden ist oder sie entfernt wurde)                                                                           |
| `POST /{id}/retry`  | Fehlgeschlagenen Job wiederholen                                                                                                                                                       |
| `POST /{id}/cancel` | Wartenden Job abbrechen                                                                                                                                                                |

Job-Felder: `id`, `kind`, `status`, `outputTarget` (`download`, `email`, `postal`), `title`, `documentType`, `documentId`, `attempts`, `error`, `hasFile`, `fileName`, `fileSize`, `externalLetterId` (Briefe), `canRetry`, `canCancel`, `createdByUserId`, `createdAt`, `startedAt`, `finishedAt`.

Audit-Log-Einträge: `spool_job.complete`, `spool_job.fail`, `spool_job.retry`, `spool_job.cancel` (bei Dokumentversänden mit dem Verweis auf die Rechnung oder das Angebot; Mahnungsversände verweisen auf ihre Rechnung).

Webhooks: `spool_job.completed`, `spool_job.failed` (nur wenn der Job endgültig fehlgeschlagen ist, mit einem generischen `errorCode`) und `spool_job.canceled`, ohne Titel, Payload, Dateiname oder Fehlertext. Dokumentversände veröffentlichen zusätzlich `invoice.sent`, `offer.sent` oder `dunning_notice.sent` mit der `spoolJobId`. Siehe [Webhooks](./webhooks.md#briefe-und-spooler).

Vollständige Schemas: [Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml).

## Weiterführende Dokumentation

- **[Rechnungen](./invoices.md)** und **[Angebote](./offers.md)** Dokumente versenden
- **[Postversand](./postal-delivery.md)** Briefe über einen Postdienstleister
- **[Dokumente und E-Signaturen](./documents-and-signatures.md)** Unterschriebene Dokumente senden und drucken
- **[Mahnwesen und Inkasso](./dunning.md)** Mahnungen versenden
- **[Lager](./inventory.md)** Etiketten und Bewegungsbelege
- **[Projekte](./projects.md)** Aufwandsberichte
- **[Buchhaltung](./accounting.md)** und **[Kostenrechnung](./cost-accounting.md)** Im Datei-Explorer archivierte Exporte
- **[Datei-Explorer](./file-explorer.md)** `export/accounting`, `export/cost-centers` und `vehicles/reports`
- **[Fahrzeuge und Fahrtenbuch](./vehicles.md)** Fahrtenbücher, Unfallberichte und Fuhrpark-Dateien
- **[Aufgabenzentrale](./action-center.md)** Fehlgeschlagene Spool-Jobs
- **[Hintergrund-Jobs](../deployment/background-jobs.md)** Queue-Rollen und Koordinatoren
