<!-- nav: E-Mail-Benachrichtigungen -->

# E-Mail-Benachrichtigungen (Decabill)

Transaktionale E-Mails an Kunden werden asynchron über BullMQ zugestellt (`email-deliver` in der Queue `billing`) und nutzen dasselbe Retry-Muster wie ausgehende Webhooks.

## Transport

- **Bibliothek:** nodemailer (`EmailService` in `@forepath/shared/backend`)
- **SMTP-Umgebungsvariablen:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`
- Ist SMTP deaktiviert, wird nichts in die Queue gestellt (kein Job).

### Kopf- und Fußzeile mit Firmendaten

Markenblock im gemeinsamen E-Mail-Layout. Verwenden Sie bevorzugt `EMAIL_COMPANY_*`; jedes Feld greift ersatzweise auf den passenden `BILLING_ISSUER_*`-Wert zurück.

| Variable                      | Ersatzwert                     |
| ----------------------------- | ------------------------------ |
| `EMAIL_COMPANY_NAME`          | `BILLING_ISSUER_NAME`          |
| `EMAIL_COMPANY_ADDRESS_LINE1` | `BILLING_ISSUER_ADDRESS_LINE1` |
| `EMAIL_COMPANY_POSTAL_CODE`   | `BILLING_ISSUER_POSTAL_CODE`   |
| `EMAIL_COMPANY_CITY`          | `BILLING_ISSUER_CITY`          |
| `EMAIL_COMPANY_COUNTRY`       | `BILLING_ISSUER_COUNTRY`       |
| `EMAIL_COMPANY_VAT_ID`        | `BILLING_ISSUER_VAT_ID`        |
| `EMAIL_COMPANY_EMAIL`         | `BILLING_ISSUER_EMAIL`         |

Lässt sich kein Firmenname ermitteln, entfallen Kopf- und Fußzeile. Bei Decabill genügt es, `EMAIL_COMPANY_*` leer zu lassen und `BILLING_ISSUER_*` zu konfigurieren.

## Vorlagen

- Inhalte: Handlebars-Dateien `{name}.template.html` + `{name}.template.txt` unter `feature-billing-manager/src/lib/templates/` (dazu Identity-Vorlagen aus `feature-notifications`)
- Betreffzeilen: TypeScript-Registry in `billing-email-subject.constants.ts`
- Gestaltung: neutrale, an die Rechnung angelehnte Farbpalette (dieselben CSS-Tokens wie in `invoice-pdf.template.html`); keine Grußformeln
- Sprache: Jede E-Mail wird in einer Sprache (`en` oder `de`) mit dem Helper `{{t}}` und sprachabhängigen Betreffzeilen gerendert; die Sprache wird im Job-Payload mitgegeben. Kunden-E-Mails verwenden die Sprache des zugehörigen Datensatzes (Rechnung, Angebot, Mahnung, Dokument) oder die Sprache des Kundenprofils, sonst die Standardsprache des Mandanten `BILLING_DEFAULT_LANGUAGE`. Siehe [Dokumentsprachen](./document-languages.md)
- Betreffzeilen der Mahn-E-Mails: `dunning-notice` verwendet den Namen der Mahnstufe und die Rechnungsnummer (`Payment reminder for invoice INV-2026-00042`), `collection-case-file` die Fallnummer (`Collection case COL-2026-00003`). Die PDFs der Mahnung und der Fallakte selbst werden aus `dunning-notice-pdf.template.html` und `collection-case-file-pdf.template.html` gerendert.

## Event-Katalog (implementiert)

| Event                                           | Vorlage                                | Auslöser                                                                                                                                                                        |
| ----------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoice.issued`                                | `invoice-issued`                       | Ausstellen einer Rechnung / Projektabrechnung                                                                                                                                   |
| `offer.archived`                                | `offer-archived`                       | Angebot an den Kunden gesendet (PDF im Anhang)                                                                                                                                  |
| `offer.accepted`                                | `offer-accepted-confirmation`          | Kunde hat das Angebot angenommen (oder ein Administrator hat es erfasst, sofern nicht unterdrückt); PDF der Auftragsbestätigung im Anhang                                       |
| `offer.declined`                                | `offer-declined-confirmation`          | Ein Administrator hat eine Ablehnung erfasst (sofern nicht unterdrückt)                                                                                                         |
| `offer.revoked`                                 | `offer-revoked`                        | Ein Administrator hat ein Angebot zurückgezogen (sofern nicht unterdrückt)                                                                                                      |
| `offer.expired`                                 | `offer-expired`                        | Angebot abgelaufen (sofern beim Archivieren gewählt)                                                                                                                            |
| `invoice.voided`                                | `invoice-voided`                       | Stornierung einer Rechnung                                                                                                                                                      |
| `invoice.partial_credit_issued`                 | `invoice-partial-credit`               | Gutschrift nach gesetzlichem Widerruf                                                                                                                                           |
| `dunning_notice.issued`                         | `dunning-notice`                       | Mahnung per E-Mail versendet (über den Spooler; PDF der Mahnung im Anhang)                                                                                                      |
| `collection_case.submitted`                     | `collection-case-file`                 | Fallakte (PDF + JSON) per E-Mail an `COLLECTION_AGENCY_EMAIL` gesendet (Inkasso-Provider `manual`)                                                                              |
| `subscription.created`                          | `subscription-created`                 | Bestellbestätigung beim Abschluss eines Abonnements                                                                                                                             |
| `subscription.renewal_reminder`                 | `subscription-renewal-reminder`        | Job für Erinnerungen an Verlängerung / nächste Abbuchung                                                                                                                        |
| `withdrawal.confirmation_requested`             | `withdrawal-confirmation`              | Einmalcode für den öffentlichen Widerruf                                                                                                                                        |
| `payment.succeeded`                             | `payment-succeeded`                    | Erfolgreiche Zahlung laut Webhook                                                                                                                                               |
| `payment.failed`                                | `payment-failed`                       | Fehlgeschlagene Zahlung laut Webhook                                                                                                                                            |
| `subscription.cancel_scheduled`                 | `subscription-cancel-scheduled`        | Kündigungsanfrage (Kündigung ausstehend)                                                                                                                                        |
| `subscription.canceled`                         | `subscription-canceled`                | Endgültiger Rückbau nach Kündigung (kein Widerruf)                                                                                                                              |
| `subscription.resumed`                          | `subscription-resumed`                 | Fortsetzung aus ausstehender Kündigung                                                                                                                                          |
| `subscription.withdrawn`                        | `subscription-withdrawn`               | Rückbau nach gesetzlichem Widerruf abgeschlossen                                                                                                                                |
| `subscription.config_change_requested`          | `subscription-config-change-requested` | Konfigurationsänderung angenommen, Anwendung eingeplant                                                                                                                         |
| `subscription.config_changed`                   | `subscription-config-change-applied`   | Konfigurationsänderung vom Worker angewendet                                                                                                                                    |
| `subscription.config_change_failed`             | `subscription-config-change-failed`    | Konfigurationsänderung konnte nicht angewendet werden                                                                                                                           |
| `subscription.price_changed`                    | `price-change`                         | Nächtliche automatische Preisneuberechnung (pro Benutzer zusammengefasst)                                                                                                       |
| `subscription.ssh_access_granted`               | `ssh-access-granted`                   | Kunde hat den SSH-Schlüssel angezeigt (nur Metadaten; Hinweis, den Support zu kontaktieren, falls er es nicht selbst war)                                                       |
| `addon.activated`                               | `addon-activated`                      | Addon nach der Bereitstellung aktiviert                                                                                                                                         |
| `addon.deactivated`                             | `addon-deactivated`                    | Addon beim Rückbau deaktiviert                                                                                                                                                  |
| `addon.provision_failed`                        | `addon-provision-failed`               | Bereitstellung des Addon-Moduls fehlgeschlagen                                                                                                                                  |
| `addon.teardown_failed`                         | `addon-teardown-failed`                | Rückbau des Addon-Moduls fehlgeschlagen                                                                                                                                         |
| `antivirus_threat.detected`                     | `antivirus-threat-detected`            | Virenscan hat infizierte Dateien gefunden (Antivirus-Add-on)                                                                                                                    |
| `interconnect_peering.accepted`                 | `interconnect-peering-accepted`        | Ein Netzwerk-Peering wurde angenommen (an beide Netzwerkinhaber; Interconnect-Add-on)                                                                                           |
| `interconnect_peering.revoked`                  | `interconnect-peering-revoked`         | Ein Netzwerk-Peering wurde widerrufen (an die andere Seite, an beide Seiten bei Widerruf durch einen Administrator; Interconnect-Add-on)                                        |
| `app_installation.failed`                       | `app-installation-failed`              | Eine Installation, ein Update oder eine Änderung einer Anwendung ist fehlgeschlagen (Application-Store-Add-on)                                                                  |
| `backup.failed`                                 | `backup-failed`                        | Ein Backup eines Service ist fehlgeschlagen (Add-on Backups)                                                                                                                    |
| `backup.overdue`                                | `backup-overdue`                       | Ein Backup-Plan hatte länger als im Zeitplan vorgesehen kein verwendbares Backup (Add-on Backups)                                                                               |
| `dns_zone.expiring`                             | `dns-domain-expiring`                  | Eine ungenutzte eigene Domain wird in einer Woche entfernt (Add-on DNS)                                                                                                         |
| `dns_zone.expired`                              | `dns-domain-expired`                   | Eine ungenutzte eigene Domain wurde entfernt (Add-on DNS)                                                                                                                       |
| `dns_zone.records_left`                         | `dns-records-left`                     | Einträge eines beendeten Service konnten im eigenen DNS-Konto des Kunden nicht gelöscht werden                                                                                  |
| `domain.*` (außer `domain.renewed`)             | `domain-event`                         | Eine Domain ist aktiv, fehlgeschlagen, konnte nicht verlängert werden, läuft ab oder ist abgelaufen, braucht eine Bestätigung, zieht weg oder wurde beendet (Add-on Domain)     |
| `customer_dns_account.verification_failed`      | `customer-dns-account-invalid`         | Die Zugangsdaten eines DNS-Kontos des Kunden wurden abgelehnt (einmal pro Vorfall)                                                                                              |
| `customer_cloud_account.locked`                 | `customer-cloud-account-locked`        | Mitarbeiter haben ein Cloud-Konto des Kunden gesperrt                                                                                                                           |
| `customer_cloud_account.unlocked`               | `customer-cloud-account-unlocked`      | Mitarbeiter haben ein Cloud-Konto des Kunden entsperrt                                                                                                                          |
| `customer_dns_account.locked`                   | `customer-dns-account-locked`          | Mitarbeiter haben ein DNS-Konto des Kunden gesperrt                                                                                                                             |
| `customer_dns_account.unlocked`                 | `customer-dns-account-unlocked`        | Mitarbeiter haben ein DNS-Konto des Kunden entsperrt                                                                                                                            |
| `document.signature_requested`                  | `document-signature-requested`         | Ein Unterzeichner eines Dokuments wird eingeladen (oder die Einladung erneut gesendet)                                                                                          |
| `document.signature_reminder`                   | `document-signature-reminder`          | Erinnerung an einen eingeladenen Unterzeichner                                                                                                                                  |
| `document.signing_code`                         | `document-signing-code`                | Einmalcode zur Bestätigung einer Unterschrift (nie weitergeleitet)                                                                                                              |
| `document.completed`                            | `document-completed`                   | Dokument von allen Parteien unterschrieben (endgültiges PDF im Anhang, mit Dokument-ID und Prüflink), auch für eine über den Spooler gesendete Kopie                            |
| `document.declined`                             | `document-declined`                    | Ein Unterzeichner hat abgelehnt (an die bisher eingeladenen Unterzeichner)                                                                                                      |
| `document.voided`                               | `document-voided`                      | Der Absender hat das Dokument zurückgezogen (an die bisher eingeladenen Unterzeichner)                                                                                          |
| `document.expired`                              | `document-expired`                     | Das Dokument ist abgelaufen (an die bisher eingeladenen Unterzeichner)                                                                                                          |
| `customer_profile.notification_routing_changed` | `notification-routing-changed`         | Sicherheitshinweis: Die Benachrichtigungsweiterleitung des Profils oder einer Referenz wurde geändert (an die bisherige Profil-E-Mail und die Konto-E-Mail, nie weitergeleitet) |
| `user.email_confirmation_requested`             | `email-confirmation`                   | Registrierung / Änderung der E-Mail-Adresse                                                                                                                                     |
| `user.password_reset_requested`                 | `password-reset`                       | Zurücksetzen des Passworts                                                                                                                                                      |

## Empfänger und individuelle Benachrichtigungsweiterleitung

Kunden-E-Mails gehen an die **Profil-E-Mail**, sonst an die **Konto-E-Mail (Login)**. Ein Kundenprofil kann das je **Benachrichtigungsgruppe** überschreiben („Individuelle Benachrichtigungsweiterleitung“ im Profilformular von Kunden sowie Administratoren / Managern): ein Empfänger plus beliebig viele Kopien (bis zu 20) je Gruppe. Reihenfolge der Auflösung:

1. die Weiterleitung einer **Kundenreferenz** auf dem Dokument (nur rechnungsbezogene E-Mails: `invoice.issued`, `invoice.voided`, `invoice.partial_credit_issued`, `payment.*`, `dunning_notice.issued`; erste Referenz mit Weiterleitung in der Reihenfolge Bestellung, Vertrag, Projekt, Käufer; live im Register nachgeschlagen),
2. die Profil-Weiterleitung der Gruppe der E-Mail,
3. die Profil-E-Mail,
4. die Konto-E-Mail.

Die Stufe, die den Empfänger liefert, liefert auch dessen Kopien (Stufen 3 und 4 haben keine). Kunden ohne Weiterleitung erhalten alles wie bisher.

| Gruppe      | E-Mails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoicing` | `invoice.issued`, `invoice.voided`, `invoice.partial_credit_issued`                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `payments`  | `payment.succeeded`, `payment.failed`, `dunning_notice.issued`; außerdem die an den Zahlungs-Checkout übergebene E-Mail (Belege des Zahlungsanbieters)                                                                                                                                                                                                                                                                                                                                                                                          |
| `sales`     | `offer.archived`, `offer.accepted`, `offer.declined`, `offer.revoked`, `offer.expired`, `subscription.created`, `shipment.shipped`                                                                                                                                                                                                                                                                                                                                                                                                              |
| `contracts` | `subscription.renewal_reminder`, `subscription.price_changed`, `subscription.cancel_scheduled`, `subscription.canceled`, `subscription.resumed`, `subscription.withdrawn`                                                                                                                                                                                                                                                                                                                                                                       |
| `service`   | `subscription.config_change_requested`, `subscription.config_changed`, `subscription.config_change_failed`, `addon.*`, `antivirus_threat.detected`, `interconnect_peering.accepted`, `interconnect_peering.revoked`, `app_installation.failed`, `backup.failed`, `backup.overdue`, `dns_zone.expiring`, `dns_zone.expired`, `dns_zone.records_left`, `domain.*`, `customer_dns_account.verification_failed`, `customer_cloud_account.locked`, `customer_cloud_account.unlocked`, `customer_dns_account.locked`, `customer_dns_account.unlocked` |
| `documents` | `document.signature_requested`, `document.signature_reminder`, `document.completed`, `document.declined`, `document.voided`, `document.expired` (Kunden-Parteien [zu unterzeichnender Dokumente](./documents-and-signatures.md))                                                                                                                                                                                                                                                                                                                |

Nie weitergeleitet: `withdrawal.confirmation_requested` (Teil der Identitätsprüfung gegen die Profil-E-Mail), `collection_case.submitted` (Inkassobüro), `user.*` (Konto-E-Mails), `subscription.ssh_access_granted` (Sicherheitshinweis), `document.signing_code` (Teil der Bestätigung des Unterzeichners) und `customer_profile.notification_routing_changed`. Dokument-E-Mails an Mitarbeiter und externe Unterzeichner gehen immer an die Adresse der Partei; Kunden-Parteien ohne Weiterleitung `documents` erhalten sie an die E-Mail der Partei, sonst an die Profil- oder Konto-E-Mail. Eine Änderung der Weiterleitung einer beliebigen Gruppe (oder einer Referenz) sendet diesen Sicherheitshinweis an die bisherige Profil-E-Mail, mit Kopie an die Konto-E-Mail (nur Gruppen, nie die neuen Adressen); auch eine bei der Profilanlage gesetzte Weiterleitung wird gemeldet. Weiterleitungen werden verschlüsselt gespeichert (AES-256-GCM); Webhooks und Audit-Logs enthalten die Adressen nie. Briefe und die auf Dokumenten gedruckte E-Mail verwenden weiterhin das Profil.

## Zustellung und Wiederholungen

- Job: `email-deliver`, höchstens **3** Versuche, exponentieller Backoff ab 5 s
- Anhänge: In der Job-Payload stehen nur Speicherschlüssel; die PDFs lädt der Worker über `EMAIL_ATTACHMENT_RESOLVER` (BillingModule; wird zum Zustellzeitpunkt modulübergreifend aufgelöst). Mahnungen und Fallakten werden aus ihren Speicherbereichen gelesen (`customer/dunning`, `customer/collections`)
- Audit: pro Versuch eine Zeile in `email_deliveries`; `recipient`, `cc_recipients`, `template_context` und `error_message` sind mit AES-256-GCM verschlüsselt (`ENCRYPTION_KEY`)
- Kopien (`cc` in der Job-Payload) werden getrimmt und dedupliziert und wiederholen nie den Empfänger
- Einmal- und Rücksetzcodes werden aus dem gespeicherten `template_context` entfernt

## Geplant (derzeit nur Webhook)

`payment.initiated`, `invoice.created`, `invoice.overdue`, `dunning_case.*`, `collection_case.*` (außer `submitted`), `subscription.service.suspended` / `unsuspended`, `subscription.updated`, CRUD für Projekte/Meilensteine/Tickets/Zeiteinträge, `datev_export.*`, `addon.collection_failed`, `service_type.allowed_providers_changed`, `service_plan.allowed_providers_changed`, `service_plan.allowed_os_images_changed`
