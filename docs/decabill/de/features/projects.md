<!-- nav: Projekte -->

# Projekte

Kundenbezogene Arbeitserfassung mit von Admins verwalteten Boards, Zeiteinträgen und Abrechnung abrechenbarer Stunden.

## Übersicht

Mit Projekten verfolgen Betreiber die Lieferarbeit für einen Abrechnungskunden: Meilensteine, hierarchische Tickets, Zeiteinträge und KPI-Zusammenfassungen. Jedes Projekt ist genau einem Benutzer (`userId`) im aktuellen Mandanten zugewiesen. Kunden sehen ihre zugewiesenen Projekte schreibgeschützt und können Tickets kommentieren. Admins legen Projekte an und verwalten sie, bearbeiten das Live-Board, erfassen Zeiten und rechnen nicht abgerechnete Stunden über eine Rechnung ab.

Live-Aktualisierungen des Boards nutzen den Socket.IO-Namespace **`projects`**. Siehe [Projekt-Board](./project-board.md).

## Zuweisungsmodell

| Konzept            | Verhalten                                                                                 |
| ------------------ | ----------------------------------------------------------------------------------------- |
| Inhaber            | Eine `userId` pro Projekt (der Abrechnungskunde)                                          |
| Admin-Zugriff      | Admins lesen und bearbeiten alle Projekte im Mandanten                                    |
| Kundenzugriff      | Benutzer sehen nur Projekte, bei denen `project.userId` ihrer ID entspricht               |
| Neuzuweisung       | Admins können `userId` ändern, solange keine abgerechneten Zeiteinträge existieren        |
| Stundensatz        | Nach der ersten erfolgreichen Aufwandsabrechnung festgeschrieben                          |
| Fahrtpreise        | Festgeschrieben, sobald Fahrten des Projekts abgerechnet wurden                           |
| Preismodell        | `hourly`, `capped` oder `fixed`; nach der ersten Abrechnung festgeschrieben               |
| Währung            | Nach der ersten Abrechnung festgeschrieben (abgerechnete Zeit oder ausgestellte Rechnung) |
| Sätze pro Währung  | Explizite Sätze in anderen Währungen; werden zusammen mit ihrem Basissatz festgeschrieben |
| Abrechnungswährung | Abrechnungswährung des Kunden, durch die erste Abrechnung eingefroren                     |

Projekte übernehmen den Mandantenbezug über die `tenant_id` des zugewiesenen Benutzers. Projektdatensätze haben keine eigene Spalte `tenant_id`.

## Kundenzugriff (schreibgeschützt)

| Methode | Pfad                            | Zweck                                                                             |
| ------- | ------------------------------- | --------------------------------------------------------------------------------- |
| GET     | `/projects`                     | Paginierte Liste der Projekte, die dem authentifizierten Benutzer zugewiesen sind |
| GET     | `/projects/{projectId}`         | Projektdetails                                                                    |
| GET     | `/projects/{projectId}/summary` | KPI-Zusammenfassung                                                               |
| GET     | `/projects/{projectId}/trips`   | Dienstfahrten (Fahrten) des Projekts, schreibgeschützt (`vehicle_trips:read`)     |

Fahrten zeigen Datum, Uhrzeiten, Strecke, Start, Ziel, Zweck und Kennzeichen, aber nie den Fahrer oder eine aufgezeichnete Route. Siehe [Fahrzeuge und Fahrtenbuch](./vehicles.md#projektfahrten).

Kunden können Tickets, Meilensteine und Ticket-Kommentare auflisten und ansehen. Anlegen, Aktualisieren und Löschen von Tickets sowie das Verschieben zwischen Lanes sind **nur Admins** vorbehalten. Kunden können Tickets kommentieren.

**Frontend-Routen:** `/projects`, Projektliste

- `/projects/:projectId`, Projektdetails mit schreibgeschütztem Board

## Admin-CRUD

Alle Admin-Routen erfordern die Admin-Rolle (`@UsersRoles(ADMIN)`).

| Methode | Pfad                                                         | Zweck                                                                                     |
| ------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------- |
| GET     | `/admin/billing/projects`                                    | Paginierte Liste (optionale Filter `search`, `userId`)                                    |
| GET     | `/admin/billing/projects/{projectId}`                        | Details mit Zusammenfassung und E-Mail-Adresse des zugewiesenen Kunden                    |
| GET     | `/admin/billing/projects/{projectId}/summary`                | KPI-Zusammenfassung                                                                       |
| POST    | `/admin/billing/projects`                                    | Projekt anlegen (erfordert `userId`, `name`, `hourlyRateNet`)                             |
| POST    | `/admin/billing/projects/{projectId}`                        | Projekt aktualisieren                                                                     |
| DELETE  | `/admin/billing/projects/{projectId}`                        | Löschen (gesperrt, solange nicht abgerechnete Zeiteinträge oder Fahrten existieren)       |
| GET     | `/admin/billing/projects/{projectId}/unbilled-effort-bounds` | Zeitraum der nicht abgerechneten Zeiteinträge und abrechenbaren Fahrten                   |
| POST    | `/admin/billing/projects/{projectId}/bill-effort`            | Nicht abgerechnete Zeit und Fahrten im Zeitraum über eine ausgestellte Rechnung abrechnen |
| GET     | `/admin/billing/projects/{projectId}/unbilled-time-bounds`   | Alias von `unbilled-effort-bounds` (für API-Clients beibehalten)                          |
| POST    | `/admin/billing/projects/{projectId}/bill-time`              | Alias von `bill-effort` (für API-Clients beibehalten)                                     |
| GET     | `/admin/billing/projects/statistics`                         | Statistik über alle Projekte (siehe [Statistik](#statistik))                              |
| GET     | `/admin/billing/projects/{projectId}/statistics`             | Statistik eines Projekts                                                                  |

**Frontend-Route:** `/administration/projects`

### Regeln für Anlegen und Aktualisieren

- **Anlegen:** `userId` muss auf einen vorhandenen Benutzer im Mandanten der Anfrage verweisen
- **Löschen:** Wird abgelehnt, solange nicht abgerechnete Zeiteinträge oder Fahrten vorhanden sind
- **Kunden neu zuweisen:** Gesperrt, sobald abgerechnete Zeiteinträge existieren
- **Stundensatz ändern:** Gesperrt nach der ersten Aufwandsabrechnung
- **Fahrtpreise ändern:** Gesperrt, sobald Fahrten des Projekts abgerechnet wurden
- **Preismodell ändern:** Gesperrt nach der ersten Aufwandsabrechnung; Höchst- bzw. Festpreis lassen sich weiterhin ändern, aber nicht unter den bereits abgerechneten Betrag
- **Währung ändern:** Gesperrt, sobald das Projekt abgerechnete Zeit, einen abgerechneten Betrag oder eine ausgestellte Projektrechnung (kein Entwurf) hat (`Currency is locked after first bill`). Die Preisgrenze bleibt in der Projektwährung, der abgerechnete Betrag in der Abrechnungswährung. Wird die unveränderte Währung gesendet, wird dies akzeptiert.
- **Sätze pro Währung:** Die expliziten Stundensätze werden zusammen mit dem Stundensatz festgeschrieben (nach der ersten Abrechnung), die expliziten Fahrtpreise, sobald Fahrten abgerechnet wurden. Unveränderte Sätze werden akzeptiert. Beim Löschen des Projekts werden sie entfernt.

### Projektfelder

| Feld                                                  | Beschreibung                                                                                                                        |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `name`                                                | Anzeigename                                                                                                                         |
| `description`                                         | Optionaler Langtext                                                                                                                 |
| `status`                                              | `active` oder `archived`                                                                                                            |
| `hourlyRateNet`                                       | Netto-Stundensatz für die Zeitabrechnung                                                                                            |
| `pricingModel`                                        | `hourly` (Standard), `capped` oder `fixed`; siehe [Preismodelle](#preismodelle)                                                     |
| `priceLimitNet`                                       | Höchstpreis (`capped`) oder Festpreis (`fixed`), netto; `null` bei `hourly`                                                         |
| `targetHours`                                         | Optionales Zeitbudget des Projekts in Stunden; wird auf den Detailseiten mit dem Fortschritt gegenüber der erfassten Zeit angezeigt |
| `currency`                                            | Basiswährung von Stundensatz, Fahrtpreisen und Preisgrenze; beim Anlegen ohne Währung die Abrechnungswährung des Kunden             |
| `travelPricePerKmNet`                                 | Optionaler Nettopreis pro Kilometer abrechenbarer Dienstfahrten; `null` = keine Berechnung                                          |
| `travelPricePerHourNet`                               | Optionaler Nettopreis pro gefahrener Stunde; `null` = keine Berechnung                                                              |
| `hourlyRatePrices`                                    | Optionale explizite Stundensätze in anderen Währungen (`[{ currency, amount }]`)                                                    |
| `travelPricePerKmPrices` / `travelPricePerHourPrices` | Optionale explizite Fahrtpreise in anderen Währungen; bleiben nur erhalten, solange der Basis-Fahrtpreis gesetzt ist                |
| `billingCurrency`                                     | Nur in der Antwort: Währung, in der das Projekt abgerechnet wird, durch die erste Abrechnung eingefroren; vorher `null`             |

Ein Projekt kann beide Fahrtpreise, nur einen oder keinen festlegen. Fahrzeit ist keine Arbeitszeit: Sie erzeugt keine Zeiteinträge und wird nur über `travelPricePerHourNet` berechnet. Siehe [Fahrzeuge und Fahrtenbuch](./vehicles.md#projektfahrten).

### Sätze pro Währung

Die Projektwährung `currency` ist die **Basis** seiner Sätze. Für jede andere Währung (auch EUR, wenn die Basis nicht EUR ist) kann ein Admin einen **expliziten** Stundensatz und explizite Fahrtpreise festlegen. Sie werden wie Katalogpreise gespeichert (`billing_catalog_prices`, Zieltypen `project_hourly_rate`, `project_travel_km`, `project_travel_hour`), nur in Admin-Antworten zurückgegeben und sind keine Katalogartikel: Die Katalog-Preisvorschau lehnt diese Zieltypen ab. Ohne expliziten Satz wird der Basissatz zum EZB-Kreuzkurs umgerechnet (siehe [Abrechnungswährung](#abrechnungswährung)). Die Konsole bearbeitet sie im Projektformular unter dem jeweiligen Satz.

### Abrechnungswährung

Die Aufwandsabrechnung stellt Rechnungen in der **Abrechnungswährung des Kunden** aus ([Mehrwährungsfähigkeit](./multi-currency.md)). So wie ein Abonnement seinen Preis einfriert, **friert die erste Abrechnung** die Abrechnungswährung und ihren Wechselkurs am Projekt ein (`billingCurrency`, `billingFxRate` und das Kursdatum). Spätere Abrechnungen verwenden beide wieder, sodass spätere Kursbewegungen und Währungswechsel des Kunden die Grundlage nicht verändern.

| Satz              | Abrechnungswährung                                                                                                             |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| Stunden, Fahrten  | Expliziter Satz in der Abrechnungswährung, sonst Basissatz x eingefrorener (bei der ersten Abrechnung: heutiger) EZB-Kreuzkurs |
| Preisgrenze       | Zum selben Kurs umgerechnet                                                                                                    |
| `billedAmountNet` | Bleibt in der Abrechnungswährung                                                                                               |

Ohne expliziten Satz und ohne Wechselkurs antwortet die Aufwandsabrechnung mit `400`. Projekte, die vor dieser Änderung abgerechnet wurden, erhielten Abrechnungswährung = Projektwährung zum Kurs 1 (Migration `AddProjectRatesAndEmployeeCosts`).

### Preismodelle

| Modell   | Abgerechneter Betrag pro Aufwandsabrechnung (Zeit)                                         |
| -------- | ------------------------------------------------------------------------------------------ |
| `hourly` | Abgerechnete Stunden × `hourlyRateNet` (unbegrenzt, bisheriges Verhalten)                  |
| `capped` | Abgerechnete Stunden × `hourlyRateNet`, begrenzt auf `priceLimitNet` − bereits abgerechnet |
| `fixed`  | Optionale Teilzahlung `amountNet`, sonst der gesamte verbleibende Festpreis                |

Das Projekt speichert den kumulierten Nettobetrag, der für seine Zeit in Rechnung gestellt wurde (`billed_amount_net`, ohne benutzerdefinierte Zusatzpositionen). Er wird atomar unter der Sperre der Zeitabrechnung aktualisiert. Ist ein `capped`- oder `fixed`-Preis vollständig in Rechnung gestellt, markieren weitere Aufrufe der Zeitabrechnung ohne Zusatzpositionen die Einträge als abgedeckt (`billedAt` gesetzt, keine Rechnung) und liefern `invoiceId: null` mit `amountNet: 0`. Projekte, die aus einem angenommenen Angebot entstehen, übernehmen die Preisgestaltung ihrer `project_template`-Position (siehe [Angebote](./offers.md#preisgestaltung-von-projektvorlagen)).

## Zeiteinträge

Zeit wird unter `/projects/{projectId}/time-entries` erfasst. Zugewiesene Kunden und Admins mit `time_entries:read` können Einträge auflisten. Anlegen, Aktualisieren und Löschen sind Admins vorbehalten und erfordern `time_entries:admin`.

| Methode | Pfad                                           | Zweck                                     |
| ------- | ---------------------------------------------- | ----------------------------------------- |
| GET     | `/projects/{projectId}/time-entries`           | Paginierte Liste                          |
| POST    | `/projects/{projectId}/time-entries`           | Eintrag anlegen                           |
| POST    | `/projects/{projectId}/time-entries/{entryId}` | Nicht abgerechneten Eintrag aktualisieren |
| DELETE  | `/projects/{projectId}/time-entries/{entryId}` | Nicht abgerechneten Eintrag löschen       |

Einträge können optional auf ein Ticket verweisen (`ticketId`). Abgerechnete Einträge (`billedAt` gesetzt) sind unveränderlich und können nicht gelöscht werden.

**Mitarbeitende:** `employeeUserId` gibt an, wessen Stunden ein Eintrag enthält: ein Admin- oder Manager-Konto des Mandanten; fehlt der Wert oder ist er `null`, gilt das erfassende Konto (`recordedByUserId`). Das Zeiteintragsformular der Konsole bietet dafür die Auswahl **Mitarbeitende**. Das Feld wird nur Admins zurückgegeben (nie Kunden) und ist Teil der Webhooks `time_entry.*`. Es bestimmt den internen Kostensatz, mit dem der Eintrag bewertet wird (siehe [Statistik](#statistik)).

## Aufwand abrechnen

`POST /admin/billing/projects/{projectId}/bill-effort` wandelt **nicht abgerechnete** Zeiteinträge und abrechenbare Dienstfahrten, die vollständig in einem angeforderten Zeitraum liegen, in eine ausgestellte Rechnung an den zugewiesenen Kunden des Projekts um.

`unbilled-time-bounds` und `bill-time` (die früheren Namen) bleiben als Aliase für API-Clients erhalten. Sie rechnen ebenfalls Fahrten ab, sofern nicht `includeTravel: false` gesendet wird; Projekte ohne Fahrtpreise verhalten sich genau wie bisher.

### Zeitraum des nicht abgerechneten Aufwands

`GET /admin/billing/projects/{projectId}/unbilled-effort-bounds` liefert den Standardzeitraum für den Dialog der Billing Console:

| Feld              | Beschreibung                                                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------------------------- |
| `from`            | Beginn des ältesten nicht abgerechneten Eintrags bzw. der ältesten abrechenbaren Fahrt (oder `null`)           |
| `to`              | Ende des neuesten nicht abgerechneten Eintrags bzw. der neuesten abrechenbaren Fahrt (oder `null`)             |
| `entryCount`      | Anzahl der nicht abgerechneten Einträge des Projekts                                                           |
| `tripCount`       | Anzahl der nicht abgerechneten abrechenbaren Fahrten (nur wenn das Projekt einen Fahrtpreis hat)               |
| `billingCurrency` | Währung, in der die nächste Rechnung ausgestellt wird (eingefroren, sonst die Abrechnungswährung des Kunden)   |
| `billingRates`    | Stundensatz, Fahrtpreise und Preisgrenze der nächsten Abrechnung in `billingCurrency`; `null` ohne Wechselkurs |

### Request-Body

`POST .../bill-effort` erfordert einen JSON-Body:

| Feld             | Beschreibung                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------- |
| `from`           | Beginn des Zeitraums (ISO 8601, einschließlich)                                                       |
| `to`             | Ende des Zeitraums (ISO 8601, einschließlich)                                                         |
| `subscriptionId` | Optionale Verknüpfung mit einem Abonnement (muss zum Kunden des Projekts gehören)                     |
| `amountNet`      | Nur für `fixed`-Projekte: Teilzahlung (≤ verbleibender Festpreis)                                     |
| `lineItems`      | Optionale zusätzliche Rechnungspositionen (gleiche Struktur wie bei manuellen Rechnungen)             |
| `note`           | Optionaler Dokumenthinweis auf der Rechnung ([Dokumentnotizen](./document-notes.md))                  |
| `includeTime`    | Nicht abgerechnete Zeiteinträge des Zeitraums abrechnen (Standard `true`)                             |
| `includeTravel`  | Nicht abgerechnete abrechenbare Fahrten des Zeitraums zu den Fahrtpreisen abrechnen (Standard `true`) |

Berücksichtigt werden nur nicht abgerechnete Einträge mit `startedAt >= from` und `endedAt <= to`. `from` muss strikt vor `to` liegen. Die ausgestellte Rechnung enthält immer eine generierte Position für den abgerechneten Zeitraum: **Beschreibung** = Projektname plus abgerechneter Zeitraum (`from, to`), **Menge** = abgerechnete Stunden, **Einzelpreis (netto)** = Stundensatz in der Abrechnungswährung, gefolgt von optionalen `lineItems`. Erreicht ein `capped`-Projekt seinen Höchstpreis, oder bei `fixed`-Projekten, hat die Zeitposition die Menge 1 zum gedeckelten bzw. festen Betrag, und ihre Beschreibung weist auf den Höchst- bzw. Festpreis hin. Die Details je Eintrag stehen im angehängten Aufwandsbericht.

**Fahrten:** Dem Projekt zugeordnete Dienstfahrten (`billable`), die vollständig im Zeitraum liegen, werden zu eigenen Positionen: _Fahrtstrecke_ (km × `travelPricePerKmNet`) und _Fahrzeit_ (gefahrene Stunden × `travelPricePerHourNet`). Jede Position erscheint nur, wenn ihr Preis gesetzt und ihre Menge positiv ist. Fahrten werden **zusätzlich** zu Höchst- und Festpreisen berechnet (Auslagen nach Aufwand): Sie zehren nie vom Höchst- oder Festpreis, und `billedAmountNet` zählt weiterhin nur Zeit. Ein Lauf nur mit Fahrten (ohne Zeiteinträge) ist zulässig. Jede Fahrt speichert die angewendeten Preise, ihren Betrag und die Rechnung.

### Voraussetzungen

1. Der zugewiesene Kunde hat ein **vollständiges** Rechnungsprofil (gleiche Regeln wie bei der Bestellung von Abonnements und der manuellen Rechnungsstellung)
2. **Im angeforderten Zeitraum** gibt es mindestens einen nicht abgerechneten Zeiteintrag oder eine abrechenbare Fahrt (sonst `No billable effort in range`)
3. Der abrechenbare Netto-Gesamtbetrag (Zeitposition plus optionale Zusatzpositionen) beträgt mindestens **0,01** in der Abrechnungswährung
4. Es gibt einen Satz in der Abrechnungswährung (explizit oder der Basissatz mit einem Wechselkurs)
5. Ein positiver Bruttobetrag erreicht `BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT` (EUR; andere Abrechnungswährungen werden zum heutigen Kurs verglichen, ohne Umrechnung, wenn kein Kurs existiert)

### Ergebnis

Die Antwort enthält `invoiceId`, `invoiceNumber`, `billedMinutes` und `amountNet` (Netto-Zwischensumme der gesamten Rechnung, einschließlich Fahrten und optionaler Positionen) sowie `billedTripCount`, `travelKm`, `travelMinutes`, `travelAmountNet` und `currency` (die Abrechnungswährung der Rechnung). Zeiteinträge und Fahrten werden mit `invoiceId` und `billedAt` markiert. Über den WebSocket des Projekt-Boards wird ein Event `projectSummaryChanged` gesendet, außerdem der Webhook `project.effort_billed` (Rechnung, Zeit- und Fahrtbeträge).

Die Billing Console öffnet vor dem Absenden der Aufwandsabrechnung einen Dialog mit den Datums- und Zeitfeldern **Von** und **Bis**, vorbelegt aus dem Bounds-Endpoint, einem optionalen **Abonnement** und optionalen **zusätzlichen Rechnungspositionen** (gleiche Felder wie bei manuellen Rechnungspositionen).

Ist die Aufwandsabrechnung erfolgreich, wird für die abgerechneten Einträge und Fahrten ein **Aufwandsbericht als PDF** erzeugt (Zeiteinträge plus ein Abschnitt zu den Fahrten: Datum, Fahrzeug, Route, Zweck, Strecke und Fahrzeit). Er wird an der Rechnung gespeichert (`effortReportStorageKey`, archiviert als `customer/effort-reports/…/{invoiceId}-effort-report.pdf`; Downloads und E-Mail-Anhänge heißen `effort-report-{invoiceNumber}.pdf`), an die Rechnungs-E-Mail angehängt und steht über die Rechnungsaktionen für Admins und Kunden erneut zum Download bereit (`canDownloadEffortReport`).

## Aufwandsbericht (Admin)

Admins können in den Tabs **Arbeit** und **Fahrten** einen **aktuellen** Aufwandsbericht als PDF erzeugen (Arbeit und Fahrten eines Zeitraums). Wie die anderen Ausdrucke wird er vom Spooler erstellt (`POST …/effort-report/spool`):

`POST /admin/billing/projects/{projectId}/effort-report`

| Feld           | Beschreibung                                                            |
| -------------- | ----------------------------------------------------------------------- |
| `from`         | Beginn des Zeitraums (ISO 8601, einschließlich)                         |
| `to`           | Ende des Zeitraums (ISO 8601, einschließlich)                           |
| `unbilledOnly` | Bei `true` nur nicht abgerechnete Einträge und Fahrten (Standard false) |

Der Dialog verwendet dieselben Standardwerte für **Von** / **Bis** wie die Aufwandsabrechnung (`GET .../unbilled-effort-bounds`). Das PDF listet die Arbeit (Zeiteinträge: Zeitraum, Beschreibung, Ticket, Abrechnungsstatus, Dauer; Arbeit gesamt) und die Fahrten (Dienstfahrten: Zeitraum, Fahrzeug, Route, Zweck, Abrechnungsstatus, Strecke, Fahrzeit; Summen), die vollständig im gewählten Zeitraum liegen. Sein Titel lautet **Aufwandsbericht**, oder **Arbeitsbericht**, wenn der Zeitraum keine Fahrten enthält. `unbilledOnly` beschränkt beides auf nicht abgerechnete Positionen (Fahrten: nicht abgerechnete abrechenbare Fahrten).

Die Aufwandsabrechnung setzt **keine** Ticket- oder Meilenstein-Sperre voraus und sperrt Tickets **nicht** automatisch. Die Sperre des Board-Umfangs (Ticket/Meilenstein) und die Abrechnungssperre (abgerechnete Zeiteinträge) sind getrennte Belange. Siehe [Projekt-Board (Sperren)](./project-board.md#sperren).

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager
    participant Profile as CustomerProfilesService
    participant Invoice as InvoiceIssuanceService
    participant WS as Projekt-Board-Gateway

    Admin->>API: GET /admin/billing/projects/{id}/unbilled-effort-bounds
    API-->>Admin: 200 { from, to, entryCount, tripCount }
    Admin->>API: POST /admin/billing/projects/{id}/bill-effort { from, to }
    API->>Profile: getByUserId(project.userId)
    alt Profil unvollständig
        API-->>Admin: 400 Assigned customer profile is incomplete
    else Keine nicht abgerechneten Einträge oder Fahrten im Zeitraum
        API-->>Admin: 400 No billable effort in range
    else OK
        API->>Invoice: createDraft + Aufwandsbericht speichern + issueDraft
        API->>API: markBilled(IDs der Zeiteinträge und Fahrten im Zeitraum)
        API->>WS: projectSummaryChanged
        API-->>Admin: 200 BillProjectTimeResponse
    end
```

```mermaid
sequenceDiagram
    participant Admin
    participant API as Billing Manager

    Admin->>API: GET /admin/billing/projects/{id}/unbilled-effort-bounds
    API-->>Admin: 200 { from, to, entryCount, tripCount }
    Admin->>API: POST /admin/billing/projects/{id}/effort-report { from, to, unbilledOnly? }
    API-->>Admin: 200 application/pdf
```

Siehe auch [Rechnungen](./invoices.md) und [Kundenprofile](./customer-profiles.md).

> **Umbenannt im Dezember 2026 (inkompatible Änderung, keine Aliase):** Zeitberichte heißen jetzt Aufwandsberichte. API-Clients müssen `…/effort-report`, `…/effort-report/spool` und `…/effort-report/pdf` verwenden (bisher `…/time-report…`), das Rechnungsfeld `canDownloadEffortReport` (bisher `canDownloadTimeReport`), die Variante `effort_report` für gespoolte Rechnungsdokumente (bisher `time_report`) und die Spool-Job-Art `print.project_effort_report` (bisher `print.project_time_report`). Die Migration `RenameTimeReportToEffortReport` benennt `billing_invoices.time_report_storage_key` in `effort_report_storage_key` um und überführt vorhandene Spool-Jobs in die neue Art und Variante.

## Projektliste

Listeneinträge (`GET /projects`, `GET /admin/billing/projects`) enthalten `unbilledMinutes`, `openBillableAmountNet` (Zeit und offene Fahrten) sowie `unbilledTravelKm` / `unbilledTravelMinutes` (nicht abgerechnete abrechenbare Fahrten; `null`, wenn das Projekt keine Fahrten berechnet). Beträge stehen in `amountCurrency`: der Abrechnungswährung (eingefroren, sonst der des Kunden) oder der Projektwährung, solange es keinen Wechselkurs in die Währung des Kunden gibt. Die Listen der Konsole zeigen sie in den Spalten **Nicht abgerechnete Arbeit**, **Nicht abgerechnete Fahrten** und **Offener Betrag** (die Projektseite zeigt dieselben Werte als Zusammenfassungskarten); der Höchstpreis eines gedeckelten Projekts erscheint als Badge neben seinem Satz.

Die Admin-Projektseite hat zwei Spalten: links eine **Statistikspalte** (Diagramme aus `GET /admin/billing/projects/statistics`) und rechts die Projektliste.

## KPI-Zusammenfassung

`GET /projects/{projectId}/summary` (oder das Admin-Pendant) liefert:

| Feld                         | Beschreibung                                                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `amountCurrency`             | Währung aller Beträge der Zusammenfassung: die Abrechnungswährung (eingefroren, sonst die des Kunden) oder die Projektwährung, solange es keinen Wechselkurs in die Währung des Kunden gibt |
| `billingCurrencyUnavailable` | Die Abrechnungswährung des Kunden, wenn es noch keinen Wechselkurs in diese Währung gibt; sonst `null`                                                                                      |
| `billingHourlyRateNet`       | Stundensatz in `amountCurrency` (was die nächste Abrechnung pro Stunde berechnet)                                                                                                           |
| `totalTrackedMinutes`        | Summe der Dauer aller Zeiteinträge                                                                                                                                                          |
| `unbilledMinutes`            | Noch nicht in Rechnung gestellte Minuten                                                                                                                                                    |
| `openBillableAmountNet`      | `unbilledMinutes / 60 × hourlyRateNet`, begrenzt auf den verbleibenden Höchstpreis (`capped`); der verbleibende Festpreis (`fixed`); jeweils zuzüglich offener Fahrten                      |
| `billedAmountNet`            | Nettobetrag aus abgerechneten Minuten (`hourly`); tatsächlich für Zeit in Rechnung gestellter Nettobetrag (`capped` / `fixed`)                                                              |
| `remainingPriceNet`          | Betrag, der unter dem Höchst- bzw. Festpreis noch abgerechnet werden kann; `null` bei `hourly`                                                                                              |
| `openTicketCount`            | Tickets, die nicht in `done` oder `closed` sind                                                                                                                                             |
| `doneTicketCount`            | Tickets in `done` oder `closed`                                                                                                                                                             |
| `milestoneCount`             | Anzahl der Meilensteine                                                                                                                                                                     |
| `openMilestoneCount`         | Meilensteine, die noch nicht zu 100 % abgeschlossen sind                                                                                                                                    |
| `totalTravelKm`              | Strecke der Dienstfahrten des Projekts (alle); `totalTravelMinutes` die Fahrzeit                                                                                                            |
| `unbilledTravelKm`           | Strecke der nicht abgerechneten abrechenbaren Fahrten; `unbilledTravelMinutes` ihre Fahrzeit, `unbilledTripCount` ihre Anzahl                                                               |
| `openTravelAmountNet`        | Nicht abgerechnete Fahrten zu den Fahrtpreisen (in `openBillableAmountNet` enthalten)                                                                                                       |
| `billedTravelAmountNet`      | Bereits in Rechnung gestellte Fahrten (nicht Teil von `billedAmountNet`)                                                                                                                    |

## Statistik

Admins und Manager (PAT-Scope `projects:admin`) erhalten Statistiken in der **funktionalen Währung** des Mandanten (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`): Rechnungen und Gutschriften zum Kurs ihres Belegdatums, offene Beträge zum heutigen Kurs. Beträge ohne Kurs werden ausgelassen und in `unconverted` aufgeführt.

| Methode | Pfad                                             | Query                                       |
| ------- | ------------------------------------------------ | ------------------------------------------- |
| GET     | `/admin/billing/projects/statistics`             | `from`, `to`, `groupBy`, `userId`, `status` |
| GET     | `/admin/billing/projects/{projectId}/statistics` | `from`, `to`, `groupBy`                     |

`from` / `to` haben das Format `YYYY-MM-DD` (Standard: die letzten 12 Monate), `groupBy` ist `day`, `week` (Montag) oder `month` (Standard).

| Antwort           | Inhalt                                                                                                                                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kpis`            | Arbeits- und Fahrminuten, abgerechnete / nicht abgerechnete Arbeit, Umsatz (abzüglich Gutschriften), nicht abgerechneter Wert zu heutigen Sätzen; pro Projekt zusätzlich Fahrtumsatz, offener Saldo, Listen- und effektiver Stundensatz |
| `budget`          | Ein Projekt über die gesamte Laufzeit: verbrauchte Zielstunden, ausgeschöpfte Preisgrenze, Verbrauchsrate (letzte 30 Tage) und voraussichtliches Zieldatum                                                                              |
| `series`          | Pro Intervall: Arbeit, Fahrzeit, abgerechnete / nicht abgerechnete Arbeit, Umsatz, interne Kosten und kumulierte Marge                                                                                                                  |
| Aufschlüsselungen | Ein Projekt: nach Mitarbeitenden, Meilenstein, Ticket (Top 10 plus Sonstige) und seinen Rechnungen. Alle Projekte: Top-10-Projekte, nach Preismodell, nach Mitarbeitenden                                                               |
| `costs`           | Interne Kosten (Arbeit und Fahrzeit), Marge, Marge in %, durchschnittliche Kosten pro Stunde, nicht bewertete Minuten                                                                                                                   |

**Interne Kosten** (`costs`, die Kosten- und Margenfelder, `byEmployee` aller Projekte) werden **nur Admins** zurückgegeben; PATs benötigen zusätzlich `employee_profile:admin`. Manager und andere Token erhalten `null`. Sie stammen aus den internen Stundenkostensätzen der Mitarbeitenden ([Mitarbeiterprofile](./employee-profiles.md#interner-stundenkostensatz)): Jeder Zeiteintrag und jede Dienstfahrt des Projekts (bewertet für den jeweiligen Fahrer) wird mit dem Satz der jeweiligen Person an diesem Tag bewertet, in der funktionalen Währung des Mandanten (expliziter Satz in dieser Währung, sonst zum Tageskurs umgerechnet). Der Wert wird am Datensatz eingefroren (`cost_rate_net`, `cost_currency`). Der Nachhol-Job der Kostenstellen (alle `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS`) und jeder Schreibvorgang bewerten offene Datensätze. Ändern sich Mitarbeitende oder Tag eines Eintrags bzw. der Fahrer einer Fahrt, wird der Wert zurückgesetzt; ein Wechsel der funktionalen Währung bewertet alles neu. Datensätze ohne Satz zählen als nicht bewertete Minuten. Interne Kosten werden nur kalkuliert: Sie werden nie im Kostenstellen-Ledger, im Journal oder in DATEV gebucht.

**Konsole:** Die Projektdetailseite hat nach **Fahrten** einen Tab **Statistik** (nur in der Admin-Ansicht), und die Admin-Projektseite zeigt die Statistikspalte neben der Liste.

## Datenspeicherung

| Tabelle                        | Zweck                                                                                                     |
| ------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `billing_projects`             | Projektkopf, Stundensatz, Preismodell, Fahrtpreise, eingefrorene Abrechnungswährung und Kurs              |
| `billing_catalog_prices`       | Explizite Projektsätze in anderen Währungen (Zieltypen `project_*`)                                       |
| `billing_project_milestones`   | Meilensteine mit optionaler Sperre                                                                        |
| `billing_project_tickets`      | Hierarchische Tickets mit Status und Priorität                                                            |
| `billing_project_time_entries` | Erfasste Minuten, optional Ticket und Mitarbeitende, Abrechnungsstatus, eingefrorener interner Kostensatz |

Ticket-Aktivitäten und Kommentare werden in separaten Tabellen gespeichert und über die Ticket-Endpoints bereitgestellt.

## Projektlebenszyklus

```mermaid
flowchart TD
    Create["Admin POST /admin/billing/projects"] --> Active["status: active"]
    Active --> Board["Tickets, Meilensteine, Zeiteinträge"]
    Board --> Bill["Admin POST .../bill-effort"]
    Bill --> Invoice[Ausgestellte Rechnung an den Kunden]
    Active --> Archive["Admin setzt status: archived"]
    Archive --> Board
```

## Hinweise zur Authentifizierung

- Die REST-Endpoints für Projekte erfordern eine interaktive Benutzeridentität (Benutzer- / SAML-JWT oder OIDC)
- Statische API-Schlüssel-Authentifizierung wird beim Lesen von Kundenprojekten abgelehnt (`403 User not authenticated`)
- Auch die WebSockets von Dashboard und Projekt-Board lehnen API-Schlüssel-Authentifizierung ab

Siehe [Authentifizierung](./authentication.md) und [Mandantenfähigkeit](./multi-tenancy.md).

## Weiterführende Dokumentation

- **[Projekt-Board](./project-board.md)** Live-Board, Swimlanes und WebSocket-Events
- **[Abrechnungsverwaltung](./billing-administration.md)** Admin-Oberfläche für Projekte und Querverweise
- **[Kundenprofile](./customer-profiles.md)** Für die Zeitabrechnung erforderliches Profil
- **[Rechnungen](./invoices.md)** Ausgestellte Rechnung aus Projektzeit
- **[Fahrzeuge und Fahrtenbuch](./vehicles.md)** Als Projektfahrten abgerechnete Dienstfahrten
- **[Mitarbeiterprofile](./employee-profiles.md)** Interne Stundenkostensätze hinter der Statistik
- **[Mehrwährungsfähigkeit](./multi-currency.md)** Abrechnungswährung und Wechselkurse
- **[Echtzeitstatus](./real-time-status.md)** Separater Namespace `billing` für den Serverstatus
- **[Billing Manager OpenAPI](/spec/billing-manager/openapi.yaml)** REST-Schemas für Projekte und Board

---

_Admins verwalten Projekte unter `/administration/projects`; Kunden sehen die ihnen zugewiesene Arbeit unter `/projects`._
