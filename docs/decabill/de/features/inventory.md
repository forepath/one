<!-- nav: Lager -->

# Lager

Lagerverwaltung nur für Admins: Lager mit Lagerfächern, Artikel mit Barcodes und optionalen Seriennummern, Ausleihen an Kunden und Mitarbeitende, druckbare Etiketten, nummerierte und signierte Bewegungsbelege sowie Entnahmeanforderungen, die Angebote, Rechnungen und Abonnements auslösen.

## Datenmodell

| Konzept               | Tabelle                                 | Hinweise                                                                                                                          |
| --------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Lager                 | `billing_inventory_warehouses`          | mandantenbezogen, eindeutiger `code` pro Mandant, optionale Adresse, Aktiv-Kennzeichen                                            |
| Lagerfach             | `billing_inventory_compartments`        | Lagerort in einem Lager, eindeutiger `code` pro Lager (z. B. `A-01-03`), Aktiv-Kennzeichen                                        |
| Artikel               | `billing_inventory_articles`            | Stammdaten (siehe unten); Artikelnummer `ART-{nnnnnn}`                                                                            |
| Platzierung (Bestand) | `billing_inventory_stock`               | Artikel in einem Lagerfach mit seinem physischen Bestand `quantity` (≥ 0, drei Nachkommastellen); Menge 0 = zugeordneter Lagerort |
| Bewegungsbeleg        | `billing_inventory_movements`           | Einlagerung / Umlagerung / Entnahme / Ausleihe / Rückgabe mit Belegnummer, Snapshot und archiviertem PDF                          |
| Serieneinheit         | `billing_inventory_serial_units`        | Eine Einheit eines seriennummerngeführten Artikels: Seriennummer (eindeutig pro Artikel), `in_stock` / `lent` / `withdrawn`       |
| Ausleihe              | `billing_inventory_lendings`            | Verliehener Bestand an einen Entleiher, bisher zurückgegebene Menge, optionales Fälligkeitsdatum, `open` / `returned`             |
| Entnahmeanforderung   | `billing_inventory_withdrawal_requests` | Außerhalb der Lagerseiten ausgelöst; Bestand bewegt sich erst, wenn ein Admin sie annimmt                                         |

Ein Artikel kann in beliebig vielen Lagerfächern liegen (auch lagerübergreifend), jeweils mit eigener Menge, oder in keinem.

### Artikelfelder

| Feld                                          | Hinweise                                                                                                                                                      |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `articleNumber`                               | `ART-{nnnnnn}`, vergeben wie Kundennummern; die interne Kennung, dargestellt als Code 128                                                                     |
| `name`, `description`                         |                                                                                                                                                               |
| `ean`                                         | GTIN-8, UPC-A, EAN-13 oder GTIN-14 mit gültiger Prüfziffer, eindeutig pro Mandant; dargestellt als Barcode                                                    |
| `unit`                                        | `piece`, `pack`, `box`, `pallet`, `set`, `kg`, `g`, `l`, `ml`, `m`, `m2`, `m3`                                                                                |
| `purchasePriceNet`, `salesPriceNet`           | Optional; der Verkaufspreis wird in Artikelpositionen von Angeboten und Rechnungen vorausgefüllt                                                              |
| `currency`, `taxCategory`                     | `standard` oder `reduced`; in Positionen vorausgefüllt                                                                                                        |
| `manufacturer`, `manufacturerPartNumber`      |                                                                                                                                                               |
| `supplierId`, `supplierArticleNumber`         | Lieferantenprofil des Mandanten                                                                                                                               |
| `reorderPoint`, `reorderQuantity`             | Liegt der Gesamtbestand auf oder unter dem Meldebestand, gilt er als _niedriger Bestand_ (Webhook `article.low_stock`)                                        |
| `weightKg`, `lengthCm`, `widthCm`, `heightCm` |                                                                                                                                                               |
| `hsCode`, `countryOfOrigin`                   | Zolltarifnummer und ISO-Land                                                                                                                                  |
| `isActive`                                    | Inaktive Artikel lassen sich nicht einlagern; Bestand kann weiterhin abgehen                                                                                  |
| `serialTracking`                              | Jede Einheit trägt eine Seriennummer (siehe unten); nur ohne Bestand und Ausleihen umschaltbar                                                                |
| `minimumStock`, `allowBackorders`             | Bestand, ab dem der Verkauf stoppt, und Schalter für Nachbestellungen bei Shop-Bestellungen und Tarifen (siehe [Shop und Bestellungen](./shop-and-orders.md)) |
| `shopEnabled`, `shopTitle`, `shopDescription` | Darstellung im Shop; Shop-Artikel benötigen einen Verkaufspreis                                                                                               |
| `shopHighlights`, `shopSpecifications`        | Zeilen aus Symbol und Text (max. 12) und Zeilen aus Bezeichnung und Wert (max. 40), die im Shop erscheinen                                                    |
| `shopMaxQuantityPerOrder`, `orderHandling`    | Obergrenze einer Bestellzeile; `instant` oder `confirmation` (ein Admin bestätigt Shop-Bestellungen)                                                          |

Shop-Bilder (`billing_inventory_article_images`, höchstens 12 Bilder im Format JPEG / PNG / WebP mit bis zu 5 MB, Typ anhand des Inhalts erkannt) werden im signierten Dateiregister unter `inventory/images` gespeichert. Das erste Bild ist das Titelbild. Kunden können nur Bilder aktiver Shop-Artikel und von Artikeln aktiver Tarife abrufen.

**Reservierter und verfügbarer Bestand.** Offene Entnahme- und Ausleihanforderungen, Zeilen von Artikelbestellungen, die auf Bestätigung warten, und die Artikel von Abonnements, die auf Bestätigung warten, reservieren Bestand. Artikel melden `reservedQuantity` und `availableQuantity` (physischer Bestand minus Reservierung).

Artikel mit Bestand, Bewegungen oder Anforderungen lassen sich nicht löschen (Belege verweisen auf sie); deaktivieren Sie sie stattdessen. Lager und Lagerfächer lassen sich löschen, sobald sie keinen Bestand mehr enthalten; vorhandene Belege behalten ihren Snapshot des Lagerorts.

## Bewegungen und Belege

Jede Bestandsänderung ist eine Bewegung mit eigenem Beleg:

| Typ         | Nummer               | Lagerorte   | Gründe                                                                                    |
| ----------- | -------------------- | ----------- | ----------------------------------------------------------------------------------------- |
| Einlagerung | `PUT-{year}-{nnnnn}` | Ziel        | `receipt`, `return`, `correction`, `other`                                                |
| Umlagerung  | `TRF-{year}-{nnnnn}` | Quelle/Ziel | —                                                                                         |
| Entnahme    | `WDR-{year}-{nnnnn}` | Quelle      | `consumption`, `damage`, `loss`, `correction`, `other`; `fulfillment` (nur Anforderungen) |
| Ausleihe    | `LND-{year}-{nnnnn}` | Quelle      | — (Entleiher und Fälligkeitsdatum stehen auf dem Beleg)                                   |
| Rückgabe    | `RTN-{year}-{nnnnn}` | Ziel        | — (bucht Bestand einer Ausleihe zurück)                                                   |

Die Nummern folgen `TENANTS_SHARED_NUMBERS` (siehe [Nummernkreise](./numbering.md)) und werden innerhalb der Bewegungstransaktion vergeben, sodass eine fehlgeschlagene Buchung ihre Nummer wieder freigibt. Buchungen sperren die betroffenen Platzierungen (`SELECT … FOR UPDATE` in ID-Reihenfolge), lassen eine Menge nie unter null fallen und lehnen inaktive Ziele ab.

Nach dem Commit wird das Beleg-PDF erzeugt (im selben Druckstil wie Aufwandsberichte, mit Artikel- und EAN-Barcodes, Lagerorten, Restbestand und Unterschriftszeilen) und im Datei-Explorer-Ordner `inventory/documents/{putaways|transfers|withdrawals|lendings|lending-returns}/{year}/` archiviert. Belege seriennummerngeführter Artikel führen die bewegten Seriennummern auf (fortlaufende Folgen als Bereiche). Wie Rechnungen und Angebote wird der Beleg in `billing_stored_files` registriert, mit `BILLING_FILE_SIGNING_SECRET` signiert und mit seiner Dokument-ID versehen. Schlägt die Erzeugung fehl, bleibt die Bewegung trotzdem bestehen; beim Herunterladen wird der Beleg erneut erzeugt und archiviert.

## Seriennummern

Artikel mit `serialTracking` führen pro Seriennummer eine Einheitenzeile. Jede Bewegung eines solchen Artikels benennt ihre Einheiten, und ihre Menge muss deren Anzahl entsprechen (nur ganze Einheiten):

- Seriennummern geben Sie eine pro Zeile ein (oder getrennt durch Kommas bzw. Semikolons) oder als **Bereiche** `first..last`: Die letzte Zifferngruppe zählt hoch, die führenden Nullen des ersten Endes bleiben erhalten (`LAP-007..LAP-010` → `LAP-007`, `LAP-008`, `LAP-009`, `LAP-010`). Ansonsten müssen beide Enden identisch sein. Pro Bewegung sind höchstens 1000 Seriennummern erlaubt; Duplikate und ungültige Einträge werden abgelehnt, und die betroffenen Einträge werden genannt. Seriennummern bestehen aus Buchstaben, Ziffern und `. _ - / : + #` (bis zu 128 Zeichen).
- Eine **Einlagerung** registriert neue Seriennummern im Ziel-Lagerfach. Eine Seriennummer, die bereits im Bestand oder verliehen ist, wird abgelehnt; eine entnommene kommt wieder in den Bestand (ihre Historie wird fortgeführt).
- **Umlagerungen, Entnahmen, Ausleihen und angenommene Anforderungen** bewegen nur Einheiten, die im Quell-Lagerfach auf Lager sind. Passt eine aufgeführte Seriennummer nicht (unbekannt, an anderem Ort, verliehen oder entnommen), bewegt sich nichts, und die Antwort nennt die Abweichungen.
- **Rückgaben** akzeptieren nur Einheiten, die unter dieser Ausleihe verliehen sind.

Einheiten werden zusammen mit den Platzierungen gesperrt (`FOR UPDATE`), und eine gleichzeitige Registrierung derselben Seriennummer verhindert ein eindeutiger Index. Das Umschalten von `serialTracking` setzt eine exklusive Artikelsperre und wird abgelehnt, solange der Artikel Bestand oder offene Ausleihen hat; Buchungen setzen eine gemeinsame Sperre, sodass sich ein Umschalten nie mit einer laufenden Buchung überschneidet.

Seriennummern sind überall durchsuchbar: Die Artikelliste findet den Artikel zu einer gescannten Seriennummer, die Artikelseite listet seine Einheiten (Status, Lagerfach oder Entleiher) mit ihrer Bewegungshistorie auf, und auch Belege und Ausleihen lassen sich nach Seriennummern durchsuchen.

## Ausleihen

Eine Ausleihe gibt Bestand leihweise heraus, ohne ihn zu entnehmen: Der `LND-`-Beleg nimmt den Bestand (oder die genannten Einheiten) aus seinem Lagerfach, und der Artikel weist ihn als `lentQuantity` aus (nicht Teil des physischen Gesamtbestands). Entleiher ist

- ein **Benutzerkonto**: Kunden erhalten die Entleiherart `customer`, Admins und Manager `staff` (Name, E-Mail und Nummer werden als Snapshot gespeichert: bei Mitarbeitenden Name und `EMP-`-Nummer aus dem [Mitarbeiterprofil](./employee-profiles.md), ersatzweise aus dem Kundenprofil und der E-Mail), oder
- eine **Person ohne Konto** (`borrowerName`, Art `staff`).

Ein optionales Fälligkeitsdatum (heute oder später) kennzeichnet offene Ausleihen nach diesem Datum als _überfällig_. Rückgaben (`RTN-`) buchen den Bestand ganz oder teilweise in ein beliebiges aktives Lagerfach zurück; bei seriennummerngeführten Ausleihen werden die zurückgegebenen Einheiten genannt. Eine Ausleihe wird geschlossen, sobald alles zurück ist. Rückgaben sperren die Ausleihzeile, sodass gleichzeitige Rückgaben die verliehene Menge nicht überschreiten können.

## Etiketten

Etiketten werden synchron als ein PDF exportiert (höchstens 1000 Etiketten pro Druck); jedes Etikett hat einen Rahmen:

| Etikett            | Inhalt                                                                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Artikelnummer      | Artikelname und die Artikelnummer als Code 128 (ausgewählte Einheiten zeigen zusätzlich ihre Seriennummer)                                                                                |
| EAN                | Artikelname und der EAN-Barcode (Artikel ohne EAN werden übersprungen)                                                                                                                    |
| Eigentumsaufkleber | „Property of“ mit dem Aussteller (`BILLING_ISSUER_NAME`, Adresse, `BILLING_ISSUER_EMAIL` als Kontakt), der Artikel und ein Code 128 der Seriennummer der Einheit (oder der Artikelnummer) |

Eigentumsaufkleber eines seriennummerngeführten Artikels werden einmal pro Einheit gedruckt, die auf Lager oder verliehen ist. Layouts: A4-Bögen mit 24 Etiketten zum Ausschneiden (3 × 8, 5 mm Seitenränder, 3 mm Abstand zwischen den Etiketten, je etwa 64,7 × 33,3 mm) oder ein Etikett mit 70 × 37 mm pro Seite für Etikettendrucker. Drucken Sie von der Artikelseite, gesammelt aus der Artikelliste (Artikel auswählen) oder für ausgewählte Seriennummern auf der Artikelseite.

## Entnahmeanforderungen

Anforderungen entstehen durch Aktionen außerhalb des Lagers und bewegen nie selbst Bestand:

| Quelle     | Ausgelöst, wenn                                                                                     | Schlüssel (idempotent)                                          |
| ---------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| Angebot    | Ein Angebot mit `article`-Zeilen angenommen wird (die Zeilen werden wie Standardzeilen abgerechnet) | `offer-line:{lineId}`                                           |
| Rechnung   | Eine Rechnung mit Artikelpositionen (`inventoryArticleId`) ausgestellt wird                         | `invoice-line:{lineId}`                                         |
| Abonnement | Eine Periodenrechnung eines Abonnements ausgestellt wird und der Tarif Artikel pro Periode enthält  | `subscription-invoice:{invoiceId}:{subscriptionId}:{articleId}` |
| Abonnement | Ein Abonnement aktiv wird und der Tarif Artikel vom Typ `once` / `lending` enthält                  | `subscription-activation:{subscriptionId}:{articleId}:{mode}`   |
| Bestellung | Eine Shop-Artikelbestellung bestätigt wird (eine Anforderung pro Zeile, mit Lieferadresse)          | `order-line:{lineId}`                                           |

Anforderungen haben eine `kind`: `withdrawal` oder `lending` für Tarifartikel im Modus `lending`. Anforderungen aus Abonnements und Bestellungen enthalten einen Snapshot der Lieferadresse. Endet das Abonnement oder wird die Bestellung vor einer Entscheidung storniert, werden offene Anforderungen `cancelled` (die Reservierung wird freigegeben).

Admins entscheiden unter **Lager → Anforderungen**: _Annehmen_ wählt die Quell-Lagerfächer (Vorschläge: Lagerfächer mit dem Artikel, größter Bestand zuerst, plus Suche), deren Mengen zusammen die Anforderung ergeben müssen (bei seriennummerngeführten Artikeln werden die Einheiten pro Lagerfach genannt); jedes Lagerfach ergibt einen Entnahmebeleg mit dem Grund `fulfillment`, alles in einer Transaktion. Das Annehmen einer _Ausleihanforderung_ eröffnet pro Lagerfach eine Ausleihe an den anfordernden Kunden (optional mit `dueDate`), verknüpft mit dem Abonnement; endet das Abonnement, werden seine offenen Ausleihen fällig. _Ablehnen_ erfasst einen Grund und bewegt nichts. Über eine Anforderung lässt sich nur einmal entscheiden (Zeilensperre).

Artikelpositionen stehen im Angebotseditor (Zeilentyp _Artikel_), im Editor für manuelle Rechnungen und in den Zusatzzeilen der Projektabrechnung (Positionstyp _Artikel_) zur Verfügung, außerdem als _Artikel_ in Tarifen (pro Abrechnungszeitraum, einmalig oder als Ausleihe). Die Auswahl eines Artikels füllt den Einzelpreis aus seinem Netto-Verkaufspreis vor (nur wenn einer gesetzt ist), eine leere Beschreibung mit dem Artikelnamen sowie die USt-Kategorie.

## Console

- **Lager → Lager**: Spaltenbrowser _Lager → Lagerfächer → Inhalt → Artikel im Lagerfach_ (dasselbe Layout wie die Workspace- und Umgebungsleisten von Agenstra). Jede Spalte wird serverseitig seitenweise geladen (die Seite wird ersetzt) und ist durchsuchbar; die Auswahl bleibt in der URL erhalten (`?warehouse=&compartment=&placement=`). Ein leeres Lagerfach bietet _Artikel hinzufügen_ an: den Artikel zuordnen (Menge 0), neue Ware einlagern oder sie aus einem anderen Lagerfach holen (Umlagerung mit Vorschlägen).
- **Lager → Artikel**: Liste mit Seitenumbruch (Filter für niedrigen Bestand) und Artikeldetails mit Barcodes, Stammdaten, Lagerorten (Einlagerung / Umlagerung / Entnahme / Entfernen, Lagerort mit Menge 0 hinzufügen, neue Ware oder Umlagerung) und Bewegungsbelegen. Neue Artikel lassen sich sofort mit Mengen Lagerorten zuordnen.
- **Lager → Anforderungen**: offene, angenommene und abgelehnte Anforderungen mit Dialogen zum Annehmen und Ablehnen; angenommene Anforderungen mit Lieferadresse lassen sich über ihr Kontextmenü einer [Sendung](./shipments.md) hinzufügen.
- **Lager → Ausleihen**: offene (nach Fälligkeitsdatum), überfällige oder zurückgegebene Ausleihen mit Rückgabedialog und Beleg-Download; der Tab zeigt die Anzahl überfälliger Ausleihen.
- **Lager → Belege**: alle Bewegungsbelege mit Typfilter und PDF-Download.

Die Bewegungsdialoge wählen das Ziel per Typeahead über alle aktiven Lagerfächer oder aus einer seitenweisen Liste anderer Lagerfächer (in beliebigen Lagern), die den Artikel bereits enthalten. Die _Referenz_ der Bewegung wählen Sie per Typeahead über Rechnungen, Angebote, Lieferantenrechnungen, Abonnements, Projekte und Kunden (deren Admin-Listensuchen, parallel abgefragt; gespeichert wird die Belegnummer, der Projektname oder die Kundennummer) oder geben sie als _Sonstiges_ im Freitext ein, z. B. eine Lieferscheinnummer.

## Live-Aktualisierungen

Der Namespace `socket/inventory` (`INVENTORY_WEBSOCKET_NAMESPACE`) sendet den aktuellen Stand geänderter Lager, Lagerfächer, Artikel, Platzierungen, Bewegungen, Anforderungen und Ausleihen (`lendingUpsert`; `serialUnitsChanged` nennt Artikel, deren Einheiten sich bewegt haben) an abonnierte Administratoren des Mandanten; geöffnete Seiten aktualisieren Zeilen direkt und laden die aktuelle Seite neu, wenn Zeilen hinzukommen oder sich verschieben. Anforderungen, die Worker-Prozesse auslösen (Abonnementabrechnung), werden mit `requestsChanged` gemeldet und alle `INVENTORY_REQUESTS_POLL_INTERVAL` ms abgefragt (Standard `15000`, 5–120 s), solange Admins abonniert sind. Siehe die [AsyncAPI](/spec/billing-manager/asyncapi.yaml).

## API

Basispfad `/admin/billing/inventory`, Rolle `ADMIN` und PAT-Scope `inventory:admin` (Sockets: `websocket:inventory:read`):

- `GET summary`
- `GET|POST warehouses`, `GET|POST|DELETE warehouses/{id}`, `POST warehouses/{id}/compartments`
- `GET compartments` (`warehouseId`, `activeOnly`), `GET|POST|DELETE compartments/{id}`, `GET compartments/{id}/stock`
- `GET|POST articles` (`activeOnly`, `lowStockOnly`, `supplierId`: Artikel eines Lieferanten, genutzt von der [Detailseite des Lieferanten](./supplier-profiles.md#detailseite)), `GET|POST|DELETE articles/{id}`, `GET articles/{id}/stock` (`withStockOnly`)
- `GET|POST articles/{articleId}/images` (Multipart `file`, `altText`), `PATCH|DELETE articles/{articleId}/images/{imageId}` (`altText`, `position`), `GET articles/{articleId}/images/{imageId}/content`
- `POST stock` (mit Menge 0 zuordnen), `GET|DELETE stock/{id}`
- `GET movements` (`type`, `articleId`, `compartmentId`, `warehouseId`, `requestId`, `lendingId`, `serialNumber`), `GET movements/{id}`, `GET movements/{id}/pdf`
- `POST movements/putaway`, `POST movements/transfer`, `POST movements/withdrawal` (`serialNumbers`: einzelne Nummern und Bereiche)
- `GET serial-units` (`articleId`, `status`, `compartmentId`, `lendingId`)
- `GET|POST lendings` (`status`, `overdue`, `articleId`, `borrowerUserId`), `GET lendings/{id}`, `POST lendings/{id}/return`
- `POST labels` (`kinds`, `articleIds`, `serialUnitIds`, `copies`, `layout`) → PDF, `GET labels/owner` (Firma auf den Eigentumsaufklebern)
- `GET withdrawal-requests` (`status`, `articleId`), `GET withdrawal-requests/{id}`, `POST withdrawal-requests/{id}/accept` (`allocations`, `note`, `dueDate` bei Ausleihanforderungen), `POST withdrawal-requests/{id}/reject`

Alle Listen akzeptieren `limit` (max. 100), `offset` und `search` und liefern `{ items, total }`.

## Webhooks und Audit

Webhooks: `article.created`, `article.updated`, `article.deleted`, `article.low_stock`, `inventory_movement.created`, `withdrawal_request.created`, `withdrawal_request.accepted`, `withdrawal_request.rejected`, `withdrawal_request.cancelled` (Anforderungs-Events werden dem Kunden als Client zugeordnet), `inventory_lending.created`, `inventory_lending.returned`, `warehouse.created|updated|deleted`, `warehouse.compartment.created|updated|deleted`. Die Payloads sind schlank (IDs, Nummern, Codes, Mengen, Status): Namen und E-Mails von Entleihern, Kunden-E-Mails, Notizen, Referenzen, Seriennummern und E-Mails der ausführenden Personen sind nie enthalten; Entleiher und Anfordernde erscheinen als Benutzer-IDs. Events zu Ausleihen, Bewegungen und Entnahmeanforderungen können nicht an `GET`-Endpunkte zugestellt werden. Prozesse im Audit-Log: `inventory.warehouse.*`, `inventory.compartment.*`, `inventory.article.*`, `inventory.placement.*`, `inventory.movement.{putaway|transfer|withdrawal|lending|lending_return}`, `inventory.request.{created|accepted|rejected|cancelled}`, `inventory.article.image_{added|removed}`, `inventory.lending.return_due`, `inventory.lending.{created|returned}`.

## Weiterführende Dokumentation

- [Nummernkreise](./numbering.md)
- [Datei-Explorer](./file-explorer.md)
- [Angebote](./offers.md)
- [Rechnungen](./invoices.md)
- [Servicetypen und Tarife](./service-types-and-plans.md)
- [Webhooks](./webhooks.md)
