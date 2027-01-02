<!-- nav: Email Notifications -->

# Email notifications (Decabill)

Transactional customer emails are delivered asynchronously via BullMQ (`email-deliver` on the `emails` queue), using the same retry pattern as outbound webhooks.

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

- Bodies: Handlebars `{name}.template.html` + `{name}.template.txt` in `notifications/<area>/templates/` of `feature-billing-manager`, next to the events of the area (and identity templates from `libs/domains/shared/areas/notification-delivery/backend/src/templates/`)
- Subjects: `<area>-emails.constants.ts` in the same folder
- Emails of add-ons that are contributors (so far Antivirus) bring their template, subject and texts themselves, as part of the event in `events/`
- Visual style: neutral invoice-aligned palette (same CSS tokens as `invoice-pdf.template.html`); no sign-offs
- Language: every email is rendered in one language (`en` or `de`) with the `{{t}}` helper and per-language subjects; the language travels in the job payload. Customer emails use the language of the record they belong to (invoice, offer, notice, document) or the customer profile language, else the tenant default `BILLING_DEFAULT_LANGUAGE`. See [Document languages](./document-languages.md)
- Subjects of the dunning emails: `dunning-notice` uses the level name and invoice number (`Payment reminder for invoice INV-2026-00042`), `collection-case-file` the case number (`Collection case COL-2026-00003`). The notice and case file PDFs themselves are rendered from `dunning-notice-pdf.template.html` and `collection-case-file-pdf.template.html`.

## Event catalog (implemented)

| Event                                           | Template                               | Trigger                                                                                                                                              |
| ----------------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoice.issued`                                | `invoice-issued`                       | Invoice issuance / project billing                                                                                                                   |
| `offer.archived`                                | `offer-archived`                       | Offer sent to customer (PDF attachment)                                                                                                              |
| `offer.accepted`                                | `offer-accepted-confirmation`          | Customer accepted offer (or admin recorded it, unless suppressed); order confirmation PDF attached                                                   |
| `offer.declined`                                | `offer-declined-confirmation`          | Admin recorded a decline (unless suppressed)                                                                                                         |
| `offer.revoked`                                 | `offer-revoked`                        | Admin revoked an offer (unless suppressed)                                                                                                           |
| `offer.expired`                                 | `offer-expired`                        | Offer expired (when chosen on archive)                                                                                                               |
| `invoice.voided`                                | `invoice-voided`                       | Invoice void                                                                                                                                         |
| `invoice.partial_credit_issued`                 | `invoice-partial-credit`               | Statutory withdrawal credit                                                                                                                          |
| `dunning_notice.issued`                         | `dunning-notice`                       | Dunning notice emailed (spooled; notice PDF attached)                                                                                                |
| `collection_case.submitted`                     | `collection-case-file`                 | Case file (PDF + JSON) emailed to `COLLECTION_AGENCY_EMAIL` (manual collection provider)                                                             |
| `subscription.created`                          | `subscription-created`                 | Order confirmation on subscribe                                                                                                                      |
| `subscription.renewal_reminder`                 | `subscription-renewal-reminder`        | Renewal / next-charge reminder job                                                                                                                   |
| `withdrawal.confirmation_requested`             | `withdrawal-confirmation`              | Public withdrawal OTP                                                                                                                                |
| `payment.succeeded`                             | `payment-succeeded`                    | Payment webhook success                                                                                                                              |
| `payment.failed`                                | `payment-failed`                       | Payment webhook failure                                                                                                                              |
| `subscription.cancel_scheduled`                 | `subscription-cancel-scheduled`        | Cancel request (pending cancel)                                                                                                                      |
| `subscription.canceled`                         | `subscription-canceled`                | Final cancel teardown (not withdraw)                                                                                                                 |
| `subscription.resumed`                          | `subscription-resumed`                 | Resume from pending cancel                                                                                                                           |
| `subscription.withdrawn`                        | `subscription-withdrawn`               | Statutory withdrawal teardown done                                                                                                                   |
| `subscription.config_change_requested`          | `subscription-config-change-requested` | Config change accepted, apply queued                                                                                                                 |
| `subscription.config_changed`                   | `subscription-config-change-applied`   | Config change applied by the worker                                                                                                                  |
| `subscription.config_change_failed`             | `subscription-config-change-failed`    | Config change could not be applied                                                                                                                   |
| `subscription.price_changed`                    | `price-change`                         | Nightly auto price recalc (consolidated per user)                                                                                                    |
| `subscription.ssh_access_granted`               | `ssh-access-granted`                   | Customer revealed SSH key (metadata only; contact support if not them)                                                                               |
| `addon.activated`                               | `addon-activated`                      | Addon activated after provision                                                                                                                      |
| `addon.deactivated`                             | `addon-deactivated`                    | Addon deactivated on teardown                                                                                                                        |
| `addon.provision_failed`                        | `addon-provision-failed`               | Addon module provision failed                                                                                                                        |
| `addon.teardown_failed`                         | `addon-teardown-failed`                | Addon module teardown failed                                                                                                                         |
| `antivirus_threat.detected`                     | `antivirus-threat-detected`            | Antivirus scan found infected files (Antivirus add-on)                                                                                               |
| `interconnect_peering.accepted`                 | `interconnect-peering-accepted`        | A network peering was accepted (to both network owners; Interconnect add-on)                                                                         |
| `interconnect_peering.revoked`                  | `interconnect-peering-revoked`         | A network peering was revoked (to the other side, both sides when an administrator revokes; Interconnect add-on)                                     |
| `app_installation.failed`                       | `app-installation-failed`              | An install, update or settings change of an application failed (Application Store add-on)                                                            |
| `backup.failed`                                 | `backup-failed`                        | A backup of a service failed (Backups add-on)                                                                                                        |
| `backup.overdue`                                | `backup-overdue`                       | A backup plan had no usable backup for longer than its schedule allows (Backups add-on)                                                              |
| `alert.channel_message`                         | `alert-message`                        | An alert started, continues or ended, or a test message (Alerts add-on, to the address of the channel, never routed)                                 |
| `alert.channel_code_requested`                  | `alert-channel-code`                   | Code to confirm a new channel address (Alerts add-on, never routed)                                                                                  |
| `dns_zone.expiring`                             | `dns-domain-expiring`                  | An unused own domain is removed in a week (DNS add-on)                                                                                               |
| `dns_zone.expired`                              | `dns-domain-expired`                   | An unused own domain was removed (DNS add-on)                                                                                                        |
| `dns_zone.records_left`                         | `dns-records-left`                     | Records of an ended service could not be deleted in the customer's own DNS account                                                                   |
| `domain.*` (except `domain.renewed`)            | `domain-event`                         | A domain is active, failed, could not be renewed, expires or expired, needs a confirmation, is being transferred away or ended (Domain add-on)       |
| `customer_dns_account.verification_failed`      | `customer-dns-account-invalid`         | The credentials of a customer's DNS account were rejected (once per incident)                                                                        |
| `customer_cloud_account.locked`                 | `customer-cloud-account-locked`        | Staff locked a customer's cloud account                                                                                                              |
| `customer_cloud_account.unlocked`               | `customer-cloud-account-unlocked`      | Staff unlocked a customer's cloud account                                                                                                            |
| `customer_dns_account.locked`                   | `customer-dns-account-locked`          | Staff locked a customer's DNS account                                                                                                                |
| `customer_dns_account.unlocked`                 | `customer-dns-account-unlocked`        | Staff unlocked a customer's DNS account                                                                                                              |
| `document.signature_requested`                  | `document-signature-requested`         | A signer of a document is invited (or the invitation is resent)                                                                                      |
| `document.signature_reminder`                   | `document-signature-reminder`          | Reminder for an invited signer                                                                                                                       |
| `document.signing_code`                         | `document-signing-code`                | One-time code to confirm a signature (never routed)                                                                                                  |
| `document.completed`                            | `document-completed`                   | Document signed by every party (final PDF attached, with Document ID and verification link), also for a spooled final copy                           |
| `document.declined`                             | `document-declined`                    | A signer declined (to the signers invited so far)                                                                                                    |
| `document.voided`                               | `document-voided`                      | The sender voided the document (to the signers invited so far)                                                                                       |
| `document.expired`                              | `document-expired`                     | The document expired (to the signers invited so far)                                                                                                 |
| `customer_profile.notification_routing_changed` | `notification-routing-changed`         | Security notice: the notification routing of the profile or a reference changed (to the previous profile email plus the account email, never routed) |
| `user.email_confirmation_requested`             | `email-confirmation`                   | Identity registration / email change                                                                                                                 |
| `user.password_reset_requested`                 | `password-reset`                       | Password reset                                                                                                                                       |

## Recipients and custom notification routing

Customer emails go to the **profile email**, else to the **account (login) email**. A customer profile can override this per **notification group** ("Custom notification routing" in the profile form of the customer and of admins / managers): a recipient plus any number of carbon copies (up to 20) per group. Resolution order of an email:

1. the route of a **customer reference** on the document (invoice based emails only: `invoice.issued`, `invoice.voided`, `invoice.partial_credit_issued`, `payment.*`, `dunning_notice.issued`; first routed reference in the order order, contract, project, buyer; looked up live in the registry),
2. the profile route of the email's group,
3. the profile email,
4. the account email.

The level that supplies the recipient also supplies its carbon copies (levels 3 and 4 have none). Customers without routing get exactly what they got before.

| Group       | Emails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `invoicing` | `invoice.issued`, `invoice.voided`, `invoice.partial_credit_issued`                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `payments`  | `payment.succeeded`, `payment.failed`, `dunning_notice.issued`; also the email handed to the payment checkout (receipts of the payment provider)                                                                                                                                                                                                                                                                                                                                                                                                |
| `sales`     | `offer.archived`, `offer.accepted`, `offer.declined`, `offer.revoked`, `offer.expired`, `subscription.created`, `shipment.shipped`                                                                                                                                                                                                                                                                                                                                                                                                              |
| `contracts` | `subscription.renewal_reminder`, `subscription.price_changed`, `subscription.cancel_scheduled`, `subscription.canceled`, `subscription.resumed`, `subscription.withdrawn`                                                                                                                                                                                                                                                                                                                                                                       |
| `service`   | `subscription.config_change_requested`, `subscription.config_changed`, `subscription.config_change_failed`, `addon.*`, `antivirus_threat.detected`, `interconnect_peering.accepted`, `interconnect_peering.revoked`, `app_installation.failed`, `backup.failed`, `backup.overdue`, `dns_zone.expiring`, `dns_zone.expired`, `dns_zone.records_left`, `domain.*`, `customer_dns_account.verification_failed`, `customer_cloud_account.locked`, `customer_cloud_account.unlocked`, `customer_dns_account.locked`, `customer_dns_account.unlocked` |
| `documents` | `document.signature_requested`, `document.signature_reminder`, `document.completed`, `document.declined`, `document.voided`, `document.expired` (customer parties of [signable documents](./documents-and-signatures.md))                                                                                                                                                                                                                                                                                                                       |

Never routed: `withdrawal.confirmation_requested` (part of the identity check against the profile email), `collection_case.submitted` (collection agency), `user.*` (account emails), `subscription.ssh_access_granted` (security alert), `document.signing_code` (part of the signer confirmation), `alert.channel_message` and `alert.channel_code_requested` (alert channels have their own addresses) and `customer_profile.notification_routing_changed`. Document emails to employees and external signers always go to the party address; customer parties without a `documents` route get them at the party email, else the profile or account email. Changing the route of any group (or a reference route) sends that security notice to the previous profile email, with a copy to the account email (groups only, never the new addresses); routing set when a profile is created is announced as well. Routes are stored encrypted (AES-256-GCM); webhooks and audit logs never carry the addresses. Postal letters and the email printed on documents keep using the profile.

## Delivery and retries

- Job: `email-deliver`, max **3** attempts, exponential backoff from 5s
- Attachments: storage keys only in the job payload; PDFs loaded in the worker via `EMAIL_ATTACHMENT_RESOLVER` (BillingModule; resolved across module boundaries at delivery time). Dunning notices and collection case files are read from their file storage areas (`customer/dunning`, `customer/collections`)
- Audit: `email_deliveries` rows per attempt; `recipient`, `cc_recipients`, `template_context`, and `error_message` encrypted with AES-256-GCM (`ENCRYPTION_KEY`)
- Carbon copies (`cc` in the job payload) are trimmed and deduplicated and never repeat the recipient
- OTP/reset codes are stripped from persisted `template_context`

## Future (webhook-only today)

`payment.initiated`, `invoice.created`, `invoice.overdue`, `dunning_case.*`, `collection_case.*` (except `submitted`), `subscription.service.suspended` / `unsuspended`, `subscription.updated`, project/milestone/ticket/time_entry CRUD, `datev_export.*`, `addon.collection_failed`, `service_type.allowed_providers_changed`, `service_plan.allowed_providers_changed`, `service_plan.allowed_os_images_changed`
