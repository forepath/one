<!-- nav: Lieferantenprofile -->

# Lieferantenprofile

Abrechnungsdaten für Lieferantenrechnungen in der Kreditorenbuchhaltung und für den DATEV-Kreditorenexport. Ein Profil pro Lieferant und Mandant.

## Übersicht

Lieferantenprofile speichern rechtliche und Kontaktinformationen für eingehende Lieferantenrechnungen (Ausgaben). Sie sind strukturell wie [Kundenprofile](./customer-profiles.md) aufgebaut, aber **nur für Admins** zugänglich – eine Selbstbedienung für Kunden gibt es nicht.

Beim **ersten Anlegen** vergibt der Billing Manager eine schreibgeschützte **Lieferantennummer** (`SUP-######`) aus demselben `TENANTS_SHARED_NUMBERS`-Pool wie für Kunden und Abonnements. Bei Aktualisierungen wird nie neu vergeben. Siehe [Nummernkreise](./numbering.md).

Profile werden über Admin-CRUD-Endpunkte unter `/admin/billing/supplier-profiles` verwaltet.

## Verwaltung durch Admins

| Methode | Pfad                                                          | Zweck                                                     |
| ------- | ------------------------------------------------------------- | --------------------------------------------------------- |
| GET     | `/admin/billing/supplier-profiles`                            | Seitenweise Liste                                         |
| GET     | `/admin/billing/supplier-profiles/{id}`                       | Vollständige Profildetails                                |
| POST    | `/admin/billing/supplier-profiles`                            | Lieferant anlegen                                         |
| POST    | `/admin/billing/supplier-profiles/{id}`                       | Profilfelder aktualisieren                                |
| DELETE  | `/admin/billing/supplier-profiles/{id}`                       | Löschen (gesperrt, wenn der Lieferant Rechnungen hat)     |
| POST    | `/admin/billing/supplier-profiles/{id}/vat-id/revalidate`     | Erneute VIES-Prüfung der USt-IdNr. in die Queue stellen   |
| POST    | `/admin/billing/supplier-profiles/{id}/vat-id/mark-validated` | Status „USt-IdNr. geprüft“ durch Admin überschreiben      |
| GET     | `/admin/billing/supplier-profiles/{id}/overview`              | Kontext der Detailseite (Vertrauens-Snapshot, Kennzahlen) |
| GET     | `/admin/billing/supplier-profiles/{id}/trust-score`           | Vertrauensscore und Faktorenaufschlüsselung               |
| POST    | `/admin/billing/supplier-profiles/{id}/trust-score/recompute` | Neuberechnung des Vertrauensscores erzwingen              |

**PAT-Scope:** `supplier_profile:admin` (auf Klassenebene am Controller).

Die **Detailansicht** des Profils für Admins liefert zusätzlich:

- `numberScope` – der Pool-Schlüssel, der bei der Vergabe der Lieferantennummer verwendet wurde
- `datevCreditorNumber` – optionale DATEV-Kreditorennummer, sofern bereits vorhanden (verzögerte Vergabe beim DATEV-Export; in dieser Oberfläche nicht bearbeitbar)

Keines der beiden Felder ist schreibbar.

Listen- und Detailantworten enthalten außerdem den Vertrauens-Snapshot `trustScore`, `trustLevel` und `trustScoreUpdatedAt`; die Liste zeigt ihn in der Spalte _Vertrauen_. Siehe [Profil-Vertrauensscore](./customer-trust-score.md).

## Detailseite

Ein Klick auf eine Zeile unter **Administration → Lieferantenprofile** öffnet die Detailseite des Lieferanten unter `/administration/supplier-profiles/{profileId}/{tab}` (der Tab ist Teil der URL). **Bearbeiten** bleibt im Zeilenmenü der Liste und ist zusätzlich eine Aktion im Kopfbereich der Seite.

- **Kopfbereich.** Link zurück zur Liste, Badge mit der Lieferantennummer und Vertrauens-Badge. Schnellaktionen: **ID kopieren**, **Benutzerdefinierte Daten**, **Bearbeiten** und **Löschen**, mit den Dialogen und Bestätigungen der Liste; das Löschen bleibt gesperrt, solange der Lieferant Rechnungen hat.
- **Tab Übersicht.** Kennzahlen-Karten (offene Rechnungen, offene Verbindlichkeiten, Ausgaben der letzten 12 Monate, Verträge, Artikel), die Profildetails (darunter unsere Kundennummer und die DATEV-Kreditorennummer), der Vertrauensscore-Bereich (Score, Ampel, Aufschlüsselung nach Faktoren mit übersetzten Bezeichnungen, **Neu berechnen**) und ein Diagramm der Ausgaben beim Lieferanten in den letzten 12 Monaten. Lieferanten haben kein Konto, daher gibt es keinen Konto-Bereich.
- **Tabs.** Rechnungen bindet die Liste der Lieferantenrechnungen aus Verwaltung → Abrechnung ein (ohne Seitenkopf und Statistik) mit all ihren Aktionen (anlegen, bearbeiten, ausstellen, löschen, stornieren, als bezahlt oder unbezahlt markieren, Downloads); der Lieferant ist im Anlage-Dialog vorbelegt. Artikel listet die Lagerartikel dieses Lieferanten (`GET /admin/billing/inventory/articles?supplierId=`) mit neuem Artikel (Lieferant vorbelegt), Bearbeiten und Löschen. Verträge listet die Verträge des Lieferanten (nur lesend: Verträge entstehen mit Lieferantenrechnungen). Dokumente listet und erstellt verknüpfte Dokumente.

`GET /admin/billing/supplier-profiles/{id}/overview` (`supplier_profile:admin`, Admins und Manager) liefert `profileId`, `trust` (`score`, `level`, `updatedAt`; ein veralteter Snapshot wird vorher aktualisiert) und `counts`.

## Gleichzeitige Änderungen

Liste und Detailseite zeigen Änderungen anderer Personen von selbst. Offene Dialoge behalten das Eingegebene. Hat jemand anderes den Lieferanten inzwischen gespeichert, zeigt die Konsole beide Stände, bevor etwas gespeichert wird. API-Clients senden `version` (bei benutzerdefinierten Daten `customDataVersion`) im Header `X-Entry-Version` und erhalten **409** mit dem gespeicherten Profil. Ohne den Header gilt die letzte Änderung.

## Benutzerdefinierte Daten (nur Admins)

Betreiber können beliebige Schlüssel-Wert-Paare als Strings für Integrationen hinterlegen (ERP-IDs, Lieferantencodes und Ähnliches).

| Methode | Pfad                                               | Zweck                                                    |
| ------- | -------------------------------------------------- | -------------------------------------------------------- |
| POST    | `/admin/billing/supplier-profiles/{id}/data`       | Schlüssel hinzufügen (409, wenn er bereits existiert)    |
| POST    | `/admin/billing/supplier-profiles/{id}/data/{key}` | Vorhandenen Schlüssel aktualisieren (404, wenn er fehlt) |
| DELETE  | `/admin/billing/supplier-profiles/{id}/data/{key}` | Vorhandenen Schlüssel löschen (404, wenn er fehlt)       |

Speicherung: Spalte `custom_data` in `billing_supplier_profiles`, im Ruhezustand mit AES-256-GCM verschlüsselt (`ENCRYPTION_KEY`).

Webhook-Events (ohne Werte): `supplier_profile.custom_data_added`, `supplier_profile.custom_data_updated`, `supplier_profile.custom_data_deleted`. Siehe [Webhooks](./webhooks.md).

## Lieferantenverträge

Optionale Vertragsnummern verknüpfen Lieferantenrechnungen mit wiederkehrenden oder projektbezogenen Vereinbarungen.

| Methode | Pfad                                                                    | Zweck                                     |
| ------- | ----------------------------------------------------------------------- | ----------------------------------------- |
| GET     | `/admin/billing/supplier-profiles/{supplierId}/contracts`               | Verträge suchen (Query `search`)          |
| POST    | `/admin/billing/supplier-profiles/{supplierId}/contracts/get-or-create` | Per `contractNumber` abrufen oder anlegen |

Die Vertrags-Endpunkte liegen im Admin-Controller für Lieferantenrechnungen, erfordern aber `supplier_profile:admin`.

## DATEV-Kreditorenkonten

Kreditorennummern werden erst beim monatlichen DATEV-Export vergeben (nach demselben Muster wie die Debitorenkonten der Kunden). Der Nummernbereich wird über `BILLING_DATEV_CREDITOR_ACCOUNT_START` / `BILLING_DATEV_CREDITOR_ACCOUNT_END` konfiguriert. Siehe [Umgebungskonfiguration](../deployment/environment-configuration.md) und [Nummernkreise](./numbering.md).

Ist der Kreditorenbereich erschöpft, sendet der Export den Webhook `datev.creditor_range_exhausted`. Wird ein neuer Kreditor vergeben, wird `supplier_creditor.allocated` ausgelöst.

## Unsere Kundennummer

`ourCustomerNumber` speichert unsere Kunden- bzw. Kontonummer beim Lieferanten (steht auf dessen Dokumenten); sie hilft beim Zuordnen seiner Rechnungen und unserer Zahlungen.

## Webhook-Events

- `supplier_profile.created`, `supplier_profile.updated`, `supplier_profile.deleted`
- `supplier_profile.custom_data_*` (nur Schlüssel; keine Werte)
- `supplier_trust.level_changed`: Die Vertrauensstufe hat sich geändert (`profileId`, `supplierNumber`, `previousLevel`, `level`, `score`)

Payloads enthalten `profileId` und, sofern zutreffend, `supplierNumber`; über die Kennungen hinaus keine personenbezogenen Daten zu Adresse oder USt.

## Siehe auch

- [Lieferantenrechnungen](./supplier-invoices.md)
- [Abrechnungsverwaltung](./billing-administration.md)
- [Umsatzsteuer und steuerliche Behandlung](./vat-and-tax-treatment.md)
- [Nummernkreise](./numbering.md)
- [Profil-Vertrauensscore](./customer-trust-score.md)
