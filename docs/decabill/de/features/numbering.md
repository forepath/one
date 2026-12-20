<!-- nav: Nummernkreise -->

# Nummernkreise

Wie Decabill Rechnungs-, Abonnement-, Kunden-, Lieferanten- sowie DATEV-Debitoren- und -Kreditorennummern über Mandanten hinweg vergibt.

## Übersicht

Vergebene Geschäftsnummern nutzen einen konfigurierbaren Pool-Modus, den **`TENANTS_SHARED_NUMBERS`** steuert:

| Modus                | Umgebungsvariable                                       | Verhalten                                                                                  |
| -------------------- | ------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Gemeinsam (Standard) | nicht gesetzt, `true` oder ein anderer Wert als `false` | Ein globaler Pool. Dieselbe Nummer kann in der Installation nicht zweimal vergeben werden. |
| mandantenbezogen     | `TENANTS_SHARED_NUMBERS=false`                          | Ein eigener Pool pro Mandant. Dieselbe Nummer kann in verschiedenen Mandanten vorkommen.   |

Gutschriften und Stornobelege leiten ihre Belegnummern aus der Rechnungsnummer ab (z. B. `INV-2026-00001-CN`) und übernehmen daher den Geltungsbereich des Rechnungspools.

**Nicht betroffen:** Reservierte Hostnamen bleiben unabhängig von diesem Schalter global eindeutig.

## Formate

| Art                 | Format                | Hinweise                                                                                                                  |
| ------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Rechnung            | `INV-{year}-{nnnnn}`  | Jährlicher Zähler; fünfstellig aufgefüllt                                                                                 |
| Abonnement          | `SUB-{nnnnnn}`        | Sechsstellig aufgefüllt; wird beim öffentlichen Widerruf verwendet                                                        |
| Kunde               | `CUS-{nnnnnn}`        | Sechsstellig aufgefüllt; einmalig beim Anlegen des Abrechnungsprofils vergeben                                            |
| Lieferant           | `SUP-{nnnnnn}`        | Sechsstellig aufgefüllt; einmalig beim Anlegen des Lieferantenprofils vergeben                                            |
| Lieferantenrechnung | `SINV-{year}-{nnnnn}` | Jährlicher Zähler; fünfstellig aufgefüllt; bei der Ausstellung vergeben                                                   |
| Angebot             | `OFF-{year}-{nnnnn}`  | Jährlicher Zähler; fünfstellig aufgefüllt; bei der Archivierung vergeben (siehe [Angebote](./offers.md))                  |
| Artikel             | `ART-{nnnnnn}`        | Sechsstellig aufgefüllt; beim Anlegen des Artikels vergeben (siehe [Lager](./inventory.md))                               |
| Einlagerung         | `PUT-{year}-{nnnnn}`  | Jährlicher Zähler; innerhalb der Bewegungstransaktion vergeben                                                            |
| Umlagerung          | `TRF-{year}-{nnnnn}`  | Jährlicher Zähler; innerhalb der Bewegungstransaktion vergeben                                                            |
| Entnahme            | `WDR-{year}-{nnnnn}`  | Jährlicher Zähler; innerhalb der Bewegungstransaktion vergeben                                                            |
| Mahnung             | `DUN-{year}-{nnnnn}`  | Jährlicher Zähler; bei Ausstellung der Mahnung vergeben (siehe [Mahnwesen](./dunning.md))                                 |
| Inkasso             | `COL-{year}-{nnnnn}`  | Jährlicher Zähler; bei der Übergabe an das Inkasso vergeben (siehe [Mahnwesen](./dunning.md))                             |
| Dokument            | `DOC-{year}-{nnnnn}`  | Jährlicher Zähler; beim Anlegen des Entwurfs vergeben (siehe [Dokumente und E-Signaturen](./documents-and-signatures.md)) |
| Dokumentvorlage     | `TPL-{nnnnnn}`        | Sechsstellig aufgefüllt; beim Anlegen der Vorlage vergeben; Versionen werden je Vorlage gezählt (`TPL-000012 v3`)         |
| Baustein            | `BLK-{nnnnnn}`        | Sechsstellig aufgefüllt; beim Anlegen des Bausteins vergeben; Versionen je Baustein                                       |
| DATEV-Debitor       | Ganzzahl              | Innerhalb des DATEV-Bereichs des Mandanten vergeben (`debtorAccountStart`–`debtorAccountEnd`)                             |
| DATEV-Kreditor      | Ganzzahl              | Innerhalb von (`creditorAccountStart`–`creditorAccountEnd`, Standard 70000–99999) vergeben                                |

## Speicherung

- Rechnungszähler: `billing_invoice_number_sequences` mit dem Schlüssel `(scope, year)` (die Spalte `tenant_id` enthält den Bereichsschlüssel)
- Abonnementzähler: `billing_subscription_number_sequences` mit dem Schlüssel `scope_key`; Abonnements speichern `number_scope` mit einem eindeutigen `(number_scope, number)`
- Kundenzähler: `billing_customer_number_sequences` mit dem Schlüssel `scope_key`; Profile speichern `number_scope` mit einem eindeutigen `(number_scope, customer_number)`
- Lieferantenzähler: `billing_supplier_number_sequences` mit dem Schlüssel `scope_key`; Profile speichern `number_scope` mit einem eindeutigen `(number_scope, supplier_number)`
- Personalnummernzähler: `billing_employee_number_sequences` mit dem Schlüssel `scope_key` (`EMP-######`, unabhängig von Kundennummern); Profile speichern `number_scope` mit einem eindeutigen `(number_scope, employee_number)`
- Zähler für Lieferantenrechnungen: `billing_supplier_invoice_number_sequences` mit dem Schlüssel `(scope, year)`; Rechnungen speichern `number_scope` mit der ausgestellten `invoice_number`
- Lagerzähler: `billing_inventory_number_sequences` mit dem Schlüssel `(scope_key, kind, year)` (`ART` verwendet das Jahr 0); Artikel und Bewegungen speichern `number_scope` mit eindeutigen Nummern
- Zähler für Mahnungen und Inkasso: `billing_dunning_number_sequences` mit dem Schlüssel `(scope_key, kind, year)` (`DUN`, `COL`); Mahnungen und Inkassofälle speichern `number_scope` mit einem eindeutigen `(number_scope, number)`
- Zähler für Dokumente: `billing_document_number_sequences` mit dem Schlüssel `(scope_key, kind, year)` (`DOC`; `TPL` und `BLK` verwenden Jahr 0); Dokumente, Vorlagen und Bausteine speichern `number_scope`
- Debitoren: `billing_datev_debtor_accounts.allocation_scope` mit eindeutigem `(allocation_scope, debtor_number)`
- Kreditoren: `billing_datev_creditor_accounts.allocation_scope` mit eindeutigem `(allocation_scope, creditor_number)`

Der gemeinsame Modus verwendet den Platzhalterbereich `__shared__`. Der mandantenbezogene Modus verwendet die aktuelle `X-Tenant`-ID als Bereich.

## DATEV-Bereiche und vereinheitlichter Export

DATEV-Debitorenbereiche pro Mandant gelten weiterhin für Anfang und Ende der Vergabe. Sind die Nummern **gemeinsam**, sind überlappende Bereiche zwischen Mandanten zu erwarten und führen nicht zu Eindeutigkeitskonflikten. Sind die Nummern **mandantenbezogen**, können überlappende Bereiche in **vereinheitlichten** DATEV-Exporten kollidieren; der Billing Manager protokolliert in diesem Modus beim Start eine Warnung.

Ist der konfigurierte Bereich ausgeschöpft, schlägt die Vergabe fehl und löst den Webhook `datev.debtor_range_exhausted` bzw. `datev.creditor_range_exhausted` aus (siehe [Webhooks](./webhooks.md)).

## Hinweise für Betreiber

- Behandeln Sie `TENANTS_SHARED_NUMBERS` als Konfiguration zum **Bereitstellungszeitpunkt**. Ein Umschalten, wenn bereits Produktivdaten existieren, kann Eindeutigkeitsannahmen verletzen.
- Der gemeinsame Modus setzt voraus, dass mandantenübergreifend keine doppelten Rechnungs- oder Debitorennummern existieren (die Migration für gemeinsame Nummern bricht bei doppelten Debitoren mit einer deutlichen Fehlermeldung ab).
- Nummern vergibt immer der Server; keine API (und kein PAT-Scope) setzt einen Zähler oder setzt ihn zurück. Die DATEV-Debitoren- und -Kreditorenbereiche sind Einstellungen (`BILLING_DATEV_*_ACCOUNT_START` / `_END`, Admin-Rolle, PAT-Scope `settings:admin`).
- Reservierte Hostnamen und andere globale Kennungen haben damit nichts zu tun; zur Mandantenisolation von Katalog- und Benutzerdaten siehe die Dokumentation zur Mandantenfähigkeit.

## Weiterführende Themen

- [Mandantenfähigkeit](./multi-tenancy.md)
- [Umgebungskonfiguration](../deployment/environment-configuration.md)
- [Kundenprofile](./customer-profiles.md)
- [Lieferantenprofile](./supplier-profiles.md)
- [Mitarbeiterprofile](./employee-profiles.md)
- [Lieferantenrechnungen](./supplier-invoices.md)
- [Webhooks](./webhooks.md)
