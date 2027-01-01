import type { EmailSubjectBuilder, EmailSubjectRegistry } from '@forepath/shared/backend/util-email';

function asString(value: unknown): string {
  return typeof value === 'string' ? value : String(value ?? '');
}

/**
 * Subject from the billing catalog in the email's language (`email.<template>.subject`, parameters from the template
 * context); `english` is used when the notifications module has no message catalog.
 */
function subject(
  key: string,
  english: (context: Record<string, unknown>) => string,
  params: (context: Record<string, unknown>) => Record<string, string> = () => ({}),
): EmailSubjectBuilder {
  return (context, translate) => (translate ? translate(key, params(context)) : english(context));
}

const planParams = (ctx: Record<string, unknown>) => ({ planName: asString(ctx.planName) });
const addonParams = (ctx: Record<string, unknown>) => ({ addonName: asString(ctx.addonName) });
const offerParams = (ctx: Record<string, unknown>) => ({ offerNumber: asString(ctx.offerNumber) });
const invoiceParams = (ctx: Record<string, unknown>) => ({ invoiceNumber: asString(ctx.invoiceNumber) });
const documentParams = (ctx: Record<string, unknown>) => ({
  documentNumber: asString(ctx.documentNumber),
  documentTitle: asString(ctx.documentTitle),
});
const creditNoteParams = (ctx: Record<string, unknown>) => ({
  creditNoteNumber: asString(ctx.creditNoteNumber),
  invoiceNumber: asString(ctx.invoiceNumber),
});
/** Events of the shared template `domain-event`; the publisher sets one of them in the context. */
const DOMAIN_EVENT_SUBJECTS: Readonly<Record<string, string>> = {
  activated: 'Domain active',
  failed: 'Domain order failed',
  renewalFailed: 'Domain renewal failed',
  expiring: 'Domain expires soon',
  expired: 'Domain expired',
  verificationRequired: 'Please confirm the owner of the domain',
  transferOut: 'Domain is being transferred away',
  ended: 'Domain ended',
};
const domainEventSubject: EmailSubjectBuilder = (context, translate) => {
  const event = Object.keys(DOMAIN_EVENT_SUBJECTS).find((key) => context[key] === true) ?? 'activated';
  const domainName = asString(context.domainName);

  return translate
    ? translate(`email.domain${event[0].toUpperCase()}${event.slice(1)}.subject`, { domainName })
    : `${DOMAIN_EVENT_SUBJECTS[event]}: ${domainName}`;
};

export const BILLING_EMAIL_SUBJECTS: EmailSubjectRegistry = {
  'domain-event': domainEventSubject,
  'invoice-issued': subject(
    'email.invoiceIssued.subject',
    (ctx) => `Your invoice ${asString(ctx.invoiceNumber)} is ready`,
    invoiceParams,
  ),
  'offer-archived': subject(
    'email.offerArchived.subject',
    (ctx) => `Your offer ${asString(ctx.offerNumber)} is ready`,
    offerParams,
  ),
  'offer-accepted-confirmation': subject(
    'email.offerAcceptedConfirmation.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} accepted`,
    offerParams,
  ),
  'offer-declined-confirmation': subject(
    'email.offerDeclinedConfirmation.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} declined`,
    offerParams,
  ),
  'offer-revoked': subject(
    'email.offerRevoked.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} withdrawn`,
    offerParams,
  ),
  'offer-expired': subject(
    'email.offerExpired.subject',
    (ctx) => `Offer ${asString(ctx.offerNumber)} expired`,
    offerParams,
  ),
  'invoice-voided': subject(
    'email.invoiceVoided.subject',
    (ctx) => `Credit note ${asString(ctx.creditNoteNumber)} for invoice ${asString(ctx.invoiceNumber)}`,
    creditNoteParams,
  ),
  'invoice-partial-credit': subject(
    'email.invoicePartialCredit.subject',
    (ctx) => `Credit note ${asString(ctx.creditNoteNumber)} for invoice ${asString(ctx.invoiceNumber)}`,
    creditNoteParams,
  ),
  'subscription-renewal-reminder': (ctx, translate) => {
    const billInAdvance = ctx.billInAdvance === true;

    if (translate) {
      return translate(
        billInAdvance
          ? 'email.subscriptionRenewalReminder.subjectCharge'
          : 'email.subscriptionRenewalReminder.subjectRenewal',
        planParams(ctx),
      );
    }

    return billInAdvance
      ? `Upcoming subscription charge: ${asString(ctx.planName)}`
      : `Upcoming subscription renewal: ${asString(ctx.planName)}`;
  },
  'withdrawal-confirmation': subject('email.withdrawalConfirmation.subject', () => 'Confirm your statutory withdrawal'),
  'payment-succeeded': subject(
    'email.paymentSucceeded.subject',
    (ctx) => `Payment received for invoice ${asString(ctx.invoiceNumber)}`,
    invoiceParams,
  ),
  'payment-failed': subject(
    'email.paymentFailed.subject',
    (ctx) => `Payment failed for invoice ${asString(ctx.invoiceNumber)}`,
    invoiceParams,
  ),
  'subscription-created': subject(
    'email.subscriptionCreated.subject',
    (ctx) => `Order confirmation: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-cancel-scheduled': subject(
    'email.subscriptionCancelScheduled.subject',
    (ctx) => `Cancellation scheduled: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-canceled': subject(
    'email.subscriptionCanceled.subject',
    (ctx) => `Subscription ended: ${asString(ctx.planName)}`,
    planParams,
  ),
  'shipment-shipped': subject(
    'email.shipmentShipped.subject',
    (ctx) => `Your shipment ${asString(ctx.shipmentNumber)} is on its way`,
    (ctx) => ({ shipmentNumber: asString(ctx.shipmentNumber) }),
  ),
  'subscription-resumed': subject(
    'email.subscriptionResumed.subject',
    (ctx) => `Subscription resumed: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-withdrawn': subject(
    'email.subscriptionWithdrawn.subject',
    (ctx) => `Withdrawal completed: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-config-change-requested': subject(
    'email.subscriptionConfigChangeRequested.subject',
    (ctx) => `Configuration change received: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-config-change-applied': subject(
    'email.subscriptionConfigChangeApplied.subject',
    (ctx) => `Configuration change applied: ${asString(ctx.planName)}`,
    planParams,
  ),
  'subscription-config-change-failed': subject(
    'email.subscriptionConfigChangeFailed.subject',
    (ctx) => `Configuration change failed: ${asString(ctx.planName)}`,
    planParams,
  ),
  'price-change': subject('email.priceChange.subject', () => 'Your subscription prices have been updated'),
  'addon-activated': subject(
    'email.addonActivated.subject',
    (ctx) => `Addon activated: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'addon-deactivated': subject(
    'email.addonDeactivated.subject',
    (ctx) => `Addon deactivated: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'antivirus-threat-detected': subject(
    'email.antivirusThreatDetected.subject',
    (ctx) => `Threats detected on ${asString(ctx.serviceName)}`,
    (ctx) => ({ serviceName: asString(ctx.serviceName) }),
  ),
  'interconnect-peering-accepted': subject(
    'email.interconnectPeeringAccepted.subject',
    (ctx) => `Network peering accepted: ${asString(ctx.networkName)}`,
    (ctx) => ({ networkName: asString(ctx.networkName) }),
  ),
  'dns-domain-expiring': subject(
    'email.dnsDomainExpiring.subject',
    (ctx) => `Your domain ${asString(ctx.domain)} will be removed`,
    (ctx) => ({ domain: asString(ctx.domain) }),
  ),
  'dns-records-left': subject(
    'email.dnsRecordsLeft.subject',
    (ctx) => `DNS records left in ${asString(ctx.domain)}`,
    (ctx) => ({ domain: asString(ctx.domain) }),
  ),
  'customer-cloud-account-locked': subject(
    'email.customerCloudAccountLocked.subject',
    (ctx) => `Your cloud account ${asString(ctx.accountName)} was locked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-cloud-account-unlocked': subject(
    'email.customerCloudAccountUnlocked.subject',
    (ctx) => `Your cloud account ${asString(ctx.accountName)} was unlocked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-dns-account-locked': subject(
    'email.customerDnsAccountLocked.subject',
    (ctx) => `Your DNS account ${asString(ctx.accountName)} was locked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-dns-account-unlocked': subject(
    'email.customerDnsAccountUnlocked.subject',
    (ctx) => `Your DNS account ${asString(ctx.accountName)} was unlocked`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-dns-account-invalid': subject(
    'email.customerDnsAccountInvalid.subject',
    (ctx) => `DNS account credentials rejected: ${asString(ctx.accountName)}`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'dns-domain-expired': subject(
    'email.dnsDomainExpired.subject',
    (ctx) => `Your domain ${asString(ctx.domain)} was removed`,
    (ctx) => ({ domain: asString(ctx.domain) }),
  ),
  'app-installation-failed': subject(
    'email.appInstallationFailed.subject',
    (ctx) => `Application problem: ${asString(ctx.installationName)}`,
    (ctx) => ({ installationName: asString(ctx.installationName) }),
  ),
  'backup-failed': subject(
    'email.backupFailed.subject',
    (ctx) => `Backup failed: ${asString(ctx.serviceName)}`,
    (ctx) => ({ serviceName: asString(ctx.serviceName) }),
  ),
  'backup-overdue': subject(
    'email.backupOverdue.subject',
    (ctx) => `Backup overdue: ${asString(ctx.serviceName)}`,
    (ctx) => ({ serviceName: asString(ctx.serviceName) }),
  ),
  'interconnect-peering-revoked': subject(
    'email.interconnectPeeringRevoked.subject',
    (ctx) => `Network peering revoked: ${asString(ctx.networkName)}`,
    (ctx) => ({ networkName: asString(ctx.networkName) }),
  ),
  'addon-provision-failed': subject(
    'email.addonProvisionFailed.subject',
    (ctx) => `Addon provisioning failed: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'customer-cloud-account-invalid': subject(
    'email.customerCloudAccountInvalid.subject',
    (ctx) => `Cloud account credentials rejected: ${asString(ctx.accountName)}`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'customer-cloud-server-left': subject(
    'email.customerCloudServerLeft.subject',
    (ctx) => `Server left in your cloud account: ${asString(ctx.accountName)}`,
    (ctx) => ({ accountName: asString(ctx.accountName) }),
  ),
  'addon-teardown-failed': subject(
    'email.addonTeardownFailed.subject',
    (ctx) => `Addon teardown failed: ${asString(ctx.addonName)}`,
    addonParams,
  ),
  'ssh-access-granted': subject(
    'email.sshAccessGranted.subject',
    (ctx) => `SSH access key revealed: ${asString(ctx.planName)}`,
    planParams,
  ),
  'dunning-notice': subject(
    'email.dunningNotice.subject',
    (ctx) => `${asString(ctx.levelName)} for invoice ${asString(ctx.invoiceNumber)}`,
    (ctx) => ({ levelName: asString(ctx.levelName), invoiceNumber: asString(ctx.invoiceNumber) }),
  ),
  'collection-case-file': subject(
    'email.collectionCaseFile.subject',
    (ctx) => `Collection case ${asString(ctx.caseNumber)}`,
    (ctx) => ({ caseNumber: asString(ctx.caseNumber) }),
  ),
  'document-signature-requested': subject(
    'documents.email.signatureRequested.subject',
    (ctx) => `Please sign: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-signature-reminder': subject(
    'documents.email.signatureReminder.subject',
    (ctx) => `Reminder: please sign ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-signing-code': subject(
    'documents.email.signingCode.subject',
    (ctx) => `Your signing code for ${asString(ctx.documentNumber)}`,
    documentParams,
  ),
  'document-completed': subject(
    'documents.email.completed.subject',
    (ctx) => `Signed by all parties: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-declined': subject(
    'documents.email.declined.subject',
    (ctx) => `Signature declined: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-voided': subject(
    'documents.email.voided.subject',
    (ctx) => `Document withdrawn: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'document-expired': subject(
    'documents.email.expired.subject',
    (ctx) => `Document expired: ${asString(ctx.documentTitle)} (${asString(ctx.documentNumber)})`,
    documentParams,
  ),
  'alert-message': subject(
    'email.alertMessage.subject',
    (ctx) => asString(ctx.title),
    (ctx) => ({ title: asString(ctx.title) }),
  ),
  'alert-channel-code': subject('email.alertChannelCode.subject', () => 'Confirm this address for alerts'),
  'notification-routing-changed': subject(
    'email.notificationRoutingChanged.subject',
    () => 'Your notification routing was changed',
  ),
};

export const BILLING_EMAIL_EVENTS = [
  'invoice.issued',
  'offer.archived',
  'offer.accepted',
  'offer.declined',
  'offer.revoked',
  'offer.expired',
  'invoice.voided',
  'invoice.partial_credit_issued',
  'subscription.renewal_reminder',
  'withdrawal.confirmation_requested',
  'payment.succeeded',
  'payment.failed',
  'subscription.created',
  'subscription.cancel_scheduled',
  'subscription.canceled',
  'shipment.shipped',
  'subscription.resumed',
  'subscription.withdrawn',
  'subscription.config_change_requested',
  'subscription.config_changed',
  'subscription.config_change_failed',
  'subscription.price_changed',
  'subscription.ssh_access_granted',
  'addon.activated',
  'addon.deactivated',
  'addon.provision_failed',
  'addon.teardown_failed',
  'antivirus_threat.detected',
  'customer_cloud_account.verification_failed',
  'customer_cloud_account.locked',
  'customer_cloud_account.unlocked',
  'subscription.service.left_in_customer_cloud',
  'interconnect_peering.accepted',
  'interconnect_peering.revoked',
  'app_installation.failed',
  'backup.failed',
  'backup.overdue',
  'alert.channel_message',
  'alert.channel_code_requested',
  'domain.activated',
  'domain.failed',
  'domain.renewal_failed',
  'domain.expiring',
  'domain.expired',
  'domain.verification_required',
  'domain.transfer_out',
  'domain.ended',
  'dns_zone.expiring',
  'dns_zone.expired',
  'dns_zone.records_left',
  'customer_dns_account.verification_failed',
  'customer_dns_account.locked',
  'customer_dns_account.unlocked',
  'dunning_notice.issued',
  'collection_case.submitted',
  'customer_profile.notification_routing_changed',
  'document.signature_requested',
  'document.signature_reminder',
  'document.signing_code',
  'document.completed',
  'document.declined',
  'document.voided',
  'document.expired',
] as const;

export type BillingEmailEventType = (typeof BILLING_EMAIL_EVENTS)[number];
