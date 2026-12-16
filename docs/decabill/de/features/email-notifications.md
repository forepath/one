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
- Betreffzeilen der Mahn-E-Mails: `dunning-notice` verwendet den Namen der Mahnstufe und die Rechnungsnummer (`Payment reminder for invoice INV-2026-00042`), `collection-case-file` die Fallnummer (`Collection case COL-2026-00003`). Die PDFs der Mahnung und der Fallakte selbst werden aus `dunning-notice-pdf.template.html` und `collection-case-file-pdf.template.html` gerendert.

## Event-Katalog (implementiert)

| Event                                  | Vorlage                                | Auslöser                                                                                                                                  |
| -------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `invoice.issued`                       | `invoice-issued`                       | Ausstellen einer Rechnung / Projektabrechnung                                                                                             |
| `offer.archived`                       | `offer-archived`                       | Angebot an den Kunden gesendet (PDF im Anhang)                                                                                            |
| `offer.accepted`                       | `offer-accepted-confirmation`          | Kunde hat das Angebot angenommen (oder ein Administrator hat es erfasst, sofern nicht unterdrückt); PDF der Auftragsbestätigung im Anhang |
| `offer.declined`                       | `offer-declined-confirmation`          | Ein Administrator hat eine Ablehnung erfasst (sofern nicht unterdrückt)                                                                   |
| `offer.revoked`                        | `offer-revoked`                        | Ein Administrator hat ein Angebot zurückgezogen (sofern nicht unterdrückt)                                                                |
| `offer.expired`                        | `offer-expired`                        | Angebot abgelaufen (sofern beim Archivieren gewählt)                                                                                      |
| `invoice.voided`                       | `invoice-voided`                       | Stornierung einer Rechnung                                                                                                                |
| `invoice.partial_credit_issued`        | `invoice-partial-credit`               | Gutschrift nach gesetzlichem Widerruf                                                                                                     |
| `dunning_notice.issued`                | `dunning-notice`                       | Mahnung per E-Mail versendet (über den Spooler; PDF der Mahnung im Anhang)                                                                |
| `collection_case.submitted`            | `collection-case-file`                 | Fallakte (PDF + JSON) per E-Mail an `COLLECTION_AGENCY_EMAIL` gesendet (Inkasso-Provider `manual`)                                        |
| `subscription.created`                 | `subscription-created`                 | Bestellbestätigung beim Abschluss eines Abonnements                                                                                       |
| `subscription.renewal_reminder`        | `subscription-renewal-reminder`        | Job für Erinnerungen an Verlängerung / nächste Abbuchung                                                                                  |
| `withdrawal.confirmation_requested`    | `withdrawal-confirmation`              | Einmalcode für den öffentlichen Widerruf                                                                                                  |
| `payment.succeeded`                    | `payment-succeeded`                    | Erfolgreiche Zahlung laut Webhook                                                                                                         |
| `payment.failed`                       | `payment-failed`                       | Fehlgeschlagene Zahlung laut Webhook                                                                                                      |
| `subscription.cancel_scheduled`        | `subscription-cancel-scheduled`        | Kündigungsanfrage (Kündigung ausstehend)                                                                                                  |
| `subscription.canceled`                | `subscription-canceled`                | Endgültiger Rückbau nach Kündigung (kein Widerruf)                                                                                        |
| `subscription.resumed`                 | `subscription-resumed`                 | Fortsetzung aus ausstehender Kündigung                                                                                                    |
| `subscription.withdrawn`               | `subscription-withdrawn`               | Rückbau nach gesetzlichem Widerruf abgeschlossen                                                                                          |
| `subscription.config_change_requested` | `subscription-config-change-requested` | Konfigurationsänderung angenommen, Anwendung eingeplant                                                                                   |
| `subscription.config_changed`          | `subscription-config-change-applied`   | Konfigurationsänderung vom Worker angewendet                                                                                              |
| `subscription.config_change_failed`    | `subscription-config-change-failed`    | Konfigurationsänderung konnte nicht angewendet werden                                                                                     |
| `subscription.price_changed`           | `price-change`                         | Nächtliche automatische Preisneuberechnung (pro Benutzer zusammengefasst)                                                                 |
| `subscription.ssh_access_granted`      | `ssh-access-granted`                   | Kunde hat den SSH-Schlüssel angezeigt (nur Metadaten; Hinweis, den Support zu kontaktieren, falls er es nicht selbst war)                 |
| `addon.activated`                      | `addon-activated`                      | Addon nach der Bereitstellung aktiviert                                                                                                   |
| `addon.deactivated`                    | `addon-deactivated`                    | Addon beim Rückbau deaktiviert                                                                                                            |
| `addon.provision_failed`               | `addon-provision-failed`               | Bereitstellung des Addon-Moduls fehlgeschlagen                                                                                            |
| `addon.teardown_failed`                | `addon-teardown-failed`                | Rückbau des Addon-Moduls fehlgeschlagen                                                                                                   |
| `user.email_confirmation_requested`    | `email-confirmation`                   | Registrierung / Änderung der E-Mail-Adresse                                                                                               |
| `user.password_reset_requested`        | `password-reset`                       | Zurücksetzen des Passworts                                                                                                                |

## Zustellung und Wiederholungen

- Job: `email-deliver`, höchstens **3** Versuche, exponentieller Backoff ab 5 s
- Anhänge: In der Job-Payload stehen nur Speicherschlüssel; die PDFs lädt der Worker über `EMAIL_ATTACHMENT_RESOLVER` (BillingModule; wird zum Zustellzeitpunkt modulübergreifend aufgelöst). Mahnungen und Fallakten werden aus ihren Speicherbereichen gelesen (`customer/dunning`, `customer/collections`)
- Audit: pro Versuch eine Zeile in `email_deliveries`; `recipient`, `template_context` und `error_message` sind mit AES-256-GCM verschlüsselt (`ENCRYPTION_KEY`)
- Einmal- und Rücksetzcodes werden aus dem gespeicherten `template_context` entfernt

## Geplant (derzeit nur Webhook)

`payment.initiated`, `invoice.created`, `invoice.overdue`, `dunning_case.*`, `collection_case.*` (außer `submitted`), `subscription.service.suspended` / `unsuspended`, `subscription.updated`, CRUD für Projekte/Meilensteine/Tickets/Zeiteinträge, `datev_export.*`, `addon.collection_failed`, `service_type.allowed_providers_changed`, `service_plan.allowed_providers_changed`, `service_plan.allowed_os_images_changed`
