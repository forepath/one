<!-- nav: Datei-Explorer -->

# Admin-Datei-Explorer

Schreibgeschütztes Durchsuchen und Herunterladen von Abrechnungsdateien, die über den gemeinsamen `FileStorageProvider` gespeichert sind (das aktive Backend wählt `FILE_STORAGE_PROVIDER`).

## Übersicht

Administratoren öffnen in der Billing Console **Administration → Dateien**. Die Oberfläche zeigt einen virtuellen Dateibaum, der aus den **Speicherschlüsseln der Datenbank** aufgebaut wird (keine reine Bucket-Auflistung). Feste Strukturordner (`customer/{invoices,offers,effort-reports,dunning,collections}`, `supplier/invoices`, `export/{datev,accounting,cost-centers}`, `inventory/documents/{putaways,transfers,withdrawals,lendings,lending-returns}`, `vehicles/{documents,reports}`) werden immer angezeigt; dynamische Ordner (DATEV-Jahr/-Monat, Abonnementschlüssel usw.) erscheinen nur, wenn Dateien vorhanden sind. Verwaiste Objekte auf der Festplatte bzw. in S3, auf die keine mandantenbezogene Entität verweist, werden nie angezeigt und lassen sich nicht herunterladen.

Unterstützte Aktionen:

- Ordner durchsuchen (Aufklappen bei Bedarf; „Aktualisieren“ lässt geöffnete Ordner offen und lädt deren Pfade neu)
- Neue Dateien ohne Aktualisieren sehen: Etwa eine Sekunde nach dem Ablegen von Dateien laden die geöffneten Ordner im Hintergrund neu. Auswahl, geöffnete Ordner und offene Dialoge bleiben, wie sie sind
- Eine einzelne Datei herunterladen
- Einen Ordner (samt Unterbaum) als ZIP herunterladen
- Eine Datei über die aufgedruckte Dokument-ID finden und herunterladen (wenn die Signierung aktiviert ist)
- Die Echtheit einer hochgeladenen Datei anhand des signierten Registers prüfen (wenn die Signierung aktiviert ist; der Upload wird nie gespeichert)

Hochladen, Umbenennen, Verschieben und Löschen sind hier nicht vorgesehen (Fuhrparkdateien werden an ihrem Fahrzeug, Unfall, Tankeintrag oder Wartungseintrag hochgeladen und gelöscht).

## Layout der Baumzeilen

Der Explorer stellt die sichtbaren Dateien und Ordner als flache Liste dar, eingerückt nach Tiefe. Die Download-Aktionen legen sich beim Überfahren mit der Maus oder bei Tastaturfokus über den rechten Rand, statt Platz vom Namen zu reservieren. Namen können hinter die Aktionen reichen, ohne dass sich die Breite ändert, wenn die Aktionen erscheinen. Dauerhafte Dateimetadaten (Hash-Badge und Signaturstatus) bleiben Teil des Zeilenlayouts; Namen werden erst gekürzt, wenn die restliche Breite ausgeschöpft ist. Ausgeblendete Aktionen fangen keine Mausklicks ab.

## Speicherstruktur

Die Dateien liegen unter `{FILE_STORAGE_ROOT}`:

| Virtueller Pfad           | Bereich                   | Quellen                                                                                                                                                                                                                                                     |
| ------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `customer/invoices`       | `customerInvoices`        | Rechnungs-PDFs, Storno- und Gutschriftsdokumente                                                                                                                                                                                                            |
| `customer/offers`         | `customerOffers`          | Archivierte Angebots-PDFs                                                                                                                                                                                                                                   |
| `customer/effort-reports` | `customerEffortReports`   | Aufwandsberichte von Projekten (Arbeit und Reisen; vor 2026-12 `customer/timesheets`, beim Start kopiert, ältere Dateien behalten die Namen `-time-report.pdf`; bis dahin Registerbereichs-ID `customerTimesheets`, beim Start verschoben und neu signiert) |
| `customer/dunning`        | `customerDunning`         | Mahnungs-PDFs (`{userId}/{invoiceId}/{DUN-number}.pdf`, [Mahnwesen](./dunning.md))                                                                                                                                                                          |
| `customer/collections`    | `customerCollections`     | Inkasso-Fallakten, PDF- und JSON-Export (`{userId}/{COL-number}.pdf` / `.json`)                                                                                                                                                                             |
| `supplier/invoices`       | `supplierInvoices`        | Dokumente zu Lieferantenrechnungen                                                                                                                                                                                                                          |
| `export/datev`            | `datevExports`            | Abgeschlossene DATEV-Export-ZIPs                                                                                                                                                                                                                            |
| `export/accounting`       | `accountingExports`       | Gespoolte Buchhaltungsexporte (Journal-/Summen-und-Salden-CSV, GDPdU, FEC, SAF-T, XAF) und CSVs der Umsatzsteuer-Voranmeldung                                                                                                                               |
| `export/cost-centers`     | `costCenterExports`       | Gespoolte Kostenstellen-Journal-CSVs ([Kostenrechnung](./cost-accounting.md))                                                                                                                                                                               |
| `inventory/documents`     | `inventoryDocuments`      | PDFs zu Lagerbewegungen ([Lager](./inventory.md))                                                                                                                                                                                                           |
| `vehicles/documents`      | `vehicleDocuments`        | Fuhrparkfotos und -dokumente zu Fahrzeugen, Unfällen, Tankeinträgen und Wartungseinträgen (`{tenant}/{ownerType}/{ownerId}/{id}-{name}`, [Fahrzeuge](./vehicles.md))                                                                                        |
| `vehicles/reports`        | `vehicleReports`          | Gespoolte Fahrtenbuch- und Unfallbericht-PDFs ([Fahrzeuge](./vehicles.md))                                                                                                                                                                                  |
| `documents/sources`       | `documentSources`         | Hochgeladene Quell-PDFs von Dokumenten und Vorlagen (`{tenant}/{year}/{uuid}.pdf`, [Dokumente und E-Signaturen](./documents-and-signatures.md))                                                                                                             |
| `documents/templates`     | `documentTemplates`       | Muster-PDF und Definition (JSON) je veröffentlichter Vorlagenversion und Sprache (`{tenant}/{TPL-number}/v{n}/{TPL-number}-v{n}-{lang}.pdf` / `.json`)                                                                                                      |
| `documents/signed`        | `documentsSigned`         | Inhalts-PDF gesendeter Dokumente und endgültiges unterschriebenes PDF abgeschlossener Dokumente (`{tenant}/{DOC-number}/{DOC-number}-content.pdf` / `-signed.pdf`)                                                                                          |
| `documents/paper`         | `documentPaperScans`      | Scans von Papierunterschriften (`{tenant}/{DOC-number}/{partyId}-paper.{pdf,jpg,png}`)                                                                                                                                                                      |
| `documents/signatures`    | `documentSignatureImages` | Unterschrifts- und Initialenbilder der Unterzeichner (`{tenant}/{DOC-number}/{partyId}-signature.png` / `-initials.png`)                                                                                                                                    |

Dateien in `export/accounting`, `export/cost-centers` und `vehicles/reports` schreibt der [Spooler](./spooler.md), wenn ein Admin aus der Console exportiert oder druckt (synchrone API-Downloads werden nicht archiviert). Sie werden im signierten Register mit dem Speicherschlüssel `{tenant}/{year}/{timestamp}-{hash}-{name}` registriert und aus dem Register aufgelistet. Exporte eines Mandanten werden unter diesem Mandanten archiviert (Fuhrpark-PDFs unter dem Mandanten des Fahrzeugs bzw. Unfalls), Exporte über alle Mandanten (`viewTenantId=all`, gesetzliche Exporte, Umsatzsteuer-Voranmeldungen) unter dem anfragenden Mandanten.

Ein standardmäßig aktiver Layout-Migrator kopiert Objekte aus den bisherigen Segmenten (`invoices/`, `supplier-invoices/`, `datev-exports/`) in diese Struktur (lokal und S3). Das parallele Lesen aus beiden Strukturen bleibt bis zur Umstellung aktiv.

Referenzdokumente (Bestellungen von Kunden und Belege zu Lieferantenrechnungen, siehe [Kundenreferenzen](./customer-references.md)) werden unter `reference/documents` aus dem signierten Register aufgelistet. Die Bereiche `documents/*` der [zu unterzeichnenden Dokumente](./documents-and-signatures.md) werden ebenfalls aus dem signierten Register aufgelistet.

## Register, Hashes und Signaturen

Jede verwaltete Datei hat eine Zeile in `billing_stored_files` mit:

- UUID-ID und Identitäts-SHA im Ticket-Stil (`shas.short` / `shas.long`)
- Inhalts-Digests: MD5, SHA-1, SHA-256, SHA-512
- HMAC-SHA256-Signatur über einen Umschlag, der **immer die Mandanten-ID enthält**: v2-Signaturen nennen die Schlüssel-ID aus dem Schlüsselbund `BILLING_FILE_SIGNING_KEYS` (`kid:secret,...`, der erste Schlüssel signiert, alle Schlüssel prüfen); v1-Signaturen (einzelnes Secret `BILLING_FILE_SIGNING_SECRET`) bleiben prüfbar. Ohne Schlüsselbund signiert das einzelne Secret weiterhin v1-Signaturen

Der BullMQ-Job `stored-files.backfill.*` ergänzt Hashes und Signaturen für nachträglich erfasste Zeilen. Der Datei-Explorer zeigt ein Badge mit dem Kurz-Hash und ein Schloss-Symbol mit Details im Tooltip.

Ist die Signierung aktiviert, tragen neu erzeugte PDFs von Rechnungen, Stornos, Gutschriften, Angeboten, Aufwandsberichten, Lagerbewegungen, Mahnungen und Inkasso-Fallakten, Vorlagenmuster und zu unterzeichnende Dokumente den Aufdruck `Document ID: {shortSha}` (derselbe Identitäts-Kurz-SHA wie im Badge des Explorers). Die Inhalts-HMAC wird nicht in die PDF-Bytes eingebettet (das würde die Signatur ungültig machen). Erzeugte PDFs tragen zusätzlich ein eingebettetes PAdES-Siegel des Plattformschlüssels des Mandanten, das vor der Registrierung angebracht wird (für bestehende Dokumentarten nach bestem Bemühen, für zu unterzeichnende Dokumente zwingend). Siehe [Dokumente und E-Signaturen](./documents-and-signatures.md#schlüssel-und-rechtliche-einordnung).

## Echtheitsprüfung

Ist `BILLING_FILE_SIGNING_KEYS` oder `BILLING_FILE_SIGNING_SECRET` gesetzt, zeigt der Datei-Explorer vor „Aktualisieren“ ein Prüfelement. Admins laden eine Datei hoch; die API berechnet den Hash im Arbeitsspeicher, sucht `content_sha256`, prüft die HMAC und liefert ein Ergebnis (`authentic` / `unknown` / `unsigned` / `signing_disabled`). Der Upload wird nie in den Speicher oder die Datenbank geschrieben. Betreibermandanten mit globaler Ansicht können Zeilen mandantenübergreifend finden. Kunden und alle anderen können Dokumente des Mandanten auf der öffentlichen [Prüfseite](./documents-and-signatures.md#prüfung) (`/verify`) prüfen, die zusätzlich die eingebetteten Signaturen prüft und weder Dateiinhalte noch Namen preisgibt.

Referenzdokumente (Bestellungen von Kunden und Belege zu Lieferantenrechnungen, siehe [Kundenreferenzen](./customer-references.md)) erscheinen aus der signierten Registrierung unter `reference/documents`.

## Suche nach Dokument-ID

Bei aktivierter Signierung zeigt der Datei-Explorer zusätzlich ein Suchfeld. Admins geben die 7-stellige Dokument-ID ein, die auf einem PDF aufgedruckt ist (oder den vollständigen 40-stelligen Identitäts-Hash). Die API ermittelt die Registerzeile, schränkt nach Mandant ein (bzw. mandantenübergreifend für Betreiber mit globaler Ansicht) und streamt die Dateibytes. Mehrdeutige Kurz-IDs, die zu mehr als einer Zeile passen, erfordern den vollständigen Hash.

## Mandantenübergreifende Ansichten

Wie die DATEV-Admin-Exporte ist der Datei-Explorer standardmäßig auf den Mandanten beschränkt:

- Der Request-Mandant stammt aus `X-Tenant` (Console: `billing.tenantId`).
- Auflisten und Herunterladen nutzen für den gewählten Tab den optionalen Query-Parameter `viewTenantId`.
- Eine fremde `viewTenantId` wird nur akzeptiert, wenn der Request-Mandant in **`TENANTS_ALLOW_GLOBAL_VIEWS`** aufgeführt ist.

Sind globale Ansichten erlaubt, zeigt die Seite einen Tab pro konfiguriertem Mandanten und zusätzlich den Tab **Vereinheitlicht**.

## API

Nur für Admins (Rollen `ADMIN` + `files:admin`):

- `GET /admin/billing/files`
- `GET /admin/billing/files/download`
- `GET /admin/billing/files/archive`
- `GET /admin/billing/files/by-document-id?documentId=`
- `POST /admin/billing/files/verify` (Multipart `document`; wird nie gespeichert)

## Sicherheit

- Path Traversal und absolute Pfade werden abgelehnt.
- Jede Datei eines Downloads oder Archivs muss in der Freigabeliste der Datenbank für die ermittelte Ansicht stehen.
- Der Signaturstatus wird in der Oberfläche angezeigt; Download und Archiv werden bei fehlender oder fehlgeschlagener Prüfung nie blockiert (Fehler werden protokolliert).
- Clients erhalten nie Speicherwurzeln, Signierschlüssel oder Zugangsdaten des Providers.
