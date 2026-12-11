<!-- nav: Kostenrechnung -->

# Kostenrechnung

Die Kostenrechnung (_Kostenstellenrechnung_) ordnet Erträge und Aufwände für das interne Controlling **Kostenstellen** zu: Welche Abteilung, Produktlinie oder welcher Standort erwirtschaftet und verbraucht was, wie verhält sich das zum Budget, und wie werden Gemeinkosten auf die verursachenden Kostenstellen umgelegt?

Kostenstellen sind **ausschließlich eine interne Dimension**. Sie erscheinen nie auf Kundendokumenten (PDFs von Rechnungen und Gutschriften, E-Rechnungs-XML, Angebote, API-Antworten für Kunden). Sie werden in einem eigenen Buch geführt und bei aktivierter Buchhaltung zusätzlich an den Journalzeilen vermerkt und als KOST1 an DATEV exportiert.

Die Funktion arbeitet mit und ohne [Buchhaltung](./accounting.md). Sie steht Administratoren und Managern zur Verfügung. Einen Hauptschalter gibt es nicht: Solange keine Kostenstelle existiert, landet jede Buchung auf „nicht zugeordnet“.

## Konzepte

| Konzept            | Tabelle                                                                      | Hinweise                                                                                                                                                               |
| ------------------ | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kostenstelle       | `billing_cost_centers`                                                       | Pro Mandant: `number` (eindeutig pro Mandant), `name`, `description`, `kind`, optional `parentId`, `responsible`, `active`, Gültigkeit (`validFrom` / `validTo`)       |
| Mandanten-Standard | `isDefault` an einer Kostenstelle                                            | Höchstens eine pro Mandant; fängt alles auf, was die Standardkette nicht auflöst (wird das Flag an einer anderen Kostenstelle gesetzt, wandert es dorthin)             |
| Zuordnung          | `billing_cost_center_assignments`                                            | Standardkostenstelle eines Tarifs, Addons, Projekts, Lagerartikels, Lieferanten oder Fahrzeugs                                                                         |
| Budget             | `billing_cost_center_budgets`                                                | Jährlicher Ertrags- und Aufwandsplan pro Kostenstelle, optional mit Notiz                                                                                              |
| Buchung            | `billing_cost_center_bookings`                                               | Das Kostenstellenbuch: vorzeichenbehaftete Nettobeträge pro Kostenstelle (`null` = nicht zugeordnet), Richtung `income` / `expense`, Quelle, Herkunft und Belegverweis |
| Quellstatus        | `billing_cost_center_source_states`                                          | Idempotenz-Markierung pro gebuchtem Belegereignis (jedes Ereignis wird genau einmal gebucht)                                                                           |
| Umlageschlüssel    | `billing_cost_center_allocation_keys`, `billing_cost_center_allocation_runs` | _Umlage_: Die monatlichen Aufwände einer sendenden Kostenstelle werden prozentual auf Empfänger verteilt; dazu die gebuchten Monatsläufe                               |

**Arten:** `primary` (direkte Erträge / Produktion), `auxiliary` (interne Leistungen) und `overhead` (Gemeinkosten). Die Art dient nur der Beschreibung; sie ändert nichts daran, wie gebucht wird.

**Nummern:** 1 bis 32 Zeichen aus Buchstaben, Ziffern, Punkten, Bindestrichen und Unterstrichen, beginnend mit einem Buchstaben oder einer Ziffer (DATEV KOST1 erlaubt 36).

**Hierarchie:** Eine Kostenstelle kann eine übergeordnete Kostenstelle haben (im selben Mandanten; Zyklen werden abgelehnt). Listen zeigen die eigenen Zahlen jeder Kostenstelle sowie die **aufsummierten Gesamtwerte** einschließlich aller untergeordneten Kostenstellen (`totalIncome`, `totalExpense`, `totalResult`). Journalfilter, Statistiken und Budget-Istwerte einer Kostenstelle schließen ihre untergeordneten Kostenstellen ein.

**Gültigkeit und Aktiv-Flag:** Standardzuordnungen und der Mandanten-Standard greifen nur, solange ihre Kostenstelle aktiv und am Buchungsdatum gültig ist. Eine explizit angegebene Kostenstelle an einer Belegzeile hat immer Vorrang (sie wurde bewusst gewählt).

**Löschen:** Nur unbenutzte Kostenstellen lassen sich löschen (keine Buchungen, untergeordneten Kostenstellen, Umlageschlüssel oder Belegzeilen). Benutzte Kostenstellen deaktivieren Sie stattdessen (sonst `409`).

## Standardkette

Die Kostenstelle einer Buchung wird **zum Buchungszeitpunkt** aufgelöst; es gilt der erste Treffer:

| Schritt               | Gilt für                                                                                          | Herkunft            |
| --------------------- | ------------------------------------------------------------------------------------------------- | ------------------- |
| 1. Explizite Zeile    | `costCenterId` an einer manuellen Rechnungszeile, Lieferantenrechnungszeile oder Tankbuchung      | `line`              |
| Fahrzeug              | Standardkostenstelle des Fahrzeugs einer Lieferantenrechnungszeile (`vehicleId`) oder Tankbuchung | `vehicle`           |
| 2. Projekt            | Zuordnung des Projekts der Rechnung                                                               | `project`           |
| 3. Addon              | Zuordnung des abgerechneten Addons (Rechnungszeilen)                                              | `addon`             |
| 4. Tarif              | Zuordnung des abgerechneten Tarifs (Zeile oder Tarif des Abonnements)                             | `service_plan`      |
| 5. Lagerartikel       | Zuordnung des Artikels der Zeile oder Lagerbewegung                                               | `inventory_article` |
| 6. Lieferant          | Zuordnung des Lieferanten (Lieferantenrechnungszeilen)                                            | `supplier`          |
| 7. Mandanten-Standard | Die Standardkostenstelle des Mandanten                                                            | `tenant_default`    |
| 8. Nicht zugeordnet   | Keine Kostenstelle (`costCenterId: null`)                                                         | `unassigned`        |

Bestellungen von Shop-Artikeln: Jede Rechnungszeile verweist auf ihren Artikel, daher geht der Umsatz an die Kostenstelle des Artikels (die Bestellung löst die Entnahmeanforderungen selbst aus, die Rechnung keine). Die Entnahme der Waren ist Wareneinsatz auf derselben Kostenstelle; Ausgaben und Rückgaben von Leihartikeln aus Tarifen sind kein Wareneinsatz. Sendungen enthalten keine Beträge.

Kundenrechnungen nutzen die Schritte 1 bis 5 und 7; Lieferantenrechnungen nutzen 1, Fahrzeug, 5, 6 und 7; Tankbuchungen im [Fuhrpark](./vehicles.md) nutzen 1, Fahrzeug und 7; Lagerbewegungen nutzen 5 und 7. Rechnungszeilen merken sich den abgerechneten Tarif und das Addon. Sammelrechnungen über mehrere Abonnements lösen daher jede Zeile einzeln auf.

Weitere Herkunftsarten: `document` (aufgeteilt nach den gebuchten Kostenstellen der Rechnung), `journal` (Kostenstellennummer an einer Journalzeile der Buchhaltung), `manual` (Umbuchungen) und `allocation` (Umlageläufe).

Derselbe Resolver versorgt auch die Buchungen der Buchhaltung, sodass Kostenstellenbuch und Journal (`costCenter` an Journalzeilen, DATEV KOST1) übereinstimmen.

## Was gebucht wird

Das Kostenstellenbuch ist unabhängig vom Journal der Buchhaltung: Es wird aus den Geschäftsbelegen gefüllt, mit oder ohne Buchhaltung.

| Quelle (`sourceType`)   | Ereignis                         | Buchung                                                                                                                                                                                                                                                                                        |
| ----------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoice`               | Ausgestellt                      | Ertrag pro Zeile (netto), datiert auf das Ausstellungsdatum                                                                                                                                                                                                                                    |
| `invoice`               | Storniert                        | Die Ausstellungsbuchungen in umgekehrter Richtung, datiert auf das Stornodatum                                                                                                                                                                                                                 |
| `credit_document`       | Teilgutschrift                   | Verringert den Ertrag der Kostenstellen der Rechnung, **anteilig aufgeteilt** nach den gebuchten Zeilen der Rechnung                                                                                                                                                                           |
| `supplier_invoice`      | Ausgestellt / storniert          | Aufwand pro Zeile (netto) / Rückbuchung. Bei aktivierter Buchhaltung bleiben **aktivierte Zeilen** (Anlagevermögen) und **Lagerartikelzeilen** außen vor (siehe unten)                                                                                                                         |
| `inventory_movement`    | Entnahme, Rückgabe, Korrektur    | Bewertete Entnahmen sind Wareneinsatz (Aufwand); Rückgaben und Korrekturen verringern ihn (entspricht der Bewertung in der Buchhaltung)                                                                                                                                                        |
| `collection_commission` | Inkasso-Auszahlung               | Provision als Aufwand, aufgeteilt nach den Kostenstellen, auf die die zugrunde liegende Rechnung gebucht wurde                                                                                                                                                                                 |
| `vehicle_fuel`          | Tankbuchung erfasst / storniert  | Tank- bzw. Ladebuchungen im [Fuhrpark](./vehicles.md), bezahlt bar, per Bank oder durch den Halter: Aufwand (netto) / Rückbuchung zum selben Satz; Tankkartenbuchungen buchen nichts                                                                                                           |
| `shipment_carrier_cost` | Versandkosten gesetzt / geändert | [Versandkosten des Versanddienstleisters](./shipping-costs.md#frachtkosten-pro-sendung) einer Sendung: Aufwand (netto) auf die explizite Kostenstelle, sonst auf die des Tarifs oder Artikels der ersten Ware, sonst auf den Mandanten-Standard; eine Änderung storniert die vorherige Buchung |
| `journal`               | Buchhaltungsbuchung erfasst      | Nur bei aktivierter Buchhaltung: Ertrags- und Aufwandszeilen von Buchungen mit dem Quelltyp `manual`, `bank_transaction`, `processor_transaction`, `fixed_asset`, `settlement`                                                                                                                 |
| `reallocation`          | Manuelle Umbuchung               | Siehe [Umbuchungen](#umbuchungen)                                                                                                                                                                                                                                                              |
| `allocation`            | Umlagelauf                       | Siehe [Umlageschlüssel](#umlageschlüssel)                                                                                                                                                                                                                                                      |

**Bei aktivierter Buchhaltung** fallen die Kosten aktivierter Lieferantenzeilen über die Zeit an statt zum Rechnungsdatum: Anlagen als monatliche **Abschreibungen** (`fixed_asset`-Journalbuchungen), Lagerartikel als **Wareneinsatz** bei der Entnahme. Journalbuchungen, deren Belege bereits direkt aus den Belegen gebucht werden (Rechnungen, Lieferantenrechnungen, Lagerbewegungen), werden nicht ein zweites Mal übernommen. Eine übernommene Journalzeile verwendet die Kostenstelle, deren Nummer sie trägt (manuelle Buchungen können `costCenter` pro Zeile setzen), sonst den Mandanten-Standard.

Zeilen mit Betrag null werden übersprungen. Jede Buchung wird in der **funktionalen Währung** ihres Mandanten gespeichert (`BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY`, Standard `EUR`); siehe [Währungen](#währungen).

### Währungen

- **Bei der Buchung:** Ein Beleg in einer anderen Währung (manuelle, Angebots- oder Projektrechnungen, Lieferantenrechnungen, Gutschriften und Inkassoprovisionen solcher Rechnungen) wird zum Wechselkurs seines **Buchungsdatums** umgerechnet: Es gilt der letzte Kurs an oder vor diesem Datum, höchstens 14 Tage alt, wobei ein manueller Kurs Vorrang vor dem EZB-Referenzkurs desselben Tages hat. Die Buchung speichert `originalAmount`, `originalCurrency`, `fxRate` (Einheiten der Belegwährung pro 1 Einheit funktionaler Währung) und `fxRateDate`. Das Journal zeigt diese Werte in der Spalte **Belegbetrag**, die CSV in `original_amount`, `original_currency`, `fx_rate`.
- **Stornierungen** kehren die Ausstellung zu deren eigenem Kurs um (keine Kursdifferenz im Controlling).
- **Ohne Kurs** bleibt der Beleg ungebucht, und der Nachbuchungslauf versucht es bei jedem Lauf erneut. Die Übersicht zeigt, wie viele Belege warten und in welchen Währungen. Kurse liefert der tägliche EZB-Job, oder Sie erfassen sie in der Ansicht [Wechselkurse](./accounting.md#wechselkurse-ohne-buchhaltung).
- **Unumgerechnet gespeicherte Buchungen** (aus der Zeit vor dieser Umrechnung oder nach einem Wechsel der funktionalen Währung) werden beim nächsten Nachbuchungslauf entfernt und neu gebucht.
- **Andere Mandanten und `all`:** Zahlen (Journalsummen, Statistiken, Budgets, Zusammenfassung) erscheinen in der funktionalen Währung des **Betrachters**. Buchungen von Mandanten mit anderer funktionaler Währung werden zu ihrem Buchungsdatum umgerechnet, Budgets zum heutigen Kurs. Beträge ohne Kurs werden ausgelassen und pro Währung aufgeführt (`unconverted`); die Seite zeigt dazu eine Warnung.
- Budgets merken sich die Währung, in der sie erfasst wurden. Umbuchungsbeträge werden in der Währung des angezeigten Mandanten erfasst (unter dem Betragsfeld angezeigt).

### Nachbuchung und Synchronisierung

Buchungen schreibt der **Nachbuchungs-Job** (`cost-center-catch-up.coordinator`, alle `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS`, Standard 5 Minuten). Er bucht jedes Belegereignis, das noch nicht im Buch steht, und **bucht so nach einem Upgrade auch die Historie nach**. `POST sync` startet ihn sofort für den aktuellen Mandanten („Neue Belege jetzt buchen“); läuft auf dieser Instanz bereits ein Lauf, liefert er `{ result: null }`. Jeder Lauf verarbeitet bis zu 5.000 Ereignisse pro Quelle; der nächste Lauf macht dort weiter.

## Journal

`GET bookings` listet das Kostenstellenjournal, neueste Einträge zuerst, mit Filtern für Zeitraum, Kostenstelle (einschließlich untergeordneter Kostenstellen oder `unassigned`), Richtung, Quelltyp, Herkunft sowie einer Suche nach Beschreibung / Belegnummer. Die Antwort enthält die Seite sowie `total`, `income` und `expense` über den gesamten Filter. `GET bookings/export` liefert das gefilterte Journal als CSV (semikolongetrennt, UTF-8 mit BOM, bis zu 50.000 Zeilen, Schutz vor Formel-Injection) mit den Spalten `date`, `tenant`, `cost_center`, `cost_center_name`, `direction`, `amount`, `currency`, `original_amount`, `original_currency`, `fx_rate`, `source`, `document`, `description`, `origin`. `income`, `expense` und `currency` der Antwort stehen in der funktionalen Währung des Betrachters, dazu `unconverted` (siehe [Währungen](#währungen)). `POST bookings/export/spool` erzeugt dieselbe CSV als Job `export.cost_center_journal` des [Spoolers](./spooler.md) und archiviert sie im [Datei-Explorer](./file-explorer.md) unter `export/cost-centers` (signierte Registry, Speicherschlüssel `{tenant}/{year}/{timestamp}-{hash}-{name}`), und zwar unter dem exportierten Mandanten oder bei `viewTenantId=all` unter dem anfragenden Mandanten. Die Konsole nutzt den Spooler-Export; die `GET`-Route bleibt für API-Clients bestehen und wird nicht archiviert.

Jede Buchung zeigt ihren Quellbeleg (`sourceType`, `sourceId`, `sourceLineId`, `documentNumber`), ihren Geschäftspartner (Kunde oder Lieferant) und wie ihre Kostenstelle ermittelt wurde (`origin`). Nicht zugeordnete Buchungen sind eine offene Aufgabe: Legen Sie Standardzuordnungen (oder einen Mandanten-Standard) fest und bauen Sie den Zeitraum [neu auf](#neuaufbau).

## Statistiken

`GET statistics` (Zeitraum, optional eine Kostenstelle einschließlich untergeordneter Kostenstellen oder `unassigned`) liefert:

- **Kennzahlen:** Ertrag, Aufwand, Ergebnis, Marge, nicht zugeordneter Betrag und Anteil, Anzahl der Kostenstellen mit Buchungen, Budget für Ertrag / Aufwand im Zeitraum und Budgetauslastung (tatsächlicher Aufwand budgetierter Kostenstellen / budgetierter Aufwand);
- monatliche **Zeitreihen** für Ertrag, Aufwand und Ergebnis;
- Aufschlüsselungen **nach Kostenstelle**, **nach Quelle** und **nach Herkunft** (Betrag und Anzahl der Buchungen);
- **nach Mandant** in der Ansicht „Alle Mandanten“;
- **Plan/Ist-Vergleich** pro budgetierter Kostenstelle;
- **kalkulierte interne Arbeitskosten** (`labour`, nur für Administratoren, sonst `null`; PATs benötigen zusätzlich `employee_profile:admin`): Projektarbeit und Fahrzeiten zu den internen Stundenkostensätzen der Mitarbeitenden ([Mitarbeiterprofile](./employee-profiles.md#interner-stundenkostensatz)), pro Monat und pro Kostenstelle (die dem Projekt zugeordnete Kostenstelle, sonst der Mandanten-Standard), dazu `resultAfterLabour` (Ergebnis abzüglich Arbeitskosten).

Interne Arbeitskosten werden **nur kalkuliert, nie gebucht**: Sie erzeugen keine Zeilen im Kostenstellenbuch, keine Journalbuchungen und keine DATEV-Daten und sind nicht Teil von Ertrag, Aufwand oder Ergebnis.

`GET summary` liefert die Kopfzahlen der Kostenstellenseiten: Anzahl der (aktiven) Kostenstellen, ob ein Mandanten-Standard existiert, aktive Umlageschlüssel, Ertrag / Aufwand / Ergebnis im Zeitraum und die nicht zugeordneten Buchungen.

## Budgets

Budgets legen Sie pro Kostenstelle und **Jahr** fest (`PUT {id}/budgets/{year}`, Jahre 2000 bis 2100), jeweils mit einem Ertrags- und einem Aufwandsplan. Statistiken rechnen sie **anteilig** auf die Monate des gewählten Zeitraums um (angebrochene Monate zählen als volle Monate: Ein Zeitraum von März bis Mai zeigt 3/12 des Jahresbudgets). Die Istwerte schließen untergeordnete Kostenstellen ein. Die Kostenstellenliste zeigt das Budget des Jahres, in dem der Zeitraum endet.

## Umbuchungen

Eine **Umbuchung** verschiebt einen Ertrags- oder Aufwandsbetrag von einer Kostenstelle auf eine andere, etwa um eine falsch zugeordnete Rechnung zu korrigieren, ohne sie selbst anzufassen: Die Quelle erhält `-amount`, das Ziel `+amount`, beide zum gewählten Datum mit der Herkunft `manual`. `POST reallocations/{groupId}/reverse` bucht die Gegenbuchungen (zum ursprünglichen Datum); eine stornierte Umbuchung lässt sich nicht erneut stornieren.

## Umlageschlüssel

Ein **Umlageschlüssel** verteilt die **Aufwände eines Monats** einer sendenden Kostenstelle prozentual auf empfangende Kostenstellen, typischerweise von Gemeinkosten- oder Hilfskostenstellen auf Hauptkostenstellen.

- Pro Sender gibt es **einen aktiven Schlüssel**. Empfänger sind eindeutig, der Sender kann nicht seine eigene Umlage empfangen, und die Anteile (bis zu 4 Nachkommastellen) müssen **zusammen 100 % ergeben**.
- Basis sind die Netto-Aufwandsbuchungen des Senders im Monat. **Stufenleiter:** Umlagen, die der Sender über andere Schlüssel erhalten hat, zählen zu seiner Basis; seine eigenen ausgehenden Umlagen nicht.
- Ein Lauf bucht `-base` auf den Sender und den Anteil jedes Empfängers (Verteilung nach größtem Rest in Cent, damit die Anteile immer aufgehen) als Aufwand mit der Herkunft `allocation`, datiert auf den **letzten Tag des Monats**.
- `POST allocation-keys/{id}/preview` zeigt Basis und Aufteilung für einen Zeitraum, ohne zu buchen; `POST allocation-keys/{id}/run` bucht sie. Pro Schlüssel und Zeitraum gibt es einen gebuchten Lauf: Stornieren Sie ihn (`POST allocation-runs/{id}/reverse`, Gegenbuchungen zum selben Datum), um den Zeitraum erneut laufen zu lassen, etwa nach verspäteten Lieferantenrechnungen. Ein Monat ohne Aufwände lässt sich nicht manuell umlegen.
- **Automatische Läufe:** Mit der Mandanteneinstellung `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN=true` bucht der Job `cost-center-allocation.coordinator` jeden aktiven Schlüssel des Mandanten für den **Vormonat** (`BILLING_COST_CENTER_ALLOCATION_CRON`, Standard `30 3 5 * *`, also am 5. um 03:30 Uhr in `BILLING_ACCOUNTING_TIMEZONE`; das lässt Zeit für verspätete Lieferantenrechnungen). Schlüssel, die für den Zeitraum bereits gebucht sind oder keine Aufwände haben, werden übersprungen.
- Schlüssel mit Läufen lassen sich nicht löschen; deaktivieren Sie sie stattdessen. Inaktive Schlüssel können nicht ausgeführt werden.

Ordnen Sie die Schlüssel bewusst, wenn Sender selbst Umlagen empfangen: Führen Sie zuerst die Schlüssel der vorgelagerten (Hilfs-)Kostenstellen aus, damit deren empfangene Umlagen in die Basis der nachgelagerten Kostenstellen einfließen.

## Neuaufbau

Standardzuordnungen werden beim Buchen eines Belegs aufgelöst. Eine geänderte Zuordnung oder ein geänderter Mandanten-Standard wirkt sich daher nur auf neue Buchungen aus. `POST rebuild` mit einem Zeitraum löst die **automatischen Buchungen** des Mandanten in diesem Zeitraum (nach Buchungsdatum) mit der heutigen Standardkette neu auf: Die Buchungen werden samt Idempotenz-Markierungen entfernt und die Belege erneut gebucht. **Umbuchungen und Umlageläufe bleiben erhalten**; Umlageläufe des Zeitraums müssen ggf. storniert und neu ausgeführt werden, weil sich ihre Basis geändert haben kann. Die Antwort lautet `{ removed, result }` (entfernte Buchungen und das Ergebnis der Nachbuchung).

## Mandanten

Kostenstellen, Zuordnungen, Budgets, Buchungen und Schlüssel gehören jeweils zu einem Mandanten. Jeder Schreibvorgang prüft, ob alle referenzierten Kostenstellen und Stammdaten zu diesem Mandanten gehören, und explizite Kostenstellen an Belegzeilen müssen im Mandanten des Belegs existieren (`400 Unknown cost center`).

Mit `TENANTS_ALLOW_GLOBAL_VIEWS` können freigegebene Mandanten `viewTenantId` übergeben:

- **eine andere Mandanten-ID:** Die Kostenrechnung dieses Mandanten lesen und schreiben;
- **`all`:** eine **schreibgeschützte** Zusammenfassung über alle Mandanten (Listen, Journal, Statistik mit Aufschlüsselung pro Mandant, Umlageschlüssel und -läufe). Schreibvorgänge und die Liste der Zuordnungsziele benötigen einen einzelnen Mandanten (`400` bei `all`).

Andere Mandanten erhalten `403` für jede `viewTenantId` außer ihrer eigenen. Journalbuchungen der Buchhaltung ohne Mandant (unternehmensweite Buchungen wie Abschlüsse oder Umsatzsteuerzahlungen) werden nicht übernommen.

## DATEV (KOST1 / KOST2)

Bei aktivierter Buchhaltung tragen Journalzeilen die **Kostenstellennummer** (`costCenter`): Erlöszeilen von Rechnungen werden nach Steuerschlüssel **und** Kostenstelle gruppiert, Zeilen von Lieferantenrechnungen und Wareneinsatzzeilen aus dem Lager erhalten die Kostenstelle ihrer Zeile bzw. ihres Artikels. Der DATEV-Buchungsstapel exportiert sie als **KOST1**. Zusammengefasste Exporte (alle Mandanten) tragen den **Mandanten in KOST2** (bisher KOST1). Informieren Sie Ihre Steuerberatung vor dem ersten Export nach dem Upgrade, falls sie KOST1 auswertet.

## Einstellungen und Umgebung

Einstellungskategorie **Kostenrechnung** in der Konsole (Bereich „Buchhaltung“; siehe [Umgebungskonfiguration](../deployment/environment-configuration.md#kostenrechnung)):

| Variable                                   | Geltung | Beschreibung                                                                                | Standard     |
| ------------------------------------------ | ------- | ------------------------------------------------------------------------------------------- | ------------ |
| `BILLING_COST_CENTER_ALLOCATION_AUTO_RUN`  | Mandant | Alle aktiven Umlageschlüssel automatisch für den Vormonat buchen                            | `false`      |
| `BILLING_COST_CENTER_ALLOCATION_CRON`      | Global  | Zeitplan des automatischen Umlage-Jobs (Neustart erforderlich)                              | `30 3 5 * *` |
| `BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS` | Global  | Intervall des Nachbuchungs-Jobs, der Belege auf Kostenstellen bucht (Neustart erforderlich) | `300000`     |

## Konsole

**Administration → Kostenstellen** (Gruppe „Finanzen“, Administratoren und Manager). Jede Seite zeigt zuerst die Bereichs-Tabs, dann eine seitenspezifische Übersichtsleiste und für Mandanten mit `TENANTS_ALLOW_GLOBAL_VIEWS` den Mandantenumschalter im Header:

| Seite                  | Übersichtsleiste                                                                                                                                                                     |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Kostenstellen          | Kennzahlen seit Jahresbeginn: aktive Kostenstellen, Ertrag, Aufwand, Ergebnis, nicht zugeordnetes Volumen, aktive Umlageschlüssel                                                    |
| Kostenstelle (Details) | Ertrag, Aufwand, Ergebnis, Marge, Aufwandsbudget, genutztes Budget                                                                                                                   |
| Journal                | Buchungen, Ertrag, Aufwand und Ergebnis über den gesamten Filter                                                                                                                     |
| Statistiken            | Ertrag, Aufwand, Ergebnis, Marge, nicht zugeordneter Anteil, genutztes Budget                                                                                                        |
| Umlagen                | Aktive Schlüssel, gebuchte Läufe, automatische Läufe, zuletzt umgelegter Zeitraum                                                                                                    |
| Zuordnungen            | Pro Datensatztyp (Tarife, Addons, Projekte, Lagerartikel, Lieferanten): mit Standardkostenstelle / alle Datensätze; die Leiste bleibt beim Wechsel des Datensatztyp-Tabs unverändert |

| Seite                  | Inhalt                                                                                                                                                                                                                                                                                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kostenstellen          | Hierarchie mit Zahlen des Zeitraums (eigene und einschließlich untergeordneter Kostenstellen) und jährlichem Aufwandsbudget; Statistikleiste (Ertrag und Aufwand pro Monat, pro Kostenstelle, Zuordnungsqualität); Anlegen, Bearbeiten, Löschen; **Neue Belege jetzt buchen** (Nachbuchung) und **Zeitraum neu aufbauen** |
| Kostenstelle (Details) | Stammdaten, Kennzahlen (Ertrag, Aufwand, Ergebnis, Marge, Budget und dessen Auslastung), Monats- und Ergebnisdiagramme, Quellen, Budgets pro Jahr, Standardzuordnungen, untergeordnete Kostenstellen, Buchungen                                                                                                           |
| Journal                | Alle Buchungen mit Filtern (Kostenstelle oder nicht zugeordnet, Typ, Quelle, zugeordnet durch, Zeitraum), Summen des Zeitraums, CSV-Export (über den Spooler, automatisch heruntergeladen, archiviert unter `export/cost-centers`), manuelle Umbuchungen und deren Stornierung                                            |
| Statistiken            | Kennzahlen und ein Diagrammraster: Ertrag und Aufwand pro Monat, Ergebnis und kumuliertes Ergebnis, Volumen nach Quelle, Zuordnungsqualität, pro Kostenstelle, pro Mandant (zusammengefasste Ansicht) sowie Plan/Ist-Vergleich                                                                                            |
| Umlagen                | Umlageschlüssel mit Anteilen, Vorschau und Buchung pro Monat, gebuchte Läufe (manuell oder automatisch) und deren Stornierung                                                                                                                                                                                             |
| Zuordnungen            | Standardkostenstelle pro Tarif, Addon, Projekt, Lagerartikel und Lieferant; inaktive Datensätze tragen ein Badge **Inaktiv**                                                                                                                                                                                              |

Belegformulare: Manuelle Rechnungszeilen und Lieferantenrechnungszeilen haben ein optionales Feld **Kostenstelle (intern)**; die manuelle Journalbuchung der Buchhaltung hat eine Kostenstelle pro Zeile (gespeichert als deren Nummer, DATEV KOST1).

Die Auswahlfelder für Kostenstellen sind **Typeaheads** (Suche nach Nummer oder Name): Rechnungszeilen, Lieferantenrechnungszeilen, Standardzuordnungen, Umbuchung von / nach, Sender und Empfänger der Umlage sowie die übergeordnete Kostenstelle.

Der CSV-Export des Journals läuft über den [Spooler](./spooler.md) (zusätzlich ist `spooler:admin` erforderlich): Die Seite lädt die Datei automatisch herunter, sobald der Job abgeschlossen ist. Job und Datei bleiben auf der Spooler-Seite, bis die Aufbewahrungsregel sie entfernt, und die CSV wird im Datei-Explorer unter `export/cost-centers` archiviert.

## Webhooks

Schreibvorgänge veröffentlichen Webhook-Events im Kontext des beschriebenen Mandanten: `cost_center.created`, `cost_center.updated`, `cost_center.deleted`, `cost_center.budget.saved`, `cost_center.budget.deleted`, `cost_center.assignment.updated`, `cost_center.reallocation.booked`, `cost_center.reallocation.reversed`, `cost_center.allocation_key.created`, `cost_center.allocation_key.updated`, `cost_center.allocation_key.deleted`, `cost_center.allocation.booked` (manuelle und automatische Läufe, `trigger` in der Payload) und `cost_center.allocation.reversed`. Die Buchungen der Belege selbst lösen keine Events aus; abonnieren Sie stattdessen die Beleg-Events (`invoice.issued`, …).

## API

Basispfad `/api/admin/billing/cost-centers`, Rolle Administrator oder Manager und PAT-Scope **`cost_centers:admin`** (siehe [Authentifizierung](./authentication.md#scope-modell)). Jede Route akzeptiert das optionale `viewTenantId` (als Query-Parameter bei Lese- und Löschvorgängen, im Body bei anderen Schreibvorgängen).

| Bereich     | Routen                                                                                                                                                                                                                                                                                                                                         |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stammdaten  | `GET /` (`from`, `to`, `search`, `activeOnly`), `GET summary` (`from`, `to`), `GET {id}`, `POST /`, `POST {id}` (Aktualisieren), `DELETE {id}`                                                                                                                                                                                                 |
| Budgets     | `PUT {id}/budgets/{year}`, `DELETE {id}/budgets/{year}`                                                                                                                                                                                                                                                                                        |
| Zuordnungen | `GET assignment-targets/coverage` (Datensätze und Zugeordnete pro Typ, ein Mandant), `GET assignment-targets` (`targetType`, `search`, `costCenterId`, `limit`, `offset`; Einträge mit `active`, Seite mit `total` und `assigned`), `POST assignments` (`{ targetType, targetId, costCenterId }`, `costCenterId: null` entfernt die Zuordnung) |
| Journal     | `GET bookings`, `GET bookings/export` (`from`, `to`, `costCenterId`, `direction`, `sourceType`, `origin`, `search`, `limit` bis 500, `offset`), `POST bookings/export/spool` (gleiche Filter als JSON-Body, `202` Spooler-Job, Scopes `cost_centers:admin` + `spooler:admin`), `POST reallocations`, `POST reallocations/{groupId}/reverse`    |
| Statistik   | `GET statistics` (`from`, `to`, `costCenterId`); `labour` nur für Administratoren                                                                                                                                                                                                                                                              |
| Umlagen     | `GET allocation-keys`, `POST allocation-keys`, `POST allocation-keys/{id}` (Aktualisieren), `DELETE allocation-keys/{id}`, `POST allocation-keys/{id}/preview`, `POST allocation-keys/{id}/run`, `GET allocation-runs` (`keyId`), `POST allocation-runs/{id}/reverse`                                                                          |
| Wartung     | `POST sync`, `POST rebuild` (`{ from, to }`)                                                                                                                                                                                                                                                                                                   |

Belegzeilen:

- Manuelle Rechnungen: `costCenterId` pro Position (Anlegen, Aktualisieren, Ausstellen); die Admin-Detailansicht liefert `lineCostCenterIds` (explizite Kostenstelle pro Zeile, in Zeilenreihenfolge).
- Lieferantenrechnungen: `costCenterId` pro Position, in den Positionen der Detailansicht zurückgegeben; optional `vehicleId` pro Zeile (die Kostenstelle des Fahrzeugs ist direkt nach einer expliziten Angabe der Standard der Zeile).
- [Fuhrpark](./vehicles.md): `costCenterId` an Fahrzeugen (Standard, Zuordnungsziel `vehicle`) und an Tankbuchungen (explizit).

Zuordnungsziele: Jeder Eintrag trägt `active` (Tarife, Addons und Lagerartikel können inaktiv sein; Projekte und Lieferanten sind immer `true`); die Seite trägt `assigned`, die Anzahl der Datensätze im Filter mit Standardkostenstelle (neben `total`).

Die vollständigen Request- und Response-Schemas stehen in der OpenAPI-Spezifikation (Tag `CostAccounting`).

## Einschränkungen

- Belege in Fremdwährung werden erst gebucht, wenn ein Wechselkurs zu ihrem Datum vorliegt (EZB-Kurse decken die wichtigsten Währungen ab; andere benötigen einen manuellen Kurs).
- Buchungen entstehen durch den **Nachbuchungs-Job** (standardmäßig alle 5 Minuten) oder nach **Neue Belege jetzt buchen**, nicht in derselben Transaktion wie der Beleg.
- Gutschriften und Inkassoprovisionen werden **anteilig** nach den gebuchten Kostenstellen der Rechnung aufgeteilt, nicht pro gutgeschriebener Zeile.
- Standardzuordnungen werden zum Buchungszeitpunkt aufgelöst; Änderungen wirken auf frühere Zeiträume erst nach einem [Neuaufbau](#neuaufbau).
- Journalbuchungen der Buchhaltung **ohne Mandant** (unternehmensweite Buchungen) werden übersprungen; Abschreibungszeilen tragen keine Kostenstelle und landen auf dem Mandanten-Standard.
- Bei der anteiligen Budgetberechnung zählen angebrochene Monate als volle Monate.

## Weiterführende Dokumentation

- [Buchhaltung](./accounting.md) – Journalzeilen, DATEV KOST1
- [Lieferantenrechnungen](./supplier-invoices.md) – Aktivierung und Lagerartikelzeilen
- [Lager](./inventory.md) – Wareneinsatz
- [Fahrzeuge und Fahrtenbuch](./vehicles.md) – Fahrzeugkostenstellen und Tankbuchungen
- [Mahnwesen und Inkasso](./dunning.md) – Inkassoprovision
- [Abrechnungsverwaltung](./billing-administration.md) – manuelle Rechnungen und DATEV-Export
- [Mandantenfähigkeit](./multi-tenancy.md) – `TENANTS_ALLOW_GLOBAL_VIEWS`
