<!-- nav: Aufgabenzentrale -->

# Aufgabenzentrale

Die Aufgabenliste der Billing Console für Admins und Manager: Alle offenen nächsten Schritte des Mandanten (zu versendende Dokumente, nachzuverfolgende Zahlungen, unvollständige Profile, fehlgeschlagene Bereitstellungen, abzugleichende Buchungen, abzuschließende Einrichtung) werden automatisch gesammelt und live aktualisiert.

## Übersicht

Eine Glühbirne in der oberen Leiste (`bi-lightbulb`) zeigt die Anzahl offener To-dos als Badge. Sie öffnet die Aufgabenzentrale, eine Seitenleiste rechts unterhalb der oberen Leiste:

- Ab 1200 px Breite ist sie **angedockt** neben dem Inhalt, auf schmaleren Bildschirmen wird sie **eingeblendet** und überlagert den Inhalt. Sie verdeckt nie die obere Leiste und ist nie breiter als der Inhaltsbereich (die Navigationsleiste bleibt sichtbar). Ob sie geöffnet ist, merkt sich der jeweilige Browser.
- Oben stehen die **Empfohlenen nächsten Schritte** (hervorgehoben): Vorschläge zu Onboarding und Konfiguration, z. B. fehlende Unternehmensangaben.
- Darunter folgen die **To-dos pro Bereich** (Forderungen, Angebote, Dokumente, Verbindlichkeiten, Kunden, Abonnements, Lager, Buchhaltung, Fuhrpark, Mitarbeitende, Plattform). Jeder Typ bildet eine Zeile der Liste, abgetrennt durch einen Rahmen; mehrere Datensätze desselben Typs werden in dieser Zeile mit ihrer Anzahl zusammengefasst. **Alle anzeigen** klappt den Stapel in seine Datensätze auf (bis zu 25, der Rest auf der verlinkten Seite).
- **Öffnen** / **Einrichten** führt zur Seite des Typs, ein Datensatz zum Datensatz selbst (z. B. zur Abrechnungsseite, gefiltert nach der Rechnungsnummer). Wenn Sie ein To-do auswählen, wechselt die Console in den Modus der Zielseite, sodass Admins und Manager die Aufgabenzentrale auch im Benutzermodus nutzen können.
- Die Liste aktualisiert sich live ohne Neuladen. Die Glühbirne (oder Escape) schließt das Panel wieder; auf Smartphones schließt es sich zusätzlich nach der Auswahl eines To-dos.

Glühbirne und Seitenleiste sehen Admins und Manager in beiden Console-Modi (Benutzer- und Adminmodus), reguläre Benutzer nie. Kunden haben ihre eigene Aufgabenliste auf dem [Dashboard](./dashboard-and-server-control.md).

## To-dos

| Bereich           | Typ                                               | Bedingung                                                                                                                                            | Wer    |
| ----------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| Einrichtung       | `decabill.setup.issuer`                           | `BILLING_ISSUER_NAME`, `_VAT_ID`, `_ADDRESS_LINE1`, `_POSTAL_CODE` oder `_CITY` leer                                                                 | Admins |
| Einrichtung       | `decabill.setup.issuer_details`                   | `BILLING_ISSUER_EMAIL`, `_IBAN` oder `_BIC` leer                                                                                                     | Admins |
| Einrichtung       | `decabill.setup.accounting`                       | `BILLING_ACCOUNTING_ENABLED=true`, aber Voraussetzungen für die Buchhaltung fehlen                                                                   | Admins |
| Einrichtung       | `decabill.setup.accounting_currency`              | Mandanten mit gemeinsamen Büchern verwenden unterschiedliche Werte für `BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY` (Buchungen sind blockiert)           | Admins |
| Einrichtung       | `decabill.setup.datev`                            | DATEV-Export aktiviert, aber die DATEV-Konfiguration des Mandanten ist unvollständig                                                                 | Admins |
| Einrichtung       | `decabill.setup.first_customer`                   | Der Mandant hat noch kein Kundenprofil eines regulären Benutzers                                                                                     | Alle   |
| Einrichtung       | `platform.setup.email`                            | `SMTP_HOST` leer: Es werden keine E-Mails versendet                                                                                                  | Admins |
| Forderungen       | `decabill.invoices.unsent`                        | Nummeriert, nicht storniert, kein Entwurf und nicht versendet (ausgestellt ohne „Kunden benachrichtigen“)                                            | Alle   |
| Forderungen       | `decabill.invoices.credit_note_unsent`            | Stornierte nummerierte Rechnung, deren Gutschrift nicht versendet wurde                                                                              | Alle   |
| Forderungen       | `decabill.invoices.draft`                         | Rechnungsentwürfe                                                                                                                                    | Alle   |
| Forderungen       | `decabill.invoices.overdue`                       | Status `overdue`                                                                                                                                     | Alle   |
| Forderungen       | `decabill.invoices.auto_payment_exhausted`        | Offene Rechnungen, deren automatischer Einzug aufgegeben hat                                                                                         | Alle   |
| Forderungen       | `decabill.letters.attention`                      | Briefe, die der Postdienstleister nicht verarbeiten (`action_required`) oder nicht zustellen (`undeliverable`) konnte                                | Alle   |
| Forderungen       | `decabill.dunning.due`                            | Aktive Mahnfälle, deren nächste Mahnung fällig ist (Vorschläge zur Freigabe; vom Mahnwesen ausgeschlossene Kunden werden übersprungen)               | Alle   |
| Forderungen       | `decabill.dunning.ready_for_collection`           | Aktive Mahnfälle nach Ablauf der Frist der letzten Mahnstufe (plus Karenztage), bereit zur Übergabe an das Inkasso                                   | Alle   |
| Forderungen       | `decabill.dunning.notices_unsent`                 | Ausgestellte Mahnungen, die noch nicht versendet wurden, solange der Fall offen und die Rechnung unbezahlt ist                                       | Alle   |
| Forderungen       | `decabill.collection.failed`                      | Inkassofälle, die der Provider nicht übernehmen konnte (`failed`)                                                                                    | Alle   |
| Forderungen       | `decabill.collection.settled`                     | Offene Inkassofälle, deren Rechnung direkt ausgeglichen wurde (bezahlt, gutgeschrieben, abgeschrieben, storniert): schließen Sie diese               | Alle   |
| Angebote          | `decabill.offers.draft`                           | Angebotsentwürfe                                                                                                                                     | Alle   |
| Angebote          | `decabill.offers.unsent`                          | Finalisiert (`archived`), nicht versendet, nicht abgelaufen                                                                                          | Alle   |
| Angebote          | `decabill.offers.expiring`                        | Finalisiert und läuft innerhalb von 7 Tagen ab                                                                                                       | Alle   |
| Angebote          | `decabill.offers.fulfillment_failed`              | Positionen angenommener Angebote, deren automatische Umsetzung fehlgeschlagen ist                                                                    | Alle   |
| Dokumente         | `decabill.documents.awaiting_signature`           | Laufende Dokumente, bei denen der betrachtende Mitarbeiter zur Unterschrift eingeladen ist (jeder Eintrag ist nur für seinen Unterzeichner sichtbar) | Alle   |
| Dokumente         | `decabill.documents.expiring`                     | Laufende Dokumente, die innerhalb von 3 Tagen ablaufen                                                                                               | Alle   |
| Dokumente         | `decabill.documents.declined`                     | In den letzten 14 Tagen abgelehnte Dokumente                                                                                                         | Alle   |
| Verbindlichkeiten | `decabill.payables.draft`                         | Entwürfe von Lieferantenrechnungen                                                                                                                   | Alle   |
| Verbindlichkeiten | `decabill.payables.due`                           | Offene Lieferantenrechnungen, die innerhalb von 3 Tagen fällig oder bereits überfällig sind                                                          | Alle   |
| Verbindlichkeiten | `decabill.payables.missing_document`              | Ausgestellte Lieferantenrechnungen ohne hochgeladenen Originalbeleg                                                                                  | Alle   |
| Verbindlichkeiten | `decabill.suppliers.incomplete`                   | Lieferantenprofile ohne Namen oder Postanschrift                                                                                                     | Alle   |
| Mitarbeitende     | `decabill.employees.incomplete`                   | Admin- und Manager-Konten ohne Mitarbeiterprofil oder mit fehlendem Namen, fehlender E-Mail-Adresse oder Postanschrift                               | Admins |
| Kunden            | `decabill.customers.incomplete`                   | Unvollständige Kundenprofile von Kunden mit Geschäftsbeziehung (laufendes Abonnement oder offener Beleg)                                             | Alle   |
| Kunden            | `decabill.customers.vat_invalid`                  | USt-IdNr. von Kunden oder Lieferanten, deren Prüfung fehlgeschlagen ist                                                                              | Alle   |
| Abonnements       | `decabill.subscriptions.provisioning_failed`      | Fehlgeschlagene Server-Bereitstellung eines laufenden Abonnements                                                                                    | Alle   |
| Abonnements       | `decabill.subscriptions.server_deletion_failed`   | Server beendeter Dienste, die beim Anbieter nicht gelöscht werden konnten (kritisch; wird automatisch wiederholt)                                    | alle   |
| Abonnements       | `decabill.subscriptions.addon_failed`             | Fehlgeschlagene Add-ons eines laufenden Abonnements                                                                                                  | Alle   |
| Abonnements       | `decabill.subscriptions.config_change_failed`     | Die letzte Konfigurationsänderung eines laufenden Abonnements ist fehlgeschlagen                                                                     | Alle   |
| Abonnements       | `decabill.subscriptions.backorder_failed`         | Nachbestellungen, die nicht erfüllt werden konnten                                                                                                   | Alle   |
| Abonnements       | `decabill.subscriptions.services_suspended`       | Gesperrte Leistungen (durch einen Admin oder durch das Mahnwesen) von nicht gekündigten Abonnements (Info)                                           | Alle   |
| Abonnements       | `decabill.subscriptions.confirmation_pending`     | Tarifbestellungen, die auf die Bestätigung durch einen Admin warten (Tarife mit Bestätigungspflicht)                                                 | Alle   |
| Abonnements       | `decabill.services.antivirus_threats`             | Leistungen mit offenen Antivirus-Funden (nicht in Quarantäne oder gelöscht, nicht durch einen späteren vollständigen Scan überholt; Gefahr)          | Alle   |
| Abonnements       | `decabill.services.antivirus_scanner_down`        | Der residente Virenscanner läuft nicht, obwohl die Leistung den Daemon-Modus nutzt (Gefahr)                                                          | Alle   |
| Abonnements       | `decabill.services.antivirus_signatures_outdated` | Die Virensignaturen waren bei der letzten Erfassung älter als 3 Tage (Warnung)                                                                       | Alle   |
| Abonnements       | `decabill.services.reboot_required`               | Der Server muss neu gestartet werden, um Updates abzuschließen (Updates; Warnung)                                                                    | Alle   |
| Abonnements       | `decabill.services.security_updates_pending`      | Auf dem Server stehen Sicherheitsupdates aus (Updates, mit Anzahl; Warnung)                                                                          | Alle   |
| Abonnements       | `decabill.services.interconnect_link_down`        | Interconnect-Verbindungen des Servers sind unterbrochen (an einem der beiden Enden, mit Anzahl; Warnung)                                             | Alle   |
| Abonnements       | `decabill.services.app_installations_failing`     | Installationen des Application Stores auf dem Server sind fehlgeschlagen, brauchen Aufmerksamkeit oder sind gestoppt (mit Anzahl; Warnung)           | alle   |
| Abonnements       | `decabill.services.backups_failed`                | Das letzte Backup eines Plans ist fehlgeschlagen (Backups, mit Anzahl der Pläne; Gefahr)                                                             | alle   |
| Abonnements       | `decabill.services.backups_overdue`               | Ein Backup-Plan hatte doppelt so lange wie sein Intervall kein verwendbares Backup (Backups, mit Anzahl der Pläne; Warnung)                          | alle   |
| Abonnements       | `decabill.services.backups_no_target`             | Backups sind aktiv, aber der Kunde hat kein Backup-Ziel (Warnung)                                                                                    | alle   |
| Abonnements       | `decabill.services.alerts_active`                 | Kritische Alarme eines Services sind aktiv (Alarme, mit ihrer Anzahl; Gefahr)                                                                        | alle   |
| Abonnements       | `decabill.domains.order_failed`                   | Domain-Bestellungen, die der Registrar abgelehnt hat (Gefahr)                                                                                        | alle   |
| Abonnements       | `decabill.domains.renewal_failed`                 | Domains, die nicht verlängert werden konnten (Gefahr)                                                                                                | alle   |
| Abonnements       | `decabill.domains.order_blocked`                  | Domain-Bestellungen, die auf das Registrar-Konto des Betreibers warten, zum Beispiel wegen Guthaben, Zugangsdaten oder gesperrter Adresse (Gefahr)   | alle   |
| Abonnements       | `decabill.domains.zone_blocked`                   | Domains, deren DNS-Zone nicht angelegt werden konnte (Warnung)                                                                                       | alle   |
| Abonnements       | `decabill.domains.owner_unverified`               | Domains, deren Inhaber die Kontaktdaten noch nicht bestätigt hat (Warnung)                                                                           | alle   |
| Abonnements       | `decabill.domains.registrar_problem`              | Registrar-Konten des Betreibers mit einem Problem (Gefahr)                                                                                           | alle   |
| Abonnements       | `decabill.domains.registrar_balance_low`          | Das Guthaben bei einem Registrar liegt unter `BILLING_DOMAIN_MIN_BALANCE` (Warnung)                                                                  | alle   |
| Lager             | `decabill.orders.confirmation_pending`            | Bestellungen von Shop-Artikeln, die auf die Bestätigung durch einen Admin warten                                                                     | Alle   |
| Lager             | `decabill.inventory.withdrawal_pending`           | Entnahmeanforderungen, die auf eine Entscheidung warten                                                                                              | Alle   |
| Lager             | `decabill.inventory.awaiting_shipment`            | Entnommene Artikel mit Lieferadresse, die noch in keiner versendeten Sendung sind                                                                    | Alle   |
| Lager             | `decabill.inventory.lending_overdue`              | Offene Ausleihen nach ihrem Fälligkeitsdatum                                                                                                         | Alle   |
| Lager             | `decabill.inventory.low_stock`                    | Aktive Artikel, deren Bestand den Meldebestand erreicht oder unterschritten hat                                                                      | Alle   |
| Kostenrechnung    | `decabill.cost_centers.no_default`                | Es gibt Kostenstellen, aber keine ist als Standard festgelegt, sodass Buchungen ohne Zuordnung nicht zugeordnet bleiben                              | Alle   |
| Kostenrechnung    | `decabill.cost_centers.unassigned`                | Belege der letzten 90 Tage, die ohne Kostenstelle gebucht wurden (ein Eintrag pro Beleg)                                                             | Alle   |
| Fuhrpark          | `decabill.vehicles.maintenance_overdue`           | Aktive Wartungspunkte nicht abgegebener Fahrzeuge nach Fälligkeitsdatum oder Kilometerstand                                                          | Alle   |
| Fuhrpark          | `decabill.vehicles.maintenance_due`               | Aktive Wartungspunkte innerhalb ihrer Vorlauftage bzw. -kilometer                                                                                    | Alle   |
| Fuhrpark          | `decabill.vehicles.licence_check_due`             | Fahrer, deren letzte Führerscheinkontrolle innerhalb von 14 Tagen fällig, überfällig oder nicht `valid` ist                                          | Alle   |
| Fuhrpark          | `decabill.vehicles.trips_incomplete`              | Fahrtenbucheinträge mit fehlenden Pflichtfeldern (`incomplete`, z. B. importiert)                                                                    | Alle   |
| Fuhrpark          | `decabill.vehicles.accidents_open`                | Unfälle, die nicht `closed` sind (Info)                                                                                                              | Alle   |
| Buchhaltung       | `decabill.accounting.unbooked_documents`          | Seit dem Buchführungsbeginn ausgestellte oder stornierte Belege ohne Buchungssatz                                                                    | Alle   |
| Buchhaltung       | `decabill.accounting.posting_issues`              | Ungelöste Buchungsprobleme                                                                                                                           | Alle   |
| Buchhaltung       | `decabill.accounting.bank_unmatched`              | Gebuchte Bankumsätze ohne Zuordnung                                                                                                                  | Alle   |
| Buchhaltung       | `decabill.accounting.bank_suggested`              | Gebuchte Bankumsätze mit einem zu bestätigenden Zuordnungsvorschlag                                                                                  | Alle   |
| Buchhaltung       | `decabill.accounting.bank_import_failed`          | Fehlgeschlagene Bankimporte der letzten 30 Tage                                                                                                      | Alle   |
| Buchhaltung       | `decabill.accounting.vat_return_due`              | Entwürfe von Umsatzsteuer-Voranmeldungen abgelaufener Perioden (nur Mandanten mit globaler Ansicht, unternehmensweit)                                | Alle   |
| Buchhaltung       | `decabill.datev.export_failed`                    | DATEV-Läufe der letzten 30 Tage, deren letzter Versuch fehlgeschlagen ist                                                                            | Alle   |
| Plattform         | `platform.updates.available`                      | Ein neueres Release oder veraltete Instanzen (siehe [Anwendungsupdates](./application-updates.md))                                                   | Alle   |
| Plattform         | `platform.webhooks.failing`                       | Webhook-Endpunkte mit aufeinanderfolgenden Fehlern oder danach deaktiviert                                                                           | Alle   |
| Plattform         | `platform.email.delivery_failed`                  | E-Mails der letzten 7 Tage, deren Zustellung endgültig fehlgeschlagen ist                                                                            | Alle   |
| Plattform         | `decabill.spooler.failed`                         | Spool-Jobs (Dokumentversand und Ausdrucke), die endgültig fehlgeschlagen sind und noch nicht erneut ausgeführt wurden                                | Alle   |

„Wer“: **Alle** = Admins und Manager; **Admins** = nur Admins, weil die Behebung auf der Einstellungsseite erfolgt, die nur Admins zugänglich ist.

Ein fehlgeschlagener Spool-Job verschwindet aus der Liste, sobald er erneut ausgeführt wird (oder sobald `BILLING_SPOOLER_RETENTION_DAYS` ihn entfernt). Ein Brief bleibt aufgeführt, solange er `action_required` oder `undeliverable` ist; `undeliverable` ist endgültig, schalten Sie den Datensatz also stumm, sobald Sie den Kunden auf anderem Weg erreicht haben. Mahnvorschläge verschwinden aus der Liste, sobald sie freigegeben werden (oder der Fall pausiert oder geschlossen bzw. der Kunde ausgeschlossen wird), nicht versendete Mahnungen, sobald sie versendet oder als versendet markiert werden, und gesperrte Leistungen, sobald die Sperre aufgehoben wird. Siehe [Mahnwesen und Inkasso](./dunning.md).

Eine Signatur-Aufgabe verschwindet aus der Liste, sobald der Mitarbeiter unterschreibt oder ablehnt oder das Dokument `in_progress` verlässt; abgelehnte Dokumente fallen nach 14 Tagen heraus. Siehe [Dokumente und E-Signaturen](./documents-and-signatures.md#aufgabenzentrale).

Funktionsabhängige To-dos gibt es nur, solange die jeweilige Funktion aktiviert ist: Buchhaltungstypen erfordern `BILLING_ACCOUNTING_ENABLED` mit vollständigen Voraussetzungen, DATEV-Typen erfordern `BILLING_DATEV_EXPORT_ENABLED`. Alles wird pro Mandant (`X-Tenant`) mit der üblichen Mandantenabgrenzung ausgewertet. Unternehmensweite Buchhaltungsdatensätze (Buchungsprobleme und Bankumsätze ohne Mandant, Umsatzsteuer-Voranmeldungen) sehen nur Mandanten, die in `TENANTS_ALLOW_GLOBAL_VIEWS` aufgeführt sind.

## Stummschalten

Über das Glockenmenü einer Zeile oder eines Datensatzes schalten Sie diese stumm:

- **Für mich stummschalten**, **1 Tag schlummern**, **1 Woche schlummern**: nur für den aktuellen Benutzer (Admins und Manager).
- **Für alle stummschalten**: blendet den Eintrag für alle Admins und Manager des Mandanten aus (nur Admins).

Eine Stummschaltung gilt entweder für einen ganzen Typ oder für einen einzelnen Datensatz. Stummgeschaltete To-dos zählen nicht im Badge. Der Tab **Stummgeschaltet** listet die Stummschaltungen auf, die für Sie gelten; Sie können Ihre eigenen aufheben, Admins zusätzlich die für alle. Schlummerzeiten enden von selbst. Grenzen: 300 persönliche Stummschaltungen pro Benutzer und 2.000 Stummschaltungen für alle pro Mandant.

## Live-Updates

Die Console hält eine Socket.IO-Verbindung zu `socket/action-center` (`ACTION_CENTER_WEBSOCKET_NAMESPACE`), solange ein Admin oder Manager angemeldet ist. Die API berechnet die To-dos des Mandanten neu und sendet jedem verbundenen Betrachter eine Ansicht, allerdings nur, wenn sich dessen Ansicht geändert hat:

- direkt nach jedem erfolgreichen `POST`- / `PUT`- / `PATCH`- / `DELETE`-Request des Mandanten (einschließlich Aktionen von Kunden), entprellt über `ACTION_CENTER_RECOMPUTE_DEBOUNCE_MS` (Standard 400 ms)
- direkt nach jedem veröffentlichten Webhook-Ereignis des Mandanten, auch aus Queue-Workern (überfällige Rechnungen, Zahlungen, Bereitstellung)
- über Prozesse und Replikate hinweg: Jede Änderung schreibt eine Revision in Valkey, die API-Prozesse alle `ACTION_CENTER_REVISION_POLL_INTERVAL_MS` (Standard 2 s) abfragen
- für zeitabhängige Bedingungen (Fälligkeiten, Ablauf) eine vollständige Aktualisierung alle `ACTION_CENTER_REFRESH_INTERVAL_MS` (Standard 60 s)

Mit `CACHE_ENABLED=false` kommen Änderungen aus anderen Prozessen mit der regelmäßigen Aktualisierung an. Verbundene Sitzungen werden alle `ACTION_CENTER_SESSION_REVALIDATE_INTERVAL_MS` (Standard 60 s) erneut geprüft: Eine abgelaufene, widerrufene oder gesperrte Sitzung oder ein Benutzer, der nicht mehr Admin oder Manager ist, wird getrennt. Kann der Socket keine Verbindung aufbauen, lädt die Console die Ansicht ersatzweise alle 30 s über REST.

## Zugriff

- Console: Admins und Manager (`canAccessBillingAdministration`), Authentifizierung über users / OIDC / SAML.
- REST: `GET /api/admin/billing/action-center`, `POST /api/admin/billing/action-center/silences` (`{ itemType, itemId?, audience: "self" | "everyone", until? }`), `DELETE /api/admin/billing/action-center/silences/:id`. Admin- oder Manager-Rolle, PAT-Scope `action_center:admin`. Jeder Aufruf liefert die aktuelle Ansicht des Aufrufers.
- Persönliche Zugriffstoken sehen nur die To-dos der Bereiche, für die sie auch einen Scope haben, sodass die Aufgabenzentrale einem Token nie mehr zeigt als die Routen des jeweiligen Bereichs: Einrichtung `settings:admin` (erster Kunde `customer_profile:admin`), Forderungen `invoices:admin`, Angebote `offers:admin`, Dokumente `documents:admin`, Verbindlichkeiten `supplier_invoices:admin` (unvollständige Lieferanten `supplier_profile:admin`), Kunden `customer_profile:admin`, Abonnements `subscriptions:admin`, Lager `inventory:admin`, Buchhaltung `accounting_audit:admin` (DATEV `datev:admin`), Webhooks `webhooks:admin`, Updates `updates:admin`, fehlgeschlagene Spool-Jobs `spooler:admin`, Briefe mit Handlungsbedarf `letters:admin`, Mahnvorschläge und nicht versendete Mahnungen `dunning:admin`, inkassoreife Rechnungen und Inkassofälle `collection:admin`, sonstige Plattformeinträge `billing:admin`. Stummschaltungen ausgeblendeter To-dos werden ebenfalls nicht aufgeführt.
- Socket: nur interaktive Console-Sitzungen (keine PATs, App-Token oder statischen Zugangsdaten).
- Die statischen Zugangsdaten (Modus `api-key` / `mtls`) haben keinen Benutzer und erhalten keine Aufgabenzentrale.

Stummschaltungen für alle werden als Webhook-Ereignisse `action_center.silence.created` und `action_center.silence.removed` veröffentlicht (siehe [Webhooks](./webhooks.md#events-der-aufgabenzentrale)); persönliche Stummschaltungen bleiben privat.

## Last

Eine Neuberechnung führt die Quellen nacheinander mit jeweils höchstens drei gleichzeitigen Abfragen aus, nie häufiger als alle 2 s pro Mandant (gehäufte Änderungen werden zusammengefasst) und nur für Mandanten mit einem verbundenen Betrachter. Die regelmäßige Aktualisierung wird über einige Sekunden verteilt.

## Weiterführende Themen

- [Admin-Übersicht](./admin-overview.md) für die Kennzahlen hinter vielen To-dos
- [Rechnungen](./invoices.md) und [Angebote](./offers.md) für den späteren Versand von Dokumenten
- [Spooler](./spooler.md) und [Postversand](./postal-delivery.md) für fehlgeschlagene Jobs und Briefe
- [Mahnwesen und Inkasso](./dunning.md) für Vorschläge, die Übergabe an das Inkasso und gesperrte Leistungen
- [Mandantenfähigkeit](./multi-tenancy.md) für `X-Tenant` und `TENANTS_ALLOW_GLOBAL_VIEWS`
- Gemeinsame Implementierung: `libs/domains/shared/backend/feature-action-center`, `libs/domains/shared/frontend/{data-access,feature}-action-center`
