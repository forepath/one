<!-- nav: Kunden-Vertrauensscore -->

# Kunden-Vertrauensscore

Administratoren können in Decabill für jedes Profil einen Vertrauensscore der Billing-Kunden einsehen. Der Score erscheint als Ampel in der Admin-Liste der Abrechnungsprofile; auf der Detailansicht des Profils zeigt ein Dialog die Aufschlüsselung nach Faktoren.

## Umfang

- **Zielgruppe:** Nur Administratoren
- **Frontend-Route:** `/administration/customer-profiles`
- **REST-API:** `/admin/billing/customer-profiles/{id}/trust-score`
- **Datenquelle:** Ausschließlich interne Abrechnungs- und Profildaten von Decabill

Die Self-Service-Routen für Kunden geben **keine** Daten zum Vertrauensscore aus.

## So wird der Score berechnet

Jedes Abrechnungsprofil startet mit einem Basiswert und erhält oder verliert dann Punkte durch Vertrauensfaktoren. Diese ergeben sich aus Abonnements, Rechnungen, Zahlungsversuchen, der Bereitschaft zur automatischen Abrechnung, Mahnwesen und Inkasso, Widerrufen und Nachbestellungen.

| Schwellenwert | Stufe |
| ------------- | ----- |
| `>= 120`      | Grün  |
| `70-119`      | Gelb  |
| `< 70`        | Rot   |

| Konstante                | Wert     |
| ------------------------ | -------- |
| Basiswert                | `100`    |
| Wertebereich             | `0-200`  |
| Gültigkeit des Snapshots | `1 hour` |

Maßgeblich für Gewichtungen und Obergrenzen ist `trust-score.constants.ts` in der Feature-Bibliothek des Billing Managers.

## Implementierte Faktoren

| Faktor-ID                     | Punkte                   | Regel                                                                                                                                     |
| ----------------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `base_score`                  | `+100`                   | Neutraler Ausgangswert für jeden Kunden                                                                                                   |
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

## Persistenzmodell

Decabill speichert einen denormalisierten Vertrauens-Snapshot in `billing_customer_profiles`:

- `trust_score`
- `trust_level`
- `trust_score_updated_at`

Die Admin-Liste nutzt diesen Snapshot, damit die Seitennavigation durch die Profile günstig bleibt. Der Detail-Endpoint für den Score berechnet die vollständige Faktorenaufschlüsselung neu und aktualisiert den gespeicherten Snapshot.

## Auslöser für die Neuberechnung

Der Vertrauensscore wird nach diesen Änderungen in der Abrechnung automatisch aktualisiert:

- Ausstellen einer Rechnung, manuelles Setzen auf bezahlt/unbezahlt und Stornieren einer Rechnung
- erfolgreiche und fehlgeschlagene Zahlung
- Anlegen, Kündigen und Fortsetzen eines Abonnements sowie Beginn eines Widerrufs
- Aktivieren oder Deaktivieren der automatischen Abrechnung
- Hinterlegen einer Zahlungsmethode

Administratoren können eine Neuberechnung außerdem im Detaildialog des Vertrauensscores oder über den eigenen Endpoint für die Neuberechnung erzwingen.

## Admin-API

| Methode | Pfad                                                          | Zweck                                                                                |
| ------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `GET`   | `/admin/billing/customer-profiles`                            | Liefert `trustScore`, `trustLevel` und `trustScoreUpdatedAt` in den Listeneinträgen  |
| `GET`   | `/admin/billing/customer-profiles/{id}`                       | Liefert den gespeicherten Vertrauens-Snapshot in der Admin-Detailansicht des Profils |
| `GET`   | `/admin/billing/customer-profiles/{id}/trust-score`           | Berechnet Score, Stufe und Faktorenaufschlüsselung neu und gibt sie zurück           |
| `POST`  | `/admin/billing/customer-profiles/{id}/trust-score/recompute` | Erzwingt eine Neuberechnung und gibt die aktualisierten Details zurück               |

## Webhooks

Ändert sich die Ampelstufe, veröffentlicht Decabill ein Webhook-Event für Administratoren:

- `customer_trust.level_changed`

Felder der Payload:

- `userId`
- `profileId`
- `previousLevel`
- `level`
- `score`

Das Event enthält weder Adressdaten des Abrechnungsprofils noch andere personenbezogene Daten.

## Erweiterbarkeit

Die Bewertungslogik nutzt eine Provider-Registry. Derzeit registriert Decabill den eingebauten Provider `internal_billing`. Weitere Provider lassen sich später ergänzen, etwa für externe Bonitätssysteme, entfernte Adressprüfung oder andere Risikosignale, ohne die Admin-API oder das Snapshot-Modell ersetzen zu müssen.
