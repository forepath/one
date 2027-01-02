<!-- nav: E-Mail-Benachrichtigungen -->

# E-Mail-Benachrichtigungen (Agenstra)

Transaktionale Identity-E-Mails (Bestätigung, Passwort-Zurücksetzung) werden asynchron über BullMQ zugestellt (`email-deliver` in der Queue `emails`).

## Versand

- **Bibliothek:** nodemailer (`EmailService`)
- **SMTP-Umgebungsvariablen:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`
- Ist SMTP deaktiviert, wird kein Job eingereiht.

### Kopf- und Fußzeile mit Firmenangaben

Verwenden Sie bevorzugt `EMAIL_COMPANY_*` (siehe `.start-containers.env.example` des Agent-Controllers). Jedes Feld fällt auf das passende `BILLING_ISSUER_*` zurück, sofern gesetzt (nützlich, wenn Agenstra die Rechnungsstellerkonfiguration mit Decabill teilt).

| Variable                      | Fallback                       |
| ----------------------------- | ------------------------------ |
| `EMAIL_COMPANY_NAME`          | `BILLING_ISSUER_NAME`          |
| `EMAIL_COMPANY_ADDRESS_LINE1` | `BILLING_ISSUER_ADDRESS_LINE1` |
| `EMAIL_COMPANY_POSTAL_CODE`   | `BILLING_ISSUER_POSTAL_CODE`   |
| `EMAIL_COMPANY_CITY`          | `BILLING_ISSUER_CITY`          |
| `EMAIL_COMPANY_COUNTRY`       | `BILLING_ISSUER_COUNTRY`       |
| `EMAIL_COMPANY_VAT_ID`        | `BILLING_ISSUER_VAT_ID`        |
| `EMAIL_COMPANY_EMAIL`         | `BILLING_ISSUER_EMAIL`         |

Lässt sich kein Firmenname ermitteln, entfallen Kopf- und Fußzeile.

## Verdrahtung

- Der Bereich `notification-delivery` enthält den E-Mail-Kanal mit den Identity-Vorlagen und Betreffzeilen
- Der Bereich `notifications` (`libs/domains/agenstra/areas/notifications/controller`) stellt `IDENTITY_EMAIL_DISPATCHER` für `UsersService` / `AuthService` bereit
- Worker: `ControllerJobsProcessor` verarbeitet `email-deliver`

## Vorlagen

- Ablageort: `libs/domains/shared/areas/notification-delivery/backend/src/templates/`
- Dateien: `{name}.template.html` + `{name}.template.txt`
- Betreffzeilen: `IDENTITY_EMAIL_SUBJECTS` in TypeScript
- Gestaltung: neutrales, am Rechnungslayout ausgerichtetes Layout-Partial (`email-layout.partial.html`); keine Grußformeln

## Ereignisse

| Ereignis                            | Vorlage              |
| ----------------------------------- | -------------------- |
| `user.email_confirmation_requested` | `email-confirmation` |
| `user.password_reset_requested`     | `password-reset`     |

Betriebliche Agenstra-Ereignisse (`client.*`, `ticket.*` usw.) werden weiterhin nur per Webhook bzw. in Echtzeit übermittelt.
