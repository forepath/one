<!-- nav: Profil-Vertrauensscore -->

# Profil-Vertrauensscore

Administratoren können in Decabill für jedes Kunden-, Lieferanten- und Mitarbeiterprofil einen Vertrauensscore einsehen. Alle drei Arten verwenden dieselbe Skala und dieselbe Ampel, eine Stufe bedeutet also überall dasselbe. Der Score erscheint als Ampel in den Admin-Listen der Profile (Spalte _Vertrauen_) und im Kopfbereich der Profil-Detailseiten; der Tab Übersicht einer Detailseite zeigt die Aufschlüsselung nach Faktoren im Vertrauensscore-Bereich.

## Umfang

- **Zielgruppe:** Administratoren und Manager bei Kunden- und Lieferantenprofilen, nur Administratoren bei Mitarbeiterprofilen
- **Frontend-Routen:** `/administration/customer-profiles`, `/administration/supplier-profiles`, `/administration/employee-profiles` und ihre Detailseiten (`/administration/{customer|supplier|employee}-profiles/{profileId}/overview`)
- **REST-API:** `/admin/billing/{customer|supplier|employee}-profiles/{id}/trust-score`
- **Datenquelle:** Ausschließlich interne Abrechnungs-, Profil-, Konto-, Zeiterfassungs- und Fuhrparkdaten von Decabill

Die Self-Service-Routen für Kunden geben **keine** Daten zum Vertrauensscore aus. Kunden sehen auf ihrem [Dashboard](./dashboard-and-server-control.md#kontostatus) den Status ihres Kontos, der nach eigenen Regeln berechnet wird, aber nie den Score, seine Stufe oder seine Faktoren.

## So wird der Score berechnet

Jedes Profil startet mit einem Basiswert und erhält oder verliert dann Punkte durch Vertrauensfaktoren. Kunden werden nach ihrem Abrechnungsverhalten bewertet (Abonnements, Rechnungen, Zahlungsversuche, Bereitschaft zur automatischen Abrechnung, Mahnwesen und Inkasso, Widerrufe, Nachbestellungen), Lieferanten nach ihren Daten und den für sie gebuchten Rechnungen, Mitarbeiter nach ihren Aufzeichnungen (Zeiterfassung, Fuhrpark). Hinter Kunden und Mitarbeitern steht ein Konto; dessen Sicherheitszustand ergänzt die gemeinsamen Kontofaktoren.

| Schwellenwert | Stufe |
| ------------- | ----- |
| `>= 120`      | Grün  |
| `70-119`      | Gelb  |
| `< 70`        | Rot   |

| Konstante                | Wert       |
| ------------------------ | ---------- |
| Basiswert                | `100`      |
| Wertebereich             | `0-200`    |
| Gültigkeit des Snapshots | `1 Stunde` |

Ein gesperrtes Konto begrenzt die Stufe auf Rot, solange die Sperre besteht, unabhängig vom Score.

Maßgeblich für Gewichtungen und Obergrenzen ist `trust-score.constants.ts` in der Feature-Bibliothek des Billing Managers. Die Console zeigt die Faktoren anhand ihrer ID mit übersetzten Bezeichnungen an; die API liefert zusätzlich englische Texte in `label` und `description`.

## Implementierte Faktoren

### Kontofaktoren (Kunden und Mitarbeiter)

Provider `account_security`. Gilt, solange das Konto des Profils existiert.

| Faktor-ID                    | Punkte | Regel                                                                                                                                       |
| ---------------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `account_two_factor_enabled` | `+10`  | Das Konto meldet sich mit einem zweiten Faktor an (Authenticator-App, E-Mail-Code oder Sicherheitsschlüssel)                                |
| `account_email_confirmed`    | `+5`   | Die E-Mail-Adresse des Kontos ist bestätigt                                                                                                 |
| `account_email_unconfirmed`  | `-10`  | Die E-Mail-Adresse ist 7 Tage nach der Registrierung noch nicht bestätigt (gilt nicht für SSO-Konten)                                       |
| `account_failed_sign_ins`    | `-15`  | Aufeinanderfolgende fehlgeschlagene Passwort- oder Zweitfaktor-Versuche haben die Sperrschwelle erreicht (`>= 5`)                           |
| `account_locked`             | `-50`  | Das Konto wurde von einem Admin gesperrt; die Stufe bleibt Rot, solange die Sperre besteht (siehe [Authentifizierung](./authentication.md)) |

### Kundenfaktoren

Provider `internal_billing`.

| Faktor-ID                     | Punkte                   | Regel                                                                                                                                     |
| ----------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `base_score`                  | `+100`                   | Neutraler Ausgangswert für jedes Profil                                                                                                   |
| `profile_complete`            | `+10`                    | Das Abrechnungsprofil besteht die Vollständigkeitsprüfung von Decabill                                                                    |
| `active_or_past_subscription` | `+15`                    | Der Kunde hat mindestens ein aktives oder früheres Abonnement                                                                             |
| `multi_period_tenure`         | `+20`                    | Der Kunde hat mindestens zwei abgerechnete Abonnementrechnungen                                                                           |
| `on_time_payments`            | je `+5`, max. `5`        | Erfolgreiche Zahlungsversuche, die bis zum Fälligkeitsdatum der Rechnung abgeschlossen wurden                                             |
| `auto_billing_ready`          | `+10`                    | Automatische Abrechnung aktiviert und wiederverwendbare Zahlungsmethode hinterlegt                                                        |
| `no_withdrawal`               | `+10`                    | Es gibt eine Abonnementhistorie und keinen erfassten Widerruf                                                                             |
| `overdue_invoices`            | je `-15`, max. `5`       | Der Kunde hat aktuell offene oder überfällige Rechnungen                                                                                  |
| `dunning_level`               | `-5` pro Stufe, max. `3` | Höchste Mahnstufe der offenen (aktiven oder pausierten) Mahnfälle des Kunden zu überfälligen Rechnungen (siehe [Mahnwesen](./dunning.md)) |
| `collection_cases`            | je `-30`, max. `2`       | Rechnungen des Kunden, die jemals an das Inkasso übergeben wurden                                                                         |
| `failed_payments`             | je `-10`, max. `5`       | Es sind fehlgeschlagene Zahlungsversuche erfasst                                                                                          |
| `auto_payment_exhausted`      | `-20`                    | Mindestens eine Rechnung hat `auto_payment_status = exhausted` erreicht                                                                   |
| `product_withdrawal`          | `-25`                    | Ein Widerruf eines Abonnements wurde eingeleitet oder abgeschlossen                                                                       |
| `backorder_failures`          | je `-5`, max. `3`        | Es sind fehlgeschlagene Nachbestellungsversuche erfasst                                                                                   |
| `vat_id_invalid`              | `-25`                    | Geschäftskunde, dessen USt-IdNr. die Prüfung nicht bestanden hat (gleiche Regel wie bei Lieferanten)                                      |

### Lieferantenfaktoren

Provider `internal_supplier`. Lieferanten haben kein Konto; sie werden nach ihren Daten und den für sie gebuchten Lieferantenrechnungen bewertet.

| Faktor-ID                        | Punkte             | Regel                                                                                              |
| -------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------- |
| `supplier_profile_complete`      | `+10`              | Das Profil enthält die Daten, die zum Buchen und Bezahlen seiner Rechnungen nötig sind             |
| `supplier_vat_id_validated`      | `+10`              | Die USt-IdNr. des Lieferanten hat die Prüfung bestanden                                            |
| `supplier_contract_on_file`      | `+10`              | Mindestens ein Lieferantenvertrag ist erfasst                                                      |
| `supplier_tenure`                | `+20`              | Lieferantenrechnungen wurden in mindestens zwei verschiedenen Monaten gebucht                      |
| `supplier_documented_invoices`   | je `+5`, max. `5`  | Gebuchte Rechnungen, zu denen der Originalbeleg des Lieferanten hochgeladen ist                    |
| `supplier_vat_id_invalid`        | `-25`              | Die USt-IdNr. des Lieferanten hat die Prüfung nicht bestanden                                      |
| `supplier_identity_mismatch`     | je `-15`, max. `2` | Gebuchte Rechnungen, deren USt-IdNr. oder Land vom Profil abweicht (ein klassisches Betrugssignal) |
| `supplier_voided_invoices`       | je `-10`, max. `3` | Lieferantenrechnungen, die storniert werden mussten                                                |
| `supplier_undocumented_invoices` | je `-5`, max. `5`  | Gebuchte Rechnungen ohne Originalbeleg                                                             |

### Mitarbeiterfaktoren

Provider `internal_employee`, zusätzlich zu den Kontofaktoren.

| Faktor-ID                        | Punkte             | Regel                                                                                                                         |
| -------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| `employee_profile_complete`      | `+10`              | Name, Adresse und E-Mail des Mitarbeiters sind hinterlegt                                                                     |
| `employee_hourly_rate_set`       | `+5`               | Ein interner Stundenkostensatz ist hinterlegt (siehe [Mitarbeiterprofile](./employee-profiles.md#interner-stundenkostensatz)) |
| `employee_regular_time_tracking` | `+15`              | In mindestens 2 der letzten 3 Kalendermonate wurde Zeit erfasst                                                               |
| `employee_licence_valid`         | `+10`              | Die letzte Führerscheinkontrolle ist gültig und nicht überfällig, und der Führerschein ist nicht abgelaufen                   |
| `employee_licence_issue`         | `-20`              | Die letzte Führerscheinkontrolle ist fehlgeschlagen oder überfällig, oder der Führerschein ist abgelaufen                     |
| `employee_accidents`             | je `-10`, max. `3` | Unfälle als Fahrer mit eigener oder geteilter Schuld in den letzten 12 Monaten (siehe [Fahrzeuge](./vehicles.md))             |
| `employee_incomplete_trips`      | je `-5`, max. `3`  | Fahrten im Fahrtenbuch, denen noch Pflichtangaben fehlen                                                                      |

## Persistenzmodell

Decabill speichert einen denormalisierten Vertrauens-Snapshot in `billing_customer_profiles`, `billing_supplier_profiles` und `billing_employee_profiles`:

- `trust_score`
- `trust_level`
- `trust_score_updated_at`

Die Admin-Listen nutzen diesen Snapshot, damit die Seitennavigation durch die Profile günstig bleibt; Listen und Detailseiten aktualisieren Snapshots, die älter als die Gültigkeitsdauer sind. Der Detail-Endpoint für den Score (`GET …/trust-score`) liefert die vollständige Faktorenaufschlüsselung und berechnet sie nur neu, wenn der gespeicherte Snapshot veraltet ist (älter als 1 Stunde); `POST …/trust-score/recompute` berechnet immer neu und aktualisiert den Snapshot.

## Auslöser für die Neuberechnung

Der Score von Kunden wird nach diesen Änderungen in der Abrechnung automatisch aktualisiert:

- Ausstellen einer Rechnung, manuelles Setzen auf bezahlt/unbezahlt und Stornieren einer Rechnung
- erfolgreiche und fehlgeschlagene Zahlung
- Anlegen, Kündigen und Fortsetzen eines Abonnements sowie Beginn eines Widerrufs
- Aktivieren oder Deaktivieren der automatischen Abrechnung
- Hinterlegen einer Zahlungsmethode

Die Scores von Lieferanten und Mitarbeitern sowie kontobezogene Änderungen werden über Events aktualisiert, je Profil innerhalb von 2 Sekunden zusammengefasst:

| Event                                                                                                | Aktualisiert                                 |
| ---------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `supplier_invoice.*`, `supplier_profile.updated`                                                     | Den Lieferanten                              |
| `user.updated` (Sperren, Entsperren, Zurücksetzen des zweiten Faktors, beendete Sitzungen, Rolle, …) | Kunden- und Mitarbeiterprofil des Kontos     |
| `vat_id.validation_succeeded`, `vat_id.validation_failed`                                            | Kunden- und Mitarbeiterprofil des Kontos     |
| `time_entry.created`, `time_entry.updated`, `time_entry.deleted`                                     | Den Mitarbeiter (sonst das erfassende Konto) |
| `vehicle.trip.*`, `vehicle.accident.*`, `vehicle.licence_check.*`                                    | Die Profile des Fahrers                      |

Administratoren können eine Neuberechnung außerdem mit **Neu berechnen** im Vertrauensscore-Bereich einer Detailseite oder über die Endpoints für die Neuberechnung erzwingen.

## Admin-API

| Methode | Pfad                                                        | Zweck                                                                                              |
| ------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `GET`   | `/admin/billing/{kind}-profiles`                            | Liefert `trustScore`, `trustLevel` und `trustScoreUpdatedAt` in den Listeneinträgen                |
| `GET`   | `/admin/billing/{kind}-profiles/{id}`                       | Liefert den gespeicherten Vertrauens-Snapshot in der Admin-Detailansicht des Profils               |
| `GET`   | `/admin/billing/{kind}-profiles/{id}/overview`              | Kontext der Detailseite, darunter der Vertrauens-Snapshot (`trust`: `score`, `level`, `updatedAt`) |
| `GET`   | `/admin/billing/{kind}-profiles/{id}/trust-score`           | Liefert Score, Stufe und Faktorenaufschlüsselung (neu berechnet, wenn der Snapshot veraltet ist)   |
| `POST`  | `/admin/billing/{kind}-profiles/{id}/trust-score/recompute` | Erzwingt eine Neuberechnung und gibt die aktualisierten Details zurück                             |

`{kind}` ist `customer`, `supplier` oder `employee`. Die Routen verwenden Rolle und PAT-Scope ihres Controllers: `customer_profile:admin`, `supplier_profile:admin`, `employee_profile:admin` (Mitarbeiterprofile: nur mit Admin-Rolle). Neue PAT-Scopes gibt es nicht.

## Webhooks

Ändert sich die Ampelstufe eines Profils, veröffentlicht Decabill ein Webhook-Event für Administratoren:

| Event                          | Felder der Payload                                               |
| ------------------------------ | ---------------------------------------------------------------- |
| `customer_trust.level_changed` | `userId`, `profileId`, `previousLevel`, `level`, `score`         |
| `supplier_trust.level_changed` | `profileId`, `supplierNumber`, `previousLevel`, `level`, `score` |
| `employee_trust.level_changed` | `userId`, `profileId`, `previousLevel`, `level`, `score`         |

Die Events werden nur gesendet, wenn sich eine gespeicherte Stufe ändert, nicht bei der ersten Berechnung eines Profils. Sie enthalten weder Adressdaten noch andere personenbezogene Daten. Siehe [Webhooks](./webhooks.md).

## Erweiterbarkeit

Die Bewertungslogik nutzt eine Provider-Registry. Derzeit registriert Decabill die eingebauten Provider `internal_billing` (Kunden), `internal_supplier` (Lieferanten), `internal_employee` (Mitarbeiter) und `account_security` (Kunden und Mitarbeiter). Weitere Provider lassen sich später ergänzen, etwa für externe Bonitätssysteme, entfernte Adressprüfung oder andere Risikosignale, ohne die Admin-API oder das Snapshot-Modell ersetzen zu müssen.

## Siehe auch

- [Kundenprofile](./customer-profiles.md#detailseite)
- [Lieferantenprofile](./supplier-profiles.md#detailseite)
- [Mitarbeiterprofile](./employee-profiles.md#detailseite)
