import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/**
 * Billing emails: subjects, bodies, labels and fallbacks (keys `email.<templateKey>.*`, shared texts `email.common.*`).
 * The layout's VAT label (`email.layout.vatIdLabel`) belongs to the identity email messages.
 */
export const EMAIL_MESSAGES: LanguageMessageCatalogs = {
  en: {
    // Shared texts
    'email.common.greeting': 'Dear {name},',
    'email.common.greetingFallback': 'Dear Customer,',
    'email.common.totalAmount': 'Total amount:',
    'email.common.amountDue': 'Amount due:',
    'email.common.yourReference': 'Your reference:',
    'email.common.validUntil': 'Valid until:',
    'email.common.subscriptionName': '"{planName}"',
    'email.common.subscriptionNameWithNumber': '"{planName}" ({subscriptionNumber})',
    'email.common.reviewSubscription': 'You can review your subscription from your billing account.',
    'email.common.contactSupportIfContinues': 'Please contact support if this issue continues.',
    'email.common.priceDifferenceNextInvoice':
      'Any price difference for the current billing period is settled with your next invoice.',
    'email.common.timeUtc': '{dateTime} UTC',

    // Add-ons
    'email.addonActivated.subject': 'Addon activated: {addonName}',
    'email.addonActivated.title': 'Addon activated',
    'email.addonActivated.body': 'The addon "{addonName}" has been activated on your subscription {subscription}.',
    'email.addonDeactivated.subject': 'Addon deactivated: {addonName}',
    'email.addonDeactivated.title': 'Addon deactivated',
    'email.addonDeactivated.body': 'The addon "{addonName}" has been deactivated on your subscription {subscription}.',
    'email.customerCloudAccountInvalid.subject': 'Cloud account credentials rejected: {accountName}',
    'email.customerCloudAccountInvalid.title': 'Cloud account credentials rejected',
    'email.customerCloudAccountInvalid.body':
      'The credentials of your cloud account "{accountName}" ({providerName}) were rejected by the provider. Services running in this account cannot be managed until the credentials work again.',
    'email.customerCloudAccountInvalid.action':
      'Update the credentials under Cloud accounts in the customer portal and verify them.',
    'email.customerCloudServerLeft.subject': 'Server left in your cloud account: {accountName}',
    'email.customerCloudServerLeft.title': 'Server left in your cloud account',
    'email.customerCloudServerLeft.body':
      'Your subscription {subscription} has ended, but its server could not be deleted in your cloud account "{accountName}" because the credentials were rejected.',
    'email.customerCloudServerLeft.action':
      'The server (ID {serverId}) still exists in your cloud account and may cause costs with your provider. Please delete it yourself.',
    'email.addonProvisionFailed.subject': 'Addon provisioning failed: {addonName}',
    'email.addonProvisionFailed.title': 'Addon provisioning failed',
    'email.addonProvisionFailed.body':
      'We could not activate the addon "{addonName}" on your subscription {subscription}.',
    'email.antivirusThreatDetected.subject': 'Threats detected on {serviceName}',
    'email.antivirusThreatDetected.title': 'Threats detected',
    'email.antivirusThreatDetected.body':
      'The antivirus scan of {serviceName} ({subscription}) found {threatCount} infected file(s).',
    'email.antivirusThreatDetected.action':
      'Review the findings in the Antivirus tab of the service and quarantine or delete the files.',
    'email.interconnectPeeringAccepted.subject': 'Network peering accepted: {networkName}',
    'email.interconnectPeeringAccepted.title': 'Network peering accepted',
    'email.interconnectPeeringAccepted.body':
      'The peering between your Interconnect network {networkName} and the network {peerNetworkName} was accepted.',
    'email.interconnectPeeringAccepted.bodyPlain': 'A peering of your Interconnect network {networkName} was accepted.',
    'email.interconnectPeeringAccepted.action':
      'The gateways are connected automatically. Review the shared prefixes in the Networks area of the console.',
    'email.interconnectPeeringRevoked.subject': 'Network peering revoked: {networkName}',
    'email.interconnectPeeringRevoked.title': 'Network peering revoked',
    'email.interconnectPeeringRevoked.body':
      'The peering between your Interconnect network {networkName} and the network {peerNetworkName} was revoked.',
    'email.interconnectPeeringRevoked.bodyPlain': 'A peering of your Interconnect network {networkName} was revoked.',
    'email.interconnectPeeringRevoked.action':
      'The link between the gateways was removed. Traffic between the two networks is no longer routed.',
    'email.appInstallationFailed.subject': 'Application problem: {installationName}',
    'email.appInstallationFailed.title': 'An application needs your attention',
    'email.appInstallationFailed.body':
      'The {operation} of {appTitle} ({installationName}) on {serviceName} did not complete. A failed update keeps the previous version running.',
    'email.appInstallationFailed.action':
      'Open the Applications tab of the service to see what went wrong, then retry or change the settings.',
    'email.appInstallationFailed.actionSwarm':
      'Open the Applications tab of the swarm to see what went wrong, then retry or change the settings.',
    'email.appInstallationFailed.bodyProblem':
      'Applications in the swarm {serviceName} have a problem at the moment: {installationName}',
    'email.appInstallationFailed.actionProblem':
      'The Applications tab of the swarm shows the reason. The applications continue on their own once it is resolved, for example when a server is back.',
    'email.domainActivated.subject': 'Domain active: {domainName}',
    'email.domainActivated.title': 'Your domain is active',
    'email.domainActivated.body': 'Your domain {domainName} is active now.',
    'email.domainActivated.action': 'Contacts, nameservers and other settings are on the Domain tab of the service.',
    'email.domainFailed.subject': 'Domain order not completed: {domainName}',
    'email.domainFailed.title': 'The registrar refused your order',
    'email.domainFailed.body': 'The order of the domain {domainName} was refused by the registrar.',
    'email.domainFailed.action':
      'Open the domain in the console to correct the details and try again, or withdraw the order there.',
    'email.domainRenewalFailed.subject': 'Domain could not be renewed: {domainName}',
    'email.domainRenewalFailed.title': 'The renewal of your domain failed',
    'email.domainRenewalFailed.body': 'The domain {domainName} could not be renewed yet.',
    'email.domainRenewalFailed.action':
      'We keep trying. If the domain is in your own registrar account, check its balance and credentials.',
    'email.domainExpiring.subject': 'Domain expires soon: {domainName}',
    'email.domainExpiring.title': 'Your domain will not be renewed',
    'email.domainExpiring.body':
      'The domain {domainName} is not renewed, because the subscription was cancelled or is suspended.',
    'email.domainExpiring.action':
      'To keep the domain, resume the subscription or settle open invoices before it expires.',
    'email.domainExpired.subject': 'Domain expired: {domainName}',
    'email.domainExpired.title': 'Your domain has expired',
    'email.domainExpired.body': 'The domain {domainName} has expired.',
    'email.domainExpired.action':
      'Websites and email addresses of the domain may stop working. Contact us if you still need it.',
    'email.domainVerificationRequired.subject': 'Please confirm the owner of {domainName}',
    'email.domainVerificationRequired.title': 'The owner has to confirm the email address',
    'email.domainVerificationRequired.body': 'The owner of the domain {domainName} has to confirm the email address.',
    'email.domainVerificationRequired.action':
      'The registrar sent a separate message to the owner. Without the confirmation the registry may switch the domain off.',
    'email.domainTransferOut.subject': 'Domain is being transferred: {domainName}',
    'email.domainTransferOut.title': 'Your domain is moving to another registrar',
    'email.domainTransferOut.body': 'A transfer of the domain {domainName} to another registrar was started.',
    'email.domainTransferOut.action': 'If you did not start it, contact us right away.',
    'email.domainEnded.subject': 'Domain no longer managed here: {domainName}',
    'email.domainEnded.title': 'We no longer manage your domain',
    'email.domainEnded.body': 'The domain {domainName} is no longer managed by us.',
    'email.domainEnded.action':
      'If it is in your own registrar account, it stays there. It is no longer renewed automatically: renew it there in time.',
    'email.domainEvent.expiresAt': 'Expires on {expiresAt}',
    'email.backupFailed.subject': 'Backup failed: {serviceName}',
    'email.backupFailed.title': 'A backup needs your attention',
    'email.backupFailed.body': 'The backup "{planName}" of {serviceName} failed. {reason}',
    'email.backupFailed.action':
      'Open the Backups tab of the service to see the details. The next backup starts at its regular time; earlier backups are not affected.',
    'email.backupOverdue.subject': 'Backup overdue: {serviceName}',
    'email.backupOverdue.title': 'No recent backup',
    'email.backupOverdue.body': 'The backup "{planName}" of {serviceName} has not completed for longer than planned.',
    'email.backupOverdue.last': 'Last completed backup: {lastSuccessAt}',
    'email.backupOverdue.never': 'This plan has no completed backup yet.',
    'email.backupOverdue.action': 'Open the Backups tab of the service to check the plan and its target.',
    'email.alertMessage.subject': '{title}',
    'email.alertMessage.test': 'This is a test. Alerts of your services arrive at this address.',
    'email.alertMessage.resolved': 'The value is back to normal. There is nothing left to do.',
    'email.alertMessage.action': 'Open the Alerts tab of the service to see the details.',
    'email.alertMessage.hint': 'You receive this email because this address is an alert channel of your account.',
    'email.alertChannelCode.subject': 'Confirm this address for alerts',
    'email.alertChannelCode.title': 'Confirm this address',
    'email.alertChannelCode.intro': 'Enter this code in the console, so that alerts can be sent to this address:',
    'email.alertChannelCode.hint':
      'The code is valid for {minutes} minutes. If you did not request it, you can ignore this email.',
    'email.customerCloudAccountLocked.subject': 'Your cloud account {accountName} was locked',
    'email.customerCloudAccountLocked.title': 'Cloud account locked',
    'email.customerCloudAccountLocked.body':
      'Our team locked your cloud account {accountName} ({providerName}). It cannot be used for new orders until it is unlocked. Services that already run in it keep working.',
    'email.customerCloudAccountLocked.action': 'Please contact our support if you have questions.',
    'email.customerCloudAccountUnlocked.subject': 'Your cloud account {accountName} was unlocked',
    'email.customerCloudAccountUnlocked.title': 'Cloud account unlocked',
    'email.customerCloudAccountUnlocked.body': 'Our team unlocked your cloud account {accountName} ({providerName}).',
    'email.customerCloudAccountUnlocked.action': 'You can use it for new orders again.',
    'email.customerDnsAccountLocked.subject': 'Your DNS account {accountName} was locked',
    'email.customerDnsAccountLocked.title': 'DNS account locked',
    'email.customerDnsAccountLocked.body':
      'Our team locked your DNS account {accountName} ({providerName}). No further domains can be added to it until it is unlocked. Domains that are already connected keep working.',
    'email.customerDnsAccountLocked.action': 'Please contact our support if you have questions.',
    'email.customerDnsAccountUnlocked.subject': 'Your DNS account {accountName} was unlocked',
    'email.customerDnsAccountUnlocked.title': 'DNS account unlocked',
    'email.customerDnsAccountUnlocked.body': 'Our team unlocked your DNS account {accountName} ({providerName}).',
    'email.customerDnsAccountUnlocked.action': 'You can add domains to it again.',
    'email.customerDnsAccountInvalid.subject': 'DNS account credentials rejected: {accountName}',
    'email.customerDnsAccountInvalid.title': 'DNS account credentials rejected',
    'email.customerDnsAccountInvalid.body':
      'The credentials of your DNS account "{accountName}" ({providerName}) were rejected by the provider. The domains in this account keep working, but their records cannot be changed until the credentials work again.',
    'email.customerDnsAccountInvalid.action':
      'Update the credentials under Cloud accounts, DNS in the customer portal and verify them.',
    'email.dnsRecordsLeft.subject': 'DNS records left in {domain}',
    'email.dnsRecordsLeft.title': 'Please remove DNS records',
    'email.dnsRecordsLeft.body':
      'A service that used your domain {domain} has ended, but we could not remove its DNS records: {records}. They still point to a server address that may be given to someone else.',
    'email.dnsRecordsLeft.action': 'Please delete these records at your DNS provider if you no longer need them.',
    'email.dnsDomainExpiring.subject': 'Your domain {domain} will be removed',
    'email.dnsDomainExpiring.title': 'Domain not in use',
    'email.dnsDomainExpiring.body':
      'You added the domain {domain}, but it does not use our nameservers yet and is not assigned to a service. It will be removed on {removalAt}, together with the DNS records you prepared.',
    'email.dnsDomainExpiring.bodyOwnAccount':
      'You connected the domain {domain} from your own DNS account, but it is not active there yet and is not assigned to a service. It will be disconnected on {removalAt}. The domain and its DNS records in your account stay as they are.',
    'email.dnsDomainExpiring.action':
      'To keep it, set the nameservers shown under Domains at your registrar, or assign the domain to a service.',
    'email.dnsDomainExpired.subject': 'Your domain {domain} was removed',
    'email.dnsDomainExpired.title': 'Domain removed',
    'email.dnsDomainExpired.body':
      'The domain {domain} never used our nameservers and was not assigned to a service, so we removed it together with its DNS records here. Your registration at the registrar is not affected.',
    'email.dnsDomainExpired.bodyOwnAccount':
      'The domain {domain} was never active in your own DNS account and was not assigned to a service, so we disconnected it. The domain and its DNS records in your account were not changed.',
    'email.dnsDomainExpired.action': 'You can add the domain again under Domains at any time.',
    'email.addonTeardownFailed.subject': 'Addon teardown failed: {addonName}',
    'email.addonTeardownFailed.title': 'Addon teardown failed',
    'email.addonTeardownFailed.body':
      'We could not fully deactivate the addon "{addonName}" on your subscription {subscription}.',

    // Collection case (to the collection agency)
    'email.collectionCaseFile.subject': 'Collection case {caseNumber}',
    'email.collectionCaseFile.title': 'New collection case',
    'email.collectionCaseFile.greetingTeam': 'Dear {name} team,',
    'email.collectionCaseFile.greetingGeneric': 'Hello,',
    'email.collectionCaseFile.intro':
      'We hand over the claim from invoice {invoiceNumber} as collection case {caseNumber}.',
    'email.collectionCaseFile.claim': 'Claim:',
    'email.collectionCaseFile.attachments':
      'The case file (summary, invoice and all dunning notices) and its machine-readable data are attached. Please refer to the case number in all correspondence.',

    // Dunning notice
    'email.dunningNotice.subject': '{levelName} for invoice {invoiceNumber}',
    'email.dunningNotice.intro': 'We have not yet received full payment for invoice {invoiceNumber}.',
    'email.dunningNotice.chargesIncluded': '(including {charges} of charges)',
    'email.dunningNotice.payBy': 'Please pay by {deadline}.',
    'email.dunningNotice.attached':
      'The notice {noticeNumber} is attached to this email. You can also view it and pay from your billing account.',
    'email.dunningNotice.disregard': 'If you have already paid in the meantime, please disregard this message.',

    // Invoices and credit notes
    'email.invoiceIssued.subject': 'Your invoice {invoiceNumber} is ready',
    'email.invoiceIssued.title': 'Your invoice is ready',
    'email.invoiceIssued.intro': 'Your invoice {invoiceNumber} is now available.',
    'email.invoiceIssued.dueDate': 'Due date:',
    'email.invoiceIssued.attached':
      'The invoice PDF is attached to this email. You can also view and download it from your billing account.',
    'email.invoicePartialCredit.subject': 'Credit note {creditNoteNumber} for invoice {invoiceNumber}',
    'email.invoicePartialCredit.title': 'Partial credit note issued',
    'email.invoicePartialCredit.intro':
      'Following your statutory withdrawal, we issued credit note {creditNoteNumber} for {amount} regarding invoice {invoiceNumber}.',
    'email.invoicePartialCredit.attached': 'The credit note is attached for your records.',
    'email.invoiceVoided.subject': 'Credit note {creditNoteNumber} for invoice {invoiceNumber}',
    'email.invoiceVoided.title': 'Credit note issued',
    'email.invoiceVoided.intro':
      'We have voided invoice {invoiceNumber}. The attached credit note {creditNoteNumber} confirms the cancellation.',
    'email.invoiceVoided.originalAvailable':
      'The original invoice PDF remains available in your billing account for your records.',

    // Notification routing
    'email.notificationRoutingChanged.subject': 'Your notification routing was changed',
    'email.notificationRoutingChanged.title': 'Notification routing changed',
    'email.notificationRoutingChanged.intro':
      'The recipients of the following notifications of your customer account were changed:',
    'email.notificationRoutingChanged.introReference':
      'The recipients of the following notifications of your customer account were changed for documents with the reference "{reference}":',
    'email.notificationRoutingChanged.destinationReference':
      'From now on these emails go to the addresses set on this reference.',
    'email.notificationRoutingChanged.destinationProfile':
      'From now on these emails go to the addresses set under "Custom notification routing" in your customer profile.',
    'email.notificationRoutingChanged.notYou':
      'If you did not make or request this change, please contact support immediately.',
    'email.notificationRoutingChanged.group.invoicing': 'Invoices and credit notes',
    'email.notificationRoutingChanged.group.payments': 'Payments and dunning notices',
    'email.notificationRoutingChanged.group.sales': 'Offers and orders',
    'email.notificationRoutingChanged.group.contracts': 'Contracts',
    'email.notificationRoutingChanged.group.service': 'Service and technical notices',
    'email.notificationRoutingChanged.group.documents': 'Documents and signatures',

    // Offers
    'email.offerAcceptedConfirmation.subject': 'Offer {offerNumber} accepted',
    'email.offerAcceptedConfirmation.title': 'Offer accepted',
    'email.offerAcceptedConfirmation.intro': 'Thank you for accepting offer {offerNumber}.',
    'email.offerAcceptedConfirmation.confirmationAttached': 'Your order confirmation {confirmationNumber} is attached.',
    'email.offerAcceptedConfirmation.processing': 'We will process the included services according to the offer terms.',
    'email.offerArchived.subject': 'Your offer {offerNumber} is ready',
    'email.offerArchived.title': 'Your offer is ready',
    'email.offerArchived.intro': 'Your offer {offerNumber} is now available.',
    'email.offerArchived.attached':
      'The offer PDF is attached to this email. You can also view and respond to it from your billing account.',
    'email.offerDeclinedConfirmation.subject': 'Offer {offerNumber} declined',
    'email.offerDeclinedConfirmation.title': 'Offer declined',
    'email.offerDeclinedConfirmation.intro': 'We have recorded that you declined offer {offerNumber}.',
    'email.offerDeclinedConfirmation.contact':
      'If you have any questions or would like a new offer, please get in touch with us.',
    'email.offerExpired.subject': 'Offer {offerNumber} expired',
    'email.offerExpired.title': 'Offer expired',
    'email.offerExpired.intro': 'Offer {offerNumber} has expired without being accepted.',
    'email.offerExpired.closing':
      'The offer can no longer be accepted. If you are still interested, please get in touch with us and we will be happy to send you a new offer.',
    'email.offerRevoked.subject': 'Offer {offerNumber} withdrawn',
    'email.offerRevoked.title': 'Offer withdrawn',
    'email.offerRevoked.intro': 'We have withdrawn offer {offerNumber}.',
    'email.offerRevoked.closing':
      'The offer can no longer be accepted. If you have any questions or would like a new offer, please get in touch with us.',

    // Payments
    'email.paymentFailed.subject': 'Payment failed for invoice {invoiceNumber}',
    'email.paymentFailed.title': 'Payment failed',
    'email.paymentFailed.intro': 'We were unable to process payment for invoice {invoiceNumber}.',
    'email.paymentFailed.action': 'Please update your payment method or try again from your billing account.',
    'email.paymentSucceeded.subject': 'Payment received for invoice {invoiceNumber}',
    'email.paymentSucceeded.title': 'Payment received',
    'email.paymentSucceeded.intro': 'We received your payment for invoice {invoiceNumber}.',
    'email.paymentSucceeded.amountPaid': 'Amount paid:',
    'email.paymentSucceeded.thanks': 'Thank you for your payment.',

    // Price change
    'email.priceChange.subject': 'Your subscription prices have been updated',
    'email.priceChange.title': 'Subscription price adjustments',
    'email.priceChange.intro':
      'Automatic price adjustment is enabled for your subscriptions. The prices below have been updated based on current provider costs.',
    'email.priceChange.columnSubscription': 'Subscription',
    'email.priceChange.columnProduct': 'Product',
    'email.priceChange.columnPreviousTotal': 'Previous total',
    'email.priceChange.columnNewTotal': 'New total',
    'email.priceChange.line':
      '{productName}: previous total {oldTotal}, new total {newTotal} (net {oldNet} -> {newNet}, tax {oldTax} -> {newTax})',
    'email.priceChange.lineWithNumber':
      '{productName} ({subscriptionNumber}): previous total {oldTotal}, new total {newTotal} (net {oldNet} -> {newNet}, tax {oldTax} -> {newTax})',
    'email.priceChange.withdrawal':
      'Statutory withdrawal: You may withdraw from this contract change within {days} days under applicable consumer protection rules.',

    // Shipments
    'email.shipmentShipped.subject': 'Your shipment {shipmentNumber} is on its way',
    'email.shipmentShipped.title': 'Your shipment is on its way',
    'email.shipmentShipped.intro': 'Your shipment {shipmentNumber} has been handed to the delivery service.',
    'email.shipmentShipped.carrier': 'Delivery service:',
    'email.shipmentShipped.trackingNumber': 'Tracking number:',
    'email.shipmentShipped.trackLink': 'Track your shipment',
    'email.shipmentShipped.contains': 'The shipment contains:',
    'email.shipmentShipped.follow': 'You can follow your shipments in your billing account under Orders, Shipments.',

    // SSH access
    'email.sshAccessGranted.subject': 'SSH access key revealed: {planName}',
    'email.sshAccessGranted.title': 'SSH access key revealed',
    'email.sshAccessGranted.details': '{planName}',
    'email.sshAccessGranted.detailsWithHost': '{planName}, host {hostname}',
    'email.sshAccessGranted.subscription': '({details})',
    'email.sshAccessGranted.subscriptionWithNumber': '"{subscriptionNumber}" ({details})',
    'email.sshAccessGranted.intro':
      'The SSH access key for your subscription {subscription} has been shown in the billing console.',
    'email.sshAccessGranted.time': 'Time:',
    'email.sshAccessGranted.supportNote':
      'Viewing this key may limit technical support for this specific service. The key can only be retrieved once.',
    'email.sshAccessGranted.notYou': 'If you did not perform this action yourself, please contact support immediately.',

    // Subscriptions
    'email.subscriptionCancelScheduled.subject': 'Cancellation scheduled: {planName}',
    'email.subscriptionCancelScheduled.title': 'Cancellation scheduled',
    'email.subscriptionCancelScheduled.intro': 'Your cancellation of subscription "{planName}" has been scheduled.',
    'email.subscriptionCancelScheduled.availableUntil':
      'Your service remains available until {date}. You can resume the subscription before that date.',
    'email.subscriptionCancelScheduled.endsShortly': 'Your service will end shortly.',
    'email.subscriptionCancelScheduled.unexpected':
      'If this was unexpected, please log in to your billing account and resume the subscription.',
    'email.subscriptionCanceled.subject': 'Subscription ended: {planName}',
    'email.subscriptionCanceled.title': 'Subscription ended',
    'email.subscriptionCanceled.intro': 'Your subscription "{planName}" has ended and access has been removed.',
    'email.subscriptionCanceled.effectiveDate': 'Effective date:',
    'email.subscriptionCanceled.unexpected':
      'If this was unexpected, please contact support or order a new subscription from your billing account.',
    'email.subscriptionConfigChangeApplied.subject': 'Configuration change applied: {planName}',
    'email.subscriptionConfigChangeApplied.title': 'Configuration change applied',
    'email.subscriptionConfigChangeApplied.intro':
      'The configuration change for your subscription {subscription} has been applied.',
    'email.subscriptionConfigChangeFailed.subject': 'Configuration change failed: {planName}',
    'email.subscriptionConfigChangeFailed.title': 'Configuration change failed',
    'email.subscriptionConfigChangeFailed.intro':
      'The configuration change for your subscription {subscription} could not be completed.',
    'email.subscriptionConfigChangeFailed.details':
      'Your subscription is active again and you were not charged for this change. Please try again from your billing account, or contact support if the problem persists.',
    'email.subscriptionConfigChangeRequested.subject': 'Configuration change received: {planName}',
    'email.subscriptionConfigChangeRequested.title': 'Configuration change received',
    'email.subscriptionConfigChangeRequested.intro':
      'We received your configuration change for the subscription {subscription}.',
    'email.subscriptionConfigChangeRequested.details':
      'The change is being applied now. We will send another email as soon as it is finished. Your service may restart briefly while the change is applied.',
    'email.subscriptionCreated.subject': 'Order confirmation: {planName}',
    'email.subscriptionCreated.title': 'Order confirmation',
    'email.subscriptionCreated.intro': 'Thank you for your order. Your subscription {subscription} is confirmed.',
    'email.subscriptionCreated.periodEnds': 'Current period ends on {date}.',
    'email.subscriptionCreated.setupFee': 'One-time setup fee: {price} (incl. VAT).',
    'email.subscriptionCreated.firstPrice':
      'Plan price per billing period: {price} until {date}, then {renewal} (incl. VAT).',
    'email.subscriptionCreated.addons': 'Selected addons:',
    'email.subscriptionCreated.addonPrice': '{price} per billing period',
    'email.subscriptionCreated.billedInAdvance':
      'This plan is billed in advance. The charge for the current period has been recorded and will appear on your next invoice.',
    'email.subscriptionCreated.billedInArrears':
      'This plan is billed in arrears. Usage for the current period will appear on your invoice after the period ends.',
    'email.subscriptionCreated.manage': 'You can manage your subscription from your billing account.',
    'email.subscriptionRenewalReminder.subjectCharge': 'Upcoming subscription charge: {planName}',
    'email.subscriptionRenewalReminder.subjectRenewal': 'Upcoming subscription renewal: {planName}',
    'email.subscriptionRenewalReminder.titleCharge': 'Upcoming subscription charge',
    'email.subscriptionRenewalReminder.titleRenewal': 'Upcoming subscription renewal',
    'email.subscriptionRenewalReminder.introCharge':
      'Your subscription "{planName}" is scheduled for its next charge on {date}.',
    'email.subscriptionRenewalReminder.introRenewal':
      'Your subscription "{planName}" is scheduled for renewal on {date}.',
    'email.subscriptionRenewalReminder.introChargeSoon':
      'Your subscription "{planName}" is scheduled for its next charge soon.',
    'email.subscriptionRenewalReminder.introRenewalSoon':
      'Your subscription "{planName}" is scheduled for renewal soon.',
    'email.subscriptionRenewalReminder.coversPeriod': 'This charge covers the period through {date}.',
    'email.subscriptionRenewalReminder.cancelHint':
      'If you wish to cancel, please log in to your account before that date.',
    'email.subscriptionResumed.subject': 'Subscription resumed: {planName}',
    'email.subscriptionResumed.title': 'Subscription resumed',
    'email.subscriptionResumed.intro':
      'Your subscription "{planName}" has been resumed. The scheduled cancellation was cleared and billing continues as configured.',
    'email.subscriptionWithdrawn.subject': 'Withdrawal completed: {planName}',
    'email.subscriptionWithdrawn.title': 'Statutory withdrawal completed',
    'email.subscriptionWithdrawn.intro':
      'Your statutory withdrawal for subscription {subscription} is complete. Access has been removed.',
    'email.subscriptionWithdrawn.withdrawalDate': 'Withdrawal date:',
    'email.subscriptionWithdrawn.refund':
      'If a refund or credit note applies for unused prepaid time, it is processed separately and you will receive a dedicated credit note email when available.',
    'email.subscriptionWithdrawn.unexpected': 'If this was unexpected, please contact support.',

    // Withdrawal confirmation code
    'email.withdrawalConfirmation.subject': 'Confirm your statutory withdrawal',
    'email.withdrawalConfirmation.title': 'Confirm your statutory withdrawal',
    'email.withdrawalConfirmation.intro': 'Please confirm your statutory withdrawal using the following code:',
    'email.withdrawalConfirmation.hint': 'Enter this code on the withdrawal page. The code expires in {expiry}.',
    'email.withdrawalConfirmation.expiryHours': { one: '1 hour', other: '{count} hours' },
  },
  de: {
    // Shared texts
    'email.common.greeting': 'Guten Tag {name},',
    'email.common.greetingFallback': 'Sehr geehrte Damen und Herren,',
    'email.common.totalAmount': 'Gesamtbetrag:',
    'email.common.amountDue': 'Offener Betrag:',
    'email.common.yourReference': 'Ihre Referenz:',
    'email.common.validUntil': 'Gültig bis:',
    'email.common.subscriptionName': '„{planName}“',
    'email.common.subscriptionNameWithNumber': '„{planName}“ ({subscriptionNumber})',
    'email.common.reviewSubscription': 'Sie können Ihr Abonnement in Ihrem Kundenkonto einsehen.',
    'email.common.contactSupportIfContinues':
      'Bitte wenden Sie sich an unseren Support, falls das Problem weiterhin besteht.',
    'email.common.priceDifferenceNextInvoice':
      'Eine etwaige Preisdifferenz für den laufenden Abrechnungszeitraum wird mit Ihrer nächsten Rechnung verrechnet.',
    'email.common.timeUtc': '{dateTime} UTC',

    // Add-ons
    'email.addonActivated.subject': 'Add-on aktiviert: {addonName}',
    'email.addonActivated.title': 'Add-on aktiviert',
    'email.addonActivated.body': 'das Add-on „{addonName}“ wurde für Ihr Abonnement {subscription} aktiviert.',
    'email.addonDeactivated.subject': 'Add-on deaktiviert: {addonName}',
    'email.addonDeactivated.title': 'Add-on deaktiviert',
    'email.addonDeactivated.body': 'das Add-on „{addonName}“ wurde für Ihr Abonnement {subscription} deaktiviert.',
    'email.customerCloudAccountInvalid.subject': 'Zugangsdaten des Cloud-Kontos abgelehnt: {accountName}',
    'email.customerCloudAccountInvalid.title': 'Zugangsdaten des Cloud-Kontos abgelehnt',
    'email.customerCloudAccountInvalid.body':
      'die Zugangsdaten Ihres Cloud-Kontos „{accountName}“ ({providerName}) wurden vom Anbieter abgelehnt. Dienste in diesem Konto können erst wieder verwaltet werden, wenn die Zugangsdaten funktionieren.',
    'email.customerCloudAccountInvalid.action':
      'Aktualisieren Sie die Zugangsdaten unter Cloud-Konten im Kundenportal und prüfen Sie sie.',
    'email.customerCloudServerLeft.subject': 'Server in Ihrem Cloud-Konto verblieben: {accountName}',
    'email.customerCloudServerLeft.title': 'Server in Ihrem Cloud-Konto verblieben',
    'email.customerCloudServerLeft.body':
      'Ihr Abonnement {subscription} wurde beendet, sein Server konnte in Ihrem Cloud-Konto „{accountName}“ jedoch nicht gelöscht werden, da die Zugangsdaten abgelehnt wurden.',
    'email.customerCloudServerLeft.action':
      'Der Server (ID {serverId}) besteht weiterhin in Ihrem Cloud-Konto und kann bei Ihrem Anbieter Kosten verursachen. Bitte löschen Sie ihn selbst.',
    'email.addonProvisionFailed.subject': 'Bereitstellung des Add-ons fehlgeschlagen: {addonName}',
    'email.addonProvisionFailed.title': 'Bereitstellung des Add-ons fehlgeschlagen',
    'email.addonProvisionFailed.body':
      'wir konnten das Add-on „{addonName}“ für Ihr Abonnement {subscription} nicht aktivieren.',
    'email.antivirusThreatDetected.subject': 'Bedrohungen auf {serviceName} gefunden',
    'email.antivirusThreatDetected.title': 'Bedrohungen gefunden',
    'email.antivirusThreatDetected.body':
      'der Virenscan von {serviceName} ({subscription}) hat {threatCount} infizierte Datei(en) gefunden.',
    'email.antivirusThreatDetected.action':
      'Prüfen Sie die Funde im Tab „Antivirus“ des Dienstes und verschieben Sie die Dateien in die Quarantäne oder löschen Sie sie.',
    'email.interconnectPeeringAccepted.subject': 'Netzwerk-Peering angenommen: {networkName}',
    'email.interconnectPeeringAccepted.title': 'Netzwerk-Peering angenommen',
    'email.interconnectPeeringAccepted.body':
      'das Peering zwischen Ihrem Interconnect-Netzwerk {networkName} und dem Netzwerk {peerNetworkName} wurde angenommen.',
    'email.interconnectPeeringAccepted.bodyPlain':
      'ein Peering Ihres Interconnect-Netzwerks {networkName} wurde angenommen.',
    'email.interconnectPeeringAccepted.action':
      'Die Gateways werden automatisch verbunden. Prüfen Sie die freigegebenen Präfixe im Bereich „Netzwerke“ der Konsole.',
    'email.interconnectPeeringRevoked.subject': 'Netzwerk-Peering widerrufen: {networkName}',
    'email.interconnectPeeringRevoked.title': 'Netzwerk-Peering widerrufen',
    'email.interconnectPeeringRevoked.body':
      'das Peering zwischen Ihrem Interconnect-Netzwerk {networkName} und dem Netzwerk {peerNetworkName} wurde widerrufen.',
    'email.interconnectPeeringRevoked.bodyPlain':
      'ein Peering Ihres Interconnect-Netzwerks {networkName} wurde widerrufen.',
    'email.interconnectPeeringRevoked.action':
      'Die Verbindung zwischen den Gateways wurde entfernt. Datenverkehr zwischen den beiden Netzwerken wird nicht mehr geroutet.',
    'email.appInstallationFailed.subject': 'Problem mit einer Anwendung: {installationName}',
    'email.appInstallationFailed.title': 'Eine Anwendung braucht Ihre Aufmerksamkeit',
    'email.appInstallationFailed.body':
      'Der Vorgang {operation} von {appTitle} ({installationName}) auf {serviceName} wurde nicht abgeschlossen. Nach einem fehlgeschlagenen Update läuft die vorherige Version weiter.',
    'email.appInstallationFailed.action':
      'Im Tab Anwendungen des Dienstes sehen Sie, was nicht geklappt hat. Wiederholen Sie den Vorgang oder ändern Sie die Einstellungen.',
    'email.appInstallationFailed.actionSwarm':
      'Im Tab Anwendungen des Swarms sehen Sie, was nicht geklappt hat. Wiederholen Sie den Vorgang oder ändern Sie die Einstellungen.',
    'email.appInstallationFailed.bodyProblem':
      'Anwendungen im Swarm {serviceName} haben zurzeit ein Problem: {installationName}',
    'email.appInstallationFailed.actionProblem':
      'Den Grund sehen Sie im Tab Anwendungen des Swarms. Ist er behoben, zum Beispiel weil ein Server wieder da ist, laufen die Anwendungen von selbst weiter.',
    'email.domainActivated.subject': 'Domain aktiv: {domainName}',
    'email.domainActivated.title': 'Ihre Domain ist aktiv',
    'email.domainActivated.body': 'Ihre Domain {domainName} ist jetzt aktiv.',
    'email.domainActivated.action':
      'Kontakte, Nameserver und weitere Einstellungen finden Sie im Tab Domain des Dienstes.',
    'email.domainFailed.subject': 'Domainbestellung nicht abgeschlossen: {domainName}',
    'email.domainFailed.title': 'Der Registrar hat Ihre Bestellung abgelehnt',
    'email.domainFailed.body': 'Die Bestellung der Domain {domainName} wurde vom Registrar abgelehnt.',
    'email.domainFailed.action':
      'Öffnen Sie die Domain in der Konsole, um die Angaben zu korrigieren und es erneut zu versuchen, oder widerrufen Sie die Bestellung dort.',
    'email.domainRenewalFailed.subject': 'Domain konnte nicht verlängert werden: {domainName}',
    'email.domainRenewalFailed.title': 'Die Verlängerung Ihrer Domain ist fehlgeschlagen',
    'email.domainRenewalFailed.body': 'Die Domain {domainName} konnte noch nicht verlängert werden.',
    'email.domainRenewalFailed.action':
      'Wir versuchen es weiter. Liegt die Domain in Ihrem eigenen Registrar-Konto, prüfen Sie dort Guthaben und Zugangsdaten.',
    'email.domainExpiring.subject': 'Domain läuft bald ab: {domainName}',
    'email.domainExpiring.title': 'Ihre Domain wird nicht verlängert',
    'email.domainExpiring.body':
      'Die Domain {domainName} wird nicht verlängert, weil das Abonnement gekündigt oder gesperrt ist.',
    'email.domainExpiring.action':
      'Um die Domain zu behalten, setzen Sie das Abonnement vor dem Ablauf fort oder begleichen Sie offene Rechnungen.',
    'email.domainExpired.subject': 'Domain abgelaufen: {domainName}',
    'email.domainExpired.title': 'Ihre Domain ist abgelaufen',
    'email.domainExpired.body': 'Die Domain {domainName} ist abgelaufen.',
    'email.domainExpired.action':
      'Websites und E-Mail-Adressen der Domain funktionieren möglicherweise nicht mehr. Kontaktieren Sie uns, wenn Sie sie noch brauchen.',
    'email.domainVerificationRequired.subject': 'Bitte Inhaber von {domainName} bestätigen',
    'email.domainVerificationRequired.title': 'Der Inhaber muss die E-Mail-Adresse bestätigen',
    'email.domainVerificationRequired.body': 'Der Inhaber der Domain {domainName} muss die E-Mail-Adresse bestätigen.',
    'email.domainVerificationRequired.action':
      'Der Registrar hat dem Inhaber eine eigene Nachricht geschickt. Ohne Bestätigung kann die Registry die Domain abschalten.',
    'email.domainTransferOut.subject': 'Domain wird übertragen: {domainName}',
    'email.domainTransferOut.title': 'Ihre Domain zieht zu einem anderen Registrar um',
    'email.domainTransferOut.body':
      'Für die Domain {domainName} wurde ein Transfer zu einem anderen Registrar gestartet.',
    'email.domainTransferOut.action': 'Wenn Sie ihn nicht veranlasst haben, kontaktieren Sie uns bitte umgehend.',
    'email.domainEnded.subject': 'Domain nicht mehr bei uns verwaltet: {domainName}',
    'email.domainEnded.title': 'Wir verwalten Ihre Domain nicht mehr',
    'email.domainEnded.body': 'Die Domain {domainName} wird nicht mehr von uns verwaltet.',
    'email.domainEnded.action':
      'Liegt sie in Ihrem eigenen Registrar-Konto, bleibt sie dort. Sie wird nicht mehr automatisch verlängert: Verlängern Sie sie dort rechtzeitig.',
    'email.domainEvent.expiresAt': 'Läuft ab am {expiresAt}',
    'email.backupFailed.subject': 'Backup fehlgeschlagen: {serviceName}',
    'email.backupFailed.title': 'Ein Backup braucht Ihre Aufmerksamkeit',
    'email.backupFailed.body': 'das Backup „{planName}“ von {serviceName} ist fehlgeschlagen. {reason}',
    'email.backupFailed.action':
      'Im Tab Backups des Dienstes finden Sie die Einzelheiten. Das nächste Backup startet zur geplanten Zeit, frühere Backups sind nicht betroffen.',
    'email.backupOverdue.subject': 'Backup überfällig: {serviceName}',
    'email.backupOverdue.title': 'Kein aktuelles Backup',
    'email.backupOverdue.body':
      'das Backup „{planName}“ von {serviceName} wurde länger als geplant nicht abgeschlossen.',
    'email.backupOverdue.last': 'Letztes abgeschlossenes Backup: {lastSuccessAt}',
    'email.backupOverdue.never': 'Für diesen Plan gibt es noch kein abgeschlossenes Backup.',
    'email.backupOverdue.action': 'Prüfen Sie im Tab Backups des Dienstes den Plan und sein Ziel.',
    'email.alertMessage.subject': '{title}',
    'email.alertMessage.test': 'Dies ist ein Test. Alarme Ihrer Dienste kommen an dieser Adresse an.',
    'email.alertMessage.resolved': 'Der Wert ist wieder normal. Es ist nichts weiter zu tun.',
    'email.alertMessage.action': 'Im Tab Alarme des Dienstes finden Sie die Einzelheiten.',
    'email.alertMessage.hint': 'Sie erhalten diese E-Mail, weil diese Adresse ein Alarmkanal Ihres Kontos ist.',
    'email.alertChannelCode.subject': 'Bestätigen Sie diese Adresse für Alarme',
    'email.alertChannelCode.title': 'Adresse bestätigen',
    'email.alertChannelCode.intro':
      'Geben Sie diesen Code in der Konsole ein, damit Alarme an diese Adresse gesendet werden können:',
    'email.alertChannelCode.hint':
      'Der Code ist {minutes} Minuten gültig. Wenn Sie ihn nicht angefordert haben, können Sie diese E-Mail ignorieren.',
    'email.customerCloudAccountLocked.subject': 'Ihr Cloud-Konto {accountName} wurde gesperrt',
    'email.customerCloudAccountLocked.title': 'Cloud-Konto gesperrt',
    'email.customerCloudAccountLocked.body':
      'Unser Team hat Ihr Cloud-Konto {accountName} ({providerName}) gesperrt. Bis zur Entsperrung kann es nicht für neue Bestellungen verwendet werden. Services, die bereits darin laufen, funktionieren weiter.',
    'email.customerCloudAccountLocked.action': 'Bitte wenden Sie sich bei Fragen an unseren Support.',
    'email.customerCloudAccountUnlocked.subject': 'Ihr Cloud-Konto {accountName} wurde entsperrt',
    'email.customerCloudAccountUnlocked.title': 'Cloud-Konto entsperrt',
    'email.customerCloudAccountUnlocked.body':
      'Unser Team hat Ihr Cloud-Konto {accountName} ({providerName}) entsperrt.',
    'email.customerCloudAccountUnlocked.action': 'Sie können es wieder für neue Bestellungen verwenden.',
    'email.customerDnsAccountLocked.subject': 'Ihr DNS-Konto {accountName} wurde gesperrt',
    'email.customerDnsAccountLocked.title': 'DNS-Konto gesperrt',
    'email.customerDnsAccountLocked.body':
      'Unser Team hat Ihr DNS-Konto {accountName} ({providerName}) gesperrt. Bis zur Entsperrung können keine weiteren Domains hinzugefügt werden. Bereits verbundene Domains funktionieren weiter.',
    'email.customerDnsAccountLocked.action': 'Bitte wenden Sie sich bei Fragen an unseren Support.',
    'email.customerDnsAccountUnlocked.subject': 'Ihr DNS-Konto {accountName} wurde entsperrt',
    'email.customerDnsAccountUnlocked.title': 'DNS-Konto entsperrt',
    'email.customerDnsAccountUnlocked.body': 'Unser Team hat Ihr DNS-Konto {accountName} ({providerName}) entsperrt.',
    'email.customerDnsAccountUnlocked.action': 'Sie können wieder Domains hinzufügen.',
    'email.customerDnsAccountInvalid.subject': 'Zugangsdaten des DNS-Kontos abgelehnt: {accountName}',
    'email.customerDnsAccountInvalid.title': 'Zugangsdaten des DNS-Kontos abgelehnt',
    'email.customerDnsAccountInvalid.body':
      'die Zugangsdaten Ihres DNS-Kontos „{accountName}“ ({providerName}) wurden vom Anbieter abgelehnt. Die Domains in diesem Konto funktionieren weiter, ihre Einträge können aber erst wieder geändert werden, wenn die Zugangsdaten funktionieren.',
    'email.customerDnsAccountInvalid.action':
      'Aktualisieren Sie die Zugangsdaten unter Cloud-Konten, DNS im Kundenportal und prüfen Sie sie.',
    'email.dnsRecordsLeft.subject': 'Verbliebene DNS-Einträge in {domain}',
    'email.dnsRecordsLeft.title': 'Bitte DNS-Einträge entfernen',
    'email.dnsRecordsLeft.body':
      'ein Dienst, der Ihre Domain {domain} verwendet hat, wurde beendet. Seine DNS-Einträge konnten wir nicht entfernen: {records}. Sie zeigen weiterhin auf eine Serveradresse, die neu vergeben werden kann.',
    'email.dnsRecordsLeft.action':
      'Bitte löschen Sie diese Einträge bei Ihrem DNS-Anbieter, wenn Sie sie nicht mehr benötigen.',
    'email.dnsDomainExpiring.subject': 'Ihre Domain {domain} wird entfernt',
    'email.dnsDomainExpiring.title': 'Domain nicht in Verwendung',
    'email.dnsDomainExpiring.body':
      'Sie haben die Domain {domain} hinzugefügt, sie verwendet aber noch nicht unsere Nameserver und ist keinem Dienst zugeordnet. Am {removalAt} wird sie zusammen mit den vorbereiteten DNS-Einträgen entfernt.',
    'email.dnsDomainExpiring.bodyOwnAccount':
      'Sie haben die Domain {domain} aus Ihrem eigenen DNS-Konto verbunden, sie ist dort aber noch nicht aktiv und keinem Dienst zugeordnet. Am {removalAt} wird sie getrennt. Die Domain und ihre DNS-Einträge in Ihrem Konto bleiben unverändert.',
    'email.dnsDomainExpiring.action':
      'Um sie zu behalten, tragen Sie bei Ihrem Registrar die unter Domains angezeigten Nameserver ein oder ordnen Sie die Domain einem Dienst zu.',
    'email.dnsDomainExpired.subject': 'Ihre Domain {domain} wurde entfernt',
    'email.dnsDomainExpired.title': 'Domain entfernt',
    'email.dnsDomainExpired.body':
      'Die Domain {domain} hat nie unsere Nameserver verwendet und war keinem Dienst zugeordnet. Wir haben sie daher hier zusammen mit ihren DNS-Einträgen entfernt. Ihre Registrierung beim Registrar ist davon nicht betroffen.',
    'email.dnsDomainExpired.bodyOwnAccount':
      'Die Domain {domain} war in Ihrem eigenen DNS-Konto nie aktiv und keinem Dienst zugeordnet. Wir haben sie daher getrennt. Die Domain und ihre DNS-Einträge in Ihrem Konto wurden nicht verändert.',
    'email.dnsDomainExpired.action': 'Sie können die Domain unter Domains jederzeit wieder hinzufügen.',
    'email.addonTeardownFailed.subject': 'Deaktivierung des Add-ons fehlgeschlagen: {addonName}',
    'email.addonTeardownFailed.title': 'Deaktivierung des Add-ons fehlgeschlagen',
    'email.addonTeardownFailed.body':
      'wir konnten das Add-on „{addonName}“ für Ihr Abonnement {subscription} nicht vollständig deaktivieren.',

    // Collection case (to the collection agency)
    'email.collectionCaseFile.subject': 'Inkassofall {caseNumber}',
    'email.collectionCaseFile.title': 'Neuer Inkassofall',
    'email.collectionCaseFile.greetingTeam': 'Sehr geehrtes Team von {name},',
    'email.collectionCaseFile.greetingGeneric': 'Sehr geehrte Damen und Herren,',
    'email.collectionCaseFile.intro':
      'wir übergeben Ihnen die Forderung aus der Rechnung {invoiceNumber} als Inkassofall {caseNumber}.',
    'email.collectionCaseFile.claim': 'Forderung:',
    'email.collectionCaseFile.attachments':
      'Die Fallakte (Zusammenfassung, Rechnung und alle Mahnungen) sowie die zugehörigen maschinenlesbaren Daten finden Sie im Anhang. Bitte geben Sie in jeder Korrespondenz die Fallnummer an.',

    // Dunning notice
    'email.dunningNotice.subject': '{levelName} zur Rechnung {invoiceNumber}',
    'email.dunningNotice.intro':
      'für die Rechnung {invoiceNumber} ist bei uns noch keine vollständige Zahlung eingegangen.',
    'email.dunningNotice.chargesIncluded': '(einschließlich {charges} Gebühren)',
    'email.dunningNotice.payBy': 'Bitte zahlen Sie bis zum {deadline}.',
    'email.dunningNotice.attached':
      'Die Mahnung {noticeNumber} ist dieser E-Mail beigefügt. Sie können sie auch in Ihrem Kundenkonto einsehen und dort bezahlen.',
    'email.dunningNotice.disregard':
      'Sollten Sie die Zahlung inzwischen geleistet haben, betrachten Sie diese Nachricht bitte als gegenstandslos.',

    // Invoices and credit notes
    'email.invoiceIssued.subject': 'Ihre Rechnung {invoiceNumber} ist verfügbar',
    'email.invoiceIssued.title': 'Ihre Rechnung ist verfügbar',
    'email.invoiceIssued.intro': 'Ihre Rechnung {invoiceNumber} steht ab sofort für Sie bereit.',
    'email.invoiceIssued.dueDate': 'Fällig am:',
    'email.invoiceIssued.attached':
      'Die Rechnung finden Sie als PDF im Anhang dieser E-Mail. Sie können sie außerdem in Ihrem Kundenkonto ansehen und herunterladen.',
    'email.invoicePartialCredit.subject': 'Rechnungskorrektur {creditNoteNumber} zur Rechnung {invoiceNumber}',
    'email.invoicePartialCredit.title': 'Teilgutschrift erstellt',
    'email.invoicePartialCredit.intro':
      'aufgrund Ihres gesetzlichen Widerrufs haben wir die Rechnungskorrektur {creditNoteNumber} über {amount} zur Rechnung {invoiceNumber} erstellt.',
    'email.invoicePartialCredit.attached': 'Die Rechnungskorrektur ist dieser E-Mail für Ihre Unterlagen beigefügt.',
    'email.invoiceVoided.subject': 'Stornorechnung {creditNoteNumber} zur Rechnung {invoiceNumber}',
    'email.invoiceVoided.title': 'Stornorechnung erstellt',
    'email.invoiceVoided.intro':
      'wir haben die Rechnung {invoiceNumber} storniert. Die beigefügte Stornorechnung {creditNoteNumber} bestätigt die Stornierung.',
    'email.invoiceVoided.originalAvailable':
      'Die ursprüngliche Rechnung bleibt für Ihre Unterlagen als PDF in Ihrem Kundenkonto verfügbar.',

    // Notification routing
    'email.notificationRoutingChanged.subject': 'Ihre Benachrichtigungsweiterleitung wurde geändert',
    'email.notificationRoutingChanged.title': 'Benachrichtigungsweiterleitung geändert',
    'email.notificationRoutingChanged.intro':
      'die Empfänger der folgenden Benachrichtigungen Ihres Kundenkontos wurden geändert:',
    'email.notificationRoutingChanged.introReference':
      'die Empfänger der folgenden Benachrichtigungen Ihres Kundenkontos wurden für Dokumente mit der Referenz „{reference}“ geändert:',
    'email.notificationRoutingChanged.destinationReference':
      'Ab sofort gehen diese E-Mails an die Adressen, die bei dieser Referenz hinterlegt sind.',
    'email.notificationRoutingChanged.destinationProfile':
      'Ab sofort gehen diese E-Mails an die Adressen, die in Ihrem Kundenprofil unter „Individuelle Benachrichtigungsweiterleitung“ hinterlegt sind.',
    'email.notificationRoutingChanged.notYou':
      'Falls Sie diese Änderung weder vorgenommen noch veranlasst haben, wenden Sie sich bitte umgehend an unseren Support.',
    'email.notificationRoutingChanged.group.invoicing': 'Rechnungen und Rechnungskorrekturen',
    'email.notificationRoutingChanged.group.payments': 'Zahlungen und Mahnungen',
    'email.notificationRoutingChanged.group.sales': 'Angebote und Bestellungen',
    'email.notificationRoutingChanged.group.contracts': 'Verträge',
    'email.notificationRoutingChanged.group.service': 'Service- und technische Hinweise',
    'email.notificationRoutingChanged.group.documents': 'Dokumente und Signaturen',

    // Offers
    'email.offerAcceptedConfirmation.subject': 'Angebot {offerNumber} angenommen',
    'email.offerAcceptedConfirmation.title': 'Angebot angenommen',
    'email.offerAcceptedConfirmation.intro': 'vielen Dank, dass Sie das Angebot {offerNumber} angenommen haben.',
    'email.offerAcceptedConfirmation.confirmationAttached':
      'Ihre Auftragsbestätigung {confirmationNumber} ist dieser E-Mail beigefügt.',
    'email.offerAcceptedConfirmation.processing':
      'Wir erbringen die enthaltenen Leistungen gemäß den Bedingungen des Angebots.',
    'email.offerArchived.subject': 'Ihr Angebot {offerNumber} ist verfügbar',
    'email.offerArchived.title': 'Ihr Angebot ist verfügbar',
    'email.offerArchived.intro': 'Ihr Angebot {offerNumber} steht ab sofort für Sie bereit.',
    'email.offerArchived.attached':
      'Das Angebot finden Sie als PDF im Anhang dieser E-Mail. Sie können es außerdem in Ihrem Kundenkonto ansehen und beantworten.',
    'email.offerDeclinedConfirmation.subject': 'Angebot {offerNumber} abgelehnt',
    'email.offerDeclinedConfirmation.title': 'Angebot abgelehnt',
    'email.offerDeclinedConfirmation.intro': 'wir haben vermerkt, dass Sie das Angebot {offerNumber} abgelehnt haben.',
    'email.offerDeclinedConfirmation.contact':
      'Wenn Sie Fragen haben oder ein neues Angebot wünschen, setzen Sie sich bitte mit uns in Verbindung.',
    'email.offerExpired.subject': 'Angebot {offerNumber} abgelaufen',
    'email.offerExpired.title': 'Angebot abgelaufen',
    'email.offerExpired.intro': 'das Angebot {offerNumber} ist abgelaufen, ohne angenommen worden zu sein.',
    'email.offerExpired.closing':
      'Das Angebot kann nicht mehr angenommen werden. Wenn Sie weiterhin interessiert sind, setzen Sie sich bitte mit uns in Verbindung. Gerne senden wir Ihnen ein neues Angebot.',
    'email.offerRevoked.subject': 'Angebot {offerNumber} zurückgezogen',
    'email.offerRevoked.title': 'Angebot zurückgezogen',
    'email.offerRevoked.intro': 'wir haben das Angebot {offerNumber} zurückgezogen.',
    'email.offerRevoked.closing':
      'Das Angebot kann nicht mehr angenommen werden. Wenn Sie Fragen haben oder ein neues Angebot wünschen, setzen Sie sich bitte mit uns in Verbindung.',

    // Payments
    'email.paymentFailed.subject': 'Zahlung für Rechnung {invoiceNumber} fehlgeschlagen',
    'email.paymentFailed.title': 'Zahlung fehlgeschlagen',
    'email.paymentFailed.intro': 'wir konnten die Zahlung für die Rechnung {invoiceNumber} leider nicht verarbeiten.',
    'email.paymentFailed.action':
      'Bitte aktualisieren Sie Ihre Zahlungsmethode oder versuchen Sie es in Ihrem Kundenkonto erneut.',
    'email.paymentSucceeded.subject': 'Zahlung für Rechnung {invoiceNumber} erhalten',
    'email.paymentSucceeded.title': 'Zahlung erhalten',
    'email.paymentSucceeded.intro': 'wir haben Ihre Zahlung für die Rechnung {invoiceNumber} erhalten.',
    'email.paymentSucceeded.amountPaid': 'Gezahlter Betrag:',
    'email.paymentSucceeded.thanks': 'Vielen Dank für Ihre Zahlung.',

    // Price change
    'email.priceChange.subject': 'Die Preise Ihrer Abonnements wurden angepasst',
    'email.priceChange.title': 'Preisanpassungen Ihrer Abonnements',
    'email.priceChange.intro':
      'für Ihre Abonnements ist die automatische Preisanpassung aktiviert. Die folgenden Preise wurden auf Grundlage der aktuellen Anbieterkosten angepasst.',
    'email.priceChange.columnSubscription': 'Abonnement',
    'email.priceChange.columnProduct': 'Produkt',
    'email.priceChange.columnPreviousTotal': 'Bisheriger Gesamtbetrag',
    'email.priceChange.columnNewTotal': 'Neuer Gesamtbetrag',
    'email.priceChange.line':
      '{productName}: bisheriger Gesamtbetrag {oldTotal}, neuer Gesamtbetrag {newTotal} (netto {oldNet} -> {newNet}, Steuer {oldTax} -> {newTax})',
    'email.priceChange.lineWithNumber':
      '{productName} ({subscriptionNumber}): bisheriger Gesamtbetrag {oldTotal}, neuer Gesamtbetrag {newTotal} (netto {oldNet} -> {newNet}, Steuer {oldTax} -> {newTax})',
    'email.priceChange.withdrawal':
      'Gesetzliches Widerrufsrecht: Sie können diese Vertragsänderung nach den geltenden Verbraucherschutzvorschriften innerhalb von {days} Tagen widerrufen.',

    // Shipments
    'email.shipmentShipped.subject': 'Ihre Sendung {shipmentNumber} ist unterwegs',
    'email.shipmentShipped.title': 'Ihre Sendung ist unterwegs',
    'email.shipmentShipped.intro': 'Ihre Sendung {shipmentNumber} wurde an den Zustelldienst übergeben.',
    'email.shipmentShipped.carrier': 'Zustelldienst:',
    'email.shipmentShipped.trackingNumber': 'Sendungsnummer:',
    'email.shipmentShipped.trackLink': 'Sendung verfolgen',
    'email.shipmentShipped.contains': 'Die Sendung enthält:',
    'email.shipmentShipped.follow':
      'Sie können Ihre Sendungen in Ihrem Kundenkonto unter Bestellungen, Sendungen verfolgen.',

    // SSH access
    'email.sshAccessGranted.subject': 'SSH-Zugangsschlüssel angezeigt: {planName}',
    'email.sshAccessGranted.title': 'SSH-Zugangsschlüssel angezeigt',
    'email.sshAccessGranted.details': '{planName}',
    'email.sshAccessGranted.detailsWithHost': '{planName}, Host {hostname}',
    'email.sshAccessGranted.subscription': '({details})',
    'email.sshAccessGranted.subscriptionWithNumber': '„{subscriptionNumber}“ ({details})',
    'email.sshAccessGranted.intro':
      'der SSH-Zugangsschlüssel für Ihr Abonnement {subscription} wurde in der Abrechnungskonsole angezeigt.',
    'email.sshAccessGranted.time': 'Zeitpunkt:',
    'email.sshAccessGranted.supportNote':
      'Das Anzeigen dieses Schlüssels kann den technischen Support für diesen Dienst einschränken. Der Schlüssel kann nur einmal abgerufen werden.',
    'email.sshAccessGranted.notYou':
      'Falls Sie diese Aktion nicht selbst durchgeführt haben, wenden Sie sich bitte umgehend an unseren Support.',

    // Subscriptions
    'email.subscriptionCancelScheduled.subject': 'Kündigung vorgemerkt: {planName}',
    'email.subscriptionCancelScheduled.title': 'Kündigung vorgemerkt',
    'email.subscriptionCancelScheduled.intro': 'die Kündigung Ihres Abonnements „{planName}“ wurde vorgemerkt.',
    'email.subscriptionCancelScheduled.availableUntil':
      'Ihr Dienst bleibt bis zum {date} verfügbar. Bis zu diesem Datum können Sie das Abonnement fortsetzen.',
    'email.subscriptionCancelScheduled.endsShortly': 'Ihr Dienst endet in Kürze.',
    'email.subscriptionCancelScheduled.unexpected':
      'Falls dies nicht beabsichtigt war, melden Sie sich bitte in Ihrem Kundenkonto an und setzen Sie das Abonnement fort.',
    'email.subscriptionCanceled.subject': 'Abonnement beendet: {planName}',
    'email.subscriptionCanceled.title': 'Abonnement beendet',
    'email.subscriptionCanceled.intro': 'Ihr Abonnement „{planName}“ wurde beendet und der Zugang entfernt.',
    'email.subscriptionCanceled.effectiveDate': 'Wirksam zum:',
    'email.subscriptionCanceled.unexpected':
      'Falls dies nicht beabsichtigt war, wenden Sie sich bitte an unseren Support oder bestellen Sie in Ihrem Kundenkonto ein neues Abonnement.',
    'email.subscriptionConfigChangeApplied.subject': 'Konfigurationsänderung übernommen: {planName}',
    'email.subscriptionConfigChangeApplied.title': 'Konfigurationsänderung übernommen',
    'email.subscriptionConfigChangeApplied.intro':
      'die Konfigurationsänderung für Ihr Abonnement {subscription} wurde übernommen.',
    'email.subscriptionConfigChangeFailed.subject': 'Konfigurationsänderung fehlgeschlagen: {planName}',
    'email.subscriptionConfigChangeFailed.title': 'Konfigurationsänderung fehlgeschlagen',
    'email.subscriptionConfigChangeFailed.intro':
      'die Konfigurationsänderung für Ihr Abonnement {subscription} konnte nicht abgeschlossen werden.',
    'email.subscriptionConfigChangeFailed.details':
      'Ihr Abonnement ist wieder aktiv, und diese Änderung wurde Ihnen nicht berechnet. Bitte versuchen Sie es in Ihrem Kundenkonto erneut oder wenden Sie sich an unseren Support, falls das Problem weiterhin besteht.',
    'email.subscriptionConfigChangeRequested.subject': 'Konfigurationsänderung eingegangen: {planName}',
    'email.subscriptionConfigChangeRequested.title': 'Konfigurationsänderung eingegangen',
    'email.subscriptionConfigChangeRequested.intro':
      'wir haben Ihre Konfigurationsänderung für das Abonnement {subscription} erhalten.',
    'email.subscriptionConfigChangeRequested.details':
      'Die Änderung wird jetzt übernommen. Sobald sie abgeschlossen ist, erhalten Sie eine weitere E-Mail. Während der Übernahme kann Ihr Dienst kurz neu starten.',
    'email.subscriptionCreated.subject': 'Bestellbestätigung: {planName}',
    'email.subscriptionCreated.title': 'Bestellbestätigung',
    'email.subscriptionCreated.intro': 'vielen Dank für Ihre Bestellung. Ihr Abonnement {subscription} ist bestätigt.',
    'email.subscriptionCreated.periodEnds': 'Der aktuelle Abrechnungszeitraum endet am {date}.',
    'email.subscriptionCreated.setupFee': 'Einmalige Einrichtungsgebühr: {price} (inkl. USt.).',
    'email.subscriptionCreated.firstPrice':
      'Tarifpreis pro Abrechnungszeitraum: {price} bis zum {date}, danach {renewal} (inkl. USt.).',
    'email.subscriptionCreated.addons': 'Ausgewählte Add-ons:',
    'email.subscriptionCreated.addonPrice': '{price} pro Abrechnungszeitraum',
    'email.subscriptionCreated.billedInAdvance':
      'Dieser Tarif wird im Voraus abgerechnet. Die Gebühr für den aktuellen Zeitraum wurde erfasst und erscheint auf Ihrer nächsten Rechnung.',
    'email.subscriptionCreated.billedInArrears':
      'Dieser Tarif wird nachträglich abgerechnet. Die Nutzung im aktuellen Zeitraum erscheint nach dessen Ende auf Ihrer Rechnung.',
    'email.subscriptionCreated.manage': 'Sie können Ihr Abonnement in Ihrem Kundenkonto verwalten.',
    'email.subscriptionRenewalReminder.subjectCharge': 'Bevorstehende Abrechnung Ihres Abonnements: {planName}',
    'email.subscriptionRenewalReminder.subjectRenewal': 'Bevorstehende Verlängerung Ihres Abonnements: {planName}',
    'email.subscriptionRenewalReminder.titleCharge': 'Bevorstehende Abrechnung Ihres Abonnements',
    'email.subscriptionRenewalReminder.titleRenewal': 'Bevorstehende Verlängerung Ihres Abonnements',
    'email.subscriptionRenewalReminder.introCharge':
      'die nächste Abrechnung Ihres Abonnements „{planName}“ ist für den {date} geplant.',
    'email.subscriptionRenewalReminder.introRenewal':
      'die Verlängerung Ihres Abonnements „{planName}“ ist für den {date} geplant.',
    'email.subscriptionRenewalReminder.introChargeSoon':
      'die nächste Abrechnung Ihres Abonnements „{planName}“ steht in Kürze an.',
    'email.subscriptionRenewalReminder.introRenewalSoon':
      'die Verlängerung Ihres Abonnements „{planName}“ steht in Kürze an.',
    'email.subscriptionRenewalReminder.coversPeriod': 'Diese Abrechnung deckt den Zeitraum bis zum {date} ab.',
    'email.subscriptionRenewalReminder.cancelHint':
      'Wenn Sie kündigen möchten, melden Sie sich bitte vor diesem Datum in Ihrem Konto an.',
    'email.subscriptionResumed.subject': 'Abonnement fortgesetzt: {planName}',
    'email.subscriptionResumed.title': 'Abonnement fortgesetzt',
    'email.subscriptionResumed.intro':
      'Ihr Abonnement „{planName}“ wird fortgesetzt. Die vorgemerkte Kündigung wurde aufgehoben, und die Abrechnung läuft wie eingerichtet weiter.',
    'email.subscriptionWithdrawn.subject': 'Widerruf abgeschlossen: {planName}',
    'email.subscriptionWithdrawn.title': 'Gesetzlicher Widerruf abgeschlossen',
    'email.subscriptionWithdrawn.intro':
      'Ihr gesetzlicher Widerruf für das Abonnement {subscription} ist abgeschlossen. Der Zugang wurde entfernt.',
    'email.subscriptionWithdrawn.withdrawalDate': 'Datum des Widerrufs:',
    'email.subscriptionWithdrawn.refund':
      'Falls für nicht genutzte, im Voraus bezahlte Zeit eine Erstattung oder Gutschrift anfällt, wird diese separat bearbeitet. Sie erhalten dann eine eigene E-Mail mit der Rechnungskorrektur.',
    'email.subscriptionWithdrawn.unexpected':
      'Falls dies nicht beabsichtigt war, wenden Sie sich bitte an unseren Support.',

    // Withdrawal confirmation code
    'email.withdrawalConfirmation.subject': 'Bestätigen Sie Ihren gesetzlichen Widerruf',
    'email.withdrawalConfirmation.title': 'Bestätigen Sie Ihren gesetzlichen Widerruf',
    'email.withdrawalConfirmation.intro': 'Bitte bestätigen Sie Ihren gesetzlichen Widerruf mit folgendem Code:',
    'email.withdrawalConfirmation.hint':
      'Geben Sie diesen Code auf der Widerrufsseite ein. Der Code ist {expiry} gültig.',
    'email.withdrawalConfirmation.expiryHours': { one: '1 Stunde', other: '{count} Stunden' },
  },
};
