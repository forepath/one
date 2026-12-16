<!-- nav: Email Notifications -->

# Email notifications (Decabill)

Transactional customer emails are delivered asynchronously via BullMQ (`email-deliver` on the `billing` queue), using the same retry pattern as outbound webhooks.

## Transport

- **Library:** nodemailer (`EmailService` in `@forepath/shared/backend`)
- **SMTP env:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `EMAIL_FROM`
- When SMTP is disabled, enqueue is skipped (no job).

### Company header and footer

Brand block in the shared email layout. Prefer `EMAIL_COMPANY_*`; each field falls back to the matching `BILLING_ISSUER_*` value.

| Variable                      | Fallback                       |
| ----------------------------- | ------------------------------ |
| `EMAIL_COMPANY_NAME`          | `BILLING_ISSUER_NAME`          |
| `EMAIL_COMPANY_ADDRESS_LINE1` | `BILLING_ISSUER_ADDRESS_LINE1` |
| `EMAIL_COMPANY_POSTAL_CODE`   | `BILLING_ISSUER_POSTAL_CODE`   |
| `EMAIL_COMPANY_CITY`          | `BILLING_ISSUER_CITY`          |
| `EMAIL_COMPANY_COUNTRY`       | `BILLING_ISSUER_COUNTRY`       |
| `EMAIL_COMPANY_VAT_ID`        | `BILLING_ISSUER_VAT_ID`        |
| `EMAIL_COMPANY_EMAIL`         | `BILLING_ISSUER_EMAIL`         |

If no company name is resolved, header and footer are omitted. On Decabill, leaving `EMAIL_COMPANY_*` empty and configuring `BILLING_ISSUER_*` is enough.

## Templates

- Bodies: Handlebars `{name}.template.html` + `{name}.template.txt` under `feature-billing-manager/src/lib/templates/` (and identity templates from `feature-notifications`)
- Subjects: TypeScript registry in `billing-email-subject.constants.ts`
- Visual style: neutral invoice-aligned palette (same CSS tokens as `invoice-pdf.template.html`); no sign-offs
- Subjects of the dunning emails: `dunning-notice` uses the level name and invoice number (`Payment reminder for invoice INV-2026-00042`), `collection-case-file` the case number (`Collection case COL-2026-00003`). The notice and case file PDFs themselves are rendered from `dunning-notice-pdf.template.html` and `collection-case-file-pdf.template.html`.

## Event catalog (implemented)

| Event                                  | Template                               | Trigger                                                                                            |
| -------------------------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `invoice.issued`                       | `invoice-issued`                       | Invoice issuance / project billing                                                                 |
| `offer.archived`                       | `offer-archived`                       | Offer sent to customer (PDF attachment)                                                            |
| `offer.accepted`                       | `offer-accepted-confirmation`          | Customer accepted offer (or admin recorded it, unless suppressed); order confirmation PDF attached |
| `offer.declined`                       | `offer-declined-confirmation`          | Admin recorded a decline (unless suppressed)                                                       |
| `offer.revoked`                        | `offer-revoked`                        | Admin revoked an offer (unless suppressed)                                                         |
| `offer.expired`                        | `offer-expired`                        | Offer expired (when chosen on archive)                                                             |
| `invoice.voided`                       | `invoice-voided`                       | Invoice void                                                                                       |
| `invoice.partial_credit_issued`        | `invoice-partial-credit`               | Statutory withdrawal credit                                                                        |
| `dunning_notice.issued`                | `dunning-notice`                       | Dunning notice emailed (spooled; notice PDF attached)                                              |
| `collection_case.submitted`            | `collection-case-file`                 | Case file (PDF + JSON) emailed to `COLLECTION_AGENCY_EMAIL` (manual collection provider)           |
| `subscription.created`                 | `subscription-created`                 | Order confirmation on subscribe                                                                    |
| `subscription.renewal_reminder`        | `subscription-renewal-reminder`        | Renewal / next-charge reminder job                                                                 |
| `withdrawal.confirmation_requested`    | `withdrawal-confirmation`              | Public withdrawal OTP                                                                              |
| `payment.succeeded`                    | `payment-succeeded`                    | Payment webhook success                                                                            |
| `payment.failed`                       | `payment-failed`                       | Payment webhook failure                                                                            |
| `subscription.cancel_scheduled`        | `subscription-cancel-scheduled`        | Cancel request (pending cancel)                                                                    |
| `subscription.canceled`                | `subscription-canceled`                | Final cancel teardown (not withdraw)                                                               |
| `subscription.resumed`                 | `subscription-resumed`                 | Resume from pending cancel                                                                         |
| `subscription.withdrawn`               | `subscription-withdrawn`               | Statutory withdrawal teardown done                                                                 |
| `subscription.config_change_requested` | `subscription-config-change-requested` | Config change accepted, apply queued                                                               |
| `subscription.config_changed`          | `subscription-config-change-applied`   | Config change applied by the worker                                                                |
| `subscription.config_change_failed`    | `subscription-config-change-failed`    | Config change could not be applied                                                                 |
| `subscription.price_changed`           | `price-change`                         | Nightly auto price recalc (consolidated per user)                                                  |
| `subscription.ssh_access_granted`      | `ssh-access-granted`                   | Customer revealed SSH key (metadata only; contact support if not them)                             |
| `addon.activated`                      | `addon-activated`                      | Addon activated after provision                                                                    |
| `addon.deactivated`                    | `addon-deactivated`                    | Addon deactivated on teardown                                                                      |
| `addon.provision_failed`               | `addon-provision-failed`               | Addon module provision failed                                                                      |
| `addon.teardown_failed`                | `addon-teardown-failed`                | Addon module teardown failed                                                                       |
| `user.email_confirmation_requested`    | `email-confirmation`                   | Identity registration / email change                                                               |
| `user.password_reset_requested`        | `password-reset`                       | Password reset                                                                                     |

## Delivery and retries

- Job: `email-deliver`, max **3** attempts, exponential backoff from 5s
- Attachments: storage keys only in the job payload; PDFs loaded in the worker via `EMAIL_ATTACHMENT_RESOLVER` (BillingModule; resolved across module boundaries at delivery time). Dunning notices and collection case files are read from their file storage areas (`customer/dunning`, `customer/collections`)
- Audit: `email_deliveries` rows per attempt; `recipient`, `template_context`, and `error_message` encrypted with AES-256-GCM (`ENCRYPTION_KEY`)
- OTP/reset codes are stripped from persisted `template_context`

## Future (webhook-only today)

`payment.initiated`, `invoice.created`, `invoice.overdue`, `dunning_case.*`, `collection_case.*` (except `submitted`), `subscription.service.suspended` / `unsuspended`, `subscription.updated`, project/milestone/ticket/time_entry CRUD, `datev_export.*`, `addon.collection_failed`, `service_type.allowed_providers_changed`, `service_plan.allowed_providers_changed`, `service_plan.allowed_os_images_changed`
