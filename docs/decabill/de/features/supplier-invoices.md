<!-- nav: Lieferantenrechnungen -->

# Lieferantenrechnungen (Kreditoren)

Eingehende Ausgabenrechnungen, nur für Admins, verknüpft mit [Lieferantenprofilen](./supplier-profiles.md). Unterstützt werden manuelle Erfassung, Dokument-Upload, eine Vorschau der EN16931-XML-Auswertung, der Lebenszyklus aus Ausstellen und Stornieren sowie der DATEV-Export der Kreditorenbuchungen.

## Übersicht

Lieferantenrechnungen erfassen Beträge, die Sie Lieferanten **schulden** (Kreditoren), getrennt von den **Debitoren**-Rechnungen an Kunden unter [Rechnungen](./invoices.md). Sie verwenden dieselben Status (`draft`, `issued`, `paid`, `overdue`, `void` usw.), werden aber in eigenen Tabellen gespeichert und mit `SINV-{year}-{nnnnn}` nummeriert.

Für Lieferantenrechnungen gibt es weder einen Ablauf für Kunden noch einen Stripe-Checkout.

## Zugriffskontrolle

Alle Routen liegen unter `/admin/billing/supplier-invoices` und erfordern die Admin-Rolle sowie PAT-Scopes:

| Vorgang                                                  | Scope                     |
| -------------------------------------------------------- | ------------------------- |
| Auflisten, abrufen, Statistik, herunterladen             | `supplier_invoices:admin` |
| Anlegen, aktualisieren, ausstellen, stornieren, bezahlen | `supplier_invoices:admin` |

## Ablauf

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager
    participant Storage as Dateispeicher

    Admin->>API: POST /supplier-invoices/parse-document (optional)
    API-->>Admin: Vorschau der Positionen + Warnungen
    Admin->>API: POST /supplier-invoices (Entwurf + optional PDF/XML)
    API->>Storage: Hochgeladenes Dokument speichern, falls vorhanden
    Admin->>API: POST /supplier-invoices/{id} (Entwurf bearbeiten)
    Admin->>API: POST /supplier-invoices/{id}/issue
    alt Kein hochgeladenes Dokument
        API->>Storage: PDF beim Ausstellen erzeugen
    end
    Admin->>API: POST mark-paid / mark-unpaid / void
```

**Unveränderlichkeit:** Nur Rechnungen im Status `draft` lassen sich bearbeiten oder löschen. Ausgestellte Dokumente sind unveränderlich, abgesehen von Stornierung und manuellen Änderungen des Zahlungsstatus.

### Typische Schritte

1. **Auswerten (optional):** `POST /admin/billing/supplier-invoices/parse-document` mit dem Multipart-Feld `document` (PDF oder EN16931-XML). Liefert eine Vorschau der Positionen und Warnungen; nichts wird gespeichert. Dokumente sind auf 15 MiB begrenzt (Upload und Parser; größere erhalten `413` / `400`). In PDFs werden höchstens 20 eingebettete Dateien geprüft, nur ungefilterte oder FlateDecode-Streams werden dekodiert, und jeder wird auf höchstens 5 MiB entpackt (Schutz vor Dekompressionsbomben); andere Streams werden mit einer Warnung übersprungen.
2. **Entwurf anlegen:** `POST /admin/billing/supplier-invoices` mit Lieferanten-ID, Positionen, optionalen Datumsangaben und optionalem `document`-Upload.
3. **Entwurf aktualisieren:** `POST /admin/billing/supplier-invoices/{id}` – nur Entwürfe; optional mit neuem Dokument-Upload.
4. **Ausstellen:** `POST /admin/billing/supplier-invoices/{id}/issue` – vergibt die Rechnungsnummer und erfordert Rechnungs- und Fälligkeitsdatum (am Entwurf oder im Body). Erzeugt ein PDF, wenn kein hochgeladenes Dokument vorhanden ist.
5. **Zahlung / Stornierung:** `mark-paid`, `mark-unpaid` oder `void` bei ausgestellten Rechnungen.

## API-Übersicht

| Methode | Pfad                                                | Zweck                              |
| ------- | --------------------------------------------------- | ---------------------------------- |
| GET     | `/admin/billing/supplier-invoices/statistics`       | Bruttosumme + Anzahl (ausgestellt) |
| GET     | `/admin/billing/supplier-invoices`                  | Seitenweise Liste                  |
| GET     | `/admin/billing/supplier-invoices/{id}`             | Details mit Positionen             |
| GET     | `/admin/billing/supplier-invoices/{id}/document`    | PDF herunterladen                  |
| POST    | `/admin/billing/supplier-invoices/parse-document`   | Vorschau für Upload auswerten      |
| POST    | `/admin/billing/supplier-invoices`                  | Entwurf anlegen                    |
| POST    | `/admin/billing/supplier-invoices/{id}`             | Entwurf aktualisieren              |
| POST    | `/admin/billing/supplier-invoices/{id}/issue`       | Entwurf ausstellen                 |
| POST    | `/admin/billing/supplier-invoices/{id}/void`        | Ausgestellte Rechnung stornieren   |
| POST    | `/admin/billing/supplier-invoices/{id}/mark-paid`   | Manuell als bezahlt markieren      |
| POST    | `/admin/billing/supplier-invoices/{id}/mark-unpaid` | Status „bezahlt“ zurücknehmen      |
| DELETE  | `/admin/billing/supplier-invoices/{id}`             | Nur Entwürfe löschen               |

Listenfilter: `supplierId`, `status`, `search`, Seitenumbruch.

## Dokumentquellen

| Quelle      | Wann gesetzt                                                        |
| ----------- | ------------------------------------------------------------------- |
| `uploaded`  | Der Betreiber hat beim Anlegen/Aktualisieren ein PDF/XML angehängt  |
| `generated` | Vom System beim Ausstellen erzeugtes PDF, wenn kein Upload vorliegt |

Gespeichert im Dateispeicher-Bereich `supplierInvoices` (`supplier/invoices` unter `FILE_STORAGE_ROOT` / S3-Präfix).

## Steuerliche Behandlung

Positionen verwenden den Regel- oder den ermäßigten Steuersatz. Die Steuer wird aus dem **Land des Lieferanten** und der Konfiguration des Rechnungsstellers berechnet (dieselbe Logik wie bei Debitorenrechnungen, für die Aufwandskonten in DATEV umgekehrt). Die Snapshots werden beim Ausstellen an der Rechnung gespeichert.

## Fahrzeugkosten

Jede Position nimmt eine optionale `vehicleId` an (Tankkartenabrechnung, Reparatur, Leasing; `null` = keine), die in den Positionen der Detailansicht zurückgegeben wird. Das Fahrzeug muss zum Mandanten der Rechnung gehören (`400 Unknown vehicle`). In der [Standardkette der Kostenrechnung](./cost-accounting.md#standardkette) folgt die Kostenstelle des Fahrzeugs direkt auf eine explizite Kostenstelle der Position, und die Fuhrparkstatistik zählt die Position als Fahrzeugkosten. Tankvorgänge, die mit `supplier_invoice` bezahlt wurden, können auf die zugehörige Rechnung verweisen. Siehe [Fahrzeuge und Fahrtenbuch](./vehicles.md#buchhaltung-und-controlling).

## Referenzen und Belege

- `ourOrderReference` (unsere Bestellung, gegen die der Lieferant abrechnet, BT-13 seiner Rechnung), `ourOrderDate` und `buyerReference` (BT-10, unser Zeichen beim Lieferanten) bei Anlage und Änderung sowie in den Details.
- Die Vorschau (`POST /admin/billing/supplier-invoices/parse-document`) liest aus einer E-Rechnung nach EN 16931 zusätzlich `invoiceNumber` (BT-1), `buyerReference` (BT-10), `orderReference` (BT-13) und `contractReference` (BT-12), um das Formular vorzubelegen.
- Rechnungsnummern von Lieferanten sind je Lieferant eindeutig (zwei Lieferanten dürfen beide `1001` vergeben).
- Belege (Lieferschein, unsere Bestellung, ...) neben dem Rechnungsdokument: `GET` / `POST /admin/billing/supplier-invoices/:id/supporting-documents`, `GET .../supporting-documents/:documentId/download`, `DELETE .../supporting-documents/:documentId` (`supplier_invoices:admin`). PDF, PNG, JPEG oder XML, am Inhalt erkannt, höchstens 10 je Rechnung; löschbar, solange die Rechnung ein Entwurf ist.
- Der Bankabgleich ordnet ausgehende Zahlungen auch über unsere Bestellreferenz zu; DATEV exportiert sie als Beleginformation (`Beleginfo-Art 1` / `Beleginfo-Inhalt 1`).

## DATEV-Export

Ausgestellte (und stornierte) Lieferantenrechnungen sind zusammen mit den Debitorenrechnungen im monatlichen DATEV-Buchungsstapel-Export enthalten. Die Buchungen verwenden die **Kreditoren-Logik** (Haben auf dem Kreditorenkonto, Aufwandskonto im Soll). Die Kreditorennummern werden je Lieferant über die [Lieferantenprofile](./supplier-profiles.md) ermittelt.

Aufwandskonten und BU-Schlüssel werden pro Mandant konfiguriert (`BILLING_DATEV_EXPENSE_*`). Siehe [Abrechnungsverwaltung – DATEV-Kreditoren](./billing-administration.md#datev-kreditorenbuchhaltung).

## Webhook-Events

- `supplier_invoice.created`, `supplier_invoice.issued`, `supplier_invoice.voided`, `supplier_invoice.marked_paid`, `supplier_invoice.marked_unpaid`, `supplier_invoice.document_uploaded`

Payloads enthalten Rechnungs-ID, Lieferanten-ID, Rechnungsnummer, Status und Beträge – keine vollständigen Positionsdetails und keine Dokumentpfade.

## Siehe auch

- [Lieferantenprofile](./supplier-profiles.md)
- [Nummernkreise](./numbering.md)
- [Webhooks](./webhooks.md)
- [Abrechnungsverwaltung](./billing-administration.md)
- [Fahrzeuge und Fahrtenbuch](./vehicles.md)
