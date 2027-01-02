<!-- nav: Kundenreferenzen -->

# Kundenreferenzen

Kunden haben für eine Bestellung häufig eine eigene Referenz: eine Bestellnummer, eine Vertragsnummer, eine Projektnummer oder eine Käuferreferenz wie die Leitweg-ID. Decabill führt diese **Kundenreferenzen** ("Ihr Zeichen") vom Angebot oder Checkout über die Auftragsbestätigung, die daraus entstehenden Abonnements, Projekte und Artikelbestellungen bis zu jeder Rechnung, Gutschrift und Mahnung und bettet sie in die E-Rechnung ein. Dokumente, die ein Kunde mit der Bestellung schickt (zum Beispiel die unterschriebene Bestellung), werden neben der Referenz archiviert.

## Referenzarten

| Art        | Feld                | Gedruckt als      | E-Rechnung (EN 16931)                                                                                |
| ---------- | ------------------- | ----------------- | ---------------------------------------------------------------------------------------------------- |
| `order`    | `orderReference`    | Your reference    | BT-13 Bestellreferenz (`ram:BuyerOrderReferencedDocument` / `cac:OrderReference`)                    |
| `order`    | `orderDate`         | Your order of     | Nur gedruckt (Datum der Bestellung des Kunden, gehört zur Bestellreferenz)                           |
| `contract` | `contractReference` | Contract          | BT-12 Vertragsreferenz (`ram:ContractReferencedDocument` / `cac:ContractDocumentReference`)          |
| `project`  | `projectReference`  | Project reference | BT-11 Projektreferenz (`ram:SpecifiedProcuringProject` / `cac:ProjectReference`, nur UBL-Rechnungen) |
| `buyer`    | `buyerReference`    | Buyer reference   | BT-10 Käuferreferenz; überschreibt den Profilwert (Leitweg-ID) für dieses Dokument                   |

Werte sind einzeilige Zeichenketten mit höchstens 64 Zeichen; umgebende Leerzeichen und Steuerzeichen werden entfernt. Dokumente ohne Referenzen sehen aus wie bisher: BT-13 enthält weiterhin die Abonnementnummer (Angebote und Auftragsbestätigungen: die Dokumentnummer) und BT-10 die Käuferreferenz des Profils.

## Wo Referenzen gesetzt werden

| Wo                                               | Wer                                | API                                                                                                     |
| ------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Angebotsentwurf (z. B. die Nummer einer Anfrage) | Administratoren und Manager        | `customerReferences` und `customerReferenceRequired` auf `POST` / `PUT /admin/billing/offers(/:id)`     |
| Annahme eines Angebots                           | Kunde                              | Optionaler Body `{ customerReferences }` auf `POST /offers/:id/accept`                                  |
| Annahme, von einem Administrator erfasst         | Administratoren und Manager        | `customerReferences` auf `POST /admin/billing/offers/:id/accept`                                        |
| Warenkorb / Checkout                             | Kunde                              | `customerReferences` auf `PUT /cart` (geht an die Artikelbestellung und jedes Abonnement des Checkouts) |
| Direkte Bestellungen                             | Kunde                              | `customerReferences` auf `POST /subscriptions` und `POST /article-orders`                               |
| Abonnement (künftige Rechnungen)                 | Kunde, Administratoren und Manager | `PUT /subscriptions/:id/references`, `PUT /admin/billing/subscriptions/:subscriptionId/references`      |
| Projekt                                          | Administratoren und Manager        | `customerReferences` auf `POST /admin/billing/projects(/:id)`                                           |
| Entwurf einer manuellen Rechnung                 | Administratoren und Manager        | `customerReferences` auf `POST /admin/billing/invoices/manual` und `POST /admin/billing/invoices/:id`   |
| Kundenprofil                                     | Kunde, Administratoren und Manager | `standingOrderReference`, `orderReferenceRequired` auf den Profilrouten                                 |

Bei der Annahme werden die übergebenen Referenzen über die Referenzen des Angebots und die Dauerbestellreferenz des Profils gelegt und dann am Angebot eingefroren. Endpunkte, die ein gespeichertes Dokument bearbeiten (Abonnement, Projekt, Rechnungsentwurf, Warenkorb), ersetzen die Referenzen als Ganzes.

## Vererbung

Der spezifischste Wert gewinnt, Feld für Feld:

1. Die eigenen Referenzen des Dokuments (Angebot, Checkout, Eingabe bei manuellen Rechnungen).
2. Seine Herkunft: Ein angenommenes Angebot gibt seine Referenzen an die erzeugten Abonnements, Projekte, offenen Posten und Rechnungen weiter; ein Abonnement an seine wiederkehrenden Rechnungen und Rechnungen aus Konfigurationsänderungen; ein Projekt an seine Rechnungen; eine Rechnung an ihre Gutschriften, Teilgutschriften und Mahnungen; eine Rückstellung (Backorder) an das Abonnement, das entsteht, sobald sie verfügbar ist.
3. Die **Dauerbestellreferenz** des Profils (zum Beispiel eine Rahmenbestellung), wenn nichts anderes eine Bestellreferenz liefert.

Eine Änderung der Referenzen eines Abonnements wirkt auf die ab dann ausgestellten Rechnungen; ausgestellte Rechnungen behalten ihre (Korrektur über Gutschrift und neue Rechnung).

### Getrennte Rechnungen je Referenz

Eine Rechnung trägt genau eine Bestell-, Vertrags-, Projekt- und Käuferreferenz. Offene Posten werden daher je Währung **und** Referenzsatz abgerechnet: Einmalposten eines angenommenen Angebots behalten dessen Referenzen, wiederkehrende Entgelte nutzen die aktuellen Referenzen ihres Abonnements, und Posten mit unterschiedlichen Referenzen landen auf getrennten Rechnungen. Posten ohne Referenzen werden wie bisher zusammengefasst.

## Pflicht zur Bestellreferenz

- **Profil:** `orderReferenceRequired` lässt Angebotsannahme, Checkout und direkte Bestellungen (`POST /subscriptions`, `POST /article-orders`) ohne Bestellreferenz scheitern (400). Eine Dauerbestellreferenz erfüllt die Pflicht.
- **Angebot:** `customerReferenceRequired` verlangt eine Bestellreferenz für die Annahme dieses Angebots (Kunde und Administrator).

## Referenzregister

Jeder Kunde hat ein Register seiner Referenzen (`billing_customer_references`). Einträge sind je Kunde, Art und Wert eindeutig (ohne Beachtung der Groß- und Kleinschreibung). Sie entstehen ausdrücklich oder automatisch, sobald ein Dokument eine neue Referenz trägt; so kann die Konsole frühere Referenzen vorschlagen, und die Dokumente einer Referenz werden einmal archiviert und wiederverwendet (zum Beispiel eine Rahmenbestellung für mehrere Angebote). Das Register ändert keine Dokumente: Sie behalten ihre eigene Momentaufnahme der Werte. Der Wert eines Eintrags ist fest; Bestelldatum, Gültigkeit und Bezeichnung können sich ändern. Ein Eintrag, den ein angenommenes Angebot, ein Abonnement, ein Projekt, eine Artikelbestellung oder eine ausgestellte Rechnung verwendet, kann nicht gelöscht werden.

| Route                                                                                                                                   | Scope              |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `GET /customer-references` (`kind`, `search`, `limit`, `offset`)                                                                        | `references:read`  |
| `GET /customer-references/:id`                                                                                                          | `references:read`  |
| `POST /customer-references`                                                                                                             | `references:write` |
| `PATCH /customer-references/:id`                                                                                                        | `references:write` |
| `DELETE /customer-references/:id`                                                                                                       | `references:write` |
| `POST /customer-references/:id/documents` (Multipart `file`, `caption`)                                                                 | `references:write` |
| `GET /customer-references/documents/:documentId/download`                                                                               | `references:read`  |
| `DELETE /customer-references/documents/:documentId`                                                                                     | `references:write` |
| `/admin/billing/customer-references` und Unterrouten (gleiche Routen; Liste mit Pflichtparameter `userId`, Anlage mit `userId` im Body) | `references:admin` |

Admin-Routen stehen Administratoren und Managern offen und sind auf den Mandanten beschränkt; Kunden erreichen nur ihre eigenen Referenzen.

Neue, geänderte und gelöschte Referenzen erscheinen von selbst, beim Kunden und bei Administratoren. Ein hochgeladenes oder gelöschtes Dokument löst keinen solchen Hinweis aus. Jede Referenz hat eine `version`. API-Clients senden sie beim Ändern oder Löschen im Header `X-Entry-Version` und erhalten **409** mit der gespeicherten Referenz, wenn jemand anderes schneller war. Die Konsole zeigt dann beide Stände.

## Rechnungs-E-Mail-Weiterleitung

Ein Registereintrag kann eine `notificationRoute` tragen (`{ "email": "...", "cc": [...] }`, bis zu 20 Kopien; `null` entfernt sie), gesetzt bei der Anlage oder per `PATCH` durch den Kunden oder einen Administrator / Manager (in der Konsole: beim Hinzufügen einer Referenz oder in deren Details-Dialog aus der Registertabelle). Rechnungen, Gutschriften, Zahlungs-E-Mails und Mahnungen von Dokumenten mit dieser Referenz gehen an diese Weiterleitung statt an die Profilweiterleitung; bei mehreren Referenzen mit Weiterleitung gewinnt die Bestellreferenz, dann Vertrag, Projekt und Käufer. Die Weiterleitung wird beim Versand nachgeschlagen, eine korrigierte Adresse gilt also auch für früher ausgestellte Dokumente. Das Setzen oder Ändern einer Weiterleitung sendet denselben Sicherheitshinweis wie die Profilweiterleitung an die Profil-E-Mail. Audit-Log und Webhooks vermerken nur, ob eine Weiterleitung gesetzt ist. Siehe [E-Mail-Benachrichtigungen](./email-notifications.md#empfänger-und-individuelle-benachrichtigungsweiterleitung).

## Referenzdokumente

- Erlaubte Typen: PDF, PNG, JPEG und XML (mit XML-Deklaration, z. B. UBL- oder openTRANS-Bestellungen). Der Typ wird aus dem Dateiinhalt erkannt; der vom Client gesendete Typ wird ignoriert.
- Höchstens `BILLING_REFERENCE_DOCUMENT_MAX_BYTES` (Standard 15 MiB) je Datei und 10 Dateien je Referenz.
- Dateinamen werden bereinigt; Dateien liegen in der signierten Dateiregistrierung (Bereich `reference/documents`) und erscheinen im [Datei-Explorer](./file-explorer.md).
- Downloads sind immer Anhänge mit `X-Content-Type-Options: nosniff` (XML als `application/octet-stream`).
- Sobald ein abschließendes Dokument die Referenz verwendet (angenommenes Angebot, Abonnement, Projekt, Artikelbestellung oder ausgestellte Rechnung), sind ihre Dokumente archiviert und nicht mehr löschbar.

## Ausgabe

- **PDFs:** Angebote, Auftragsbestätigungen, Rechnungen, Gutschriften und Teilgutschriften drucken die Kopfkarten "Your reference", "Your order of", "Contract", "Project reference" und "Buyer reference" (die Käuferreferenz des Profils, wenn das Dokument keine eigene hat).
- **E-Rechnung:** siehe Tabelle oben; CII und UBL gleichermaßen.
- **API-Antworten:** `customerReferences` (Objekt oder `null`) auf Angeboten (Admin und Kunde), Rechnungen, Abonnements, Projekten, Warenkörben und Artikelbestellungen; Angebote liefern zusätzlich `customerReferenceRequired`.
- **Webhooks:** `customerReferences` in den Payloads der Angebots-, Rechnungs-, Abonnement-, Projekt- und Artikelbestellungs-Events, dazu `customer_reference.created` / `updated` / `deleted` und `reference_document.uploaded` / `deleted` (siehe [Webhooks](./webhooks.md)).
- **Suche:** Angebote, Rechnungen und Abonnements werden über ihre Bestellreferenz gefunden.
- **Bankabgleich:** Eine im Verwendungszweck genannte Bestellreferenz des Kunden schlägt die passende offene Rechnung vor (siehe [Buchhaltung](./accounting.md)).
- **DATEV:** Die Referenz wird als `Beleginfo-Art 1` / `Beleginfo-Inhalt 1` exportiert.
- **Audit:** Registrierungen, Änderungen (alter und neuer Wert) und Uploads stehen im Abrechnungs-Auditlog.

## Lieferantenseite

Lieferantenrechnungen tragen **unsere** Referenzen: `ourOrderReference` (unsere Bestellung, BT-13 der Lieferantenrechnung), `ourOrderDate` und `buyerReference` (BT-10, unser Zeichen beim Lieferanten); Lieferantenprofile tragen `ourCustomerNumber`. Siehe [Lieferantenrechnungen](./supplier-invoices.md).

## Verwandte Dokumentation

- [Kundenangebote](./offers.md)
- [Rechnungen](./invoices.md)
- [E-Rechnungsformate](./e-invoice-formats.md)
- [Kundenprofile](./customer-profiles.md)
- [Warenkorb und Checkout](./cart-and-checkout.md)
- [Webhooks](./webhooks.md)
