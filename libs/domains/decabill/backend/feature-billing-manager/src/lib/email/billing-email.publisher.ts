import type { EventEmailDetails } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import {
  EmailNotificationDispatcherService,
  FALLBACK_OUTPUT_LANGUAGE,
  getTenantIdOrDefault,
  normalizeOutputLanguage,
  outputFormatter,
  resolveOutputLanguage,
  type EmailAttachmentRef,
  type OutputLanguage,
} from '@forepath/shared/backend';
import type { EventDefinition } from '@forepath/shared/backend/util-contributors';
import { currencyMinorUnits, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  normalizeNotificationRoute,
  normalizeNotificationRouting,
  NOTIFICATION_ROUTING_GROUP_BY_EVENT,
  NotificationRoutingGroup,
  REFERENCE_ROUTED_EMAIL_EVENTS,
  type RoutableEmailEventType,
} from '../constants/notification-routing.constants';
import { BACKUP_ERROR_LABELS } from '../contributors/backup-manager/constants/backup-error-labels.constants';
import type { BackupErrorCode } from '../contributors/backup-manager/constants/backup-manager.constants';
import type { DunningNoticeEntity } from '../dunning/entities/dunning-notice.entity';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { BILLING_MESSAGES } from '../i18n/billing-messages';
import type { OfferEntity } from '../offers/entities/offer.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { BillingOutputLanguageService, type LanguageCarrier } from '../services/billing-output-language.service';
import type { ShipmentResponseDto } from '../shipments/dto/shipment.dto';
import {
  customerReferenceEntries,
  type CustomerReferenceSnapshot,
  normalizeCustomerReference,
} from '../utils/customer-reference.utils';

/** Party of a document email (structural: the document party entity fits). */
export interface DocumentEmailParty {
  id: string;
  kind: 'employee' | 'customer' | 'external' | string;
  userId?: string | null;
  name?: string | null;
  email?: string | null;
}

/** Document and recipient of a document email. */
export interface DocumentEmailInput {
  document: {
    id: string;
    number: string;
    title: string;
    language?: string | null;
    message?: string | null;
    expiresAt?: Date | null;
  };
  party: DocumentEmailParty;
}

/** Resolved recipient of a customer email: `cc` only when the route has carbon copies. */
export interface BillingEmailRecipient {
  to: string;
  cc?: string[];
}

type CustomerAccountLockEvent =
  | 'customer_cloud_account.locked'
  | 'customer_cloud_account.unlocked'
  | 'customer_dns_account.locked'
  | 'customer_dns_account.unlocked';

const CUSTOMER_ACCOUNT_LOCK_TEMPLATES: Readonly<Record<CustomerAccountLockEvent, string>> = {
  'customer_cloud_account.locked': 'customer-cloud-account-locked',
  'customer_cloud_account.unlocked': 'customer-cloud-account-unlocked',
  'customer_dns_account.locked': 'customer-dns-account-locked',
  'customer_dns_account.unlocked': 'customer-dns-account-unlocked',
};

@Injectable()
export class BillingEmailPublisher {
  private readonly logger = new Logger(BillingEmailPublisher.name);

  constructor(
    private readonly emailDispatcher: EmailNotificationDispatcherService,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly usersRepository: UsersRepository,
    @Optional() private readonly dataSource?: DataSource,
    @Optional() private readonly languages?: BillingOutputLanguageService,
  ) {}

  /** Emails the issued invoice (PDF + effort report); resolves `false` when no mail was queued. */
  async publishInvoiceIssued(invoice: InvoiceEntity, pdfStorageKey: string): Promise<boolean> {
    if (!invoice.invoiceNumber) {
      this.logger.debug(`Invoice ${invoice.id} has no invoice number, skipping invoice email`);

      return false;
    }

    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const recipient = await this.resolveRecipient('invoice.issued', invoice.userId, profile, invoice);

    if (!recipient) {
      this.logger.warn(`No billing email found for user ${invoice.userId}, skipping invoice email`);

      return false;
    }

    const language = this.recordLanguage(invoice);
    const dueDateLabel = this.formatDate(invoice.dueDate, language);
    const attachments: EmailAttachmentRef[] = [{ storageKey: pdfStorageKey, filename: `${invoice.invoiceNumber}.pdf` }];

    if (invoice.effortReportStorageKey) {
      attachments.push({
        storageKey: invoice.effortReportStorageKey,
        filename: `effort-report-${invoice.invoiceNumber}.pdf`,
      });
    }

    await this.emailDispatcher.publish({
      eventType: 'invoice.issued',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'invoice-issued',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        invoiceNumber: invoice.invoiceNumber,
        amountLabel: this.formatAmount(Number(invoice.totalGross), invoice.currency, language),
        ...(dueDateLabel ? { dueDateLabel } : {}),
        ...customerReferenceContext(invoice),
      },
      attachments,
    });

    return true;
  }

  /** Emails a dunning notice (PDF attached) to the customer; resolves `false` when no mail was queued. */
  async publishDunningNotice(
    notice: DunningNoticeEntity,
    invoice: InvoiceEntity,
    pdfStorageKey: string,
  ): Promise<boolean> {
    const profile = await this.customerProfilesRepository.findByUserId(notice.userId);
    const recipient = await this.resolveRecipient('dunning_notice.issued', notice.userId, profile, invoice);

    if (!recipient) {
      this.logger.warn(`No billing email found for user ${notice.userId}, skipping dunning notice email`);

      return false;
    }

    const language = this.recordLanguage(notice);

    await this.emailDispatcher.publish({
      eventType: 'dunning_notice.issued',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'dunning-notice',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        levelName: notice.levelName,
        noticeNumber: notice.number,
        invoiceNumber: invoice.invoiceNumber ?? '',
        amountLabel: this.formatAmount(Number(notice.totalDue), notice.currency, language),
        deadlineLabel: this.formatDate(notice.deadline, language) ?? notice.deadline,
        chargesLabel:
          Number(notice.chargesOpen) > 0
            ? this.formatAmount(Number(notice.chargesOpen), notice.currency, language)
            : '',
        ...customerReferenceContext(invoice),
      },
      attachments: [{ storageKey: pdfStorageKey, filename: `${notice.number}.pdf` }],
      correlationId: notice.id,
    });

    return true;
  }

  /** Emails a collection case file (PDF + JSON) to the tenant's collection agency. */
  async publishCollectionCaseFile(params: {
    to: string;
    agencyName: string | null;
    caseNumber: string;
    invoiceNumber: string | null;
    claimTotal: number;
    currency: string;
    pdfStorageKey: string;
    jsonStorageKey: string;
    correlationId: string;
  }): Promise<boolean> {
    // The agency is no customer: the tenant's default language.
    const language = this.defaultLanguage();

    await this.emailDispatcher.publish({
      eventType: 'collection_case.submitted',
      scopeKey: getTenantIdOrDefault(),
      to: params.to,
      templateKey: 'collection-case-file',
      language,
      templateContext: {
        recipientName: params.agencyName ?? '',
        caseNumber: params.caseNumber,
        invoiceNumber: params.invoiceNumber ?? '',
        amountLabel: this.formatAmount(params.claimTotal, params.currency, language),
      },
      attachments: [
        { storageKey: params.pdfStorageKey, filename: `${params.caseNumber}.pdf` },
        { storageKey: params.jsonStorageKey, filename: `${params.caseNumber}.json` },
      ],
      correlationId: params.correlationId.slice(0, 64),
    });

    return true;
  }

  /** Emails the archived offer (PDF attached); resolves `false` when no mail was queued. */
  async publishOfferArchived(offer: OfferEntity, pdfStorageKey: string): Promise<boolean> {
    if (!offer.offerNumber) {
      this.logger.debug(`Offer ${offer.id} has no offer number, skipping offer email`);

      return false;
    }

    const profile = await this.customerProfilesRepository.findByUserId(offer.userId);
    const recipient = await this.resolveRecipient('offer.archived', offer.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email found for user ${offer.userId}, skipping offer email`);

      return false;
    }

    const language = this.recordLanguage(offer);
    const expiresAtLabel = this.formatDate(offer.expiresAt, language);

    await this.emailDispatcher.publish({
      eventType: 'offer.archived',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'offer-archived',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        offerNumber: offer.offerNumber,
        amountLabel: this.formatAmount(Number(offer.totalGross), offer.currency, language),
        ...(expiresAtLabel ? { expiresAtLabel } : {}),
      },
      attachments: [{ storageKey: pdfStorageKey, filename: `${offer.offerNumber}.pdf` }],
    });

    return true;
  }

  /**
   * Confirms the customer's acceptance, with the order confirmation PDF attached when it is stored; resolves `false`
   * when no mail was queued.
   */
  async publishOfferAcceptedConfirmation(
    offer: OfferEntity,
    confirmationPdfStorageKey?: string | null,
  ): Promise<boolean> {
    const confirmationNumber = offer.confirmationNumber ?? null;

    return await this.publishOfferAnswer(
      offer,
      'offer.accepted',
      'offer-accepted-confirmation',
      confirmationPdfStorageKey && confirmationNumber
        ? {
            attachments: [{ storageKey: confirmationPdfStorageKey, filename: `${confirmationNumber}.pdf` }],
            context: { confirmationNumber },
          }
        : undefined,
    );
  }

  /** Confirms a decline recorded by an admin; resolves `false` when no mail was queued. */
  async publishOfferDeclinedConfirmation(offer: OfferEntity): Promise<boolean> {
    return await this.publishOfferAnswer(offer, 'offer.declined', 'offer-declined-confirmation');
  }

  private async publishOfferAnswer(
    offer: OfferEntity,
    eventType: 'offer.accepted' | 'offer.declined',
    templateKey: 'offer-accepted-confirmation' | 'offer-declined-confirmation',
    extra?: { attachments: EmailAttachmentRef[]; context: Record<string, string> },
  ): Promise<boolean> {
    if (!offer.offerNumber) {
      return false;
    }

    const profile = await this.customerProfilesRepository.findByUserId(offer.userId);
    const recipient = await this.resolveRecipient(eventType, offer.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email found for user ${offer.userId}, skipping ${eventType} email`);

      return false;
    }

    const language = this.recordLanguage(offer);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      language,
      templateContext: {
        ...this.greeting(profile, language),
        offerNumber: offer.offerNumber,
        amountLabel: this.formatAmount(Number(offer.totalGross), offer.currency, language),
        ...customerReferenceContext(offer),
        ...(extra?.context ?? {}),
      },
      ...(extra?.attachments.length ? { attachments: extra.attachments } : {}),
    });

    return true;
  }

  /** Tells the customer that a sent offer was withdrawn and can no longer be accepted. */
  async publishOfferRevoked(offer: OfferEntity): Promise<boolean> {
    return await this.publishOfferClosed(offer, 'offer.revoked', 'offer-revoked');
  }

  /** Tells the customer that a sent offer expired without an answer. */
  async publishOfferExpired(offer: OfferEntity): Promise<boolean> {
    return await this.publishOfferClosed(offer, 'offer.expired', 'offer-expired');
  }

  private async publishOfferClosed(
    offer: OfferEntity,
    eventType: 'offer.revoked' | 'offer.expired',
    templateKey: 'offer-revoked' | 'offer-expired',
  ): Promise<boolean> {
    if (!offer.offerNumber) {
      return false;
    }

    const profile = await this.customerProfilesRepository.findByUserId(offer.userId);
    const recipient = await this.resolveRecipient(eventType, offer.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email found for user ${offer.userId}, skipping ${eventType} email`);

      return false;
    }

    const language = this.recordLanguage(offer);
    const expiresAtLabel = this.formatDate(offer.expiresAt, language);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      language,
      templateContext: {
        ...this.greeting(profile, language),
        offerNumber: offer.offerNumber,
        amountLabel: this.formatAmount(Number(offer.totalGross), offer.currency, language),
        ...(expiresAtLabel ? { expiresAtLabel } : {}),
      },
    });

    return true;
  }

  /** Emails the credit note of a voided invoice; resolves `false` when no mail was queued. */
  async publishVoidDocument(invoice: InvoiceEntity, pdfStorageKey: string, creditNoteNumber: string): Promise<boolean> {
    if (!invoice.invoiceNumber) {
      return false;
    }

    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const recipient = await this.resolveRecipient('invoice.voided', invoice.userId, profile, invoice);

    if (!recipient) {
      this.logger.warn(`No billing email found for user ${invoice.userId}, skipping void email`);

      return false;
    }

    // The credit note is issued in the language of the invoice it cancels.
    const language = this.recordLanguage(invoice);

    await this.emailDispatcher.publish({
      eventType: 'invoice.voided',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'invoice-voided',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        invoiceNumber: invoice.invoiceNumber,
        creditNoteNumber,
      },
      attachments: [{ storageKey: pdfStorageKey, filename: `${creditNoteNumber}.pdf` }],
    });

    return true;
  }

  async publishPartialCreditDocument(
    invoice: InvoiceEntity,
    pdfStorageKey: string,
    creditNoteNumber: string,
    creditGross: number,
  ): Promise<void> {
    if (!invoice.invoiceNumber) {
      return;
    }

    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const recipient = await this.resolveRecipient('invoice.partial_credit_issued', invoice.userId, profile, invoice);

    if (!recipient) {
      this.logger.warn(`No billing email found for user ${invoice.userId}, skipping partial credit email`);

      return;
    }

    const language = this.recordLanguage(invoice);

    await this.emailDispatcher.publish({
      eventType: 'invoice.partial_credit_issued',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'invoice-partial-credit',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        invoiceNumber: invoice.invoiceNumber,
        creditNoteNumber,
        creditAmountLabel: this.formatAmount(creditGross, invoice.currency, language),
      },
      attachments: [{ storageKey: pdfStorageKey, filename: `${creditNoteNumber}.pdf` }],
    });
  }

  /**
   * Renewal / next-charge reminder (contracts group); resolves `false` when no mail was queued. Dates are formatted in
   * the customer's language (pre-formatted strings are passed through); without a renewal date the mail says "soon".
   */
  async publishRenewalReminder(
    subscription: SubscriptionEntity,
    planName: string,
    renewalDate: Date | string | null | undefined,
    options?: { billInAdvance?: boolean; periodEndDate?: Date | string | null },
  ): Promise<boolean> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.renewal_reminder', subscription.userId, profile);

    if (!recipient) {
      this.logger.debug(`No billing email for user ${subscription.userId}, skipping renewal reminder`);

      return false;
    }

    const language = this.profileLanguage(profile);
    const renewalDateLabel = this.formatDateLabel(renewalDate, language);
    const periodEndDate = this.formatDateLabel(options?.periodEndDate, language);

    await this.emailDispatcher.publish({
      eventType: 'subscription.renewal_reminder',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-renewal-reminder',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        ...(renewalDateLabel ? { renewalDate: renewalDateLabel } : {}),
        subscriptionId: subscription.id,
        billInAdvance: options?.billInAdvance === true,
        ...(periodEndDate ? { periodEndDate } : {}),
      },
    });

    return true;
  }

  /** Statutory withdrawal code (never routed); in the language of the subscription / order owner's profile. */
  async publishWithdrawalConfirmation(
    to: string,
    code: string,
    expiresAt: Date,
    owner?: LanguageCarrier | null,
  ): Promise<void> {
    const language = this.profileLanguage(owner ?? null);
    const hoursRemaining = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / (60 * 60 * 1000)));
    const expiryText = BILLING_MESSAGES.translate(language, 'email.withdrawalConfirmation.expiryHours', {
      count: hoursRemaining,
    });

    await this.emailDispatcher.publish({
      eventType: 'withdrawal.confirmation_requested',
      scopeKey: getTenantIdOrDefault(),
      to,
      templateKey: 'withdrawal-confirmation',
      language,
      templateContext: {
        code,
        expiryText,
      },
    });
  }

  async publishPaymentSucceeded(invoice: InvoiceEntity, context: Record<string, unknown> = {}): Promise<void> {
    await this.publishPaymentEmail('payment.succeeded', 'payment-succeeded', invoice, context);
  }

  async publishPaymentFailed(invoice: InvoiceEntity, context: Record<string, unknown> = {}): Promise<void> {
    await this.publishPaymentEmail('payment.failed', 'payment-failed', invoice, context);
  }

  async publishSubscriptionCreated(
    subscription: SubscriptionEntity,
    planName: string,
    options?: {
      billInAdvance?: boolean;
      addons?: Array<{ name: string; periodPrice?: number }>;
      /** Gross prices of the plan, when it has a setup fee or its own price for the first period. */
      startPrices?: { setupFee?: number; firstPrice?: number; firstPeriodEndsAt?: Date; renewalPrice?: number };
    },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.created', subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping order confirmation email`);

      return;
    }

    const language = this.profileLanguage(profile);
    const periodEndDate = this.formatDate(subscription.currentPeriodEnd, language);
    const start = options?.startPrices;
    const price = (value: number) => this.formatAmount(value, subscription.currency || 'EUR', language);

    await this.emailDispatcher.publish({
      eventType: 'subscription.created',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-created',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        billInAdvance: options?.billInAdvance === true,
        ...(start?.setupFee ? { setupFee: price(start.setupFee) } : {}),
        ...(start?.firstPrice !== undefined && start.renewalPrice !== undefined
          ? {
              firstPrice: price(start.firstPrice),
              firstPeriodEndDate: this.formatDate(start.firstPeriodEndsAt, language),
              renewalPrice: price(start.renewalPrice),
            }
          : {}),
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
        ...(periodEndDate ? { periodEndDate } : {}),
        // Add-on prices are in the subscription currency (EUR by default), formatted in the email's language.
        ...(options?.addons && options.addons.length > 0
          ? {
              addons: options.addons.map((addon) => ({
                name: addon.name,
                ...(addon.periodPrice != null && Number.isFinite(Number(addon.periodPrice))
                  ? {
                      periodPrice: this.formatAmount(
                        Number(addon.periodPrice),
                        subscription.currency || 'EUR',
                        language,
                      ),
                    }
                  : {}),
              })),
            }
          : {}),
      },
    });
  }

  async publishConfigChangeRequested(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.publishConfigChangeEmail(
      'subscription.config_change_requested',
      'subscription-config-change-requested',
      subscription,
      planName,
    );
  }

  async publishConfigChangeApplied(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.publishConfigChangeEmail(
      'subscription.config_changed',
      'subscription-config-change-applied',
      subscription,
      planName,
    );
  }

  async publishConfigChangeFailed(subscription: SubscriptionEntity, planName: string): Promise<void> {
    await this.publishConfigChangeEmail(
      'subscription.config_change_failed',
      'subscription-config-change-failed',
      subscription,
      planName,
    );
  }

  /** Config-change emails stay generic: requested payloads may hold addon credentials. */
  private async publishConfigChangeEmail(
    eventType:
      | 'subscription.config_change_requested'
      | 'subscription.config_changed'
      | 'subscription.config_change_failed',
    templateKey:
      | 'subscription-config-change-requested'
      | 'subscription-config-change-applied'
      | 'subscription-config-change-failed',
    subscription: SubscriptionEntity,
    planName: string,
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient(eventType, subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
      },
    });
  }

  async publishAddonActivated(subscription: SubscriptionEntity, planName: string, addonName: string): Promise<void> {
    await this.publishAddonEmail('addon.activated', 'addon-activated', subscription, planName, addonName);
  }

  async publishAddonDeactivated(subscription: SubscriptionEntity, planName: string, addonName: string): Promise<void> {
    await this.publishAddonEmail('addon.deactivated', 'addon-deactivated', subscription, planName, addonName);
  }

  async publishAddonProvisionFailed(
    subscription: SubscriptionEntity,
    planName: string,
    addonName: string,
  ): Promise<void> {
    await this.publishAddonEmail('addon.provision_failed', 'addon-provision-failed', subscription, planName, addonName);
  }

  async publishAddonTeardownFailed(
    subscription: SubscriptionEntity,
    planName: string,
    addonName: string,
  ): Promise<void> {
    await this.publishAddonEmail('addon.teardown_failed', 'addon-teardown-failed', subscription, planName, addonName);
  }

  /** A customer cloud account's credentials were rejected (`customer_cloud_account.verification_failed`, SERVICE). */
  async publishCustomerCloudAccountInvalid(
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const recipient = await this.resolveRecipient('customer_cloud_account.verification_failed', userId, profile);

    if (!recipient) {
      this.logger.warn(
        `No billing email for user ${userId}, skipping customer_cloud_account.verification_failed email`,
      );

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: 'customer_cloud_account.verification_failed',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'customer-cloud-account-invalid',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        accountName: details.accountName,
        providerName: details.providerName,
      },
    });
  }

  /** Teardown left the server in the customer's cloud account (`subscription.service.left_in_customer_cloud`). */
  async publishCustomerCloudServerLeft(
    subscription: SubscriptionEntity,
    planName: string,
    details: { accountName: string; serverId: string },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient(
      'subscription.service.left_in_customer_cloud',
      subscription.userId,
      profile,
    );

    if (!recipient) {
      this.logger.warn(
        `No billing email for user ${subscription.userId}, skipping subscription.service.left_in_customer_cloud email`,
      );

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: 'subscription.service.left_in_customer_cloud',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'customer-cloud-server-left',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        accountName: details.accountName,
        serverId: details.serverId,
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
      },
    });
  }

  private async publishAddonEmail(
    eventType: 'addon.activated' | 'addon.deactivated' | 'addon.provision_failed' | 'addon.teardown_failed',
    templateKey: 'addon-activated' | 'addon-deactivated' | 'addon-provision-failed' | 'addon-teardown-failed',
    subscription: SubscriptionEntity,
    planName: string,
    addonName: string,
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient(eventType, subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        addonName,
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
      },
    });
  }

  /** Sends the email that an event of a contributor declares to the owner of the subscription. */
  async publishDeclaredEvent(
    { type, email }: Pick<EventDefinition, 'type' | 'email'>,
    { subscription, planName, context }: EventEmailDetails,
  ): Promise<void> {
    if (!email) return;

    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipientOf(
      subscription.userId,
      profile,
      email.routing as NotificationRoutingGroup,
    );

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping ${type} email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: type,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: email.template,
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        ...context,
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
      },
    });
  }

  /**
   * Interconnect add-on: a cross-customer peering was accepted (to both network owners) or revoked (to the other side;
   * SERVICE routing group). Network names only (the other side sees nothing else of a network), never tokens or keys.
   */
  async publishInterconnectPeeringChanged(
    eventType: 'interconnect_peering.accepted' | 'interconnect_peering.revoked',
    userId: string,
    details: { networkName: string; peerNetworkName?: string | null },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const recipient = await this.resolveRecipient(eventType, userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey:
        eventType === 'interconnect_peering.accepted'
          ? 'interconnect-peering-accepted'
          : 'interconnect-peering-revoked',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        networkName: details.networkName,
        ...(details.peerNetworkName ? { peerNetworkName: details.peerNetworkName } : {}),
      },
    });
  }

  /**
   * Application Store add-on: an install, update or change of an application failed (SERVICE routing group).
   * Application, installation and service names only; never values, secrets or host output.
   */
  async publishAppInstallationFailed(
    userId: string,
    details: {
      appTitle: string;
      /** Several ones separated by commas, when they have a problem together. */
      installationName: string;
      /** Name of the swarm for applications in one. */
      serviceName: string;
      operation: string;
      inSwarm?: boolean;
    },
  ): Promise<void> {
    const eventType = 'app_installation.failed';
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const recipient = await this.resolveRecipient(eventType, userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'app-installation-failed',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        appTitle: details.appTitle,
        installationName: details.installationName,
        serviceName: details.serviceName,
        operation: appOperationLabel(details.operation, language),
        inSwarm: details.inSwarm === true,
        // Nothing was changed: what ran has a problem.
        hasProblem: details.operation === 'status',
      },
    });
  }

  /**
   * Backups add-on: a backup failed or none was made for too long (SERVICE routing group). Names, a reason and the time
   * of the last backup only; never credentials, addresses of targets or server output.
   */
  async publishBackupProblem(
    eventType: 'backup.failed' | 'backup.overdue',
    userId: string,
    details: { serviceName: string; planName: string; errorCode: BackupErrorCode | null; lastSuccessAt?: Date | null },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const recipient = await this.resolveRecipient(eventType, userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);
    const lastSuccessAt = this.formatDate(details.lastSuccessAt, language);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: eventType === 'backup.failed' ? 'backup-failed' : 'backup-overdue',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        serviceName: details.serviceName,
        planName: details.planName,
        ...(details.errorCode ? { reason: backupErrorLabel(details.errorCode, language) } : {}),
        ...(lastSuccessAt ? { lastSuccessAt } : {}),
      },
    });
  }

  /** News about a registered domain; one template, the texts depend on the event. */
  async publishDomainEvent(
    eventType: Extract<RoutableEmailEventType, `domain.${string}`>,
    userId: string,
    details: { name: string; expiresAt: Date | null; errorCode: string | null },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const recipient = await this.resolveRecipient(eventType, userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);
    const expiresAt = this.formatDate(details.expiresAt, language);
    const key = eventType.slice('domain.'.length);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'domain-event',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        domainName: details.name,
        ...(expiresAt ? { expiresAt } : {}),
        [camelCase(key)]: true,
      },
    });
  }

  /** An unused domain of a customer that was never delegated is going to be / was removed. */
  async publishDomainExpiry(
    eventType: 'dns_zone.expiring' | 'dns_zone.expired',
    userId: string,
    details: { domain: string; removalAt: Date | null; inOwnAccount?: boolean },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const recipient = await this.resolveRecipient(eventType, userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);
    const removalAt = this.formatDate(details.removalAt, language);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: eventType === 'dns_zone.expiring' ? 'dns-domain-expiring' : 'dns-domain-expired',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        domain: details.domain,
        ...(removalAt ? { removalAt } : {}),
        // The zone in the customer's own DNS account stays: other wording, nothing is deleted there.
        ...(details.inOwnAccount ? { inOwnAccount: true } : {}),
      },
    });
  }

  /** An own DNS account's credentials were rejected (`customer_dns_account.verification_failed`, SERVICE). */
  async publishCustomerDnsAccountInvalid(
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    await this.publishServiceNotice(
      'customer_dns_account.verification_failed',
      'customer-dns-account-invalid',
      userId,
      details,
    );
  }

  /** Staff locked or unlocked a customer's own cloud or DNS account (SERVICE). */
  async publishCustomerAccountLock(
    eventType: CustomerAccountLockEvent,
    userId: string,
    details: { accountName: string; providerName: string },
  ): Promise<void> {
    await this.publishServiceNotice(eventType, CUSTOMER_ACCOUNT_LOCK_TEMPLATES[eventType], userId, details);
  }

  /** Records of an ended service could not be removed from a customer's domain (`dns_zone.records_left`, SERVICE). */
  async publishDnsRecordsLeft(userId: string, details: { domain: string; records: string }): Promise<void> {
    await this.publishServiceNotice('dns_zone.records_left', 'dns-records-left', userId, details);
  }

  private async publishServiceNotice(
    eventType: 'customer_dns_account.verification_failed' | 'dns_zone.records_left' | CustomerAccountLockEvent,
    templateKey: string,
    userId: string,
    context: Record<string, string>,
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const recipient = await this.resolveRecipient(eventType, userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      language,
      templateContext: { ...this.greeting(profile, language), ...context },
    });
  }

  async publishSubscriptionWithdrawn(subscription: SubscriptionEntity, planName: string): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.withdrawn', subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping withdrawal email`);

      return;
    }

    const language = this.profileLanguage(profile);
    const withdrawnAt = this.formatDate(subscription.withdrawnAt, language);

    await this.emailDispatcher.publish({
      eventType: 'subscription.withdrawn',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-withdrawn',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
        ...(withdrawnAt ? { withdrawnAt } : {}),
      },
    });
  }

  async publishSubscriptionCancelScheduled(subscription: SubscriptionEntity, planName: string): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.cancel_scheduled', subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping cancel-scheduled email`);

      return;
    }

    const language = this.profileLanguage(profile);
    const effectiveDate = this.formatDate(subscription.cancelEffectiveAt, language);

    await this.emailDispatcher.publish({
      eventType: 'subscription.cancel_scheduled',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-cancel-scheduled',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        ...(effectiveDate ? { effectiveDate } : {}),
      },
    });
  }

  async publishSubscriptionCanceled(subscription: SubscriptionEntity, planName: string): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.canceled', subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping cancel email`);

      return;
    }

    const language = this.profileLanguage(profile);
    const effectiveDate = this.formatDate(subscription.cancelEffectiveAt, language);

    await this.emailDispatcher.publish({
      eventType: 'subscription.canceled',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-canceled',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        ...(effectiveDate ? { effectiveDate } : {}),
      },
    });
  }

  /** The shipment is on its way: carrier, tracking number / link and the articles in it. */
  async publishShipmentShipped(shipment: ShipmentResponseDto): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(shipment.userId);
    const recipient = await this.resolveRecipient('shipment.shipped', shipment.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${shipment.userId}, skipping shipment email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: 'shipment.shipped',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'shipment-shipped',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        shipmentNumber: shipment.shipmentNumber,
        ...(shipment.carrierLabel ? { carrierLabel: shipment.carrierLabel } : {}),
        ...(shipment.trackingNumber ? { trackingNumber: shipment.trackingNumber } : {}),
        ...(shipment.trackingUrl ? { trackingUrl: shipment.trackingUrl } : {}),
        items: shipment.items.map((item) => ({
          name: item.name,
          articleNumber: item.articleNumber,
          quantity: formatShipmentQuantity(item.quantity, language),
        })),
      },
    });
  }

  async publishSubscriptionResumed(subscription: SubscriptionEntity, planName: string): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.resumed', subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping resume email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: 'subscription.resumed',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-resumed',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
      },
    });
  }

  /**
   * Notifies the customer that the SSH access key was revealed. Never includes the private key.
   */
  async publishSshAccessGranted(
    subscription: SubscriptionEntity,
    planName: string,
    context: { itemId: string; hostname?: string; grantedAt: Date },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    // Security alert: never rerouted (profile email, else the account email).
    const fallback = await this.resolveFallbackEmail(subscription.userId, profile);
    const recipient: BillingEmailRecipient | undefined = fallback ? { to: fallback } : undefined;

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping SSH access granted email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: 'subscription.ssh_access_granted',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'ssh-access-granted',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        planName,
        subscriptionNumber: subscription.number ?? '',
        hostname: context.hostname ?? '',
        grantedAt: BILLING_MESSAGES.translate(language, 'email.common.timeUtc', {
          dateTime: outputFormatter(language).dateTime(context.grantedAt),
        }),
      },
    });
  }

  async publishPriceChangedConsolidated(params: {
    tenantId: string;
    userId: string;
    runDate: string;
    withdrawalPeriodDays: number;
    changes: Array<{
      subscriptionNumber?: string;
      productName: string;
      oldNet: number;
      oldTax: number;
      oldTotal: number;
      newNet: number;
      newTax: number;
      newTotal: number;
      /** Currency of the amounts (the subscription currency; default EUR). */
      currency?: string;
    }>;
  }): Promise<void> {
    if (params.changes.length === 0) {
      return;
    }

    const profile = await this.customerProfilesRepository.findByUserId(params.userId);
    const recipient = await this.resolveRecipient('subscription.price_changed', params.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${params.userId}, skipping price-change email`);

      return;
    }

    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: 'subscription.price_changed',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'price-change',
      language,
      correlationId: `price-recalc:${params.tenantId}:${params.userId}:${params.runDate}`,
      templateContext: {
        ...this.greeting(profile, language),
        withdrawalPeriodDays: params.withdrawalPeriodDays,
        changes: params.changes.map((change) => {
          // Each subscription is priced in its own currency.
          const currency = change.currency || 'EUR';

          return {
            ...(change.subscriptionNumber ? { subscriptionNumber: change.subscriptionNumber } : {}),
            productName: change.productName,
            oldNet: this.formatAmount(change.oldNet, currency, language),
            oldTax: this.formatAmount(change.oldTax, currency, language),
            oldTotal: this.formatAmount(change.oldTotal, currency, language),
            newNet: this.formatAmount(change.newNet, currency, language),
            newTax: this.formatAmount(change.newTax, currency, language),
            newTotal: this.formatAmount(change.newTotal, currency, language),
          };
        }),
      },
    });
  }

  private async publishPaymentEmail(
    eventType: 'payment.succeeded' | 'payment.failed',
    templateKey: 'payment-succeeded' | 'payment-failed',
    invoice: InvoiceEntity,
    context: Record<string, unknown>,
  ): Promise<void> {
    if (!invoice.invoiceNumber) {
      return;
    }

    const profile = await this.customerProfilesRepository.findByUserId(invoice.userId);
    const recipient = await this.resolveRecipient(eventType, invoice.userId, profile, invoice);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${invoice.userId}, skipping ${eventType} email`);

      return;
    }

    const language = this.recordLanguage(invoice);

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      language,
      templateContext: {
        ...this.greeting(profile, language),
        invoiceNumber: invoice.invoiceNumber,
        amountLabel: this.formatAmount(Number(invoice.totalGross), invoice.currency, language),
        ...context,
      },
    });
  }

  /**
   * Signature request or reminder of a document party. Customers are routed (group `documents`: route, then the
   * party / profile / login email); employees and external signers always get it at the party's own address.
   * External signers receive their personal link (`personalLink`), accounts a link into the console.
   */
  async publishDocumentSignatureRequest(
    input: DocumentEmailInput & {
      signingUrl: string;
      personalLink: boolean;
      reminder?: boolean;
      senderName: string;
    },
  ): Promise<boolean> {
    const eventType = input.reminder ? 'document.signature_reminder' : 'document.signature_requested';
    const recipient = await this.resolveDocumentRecipient(eventType, input.party);

    if (!recipient) {
      return false;
    }

    const language = this.documentLanguage(input.document);
    const expiresAtLabel = this.formatDate(input.document.expiresAt, language);
    const message = input.document.message?.trim();

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient.route,
      templateKey: input.reminder ? 'document-signature-reminder' : 'document-signature-requested',
      language,
      templateContext: {
        ...this.documentGreeting(input.party, recipient.profile, language),
        ...documentContext(input.document),
        senderName: input.senderName,
        signingUrl: input.signingUrl,
        ...(input.personalLink ? { personalLink: true } : {}),
        ...(message ? { message } : {}),
        ...(expiresAtLabel ? { expiresAtLabel } : {}),
      },
      correlationId: input.party.id,
    });

    return true;
  }

  /** One-time confirmation code of a signer (never routed): always to the party's own address, document language. */
  async publishDocumentSigningCode(input: DocumentEmailInput & { code: string; expiresAt: Date }): Promise<boolean> {
    const to = input.party.email?.trim();

    if (!to) {
      return false;
    }

    const language = this.documentLanguage(input.document);
    const minutes = Math.max(1, Math.round((input.expiresAt.getTime() - Date.now()) / 60_000));

    await this.emailDispatcher.publish({
      eventType: 'document.signing_code',
      scopeKey: getTenantIdOrDefault(),
      to,
      templateKey: 'document-signing-code',
      language,
      templateContext: { ...documentContext(input.document), code: input.code, minutes },
    });

    return true;
  }

  /** The final signed PDF (attached) to one party; customers routed like signature requests. */
  async publishDocumentCompleted(
    input: DocumentEmailInput & { pdfStorageKey: string; documentIdShort?: string | null; verifyUrl?: string | null },
  ): Promise<boolean> {
    const recipient = await this.resolveDocumentRecipient('document.completed', input.party);

    if (!recipient) {
      return false;
    }

    const language = this.documentLanguage(input.document);

    await this.emailDispatcher.publish({
      eventType: 'document.completed',
      scopeKey: getTenantIdOrDefault(),
      ...recipient.route,
      templateKey: 'document-completed',
      language,
      templateContext: {
        ...this.documentGreeting(input.party, recipient.profile, language),
        ...documentContext(input.document),
        ...(input.documentIdShort && input.verifyUrl
          ? { documentId: input.documentIdShort, verifyUrl: input.verifyUrl }
          : {}),
      },
      attachments: [{ storageKey: input.pdfStorageKey, filename: `${input.document.number}-signed.pdf` }],
      correlationId: input.party.id,
    });

    return true;
  }

  /** Declined / voided / expired notice to one party (customers routed). */
  async publishDocumentClosed(
    kind: 'declined' | 'voided' | 'expired',
    input: DocumentEmailInput & { reason?: string | null },
  ): Promise<boolean> {
    const eventType = `document.${kind}` as const;
    const recipient = await this.resolveDocumentRecipient(eventType, input.party);

    if (!recipient) {
      return false;
    }

    const language = this.documentLanguage(input.document);
    const reason = input.reason?.trim();

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient.route,
      templateKey: `document-${kind}`,
      language,
      templateContext: {
        ...this.documentGreeting(input.party, recipient.profile, language),
        ...documentContext(input.document),
        ...(reason ? { reason } : {}),
      },
      correlationId: input.party.id,
    });

    return true;
  }

  /**
   * Recipient of a document email: customer parties with an account go through the `documents` route of their
   * profile (else the party email, else the profile / login email); everyone else gets it at the party email.
   */
  private async resolveDocumentRecipient(
    eventType: RoutableEmailEventType,
    party: DocumentEmailParty,
  ): Promise<{ route: BillingEmailRecipient; profile: CustomerProfileEntity | null } | undefined> {
    if (party.kind === 'customer' && party.userId) {
      const profile = await this.customerProfilesRepository.findByUserId(party.userId);
      const groupRoute = this.profileRoute(profile, NOTIFICATION_ROUTING_GROUP_BY_EVENT[eventType]);

      if (groupRoute) {
        return { route: toRecipient(groupRoute), profile };
      }

      const fallback = party.email?.trim() || (await this.resolveFallbackEmail(party.userId, profile));

      return fallback ? { route: { to: fallback }, profile } : undefined;
    }

    const to = party.email?.trim();

    return to ? { route: { to }, profile: null } : undefined;
  }

  /** The document's only language (frozen on the document); unknown values fall back to the tenant default. */
  private documentLanguage(document: { language?: string | null }): OutputLanguage {
    return normalizeOutputLanguage(document.language) ?? this.defaultLanguage();
  }

  /** Customers are greeted by their profile first name, everyone else by the party name. */
  private documentGreeting(
    party: DocumentEmailParty,
    profile: CustomerProfileEntity | null,
    language: OutputLanguage,
  ): { recipientName: string; greetingFallback?: true } {
    if (profile?.firstName?.trim()) {
      return this.greeting(profile, language);
    }

    const name = party.name?.trim();

    return name ? { recipientName: name } : this.greeting(null, language);
  }

  /**
   * Whether document emails to this customer can be queued: some level of the routing chain has an address (every
   * chain ends at the profile email, else the login email, so the answer does not depend on the group).
   */
  async hasRecipient(userId: string): Promise<boolean> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);

    return Boolean(await this.resolveFallbackEmail(userId, profile));
  }

  /**
   * Email handed to the payment checkout (receipts of the payment provider): the payments route of the customer, else
   * the profile email. Never the login email (unchanged behaviour when no route is set).
   */
  async resolveCheckoutEmail(profile: CustomerProfileEntity | null): Promise<string | undefined> {
    return (
      this.profileRoute(profile, NotificationRoutingGroup.PAYMENTS)?.email ?? (profile?.email?.trim() || undefined)
    );
  }

  /**
   * Security notice: the routing of invoices / payments changed. Goes to the previous profile email (else the account
   * email) and is never rerouted; names the changed groups only, never the new addresses.
   */
  async publishNotificationRoutingChanged(
    userId: string,
    groups: NotificationRoutingGroup[],
    previousProfileEmail?: string | null,
    referenceValue?: string | null,
  ): Promise<boolean> {
    const profile = await this.customerProfilesRepository.findByUserId(userId);
    const accountEmail = (await this.usersRepository.findByIdForTenant(userId))?.email?.trim() || undefined;
    // The previous profile email (an attacker may already control the current one), else the current profile email,
    // else the account email; the account (login) email gets a copy, so a changed profile email cannot hide it.
    const to = previousProfileEmail?.trim() || profile?.email?.trim() || accountEmail;

    if (!to) {
      return false;
    }

    const cc = accountEmail && accountEmail.toLowerCase() !== to.toLowerCase() ? [accountEmail] : [];
    const language = this.profileLanguage(profile);

    await this.emailDispatcher.publish({
      eventType: 'customer_profile.notification_routing_changed',
      scopeKey: getTenantIdOrDefault(),
      to,
      ...(cc.length ? { cc } : {}),
      templateKey: 'notification-routing-changed',
      language,
      templateContext: {
        ...this.greeting(profile, language),
        groups: groups.map((group) => routingGroupLabel(group, language)),
        ...(referenceValue ? { referenceValue } : {}),
      },
    });

    return true;
  }

  /**
   * Recipient of a routed customer email: the route of a reference on the document (invoice based emails), the
   * profile route of the email's group, the profile email, the login email. The level that supplies the recipient
   * supplies its carbon copies.
   */
  private async resolveRecipient(
    eventType: RoutableEmailEventType,
    userId: string,
    profile: CustomerProfileEntity | null,
    document?: CustomerReferenceSnapshot | null,
  ): Promise<BillingEmailRecipient | undefined> {
    if (document && REFERENCE_ROUTED_EMAIL_EVENTS.has(eventType)) {
      const referenceRoute = await this.findReferenceRoute(userId, document);

      if (referenceRoute) {
        return toRecipient(referenceRoute);
      }
    }

    return await this.resolveRecipientOf(userId, profile, NOTIFICATION_ROUTING_GROUP_BY_EVENT[eventType]);
  }

  private async resolveRecipientOf(
    userId: string,
    profile: CustomerProfileEntity | null,
    group: NotificationRoutingGroup,
  ): Promise<BillingEmailRecipient | undefined> {
    const groupRoute = this.profileRoute(profile, group);

    if (groupRoute) {
      return toRecipient(groupRoute);
    }

    const fallback = await this.resolveFallbackEmail(userId, profile);

    return fallback ? { to: fallback } : undefined;
  }

  private profileRoute(
    profile: CustomerProfileEntity | null,
    group: NotificationRoutingGroup,
  ): { email: string; cc: string[] } | null {
    return normalizeNotificationRouting(profile?.notificationRouting)[group] ?? null;
  }

  /**
   * First routed registry entry of the document's references (order, contract, project, buyer). Looked up live, so a
   * corrected address applies to documents issued earlier. Best effort: falls through to the profile on errors.
   */
  private async findReferenceRoute(
    userId: string,
    document: CustomerReferenceSnapshot,
  ): Promise<{ email: string; cc: string[] } | null> {
    const entries = customerReferenceEntries(document);

    if (!this.dataSource || entries.length === 0) {
      return null;
    }

    try {
      const tenantId = getRequiredTenantId();
      const rows = await this.dataSource
        .getRepository(CustomerReferenceEntity)
        .createQueryBuilder('ref')
        .where('ref.tenant_id = :tenantId AND ref.user_id = :userId', { tenantId, userId })
        .andWhere('ref.notification_route IS NOT NULL')
        .andWhere(
          `(${entries.map((_, index) => `(ref.kind = :kind${index} AND lower(ref.value) = lower(:value${index}))`).join(' OR ')})`,
          Object.fromEntries(
            entries.flatMap((entry, index) => [
              [`kind${index}`, entry.kind],
              [`value${index}`, entry.value],
            ]),
          ),
        )
        .getMany();

      for (const entry of entries) {
        const row = rows.find(
          (candidate) => candidate.kind === entry.kind && candidate.value.toLowerCase() === entry.value.toLowerCase(),
        );
        const route = normalizeNotificationRoute(row?.notificationRoute);

        if (route) {
          return route;
        }
      }
    } catch (error) {
      this.logger.warn(
        `Reference routing lookup failed for user ${userId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return null;
  }

  /** Profile email, else the login email (the pre-routing behaviour). */
  private async resolveFallbackEmail(
    userId: string,
    profile: CustomerProfileEntity | null,
  ): Promise<string | undefined> {
    const profileEmail = profile?.email?.trim();

    if (profileEmail) {
      return profileEmail;
    }

    const user = await this.usersRepository.findByIdForTenant(userId);

    return user?.email?.trim() || undefined;
  }

  /** Frozen language of an issued record (invoice, offer, notice); legacy records without one are English. */
  private recordLanguage(record: LanguageCarrier | null | undefined): OutputLanguage {
    return this.languages
      ? this.languages.ofRecord(record)
      : (normalizeOutputLanguage(record?.language) ?? FALLBACK_OUTPUT_LANGUAGE);
  }

  /** Preferred language of the customer profile, else the tenant default. */
  private profileLanguage(profile: LanguageCarrier | null | undefined): OutputLanguage {
    return this.languages ? this.languages.forProfile(profile) : resolveOutputLanguage(profile?.language);
  }

  private defaultLanguage(): OutputLanguage {
    return this.languages?.defaultLanguage() ?? FALLBACK_OUTPUT_LANGUAGE;
  }

  /**
   * Greeting context: the first name, else the generic salutation (`greetingFallback`; `recipientName` then holds the
   * translated "Customer").
   */
  private greeting(
    profile: CustomerProfileEntity | null,
    language: OutputLanguage,
  ): { recipientName: string; greetingFallback?: true } {
    const firstName = profile?.firstName?.trim();

    return firstName
      ? { recipientName: firstName }
      : { recipientName: BILLING_MESSAGES.translate(language, 'common.customerFallbackName'), greetingFallback: true };
  }

  /** `1,234.50 EUR` / `1.234,50 EUR` with the currency's decimals (JPY none, KWD three). */
  private formatAmount(amount: number, currency: string, language: OutputLanguage): string {
    return `${outputFormatter(language).number(amount, currencyMinorUnits(normalizeCurrency(currency)))} ${currency}`;
  }

  /** Calendar date in the email's language; undefined for empty or invalid values. */
  private formatDate(value: Date | string | null | undefined, language: OutputLanguage): string | undefined {
    return outputFormatter(language).date(value) || undefined;
  }

  /** Dates are formatted; strings are taken as already formatted labels. */
  private formatDateLabel(value: Date | string | null | undefined, language: OutputLanguage): string | undefined {
    if (typeof value === 'string') {
      return value.trim() || undefined;
    }

    return this.formatDate(value, language);
  }
}

/** Readable group name of the routing change notice in the email's language. */
function routingGroupLabel(group: NotificationRoutingGroup, language: OutputLanguage): string {
  const key = `email.notificationRoutingChanged.group.${group}`;

  return BILLING_MESSAGES.has(key) ? BILLING_MESSAGES.translate(language, key) : group;
}

function toRecipient(route: { email: string; cc: string[] }): BillingEmailRecipient {
  return route.cc.length > 0 ? { to: route.email, cc: [...route.cc] } : { to: route.email };
}

/** Whole numbers without decimals, fractions with up to three (decimal separator of the email's language). */
function formatShipmentQuantity(quantity: number, language: OutputLanguage): string {
  if (Number.isInteger(quantity)) {
    return String(quantity);
  }

  return new Intl.NumberFormat(outputFormatter(language).locale, {
    maximumFractionDigits: 3,
    useGrouping: false,
  }).format(Number(quantity.toFixed(3)));
}

/** "Your reference" line of a document email (the customer's order reference), omitted when none. */
function customerReferenceContext(document: CustomerReferenceSnapshot): { customerReference?: string } {
  const customerReference = normalizeCustomerReference(document.customerOrderReference);

  return customerReference ? { customerReference } : {};
}

/** Number and title of a document email. */
function documentContext(document: DocumentEmailInput['document']): { documentNumber: string; documentTitle: string } {
  return { documentNumber: document.number, documentTitle: document.title };
}

const APP_OPERATION_LABELS: Record<string, { en: string; de: string }> = {
  install: { en: 'installation', de: 'Installation' },
  update: { en: 'update', de: 'Aktualisierung' },
  reconfigure: { en: 'settings change', de: 'Änderung der Einstellungen' },
  redeploy: { en: 'redeployment', de: 'Neubereitstellung' },
  uninstall: { en: 'removal', de: 'Entfernung' },
};

/** Localized name of an Application Store operation for emails. */
function appOperationLabel(operation: string, language: string): string {
  const label = APP_OPERATION_LABELS[operation] ?? APP_OPERATION_LABELS['install']!;

  return language.toLowerCase().startsWith('de') ? label.de : label.en;
}

function camelCase(value: string): string {
  return value.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function backupErrorLabel(code: BackupErrorCode, language: string): string {
  const label = BACKUP_ERROR_LABELS[code] ?? BACKUP_ERROR_LABELS.backup_failed;

  return language.toLowerCase().startsWith('de') ? label.de : label.en;
}
