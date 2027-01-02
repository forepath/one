<!-- nav: Mitarbeiterprofile -->

# Mitarbeiterprofile

Personaldaten der Admin- und Manager-Konten eines Mandanten: Personalnummer, Name, Postanschrift und Kontaktdaten. Admins verwalten sie unter **Administration → Personal → Mitarbeitende** (`/administration/employee-profiles`).

## Übersicht

Kundenprofile beschreiben ein Konto als **Kunde** (Benutzermodus). Auch Admins und Manager können ein Kundenprofil für ihre eigenen Bestellungen haben. Ein Mitarbeiterprofil beschreibt dasselbe Konto als **Mitarbeitende** und ist unabhängig vom Kundenprofil:

- Pro Admin- oder Manager-Konto gibt es ein Mitarbeiterprofil. Ein normaler Benutzer kann keines erhalten (`400`).
- Beim Anlegen vergibt der Billing Manager eine schreibgeschützte **Personalnummer** `EMP-######`. Sie hat einen eigenen Zähler (`billing_employee_number_sequences`), getrennt von Kunden- (`CUS-`) und Lieferantennummern (`SUP-`), im selben Nummernbereich (`TENANTS_SHARED_NUMBERS`). Nummern werden nie neu vergeben, auch nicht nach dem Löschen. Siehe [Nummernkreise](./numbering.md).
- Felder: Vor- und Nachname, Adresszeilen, Postleitzahl, Ort, Bundesland, Land, E-Mail, Telefon, **Sprache** (bevorzugte Ausgabesprache `en` / `de` für Dokumente und E-Mails an den Mitarbeiter, etwa Ausleihbelege, sowie für Konto-E-Mails; außerdem die Standardsprache zu unterzeichnender Dokumente, bei denen der Mitarbeiter die erste Partei ist; leer = Standardsprache des Mandanten, mit der Console-Sprache vorausgefüllt, siehe [Dokumentsprachen](./document-languages.md)) sowie benutzerdefinierte Daten, die nur Admins sehen. Reine Kundendaten (Firma, USt-IdNr., Währung, Zahlungsmethoden, Mahnwesen) gehören nicht dazu; Mitarbeiter haben einen eigenen Vertrauensscore (siehe [Profil-Vertrauensscore](./customer-trust-score.md)).
- Das Profil behält seinen eigenen Mandanten. Wird das Konto zum normalen Benutzer herabgestuft oder gelöscht, bleibt das Profil bestehen und wird als **Ehemalig** angezeigt. Admins löschen es von Hand, sobald es nicht mehr benötigt wird.

## Console

- **Obere Leiste.** Im Admin-Modus zeigt das Nummern-Badge in der oberen Leiste die **Personalnummer** des angemeldeten Admins oder Managers (dasselbe Badge, Klick kopiert die Nummer). Im Benutzermodus zeigt es weiterhin die Kundennummer. Fehlt das passende Profil, erscheint kein Badge.
- **Seite „Mitarbeitende“** (nur Admins; Manager sehen weder den Navigationseintrag noch können sie die Seite öffnen). Dieselbe Datenliste wie bei den Kunden: Suche, Seitenumbruch, Massenlöschung und die Kontextmenü-Aktionen **Benutzerdefinierte Daten**, **Bearbeiten**, **Stunden neu bewerten**, **Löschen** und **ID kopieren**. Spalten: Vollständigkeitsstatus, Mitarbeiter/in, Personalnummer, Konto (Login-E-Mail), Rolle (mit dem Badge **Ehemalig**), Kontakt-E-Mail und **Interner Satz**. Beim Anlegen eines Profils wählen Sie ein Admin- oder Manager-Konto aus; das Formular enthält die Felder für den internen Satz (Satz, Währung, Sätze in anderen Währungen).
- **Aufgabenzentrale.** Admins sehen die Aufgabe **Unvollständige Mitarbeiterprofile** (`decabill.employees.incomplete`): Admin- und Manager-Konten ohne Mitarbeiterprofil oder mit fehlendem Namen, fehlender E-Mail oder fehlender Postanschrift. Siehe [Aufgabenzentrale](./action-center.md).
- **Verleih aus dem Lager.** Beim Verleih an ein Admin- oder Manager-Konto nutzt Decabill das Mitarbeiterprofil: Der Entleiher wird mit Name und Personalnummer erfasst (das Verleih-PDF zeigt „Staff, EMP-…“). Ohne Mitarbeiterprofil gilt das bisherige Verhalten (Kundenprofil, dann E-Mail). Siehe [Lager](./inventory.md).
- **Fuhrpark.** Hat eine Fahrt, ein Unfall oder eine Führerscheinkontrolle ein Fahrerkonto, aber keinen eingetippten Fahrernamen, zeigen die Fahrtenbuch- und Unfall-PDFs sowie die Führerscheinkontrollen den Namen aus dem Mitarbeiterprofil (sonst die Login-E-Mail).

## Detailseite

Ein Klick auf eine Zeile der Seite „Mitarbeitende“ öffnet die Detailseite des Mitarbeiters unter `/administration/employee-profiles/{profileId}/{tab}` (nur Admins; der Tab ist Teil der URL). **Bearbeiten** bleibt im Zeilenmenü der Liste und ist zusätzlich eine Aktion im Kopfbereich der Seite. Die Liste zeigt außerdem die Spalte _Vertrauen_.

- **Kopfbereich.** Link zurück zur Liste, Badge mit der Personalnummer, Vertrauens-Badge (siehe [Profil-Vertrauensscore](./customer-trust-score.md)) und Konto-Badges (_Konto gesperrt_, _Kein Konto_, _Ehemaliger Mitarbeiter_). Schnellaktionen: **ID kopieren**, **Benutzerdefinierte Daten**, **Bearbeiten**, **Kosten neu bewerten** und **Löschen**, mit den Dialogen und Bestätigungen der Liste.
- **Tab Übersicht.** Kennzahlen-Karten (Stunden der letzten 3 Monate, interne Kosten der letzten 12 Monate, aktive Projekte, gefahrene Kilometer und Unfälle der letzten 12 Monate, nächste Führerscheinkontrolle), die Profildetails, der Vertrauensscore-Bereich (Score, Ampel, Aufschlüsselung nach Faktoren mit übersetzten Bezeichnungen, **Neu berechnen**), der Konto-Bereich (siehe [Kontoaktionen](#kontoaktionen)) und ein Diagramm der erfassten Stunden der letzten 12 Monate.
- **Tabs.** Zeiteinträge, Fahrten, Tanken, Unfälle, Führerscheinkontrollen, Ausleihen und Dokumente zeigen die Datensätze des Mitarbeiters mit den Aktionen der passenden Seiten, der Mitarbeiter als Mitarbeiter, Fahrer oder Ausleiher vorbelegt (keine Auswahl): Zeiteinträge lassen sich anlegen (Projekt im Dialog wählen), bearbeiten und löschen, solange sie nicht abgerechnet sind; Fahrten, Tankbelege und Unfälle nutzen die Fuhrpark-Listen mit Anlegen, Bearbeiten, Stornieren und Löschen; Führerscheinkontrollen lassen sich erfassen und löschen; Ausleihen lassen sich anlegen (Artikel wählen, dann der Ausleih-Dialog) und zurückgeben, ihre Belege herunterladen; Dokumente lassen sich erstellen.

| Methode | Pfad                                                 | Zweck                                                                                                                                                |
| ------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET     | `/admin/billing/employee-profiles/{id}/overview`     | `profileId`, `userId`, `trust` (`score`, `level`, `updatedAt`), `account` und `counts`                                                               |
| GET     | `/admin/billing/employee-profiles/{id}/time-entries` | Projektzeiteinträge des Mitarbeiters, neueste zuerst (`limit`, Standard 25, `offset`, optional `from` / `to`), als `{ items, total, limit, offset }` |

Beide erfordern die Admin-Rolle und `employee_profile:admin`. `account` ist `null`, wenn das Konto nicht mehr existiert, und fehlt bei persönlichen Zugriffstoken ohne `users:admin`. Die Fuhrpark-Tabs nutzen die Admin-Listen des Fuhrparks, gefiltert nach Fahrer (`driverUserId`, siehe [Fahrzeuge und Fahrtenbuch](./vehicles.md#api)).

## Kontoaktionen

Der Konto-Bereich im Tab Übersicht zeigt das Konto des Mitarbeiters (Anmelde-E-Mail, Rolle, Status, E-Mail bestätigt, Methoden der Zwei-Faktor-Authentifizierung, aktive Sitzungen, letzte Aktivität, fehlgeschlagene Anmeldungen, Registrierungsdatum) und bietet im Authentifizierungsmodus `users` dieselben bestätigten Kontoaktionen wie Kundenprofile: **Sperren** / **Entsperren**, **Überall abmelden**, **Authenticator zurücksetzen**, **Sicherheitsschlüssel entfernen**, **E-Mail bestätigen**, **Rolle ändern** (nur Admins) und **Konto löschen**. Ihre Wirkung beschreibt [Kundenprofile: Kontoaktionen](./customer-profiles.md#kontoaktionen).

Wird das Konto zum normalen Benutzer herabgestuft, erscheint ein zusätzlicher Hinweis: Das Mitarbeiterprofil bleibt erhalten und wird als **Ehemalig** angezeigt. Das Löschen des Kontos wird mit `409` abgelehnt, solange Rechnungen, Abonnements oder DNS-Domains darauf verweisen. Ein gelöschtes Konto behält sein Mitarbeiterprofil (angezeigt als **Ehemalig**).

## Gleichzeitige Änderungen

Liste und Detailseite zeigen Änderungen anderer Personen von selbst. Nur vollwertige Administratoren erhalten diese Hinweise. Offene Dialoge behalten das Eingegebene. Hat jemand anderes den Mitarbeiter inzwischen gespeichert, zeigt die Konsole beide Stände, bevor etwas gespeichert wird. API-Clients senden `version` (bei benutzerdefinierten Daten `customDataVersion`) im Header `X-Entry-Version` und erhalten **409** mit dem gespeicherten Profil. Ohne den Header gilt die letzte Änderung. Stundenkostensätze in anderen Währungen gehören nicht zur Version.

## Interner Stundenkostensatz

Ein Mitarbeiterprofil kann den **internen Stundenkostensatz** (netto) der Person enthalten: Was eine Stunde dieser Person das Unternehmen kostet. Es handelt sich um Personaldaten, die wie das Profil nur Admins sehen; sie werden nie abgerechnet oder gebucht.

| Feld                     | Beschreibung                                                                                    |
| ------------------------ | ----------------------------------------------------------------------------------------------- |
| `hourlyCostRateNet`      | Satz pro Stunde (netto, höchstens 4 Nachkommastellen); `null` entfernt ihn                      |
| `hourlyCostRateCurrency` | Währung des Satzes (Standard: die funktionale Währung des Mandanten)                            |
| `hourlyCostRatePrices`   | Explizite Sätze in anderen Währungen (`[{ currency, amount }]`, Zieltyp `employee_hourly_rate`) |

Projektzeiteinträge (nach `employeeUserId`, sonst nach dem erfassenden Konto) und Dienstreisen (nach Fahrer) werden mit dem Satz ihres Tages in der funktionalen Währung des Mandanten bewertet: mit dem expliziten Satz in dieser Währung, sonst mit dem zum Wechselkurs dieses Tages umgerechneten Satz (EZB-Kurse werden auch abgerufen, wenn die Währung eines Satzes nicht EUR ist). Der Wert wird in der Zeile eingefroren, sodass eine spätere Satzänderung bereits bewertete Stunden nicht überschreibt. Nach einer Korrektur setzt **Stunden neu bewerten** (`POST …/{id}/revalue`, optional mit den Tagen `from` / `to`) die Zeilen der Person im Zeitraum zurück, bewertet sie neu und gibt `{ cleared, valued }` zurück. Zeilen ohne Satz bleiben unbewertet; der Nachhol-Job der Kostenstellen versucht es später erneut.

Die Werte fließen in die internen Kostenkennzahlen der [Projektstatistiken](./projects.md#statistik), der [Admin-Übersicht](./admin-overview.md), der [Fuhrparkstatistiken](./vehicles.md#statistik) und in die kalkulierten Arbeitskosten der [Statistiken der Kostenrechnung](./cost-accounting.md#statistiken) ein; alle davon sehen nur Admins.

## API

### Eigenes Profil

| Methode | Pfad                | Zweck                                           |
| ------- | ------------------- | ----------------------------------------------- |
| GET     | `/employee-profile` | Das Mitarbeiterprofil des Aufrufers oder `null` |

Nur Admins und Manager (`@UsersRoles(ADMIN, MANAGER)`); nur lesend. PAT-Scope: `employee_profile:admin`.

### Administration (nur Admins)

| Methode | Pfad                                                          | Zweck                                                                  |
| ------- | ------------------------------------------------------------- | ---------------------------------------------------------------------- |
| GET     | `/admin/billing/employee-profiles`                            | Paginierte Liste (`limit` bis 200, `offset`, `search`)                 |
| GET     | `/admin/billing/employee-profiles/{id}`                       | Details einschließlich `numberScope` und entschlüsselter `customData`  |
| POST    | `/admin/billing/employee-profiles`                            | Für `userId` anlegen (Admin- oder Manager-Konto; `409`, wenn vergeben) |
| POST    | `/admin/billing/employee-profiles/{id}`                       | Felder aktualisieren (`''` leert ein Feld)                             |
| DELETE  | `/admin/billing/employee-profiles/{id}`                       | Löschen                                                                |
| POST    | `/admin/billing/employee-profiles/{id}/revalue`               | Die Stunden der Person in einem Zeitraum neu bewerten (`from`, `to`)   |
| GET     | `/admin/billing/employee-profiles/{id}/overview`              | Kontext der Detailseite (siehe [Detailseite](#detailseite))            |
| GET     | `/admin/billing/employee-profiles/{id}/time-entries`          | Zeiteinträge des Mitarbeiters (`limit`, `offset`, `from`, `to`)        |
| GET     | `/admin/billing/employee-profiles/{id}/trust-score`           | Vertrauensscore und Faktorenaufschlüsselung                            |
| POST    | `/admin/billing/employee-profiles/{id}/trust-score/recompute` | Neuberechnung des Vertrauensscores erzwingen                           |
| POST    | `/admin/billing/employee-profiles/{id}/data`                  | Benutzerdefinierten Datenschlüssel hinzufügen (`409`, wenn vorhanden)  |
| POST    | `/admin/billing/employee-profiles/{id}/data/{key}`            | Benutzerdefinierten Datenschlüssel aktualisieren (`404`, wenn fehlend) |
| DELETE  | `/admin/billing/employee-profiles/{id}/data/{key}`            | Benutzerdefinierten Datenschlüssel löschen (`404`, wenn fehlend)       |

`@UsersRoles(ADMIN)`: Manager erhalten auch mit dem Scope `403`. PAT-Scope: `employee_profile:admin`. Nummer, Konto und Mandant werden nie aus einem Request übernommen; unbekannte Felder im Body werden abgelehnt (`400`).

Listen- und Detailantworten enthalten zusätzlich `userEmail`, `userRole` (aktuelle Rolle des Kontos; `null`, wenn es gelöscht wurde), `isFormer`, `hourlyCostRateNet`, `hourlyCostRateCurrency` und den Vertrauens-Snapshot (`trustScore`, `trustLevel`, `trustScoreUpdatedAt`); die Detailantwort zusätzlich `hourlyCostRatePrices`. Benutzerdefinierte Daten werden verschlüsselt gespeichert (AES-256-GCM, `ENCRYPTION_KEY`) und nur von den Detail- und Custom-Data-Routen zurückgegeben.

Die Suche nutzt den Billing-Suchindex (`employee-profiles`: Nummer, Namen, E-Mail, Ort, Land) mit SQL-Fallback, wie bei Kundenprofilen.

## Webhook-Events

- `employee_profile.created`, `employee_profile.updated`, `employee_profile.deleted`: `profileId`, `userId`, `employeeNumber`; `updated` enthält zusätzlich `changed` (die Namen der geänderten Felder; ein geänderter interner Satz, seine Währung oder seine Sätze pro Währung erscheinen als `hourlyCostRate`, nie der Wert). Keine Adress- oder Kontaktwerte.
- `employee_profile.custom_data_added`, `employee_profile.custom_data_updated`, `employee_profile.custom_data_deleted`: `profileId`, `userId`, `key` (nie der Wert).

Die Events sind mandantenbezogene Admin-Vorgänge (`client_id` entfällt) und werden nie an `GET`-Webhooks zugestellt. Siehe [Webhooks](./webhooks.md).

`employee_trust.level_changed` meldet eine geänderte Vertrauensstufe (`userId`, `profileId`, `previousLevel`, `level`, `score`; siehe [Profil-Vertrauensscore](./customer-trust-score.md#webhooks)).

## Weiterführende Themen

- [Kundenprofile](./customer-profiles.md)
- [Abrechnungsverwaltung](./billing-administration.md)
- [Authentifizierung: Manager-Rolle](./authentication.md#manager-rolle)
- [Nummernkreise](./numbering.md)
- [Profil-Vertrauensscore](./customer-trust-score.md)
