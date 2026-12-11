<!-- nav: Admin-Übersicht -->

# Admin-Übersicht

Ein Dashboard mit den wichtigsten Kennzahlen eines Mandanten für Abrechnungsadministratoren, optional mit Zahlen über mehrere Mandanten hinweg und zusammengefassten Werten.

## Übersicht

Administratoren und Manager öffnen den Admin-Modus (**Modus → Admin**); seine Startseite ist das **Dashboard** (`/administration/overview`) in der Billing Console. Die Seite ist wie die Audit-Übersicht von Agenstra aufgebaut:

- **Übersichtsleiste**: Kunden, aktive Abonnements, Umsatz im Zeitraum, Ausgaben im Zeitraum, offene Forderungen, offene Verbindlichkeiten, Lieferungen. Die Karte für Forderungen wechselt in einen Warnzustand, sobald Rechnungen überfällig sind. Die Karte für Lieferungen zeigt zwei Zahlen: Warenbestellungen, die **zu versenden** sind (wartend auf Bestätigung, in Nachbestellung oder bestätigt), und Sendungen, die **unterwegs** sind (versandt, aber noch nicht zugestellt).
- **Filterleiste**: Zeitraum (`Von`, `Bis`, standardmäßig die letzten 30 Tage) und Gruppierung (`Tag` oder `Monat`). Die angewendeten Filter werden in der URL (`?f=`) gespeichert, sodass Sie eine Ansicht teilen oder neu laden können.
- **Bereiche**:
  - **Umsatz und Ausgaben**: ausgestellte Kundenrechnungen (brutto) und ausgestellte Lieferantenrechnungen (brutto) je Tag oder Monat des Zeitraums.
  - **System**: die Instanz selbst, für jeden Mandanten gleich: Zustand (die Abhängigkeitsprüfungen aller Instanzen zusammengefasst: beeinträchtigt, sobald eine Instanz beeinträchtigt ist, fehlerfrei, wenn alle zutreffenden Prüfungen fehlerfrei sind), Update-Status, installierte und neueste Version, Instanzen, veraltete Instanzen und die letzte Update-Prüfung, mit einem Link zu **Updates**.
  - **Ergebnis im Zeitraum** (ein Mandant): Umsatz abzüglich Ausgaben (brutto), grün bei positivem, rot bei negativem Wert.
  - **Kunden und Abonnements**, **Forderungen**, **Verbindlichkeiten**, **Angebote**, **Projekte**, **Lager**, **Warenbestellungen**, **Sendungen**: die aktuellen Kennzahlen des jeweiligen Bereichs, jeweils mit einem Link zur zugehörigen Administrationsseite.

Alle Kennzahlen zeigen den aktuellen Stand, außer den mit „im Zeitraum“ gekennzeichneten (Umsatz, Ausgaben, bezahlte Rechnungen, angenommene Angebote, aufgegebene Warenbestellungen, zugestellte Sendungen, Projektstunden, Umsatz und Personalkosten).

Projektkennzahlen (`metrics`):

| Feld                          | Beschreibung                                                                                               |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `projectBoundMinutesInPeriod` | Im Zeitraum auf Projekte gebuchte Arbeits- und Fahrzeit                                                    |
| `projectRevenueInPeriod`      | Im Zeitraum für Projekte netto in Rechnung gestellter Betrag, abzüglich Gutschriften                       |
| `unbilledProjectEffortTotal`  | Nicht abgerechnete Projektarbeit und Reisen zu den heutigen Abrechnungssätzen (zum heutigen Wechselkurs)   |
| `projectLabourCostInPeriod`   | Interne Kosten der Projektstunden (Kostensätze der Mitarbeitenden; berechnet, nie gebucht); nur für Admins |
| `projectMarginInPeriod`       | `projectRevenueInPeriod` abzüglich `projectLabourCostInPeriod`; nur für Admins                             |

Personalkosten und Marge sowie `labourCost` je Datenpunkt der Reihe sind für Manager und für PATs ohne `employee_profile:admin` `null`. Siehe [Projekte: Statistiken](./projects.md#statistik).

| Bereich                | Kennzahlen                                                                                                                                                             |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| System                 | Zustand, Update-Status, installierte und neueste Version, Instanzen, veraltete Instanzen, letzte Update-Prüfung                                                        |
| Kunden und Abonnements | Kundenprofile, Abonnements, aktive Abonnements, Abonnements, die auf Kapazität warten (Nachbestellung)                                                                 |
| Forderungen            | Offene und überfällige Rechnungen (Anzahl, offener Betrag), überfällige Rechnungen, noch nicht abgerechnet, Umsatz im Zeitraum                                         |
| Verbindlichkeiten      | Lieferanten, offene Lieferantenrechnungen (Anzahl, offener Betrag), Ausgaben im Zeitraum                                                                               |
| Angebote               | Wartend auf Antwort (Anzahl, brutto), Entwürfe, im Zeitraum angenommen                                                                                                 |
| Projekte               | Aktive Projekte, offene Tickets (zu erledigen, in Bearbeitung, Prototyp), gebundene Stunden, Projektumsatz und Personalkosten im Zeitraum, nicht abgerechneter Aufwand |
| Lager                  | Artikel, niedriger Bestand, offene Entnahmeanfragen, offene und überfällige Ausleihen                                                                                  |
| Warenbestellungen      | Im Zeitraum aufgegeben, wartend auf Bestätigung, in Nachbestellung, zu versenden                                                                                       |
| Sendungen              | In Verpackung (offen), unterwegs (versandt), im Zeitraum zugestellt                                                                                                    |

## Mandanten und zusammengefasste Werte

Ohne mandantenübergreifenden Zugriff zeigt die Seite den Mandanten des Requests (`X-Tenant`). Admins von Mandanten, die in `TENANTS_ALLOW_GLOBAL_VIEWS` aufgeführt sind, erhalten im Seitenkopf einen Mandanten-Chip – denselben Umschalter wie auf den Seiten für Buchhaltung, DATEV und den Datei-Explorer –, und die Seite startet mit **Alle Mandanten**:

- Ein beliebiger konfigurierter Mandant: die Kennzahlen dieses Mandanten.
- **Alle Mandanten**: die zusammengefassten Werte (Summen über alle konfigurierten Mandanten) in der Übersichtsleiste und den Bereichen, dazu ein Diagramm **Umsatz nach Mandant** (nach den Bereichen, anstelle von **Ergebnis im Zeitraum**) und eine Tabelle **Mandanten**, die die Mandanten nebeneinander vergleicht. Wenn Sie eine Zeile auswählen, wechseln Sie zu diesem Mandanten.

Die Links zu den Administrationsseiten erscheinen nur für den eigenen Mandanten, da diese Seiten den eigenen Mandanten anzeigen.

Die Kennzahlen jedes Mandanten stammen aus den regulären, auf den Mandanten beschränkten Abfragen, die einmal pro Mandant in dessen Kontext laufen. Die Übersicht liest daher nie Daten außerhalb der einbezogenen Mandanten. Die Mandanten werden nacheinander ausgewertet, damit der Datenbank-Pool für den regulären Betrieb frei bleibt.

## Zugriff

- Route Guard: `billingAdminGuard` (Admins und Manager); erster Eintrag der Admin-Seitenleiste und die Seite, auf der Admins und Manager nach der Anmeldung landen.
- API: `GET /api/admin/billing/overview?viewTenantId=&from=&to=&groupBy=` (Admin-Rolle, PAT-Scope `billing:admin`).
  - `viewTenantId` fehlt oder entspricht dem Mandanten des Requests: der Mandant des Requests.
  - Ein anderer konfigurierter Mandant oder `all`: nur für Mandanten in `TENANTS_ALLOW_GLOBAL_VIEWS` (sonst `403`); unbekannte Mandanten liefern `400`.
  - `from` / `to` haben das Format `YYYY-MM-DD` (standardmäßig die letzten 30 Tage); `groupBy` ist `day` (höchstens 366 Tage) oder `month` (höchstens 3660 Tage). Andere Werte liefern `400`.

Die Antwort enthält einen Eintrag pro einbezogenem Mandanten (`tenants[]` mit `metrics` und `series`) und deren Summe (`combined`). Siehe die [OpenAPI-Spezifikation](../../../../libs/domains/decabill/backend/feature-billing-manager/spec/openapi.yaml) (`AdminOverviewResponse`).

## Weiterführende Themen

- [Abrechnungsverwaltung](./billing-administration.md) für die Statistiken, Rechnungen und „Jetzt abrechnen“ hinter den Forderungskennzahlen
- [Mandantenfähigkeit](./multi-tenancy.md) für `X-Tenant` und `TENANTS_ALLOW_GLOBAL_VIEWS`
- [Lieferantenrechnungen](./supplier-invoices.md), [Angebote](./offers.md), [Projekte](./projects.md), [Lager](./inventory.md)
