<!-- nav: Fahrzeuge -->

# Fahrzeuge und Fahrtenbuch

Fuhrparkverwaltung für Admins und Manager. Sie umfasst:

- Fahrzeugstammdaten;
- ein steuerkonformes Fahrtenbuch mit Karten;
- abrechenbare Projektfahrten;
- Tank- und Ladevorgänge, die in Controlling und Buchhaltungsjournal gebucht werden;
- Fälligkeiten für Wartung und Prüfungen;
- Führerscheinkontrollen;
- Unfallmanagement mit Fotos.

Die Funktion arbeitet mit jeder Konfiguration: ohne [Buchhaltung](./accounting.md), ohne Kostenstellen der [Kostenrechnung](./cost-accounting.md) und ohne Geocoding-Dienst. Sie berücksichtigt `TENANTS_ALLOW_GLOBAL_VIEWS` (siehe [Mandanten](#mandanten)).

## Datenmodell

| Konzept               | Tabelle                                                                    | Hinweise                                                                                                                                                                              |
| --------------------- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fahrzeug              | `billing_vehicles`                                                         | Pro Mandant. Nummer `VEH-{nnnnnn}`, Kennzeichen, FIN (eindeutig pro Mandant), Typ, EU-Fahrzeugklasse, Kraftstoffart, Eigentumsverhältnis, Kilometerstand, Verknüpfungen (siehe unten) |
| Fahrt (Fahrtenbuch)   | `billing_vehicle_trips`                                                    | Pro Fahrzeug nummeriert (`sequence`). Zeiten, Kilometerstand bei Beginn und Ende, Orte, Zweck, Geschäftspartner, Projekt, Abrechnungsstatus                                           |
| Fahrtrevision         | `billing_vehicle_trip_revisions`                                           | Nur fortschreibbarer Verlauf: der Zustand vor jeder Änderung, wer was warum geändert hat (ein Datenbank-Trigger lehnt Updates ab)                                                     |
| Position              | `billing_vehicle_positions`                                                | Aufgezeichnete Trackpunkte (GPX-Import, Telematik). Bei Privatfahrten nie gespeichert                                                                                                 |
| Tanken / Laden        | `billing_vehicle_fuel_entries`                                             | `FUE-{year}-{nnnnn}`. Menge, Einheit, Kilometerstand, vollgetankt, Brutto- / USt- / Nettobetrag, Währung, Zahlungsart                                                                 |
| Wartung               | `billing_vehicle_maintenance_items`, `billing_vehicle_maintenance_records` | Fälligkeiten nach Datum und / oder Kilometerstand mit Intervallen und Vorlaufzeiten; durchgeführte Arbeiten mit Werkstatt, Ergebnis und Kosten                                        |
| Führerscheinkontrolle | `billing_vehicle_licence_checks`                                           | Fahrer (Benutzerkonto oder Name), Führerscheinklassen, Ablaufdatum, Ergebnis, nächste Kontrolle                                                                                       |
| Unfall                | `billing_vehicle_accidents`                                                | `ACC-{year}-{nnnnn}`. Ort, Fahrer, Fahrt, Beteiligte, Zeugen, Polizei, Verletzungen, Schaden, Versicherungsfall, Kosten, Status                                                       |
| Anhang                | `billing_vehicle_attachments`                                              | Fotos und Dokumente zu Fahrzeugen, Unfällen, Tankvorgängen und Wartungsnachweisen (signierte Dateiregistrierung, Datei-Explorer `vehicles/documents`)                                 |
| Geocoding-Cache       | `billing_geocode_cache`                                                    | Zwischengespeicherte Geocoding-Antworten (30 Tage)                                                                                                                                    |

Die Nummern folgen `TENANTS_SHARED_NUMBERS` (siehe [Nummernkreise](./numbering.md)).

### Fahrzeugfelder

| Feld                                                                      | Hinweise                                                                                                                                                                                               |
| ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `licensePlate`                                                            | Gespeichert in Großbuchstaben mit einfachen Leerzeichen (`M-AB 1234`); Buchstaben inkl. diakritischer Zeichen, Ziffern, Leerzeichen, Bindestrich, Punkt; die Telematik gleicht es ohne Trennzeichen ab |
| `vin`                                                                     | ISO 3779: 17 Zeichen, Ziffern und Buchstaben ohne I, O, Q. `vinCheckDigitValid` meldet die nordamerikanische Prüfziffer (nur informativ)                                                               |
| `type`                                                                    | `car`, `van`, `lorry`, `tractor_unit`, `bus`, `motorcycle`, `trailer`, `agricultural`, `special`, `other`                                                                                              |
| `category`                                                                | EU-Fahrzeugklasse (`M1` … `N3`, `O1` … `O4`, `L1e` … `L7e`, `T`, `C`, `R`, `S`)                                                                                                                        |
| `fuelType`                                                                | `petrol`, `diesel`, `electric`, `hybrid_petrol`, `hybrid_diesel`, `plug_in_hybrid`, `lpg`, `cng`, `lng`, `hydrogen`, `none`, `other`                                                                   |
| `ownership`                                                               | `owned`, `leased`, `financed`, `rented`, `private` (Fahrzeug eines Mitarbeitenden / Inhabers, das dienstlich genutzt wird)                                                                             |
| `status`                                                                  | `active`, `workshop`, `inactive`, `disposed`                                                                                                                                                           |
| `initialOdometerKm`, `odometerKm`                                         | Anfangsstand (gesperrt, sobald das Fahrtenbuch Einträge hat) und höchster bekannter Stand (Fahrten, Tanken, Wartung, Unfälle, Telematik)                                                               |
| `listPriceGross`                                                          | Bruttolistenpreis bei Erstzulassung (Grundlage der deutschen 1-%-Regelung)                                                                                                                             |
| `defaultDriverUserId` / `defaultDriverName`                               | Bei neuen Fahrten vorausgefüllt                                                                                                                                                                        |
| `fixedAssetId`                                                            | Eintrag im [Anlagenverzeichnis](./accounting.md#anlagevermögen) der Buchhaltung                                                                                                                        |
| `inventoryWarehouseId`                                                    | [Lager](./inventory.md)-Lager mit dem Fahrzeugbestand (Servicefahrzeug)                                                                                                                                |
| `costCenterId`                                                            | Standardkostenstelle des Fahrzeugs (Zuordnungsziel `vehicle` der Kostenrechnung)                                                                                                                       |
| `expenseAccountNumber`                                                    | Aufwandskonto seiner Tankvorgänge (Buchhaltung); siehe [Buchhaltung](#buchhaltung-und-controlling)                                                                                                     |
| Tank- / Batteriekapazität, Sitzplätze, Gewichte, CO₂, Versicherer, Police |                                                                                                                                                                                                        |

Fahrzeuge mit Fahrtenbucheinträgen, Tankvorgängen, Unfällen oder Positionen auf Lieferantenrechnungen lassen sich nicht löschen (`409`). Setzen Sie sie stattdessen auf `disposed` oder `inactive`.

## Fahrtenbuch

Das Fahrtenbuch erfüllt die Anforderungen der deutschen Finanzverwaltung an elektronische Fahrtenbücher (BMF, GoBD): Einträge werden zeitnah erfasst, sind vollständig und lückenlos und können nicht unbemerkt geändert werden.

| Fahrtart   | Pflichtfelder                                                                                               | Gespeichert                                                         |
| ---------- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `business` | Datum und Uhrzeit, Kilometerstand bei Beginn und Ende, Ziel (`endAddress`), Zweck, Geschäftspartner, Fahrer | Alles inkl. Route, Zwischenziele, Projekt und aufgezeichnetem Track |
| `private`  | Datum und Uhrzeit, Kilometerstand bei Beginn und Ende, Fahrer                                               | Nur die Strecke: Orte, Zweck, Projekt und Track werden entfernt     |
| `commute`  | Datum und Uhrzeit, Kilometerstand bei Beginn und Ende, Fahrer                                               | Wie dienstliche Fahrten; Zweck und Partner nicht erforderlich       |

- **Nummerierung:** Jedes Fahrzeug nummeriert seine Fahrten lückenlos (`sequence`). Einträge werden nie gelöscht: `POST vehicle-trips/{id}/void` storniert einen Eintrag mit Begründung. Er bleibt durchgestrichen im Fahrtenbuch. Abgerechnete Fahrten lassen sich nicht stornieren.
- **Bearbeitungsfenster:** Ein Eintrag lässt sich bis `editableUntil` bearbeiten. Das ist `BILLING_VEHICLE_TRIP_EDIT_DAYS` (Standard 7) nach seiner Erfassung. Danach ist eine Änderung eine dokumentierte Korrektur und erfordert einen `reason`. Jede Änderung, innerhalb oder außerhalb des Fensters, bewahrt den vorherigen Zustand als nur fortschreibbare Revision (`GET vehicle-trips/{id}/revisions`).
- **Lückenloser Kilometerstand:** Zeiten und Kilometerbereiche der Fahrten eines Fahrzeugs dürfen sich nicht überschneiden (`409` mit Angabe des kollidierenden Eintrags). Lücken sind erlaubt und werden als `odometerGapKm` gegenüber der vorherigen Fahrt angezeigt (`0` bedeutet nahtlos).
- **Vollständigkeit:** Fahrten ohne alle Pflichtfelder sind `incomplete`, z. B. importierte Fahrten; `missingFields` listet auf, was fehlt. Sie erscheinen als Aufgaben in der [Aufgabenzentrale](./action-center.md).
- **Abgerechnete Fahrten:** Zeiten, Kilometerstände, Fahrtart und Projekt werden eingefroren, sobald eine Fahrt abgerechnet ist.
- **Fahrtenbuch-PDF:** ein Dokument pro Fahrzeug und Kalenderjahr in der Ortszeit von `BILLING_ACCOUNTING_TIMEZONE`. Es listet alle Einträge auf (stornierte mit Begründung, korrigierte mit `*` markiert) sowie Summen je Fahrtart mit dem Privatanteil.

### Orte, Karten und Tracks

- **Karten:** OpenStreetMap über Leaflet. Die Kacheln stammen von `BILLING_MAP_TILE_URL` (Standard `https://tile.openstreetmap.org/{z}/{x}/{y}.png`) mit `BILLING_MAP_ATTRIBUTION`. `CSP_IMG_SRC_EXTRA` der Console muss den Kachel-Host erlauben (der Compose-Standard tut das für OpenStreetMap).
- **Routen:** werden aus dem aufgezeichneten Track gezeichnet, falls vorhanden, sonst als gestrichelte Linie über Start, Zwischenziele und Ziel.
- **Geocoding:** Adresssuche und Rückwärtssuche laufen über einen Nominatim-Server, den das Backend als Proxy anspricht (`GET vehicles/geo/search`, `…/reverse`). Der Proxy hält die [Nutzungsrichtlinie](https://operations.osmfoundation.org/policies/nominatim/) ein:
  - ein Request pro Sekunde und Instanz;
  - ein identifizierender `BILLING_GEOCODING_USER_AGENT`, optional `BILLING_GEOCODING_EMAIL`;
  - Antworten werden 30 Tage zwischengespeichert;
  - Suchen nur auf ausdrückliche Anforderung, keine Autovervollständigung.

  `BILLING_GEOCODING_URL` verweist auf eine selbst betriebene Instanz. Mit `BILLING_GEOCODING_ENABLED=false` werden Orte auf der Karte ausgewählt.

- **GPX-Import:** `POST vehicle-trips/import-gpx` legt eine Fahrt aus einem GPX-1.0-/1.1-Track an (Multipart-Feld `file`, höchstens 10 MB und 50.000 Punkte, ohne DTD oder Entitäten geparst). Zeiten und Koordinaten stammen aus dem Track. Der Kilometerstand am Ende ist standardmäßig der Anfangsstand plus Tracklänge. `POST vehicle-trips/{id}/track` hängt einen Track an eine vorhandene Fahrt an.
- **Telematik:** `POST vehicle-telematics/positions` nimmt bis zu 5.000 Positionen pro Aufruf entgegen (Zeit, Breitengrad, Längengrad, optional Geschwindigkeit, Richtung und Kilometerstand). Das Fahrzeug wird über ID, FIN oder Kennzeichen identifiziert. Duplikate nach Zeitstempel werden ignoriert. Positionen innerhalb einer Fahrt gehören zu dieser; Positionen innerhalb einer Privatfahrt werden verworfen. Gemeldete Kilometerstände erhöhen den Stand des Fahrzeugs. Ein Token mit nur `vehicle_telematics:admin` genügt (Tokens, die `vehicle_trips:admin` für Telematik verwendet haben, müssen neu ausgestellt werden).
- **Datenschutz:** Privatfahrten speichern nie Orte oder Tracks. Wird eine Fahrt als privat gespeichert, werden die Positionen ihres Zeitraums gelöscht. Positionen, die zu keiner Fahrt gehören, löscht der tägliche Job nach `BILLING_VEHICLE_POSITION_RETENTION_DAYS` (Standard 30; `0` behält sie).

## Projektfahrten

Projekte erhalten zwei optionale Preise: `travelPricePerKmNet` und `travelPricePerHourNet`. Ein Projekt kann beide, einen oder keinen festlegen. Wie der Stundensatz werden sie gesperrt, sobald Fahrten des Projekts abgerechnet wurden.

Dienstliche Fahrten, die einem Projekt zugeordnet sind (`projectId`, `billable`), sind dessen Fahrten. Admins erfassen sie im Fahrtenbuch oder direkt im Tab **Fahrten** des Projekts: dasselbe Fahrtformular mit vorausgewähltem Projekt (es gelten die Regeln des Fahrtenbuchs); eine Fahrt dort öffnet sich zur Bearbeitung. Fahrzeit ist keine Arbeitszeit: Sie erzeugt keine Zeiteinträge und wird nur über den Preis pro gefahrener Stunde berechnet.

**Aufwand abrechnen** (früher _Zeit abrechnen_) rechnet Zeit und Fahrten gemeinsam ab:

| Methode | Pfad                                                         | Hinweise                                                                                     |
| ------- | ------------------------------------------------------------ | -------------------------------------------------------------------------------------------- |
| GET     | `/admin/billing/projects/{projectId}/unbilled-effort-bounds` | Zeitraum, der nicht abgerechnete Zeiteinträge und abrechenbare Fahrten umfasst (`tripCount`) |
| POST    | `/admin/billing/projects/{projectId}/bill-effort`            | Body wie bisher plus `includeTime` / `includeTravel` (beide standardmäßig `true`)            |

`unbilled-time-bounds` und `bill-time` bleiben als Aliase für API-Clients erhalten. Sie rechnen ebenfalls Fahrten ab, sofern nicht `includeTravel: false` gesendet wird; Projekte ohne Fahrtpreise verhalten sich genau wie bisher.

- Fahrten, die vollständig im Zeitraum liegen, werden als eigene Rechnungszeilen abgerechnet: _Fahrtstrecke_ (km × Preis pro km) und _Fahrtzeit_ (gefahrene Stunden × Preis pro Stunde). Jede Zeile erscheint nur, wenn ihr Preis festgelegt und ihre Menge positiv ist.
- Fahrten werden **zusätzlich zu** Höchst- und Festpreisen berechnet (Auslagen nach Aufwand). Sie verbrauchen nie den Höchst- oder Festpreis, und `billedAmountNet` des Projekts zählt weiterhin nur Zeit.
- Ein Lauf nur mit Fahrten (ohne Zeiteinträge) ist erlaubt.
- Fahrten werden in der Abrechnungswährung des Projekts abgerechnet: mit dem expliziten Fahrtpreis in dieser Währung, sonst mit dem Basispreis zum eingefrorenen Wechselkurs (siehe [Projekte: Abrechnungswährung](./projects.md#abrechnungswährung)).
- Jede Fahrt speichert die angewendeten Preise und ihren Betrag (`billed_km_rate_net`, `billed_hour_rate_net`, `billed_amount_net`, in der Abrechnungswährung) sowie die Rechnung.
- Der angehängte Bericht wird zum **Aufwandsbericht** mit einem Abschnitt für Fahrten: Datum, Fahrzeug, Route, Zweck, Strecke und Fahrzeit.
- Die Projektübersicht meldet `totalTravelKm`, `unbilledTravelKm`, `unbilledTravelMinutes`, `unbilledTripCount`, `openTravelAmountNet` und `billedTravelAmountNet`. `openBillableAmountNet` enthält offene Fahrten.
- Webhook `project.effort_billed` (Rechnung, Beträge für Zeit und Fahrten, Abrechnungswährung und angewendete Sätze).
- Die Fahrzeit des Fahrers wird für die Projekt- und Fuhrparkstatistik mit dem internen Stundenkostensatz des Fahrers bewertet (pro Fahrt eingefroren; ein Fahrerwechsel setzt ihn zurück).

Kunden sehen die dienstlichen Fahrten ihrer Projekte schreibgeschützt (`GET /projects/{projectId}/trips`, Scope `vehicle_trips:read`): Datum, Zeiten, Strecke, Start, Ziel, Zweck und Kennzeichen. Den Fahrer oder einen Track sehen sie nie. Projekte mit nicht abgerechneten Fahrten lassen sich nicht löschen.

## Tanken und Laden

Ein Tank- oder Ladevorgang erfasst Menge und Einheit:

| Energie                | Einheit   |
| ---------------------- | --------- |
| Benzin, Diesel, AdBlue | Liter     |
| Strom                  | kWh       |
| CNG, LNG, Wasserstoff  | kg        |
| LPG                    | l oder kg |

Außerdem erfasst er Kilometerstand, ob vollgetankt wurde, Bruttobetrag und USt-Satz (Netto und USt werden abgeleitet), Währung, Tankstelle und Ort, Fahrer und Zahlungsart. Der **Verbrauch** (`consumptionPer100Km`) wird zwischen Volltankungen derselben Einheit berechnet.

Die Einträge sind Ausgabenbelege. Sie sind unveränderlich: Stornieren Sie sie mit Begründung und erfassen Sie sie neu. Nur die Notizen und bei Tankkarten-Einträgen die zugehörige Lieferantenrechnung lassen sich noch ändern.

| Zahlungsart        | Bucht                                                                                                          |
| ------------------ | -------------------------------------------------------------------------------------------------------------- |
| `cash`             | Fahrzeugkosten + Vorsteuer ↔ Kasse                                                                            |
| `bank`             | Fahrzeugkosten + Vorsteuer ↔ Bank                                                                             |
| `owner`            | Fahrzeugkosten + Vorsteuer ↔ Privateinlagen (privat bezahlt)                                                  |
| `supplier_invoice` | Nichts: Die Lieferantenrechnung (Tankkartenabrechnung) bucht die Kosten; der Eintrag ist nur ein Betriebsdatum |

## Buchhaltung und Controlling

| Anbindung             | Was passiert                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kostenstellenbuch     | Selbst buchende Tankvorgänge sind Ausgaben der Quelle `vehicle_fuel`. Die Kostenstelle ist die explizit am Eintrag angegebene, sonst die Standardkostenstelle des Fahrzeugs (Herkunft `vehicle`), sonst die Standardkostenstelle des Mandanten. Stornierungen werden zum selben Kurs umgekehrt. Funktioniert ohne Buchhaltung; Neuaufbauten beziehen sie ein.                                                                                                                                                                                                 |
| Lieferantenrechnungen | Positionen nehmen eine optionale `vehicleId` an. In der [Standardkette](./cost-accounting.md#standardkette) folgt die Kostenstelle des Fahrzeugs direkt auf eine explizite Kostenstelle der Position. Die Fuhrparkstatistik zählt diese Positionen als Fahrzeugkosten.                                                                                                                                                                                                                                                                                        |
| Buchhaltungsjournal   | Mit `BILLING_ACCOUNTING_ENABLED` werden Tankvorgänge in derselben Transaktion gebucht; fehlgeschlagene Buchungen wiederholt der Nachholmechanismus: Fahrzeugkosten (netto, KOST1 = Kostenstelle) + Vorsteuer ↔ Kasse / Bank / Privateinlagen; Stornierungen sind Stornobuchungen. Das Aufwandskonto ist die `expenseAccountNumber` des Fahrzeugs, sonst die Mandanteneinstellung `BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT`, sonst die Kontenrolle `vehicle_costs` (DE SKR03 4530 / SKR04 6530 _Laufende Kfz-Betriebskosten_), sonst das Standard-Aufwandskonto. |
| Journalverknüpfungen  | Verknüpfungstypen `vehicle`, `vehicle_fuel_entry` und `vehicle_accident`, auffindbar über Fahrzeug-, Tankvorgangs- oder Unfallnummer.                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Anlagevermögen        | Ein Fahrzeug ist mit seinem Eintrag im Anlagenverzeichnis verknüpft; die Abschreibung bleibt in der Buchhaltung.                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Lager                 | Ein Fahrzeug ist mit dem Lager verknüpft, das seinen Bestand führt.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Projektabrechnung     | Fahrtzeilen auf Projektrechnungen sind Erlöse der Kostenstelle des Projekts (vorhandener Projektschritt der Standardkette).                                                                                                                                                                                                                                                                                                                                                                                                                                   |

## Wartung und Prüfungen

Wartungspositionen haben eine Art und ein Intervall in Monaten und / oder Kilometern. Arten:

- `general_inspection` (regelmäßige technische Prüfung, _HU_);
- `emissions_test`;
- `safety_inspection` (_SP_ für Lkw, Busse und Anhänger);
- `service`, `oil_change`, `tyres`, `brakes`;
- `tachograph`;
- `accident_prevention` (jährliche _UVV_-Prüfung);
- `first_aid_kit`, `other`.

Jede Position hat ein nächstes Fälligkeitsdatum und / oder einen Kilometerstand mit Vorlauf in Tagen / km. Eine Position ist innerhalb ihrer Vorlaufzeit **fällig** und danach **überfällig**. Das Erfassen durchgeführter Arbeiten (`POST vehicles/maintenance/items/{id}/complete`) speichert einen Nachweis (Werkstatt, Ergebnis, Kosten, Lieferantenrechnung, Dateien) und verschiebt das nächste Fälligkeitsdatum und den nächsten Kilometerstand um das Intervall.

## Führerscheinkontrollen

Der Fahrzeughalter muss die Führerscheine der Fahrer regelmäßig kontrollieren. Eine Kontrolle erfasst:

- den Fahrer (Benutzerkonto oder Name), Führerscheinnummer, Klassen, ausstellendes Land und Ablaufdatum;
- Methode (Sichtprüfung / elektronisch) und Ergebnis.

Die nächste Kontrolle ist nach `BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS` (Standard 6) fällig oder beim Ablauf des Führerscheins, falls dieser früher eintritt. `GET vehicles/drivers` listet alle Fahrer mit einer Kontrolle, einem zugeordneten Fahrzeug oder einer Fahrt in den letzten 12 Monaten auf, mit dem Kontrollstatus `ok`, `due` (14 Tage im Voraus), `overdue`, `invalid` oder `never_checked` (Filter `checkState`, `attention` = alle außer `ok`); Fahrer, die Aufmerksamkeit erfordern, stehen oben.

## Unfälle

Ein Unfalldatensatz enthält Folgendes, angelehnt an den Europäischen Unfallbericht:

- Datum und Uhrzeit, Ort (Karte), Fahrzeug, Fahrer und Fahrt, Kilometerstand;
- Beschreibung, Umstände und Bedingungen, Verletzungen, ob das Fahrzeug fahrbereit ist;
- Polizei (Dienststelle, Aktenzeichen);
- andere Beteiligte (Name, Kontakt, Kennzeichen, Fahrzeug, Versicherer, Policen- und Grüne-Karte-Nummer, Schaden) und Zeugen;
- Schadensbeschreibung, geschätzter Schaden, Reparaturkosten, Versicherungserstattung und Selbstbeteiligung (`netCost` = Reparaturkosten minus Erstattung);
- Versicherer und Schadennummer.

Status: `reported` → `claim_filed` → `in_repair` → `settled` → `closed`.

Fotos (JPEG, PNG, WebP, HEIC) und PDFs werden pro Unfall angehängt, höchstens 100 Dateien mit je `BILLING_VEHICLE_ATTACHMENT_MAX_BYTES` (Standard 20 MB). Der Typ wird aus dem Inhalt erkannt, nicht aus dem MIME-Typ des Clients; Dateinamen werden bereinigt; Downloads sind immer Anhänge mit `nosniff`. Unfälle mit Dateien lassen sich nicht löschen; schließen Sie sie stattdessen. Das **Unfallbericht-PDF** enthält alle Felder, die eingebetteten Fotos (bis zu 12) und Unterschriftszeilen.

## Dokumente, Downloads und Datei-Explorer

Die Console lädt alles über den [Spooler](./spooler.md) herunter:

| Spool-Job                       | Ergebnis                      | Archiviert im Datei-Explorer                         |
| ------------------------------- | ----------------------------- | ---------------------------------------------------- |
| `print.vehicle_logbook`         | Jahresfahrtenbuch als PDF     | `vehicles/reports` unter dem Mandanten des Fahrzeugs |
| `print.vehicle_accident_report` | Unfallbericht als PDF         | `vehicles/reports` unter dem Mandanten des Unfalls   |
| `print.vehicle_attachment`      | Gespeichertes Foto / Dokument | Bereits unter `vehicles/documents` gespeichert       |

`GET vehicles/{id}/logbook?year=`, `GET vehicles/accidents/{id}/report` und `GET vehicles/attachments/{id}/download` bleiben als direkte Downloads für API-Clients erhalten. Sie werden nicht archiviert. `GET vehicles/attachments/{id}/preview` liefert JPEG-, PNG- und WebP-Fotos zur Ansicht in der Console (415 für andere Dateien); es handelt sich um eine Ansicht, nicht um einen Dokument-Download, daher wird der Spooler umgangen.

## Statistik

`GET vehicles/statistics?from&to[&vehicleId]` liefert:

- Strecke je Fahrtart und den **Privatanteil**, die Grundlage der Privatnutzung nach der Fahrtenbuchmethode;
- Fahrten und Fahrzeit;
- Kosten: selbst buchende Tankvorgänge plus Lieferantenrechnungspositionen der Fahrzeuge, Kosten pro km, Energie je Einheit und Durchschnittsverbrauch;
- abgerechnete Fahrten (umgerechnet aus der Abrechnungswährung des jeweiligen Projekts), Unfälle und deren Nettokosten;
- **Fahrerzeit zu internen Kosten** (nur Admins, sonst `null`; PATs benötigen zusätzlich `employee_profile:admin`): `driverTimeCostNet` bewertet die Fahrzeit dienstlicher Fahrten mit den internen Stundenkostensätzen der Fahrer ([Mitarbeiterprofile](./employee-profiles.md#interner-stundenkostensatz)), `driverTimeUnvaluedMinutes` zählt Fahrminuten ohne Satz. Berechnet, nie gebucht und nicht Teil von `totalCostNet`;
- eine Monatsreihe (mit `driverTimeCostNet`), pro Fahrzeug und in der Ansicht „Alle Mandanten“ pro Mandant.

Beträge werden zum Belegdatum in die funktionale Währung des Betrachters umgerechnet. Beträge ohne Kurs werden ausgelassen und in `unconverted` aufgeführt. Die Kosten von Wartungsnachweisen sind informativ; gebucht werden sie über die Lieferantenrechnungen. `GET vehicles/summary` liefert die Zähler der Übersichtsleiste.

## Mandanten

Jede Tabelle enthält den Mandanten. Mit `TENANTS_ALLOW_GLOBAL_VIEWS` übergeben freigegebene Mandanten `viewTenantId`:

- **eine andere Mandanten-ID:** Fuhrpark dieses Mandanten lesen und schreiben. Schreibvorgänge laufen im Kontext dieses Mandanten, sodass dessen Einstellungen gelten.
- **`all`:** schreibgeschützte Gesamtsicht (Listen, Übersicht, Statistik mit Aufschlüsselung pro Mandant). Schreibvorgänge erfordern einen einzelnen Mandanten (`400`).

Andere Mandanten erhalten bei jeder fremden `viewTenantId` `403`.

## Zugriff

| Scope                      | Umfasst                                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------------------------- |
| `vehicles:admin`           | Fahrzeuge, Übersicht, Statistik, Tanken, Wartung, Fahrer und Führerscheinkontrollen, Unfälle, Anhänge     |
| `vehicle_trips:admin`      | Fahrtenbuch (Fahrten, Revisionen, Tracks, GPX-Import), Fahrtenbuch-PDF, Kartenkonfiguration und Geocoding |
| `vehicle_telematics:admin` | Nur Telematik-Eingang (`POST vehicle-telematics/positions`); kann das Fahrtenbuch weder lesen noch ändern |
| `vehicle_trips:read`       | Dienstliche Fahrten der eigenen Projekte des Aufrufers (Kunden)                                           |

Admin-Routen erfordern die Rolle Admin oder Manager. Ausdrucke über den Spooler erfordern zusätzlich `spooler:admin`.

## Webhooks

`vehicle.created` / `updated` / `deleted`, `vehicle.trip.created` / `updated` / `voided`, `vehicle.fuel_entry.created` / `updated` / `voided`, `vehicle.maintenance.created` / `updated` / `deleted` (Wartungspositionen) / `due` / `overdue` / `completed`, `vehicle.maintenance_record.deleted`, `vehicle.licence_check.created` / `due` / `overdue` / `deleted`, `vehicle.accident.created` / `updated` / `deleted`, `vehicle.attachment.created` / `deleted` und `project.effort_billed`. Ein manuell erfasster Kilometerstand sendet `vehicle.updated`, das Anhängen eines GPX-Tracks `vehicle.trip.updated`.

Die Payloads sind schlank: IDs, interne Nummern, Status, Stände und Beträge. Kennzeichen, FINs, Fahrernamen, Adressen, Koordinaten, Zwecke, Führerscheinnummern, Versicherungsdaten und Freitexte sind nie enthalten; Fahrer erscheinen als `driverUserId`. Events zu Fahrten, Tankvorgängen, Unfällen und Führerscheinkontrollen können nicht an `GET`-Endpunkte zugestellt werden. Fälligkeits- und Überfälligkeits-Events sendet der tägliche Job `vehicle-reminders.coordinator` einmal pro Fälligkeitsdatum (`BILLING_VEHICLE_REMINDERS_CRON`, Standard `15 6 * * *` in `BILLING_ACCOUNTING_TIMEZONE`). Siehe [Webhooks](./webhooks.md).

## Aufgabenzentrale

Fuhrpark-Aufgaben (Kategorie `fleet`):

- Wartung überfällig / fällig;
- Führerscheinkontrollen fällig, überfällig oder nicht bestanden;
- zu vervollständigende Fahrtenbucheinträge;
- offene Unfälle.

## Einstellungen

| Einstellung                                       | Geltungsbereich | Standard                              |
| ------------------------------------------------- | --------------- | ------------------------------------- |
| `BILLING_VEHICLE_TRIP_EDIT_DAYS`                  | Mandant         | `7`                                   |
| `BILLING_VEHICLE_POSITION_RETENTION_DAYS`         | Mandant         | `30`                                  |
| `BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS`   | Mandant         | `6`                                   |
| `BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT`            | Mandant         | –                                     |
| `BILLING_VEHICLE_ATTACHMENT_MAX_BYTES`            | global          | `20971520`                            |
| `BILLING_GEOCODING_ENABLED`                       | global          | `true`                                |
| `BILLING_GEOCODING_URL`                           | global          | `https://nominatim.openstreetmap.org` |
| `BILLING_GEOCODING_USER_AGENT`, `…_EMAIL`         | global          | `Decabill-Fleet/1.0 (self-hosted)`    |
| `BILLING_MAP_TILE_URL`, `BILLING_MAP_ATTRIBUTION` | global          | OpenStreetMap                         |
| `BILLING_VEHICLE_REMINDERS_CRON`                  | global          | `15 6 * * *`                          |

Diese Einstellungen ändern Sie auf der Einstellungsseite (nur Admin-Rolle, PAT-Scope `settings:admin`).

## API

Alle Admin-Routen liegen unter `/admin/billing`:

| Bereich     | Routen                                                                                                                                                                                                                     |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fahrzeuge   | `GET/POST vehicles`, `GET vehicles/summary`, `GET vehicles/statistics`, `GET/POST/DELETE vehicles/{id}`, `POST vehicles/{id}/odometer`, `GET vehicles/{id}/logbook`, `POST vehicles/{id}/logbook/spool`                    |
| Fahrtenbuch | `GET/POST vehicle-trips`, `POST vehicle-trips/import-gpx`, `GET/POST vehicle-trips/{id}`, `POST vehicle-trips/{id}/void`, `GET vehicle-trips/{id}/revisions`, `GET/POST vehicle-trips/{id}/track`                          |
| Telematik   | `POST vehicle-telematics/positions`                                                                                                                                                                                        |
| Tanken      | `GET/POST vehicles/fuel-entries`, `GET/POST vehicles/fuel-entries/{id}`, `POST vehicles/fuel-entries/{id}/void`                                                                                                            |
| Wartung     | `GET/POST vehicles/maintenance/items`, `POST/DELETE vehicles/maintenance/items/{id}`, `POST vehicles/maintenance/items/{id}/complete`, `GET/POST vehicles/maintenance/records`, `DELETE vehicles/maintenance/records/{id}` |
| Fahrer      | `GET vehicles/drivers`, `GET/POST vehicles/licence-checks`, `DELETE vehicles/licence-checks/{id}`                                                                                                                          |
| Unfälle     | `GET/POST vehicles/accidents`, `GET/POST/DELETE vehicles/accidents/{id}`, `GET vehicles/accidents/{id}/report`, `POST vehicles/accidents/{id}/report/spool`                                                                |
| Dateien     | `GET/POST vehicles/attachments/{ownerType}/{ownerId}`, `POST vehicles/attachments/{id}/spool`, `GET vehicles/attachments/{id}/download`, `GET vehicles/attachments/{id}/preview`, `DELETE vehicles/attachments/{id}`       |
| Karten      | `GET vehicles/geo/config`, `GET vehicles/geo/search`, `GET vehicles/geo/reverse`                                                                                                                                           |

Alle Listen sind wie die übrigen Admin-Listen seitenweise abrufbar: `limit` (1 bis 500, Standard 50), `offset` und `search`, Antwort als `{ items, total, limit, offset }`. Die Listen der Fahrten, Tankvorgänge, Unfälle und Führerscheinkontrollen akzeptieren außerdem optional `driverUserId` (UUID), um die Datensätze eines Fahrers aufzulisten (genutzt von der Detailseite des Mitarbeiters, siehe [Mitarbeiterprofile](./employee-profiles.md#detailseite)). Kundenroute: `GET /projects/{projectId}/trips` (`limit`, `offset`). Das vollständige Schema finden Sie in der [OpenAPI-Spezifikation](../api-reference/README.md).

## Weiterführende Dokumentation

- [Projekte](./projects.md)
- [Kostenrechnung](./cost-accounting.md)
- [Buchhaltung](./accounting.md)
- [Lieferantenrechnungen](./supplier-invoices.md)
- [Lager](./inventory.md)
- [Spooler](./spooler.md)
- [Datei-Explorer](./file-explorer.md)
- [Aufgabenzentrale](./action-center.md)
- [Webhooks](./webhooks.md)
