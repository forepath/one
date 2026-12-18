import { UsersRepository } from '@forepath/identity/backend';
import {
  EmailNotificationDispatcherService,
  getTenantIdOrDefault,
  type EmailAttachmentRef,
} from '@forepath/shared/backend';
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
import type { DunningNoticeEntity } from '../dunning/entities/dunning-notice.entity';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import { CustomerReferenceEntity } from '../entities/customer-reference.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import type { OfferEntity } from '../offers/entities/offer.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import type { ShipmentResponseDto } from '../shipments/dto/shipment.dto';
import { formatCurrencyAmount } from '../utils/currency-amount.util';
import {
  customerReferenceEntries,
  type CustomerReferenceSnapshot,
  normalizeCustomerReference,
} from '../utils/customer-reference.utils';
import { getRequiredTenantId } from '../utils/tenant-query.utils';

/** Resolved recipient of a customer email: `cc` only when the route has carbon copies. */
export interface BillingEmailRecipient {
  to: string;
  cc?: string[];
}

@Injectable()
export class BillingEmailPublisher {
  private readonly logger = new Logger(BillingEmailPublisher.name);

  constructor(
    private readonly emailDispatcher: EmailNotificationDispatcherService,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly usersRepository: UsersRepository,
    @Optional() private readonly dataSource?: DataSource,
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

    const dueDateLabel = this.formatDueDate(invoice.dueDate);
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
      templateContext: {
        recipientName: this.greeting(profile),
        invoiceNumber: invoice.invoiceNumber,
        amountLabel: this.formatAmount(Number(invoice.totalGross), invoice.currency),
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

    await this.emailDispatcher.publish({
      eventType: 'dunning_notice.issued',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'dunning-notice',
      templateContext: {
        recipientName: this.greeting(profile),
        levelName: notice.levelName,
        noticeNumber: notice.number,
        invoiceNumber: invoice.invoiceNumber ?? '',
        amountLabel: this.formatAmount(Number(notice.totalDue), notice.currency),
        deadlineLabel: this.formatDueDate(notice.deadline) ?? notice.deadline,
        chargesLabel:
          Number(notice.chargesOpen) > 0 ? this.formatAmount(Number(notice.chargesOpen), notice.currency) : '',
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
    await this.emailDispatcher.publish({
      eventType: 'collection_case.submitted',
      scopeKey: getTenantIdOrDefault(),
      to: params.to,
      templateKey: 'collection-case-file',
      templateContext: {
        recipientName: params.agencyName ?? '',
        caseNumber: params.caseNumber,
        invoiceNumber: params.invoiceNumber ?? '',
        amountLabel: this.formatAmount(params.claimTotal, params.currency),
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

    const expiresAtLabel = offer.expiresAt ? this.formatDueDate(offer.expiresAt) : undefined;

    await this.emailDispatcher.publish({
      eventType: 'offer.archived',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'offer-archived',
      templateContext: {
        recipientName: this.greeting(profile),
        offerNumber: offer.offerNumber,
        amountLabel: this.formatAmount(Number(offer.totalGross), offer.currency),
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

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      templateContext: {
        recipientName: this.greeting(profile),
        offerNumber: offer.offerNumber,
        amountLabel: this.formatAmount(Number(offer.totalGross), offer.currency),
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

    const expiresAtLabel = offer.expiresAt ? this.formatDueDate(offer.expiresAt) : undefined;

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      templateContext: {
        recipientName: this.greeting(profile),
        offerNumber: offer.offerNumber,
        amountLabel: this.formatAmount(Number(offer.totalGross), offer.currency),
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

    await this.emailDispatcher.publish({
      eventType: 'invoice.voided',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'invoice-voided',
      templateContext: {
        recipientName: this.greeting(profile),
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

    await this.emailDispatcher.publish({
      eventType: 'invoice.partial_credit_issued',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'invoice-partial-credit',
      templateContext: {
        recipientName: this.greeting(profile),
        invoiceNumber: invoice.invoiceNumber,
        creditNoteNumber,
        creditAmountLabel: this.formatAmount(creditGross, invoice.currency),
      },
      attachments: [{ storageKey: pdfStorageKey, filename: `${creditNoteNumber}.pdf` }],
    });
  }

  /** Renewal / next-charge reminder (contracts group); resolves `false` when no mail was queued. */
  async publishRenewalReminder(
    subscription: SubscriptionEntity,
    planName: string,
    renewalDate: string,
    options?: { billInAdvance?: boolean; periodEndDate?: string },
  ): Promise<boolean> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.renewal_reminder', subscription.userId, profile);

    if (!recipient) {
      this.logger.debug(`No billing email for user ${subscription.userId}, skipping renewal reminder`);

      return false;
    }

    await this.emailDispatcher.publish({
      eventType: 'subscription.renewal_reminder',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-renewal-reminder',
      templateContext: {
        recipientName: this.greeting(profile),
        planName,
        renewalDate,
        subscriptionId: subscription.id,
        billInAdvance: options?.billInAdvance === true,
        ...(options?.periodEndDate ? { periodEndDate: options.periodEndDate } : {}),
      },
    });

    return true;
  }

  async publishWithdrawalConfirmation(to: string, code: string, expiresAt: Date): Promise<void> {
    const hoursRemaining = Math.max(1, Math.round((expiresAt.getTime() - Date.now()) / (60 * 60 * 1000)));
    const expiryText = hoursRemaining === 1 ? '1 hour' : `${hoursRemaining} hours`;

    await this.emailDispatcher.publish({
      eventType: 'withdrawal.confirmation_requested',
      scopeKey: getTenantIdOrDefault(),
      to,
      templateKey: 'withdrawal-confirmation',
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
    },
  ): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.created', subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping order confirmation email`);

      return;
    }

    const periodEndDate = subscription.currentPeriodEnd
      ? subscription.currentPeriodEnd.toLocaleDateString()
      : undefined;

    await this.emailDispatcher.publish({
      eventType: 'subscription.created',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-created',
      templateContext: {
        recipientName: this.greeting(profile),
        planName,
        billInAdvance: options?.billInAdvance === true,
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
        ...(periodEndDate ? { periodEndDate } : {}),
        // Add-on prices are in the subscription currency (EUR by default); the template prints the price as is.
        ...(options?.addons && options.addons.length > 0
          ? {
              addons: options.addons.map((addon) => ({
                name: addon.name,
                ...(addon.periodPrice != null && Number.isFinite(Number(addon.periodPrice))
                  ? { periodPrice: this.formatAmount(Number(addon.periodPrice), subscription.currency || 'EUR') }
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

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      templateContext: {
        recipientName: this.greeting(profile),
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

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      templateContext: {
        recipientName: this.greeting(profile),
        planName,
        addonName,
        ...(subscription.number ? { subscriptionNumber: subscription.number } : {}),
      },
    });
  }

  async publishSubscriptionWithdrawn(subscription: SubscriptionEntity, planName: string): Promise<void> {
    const profile = await this.customerProfilesRepository.findByUserId(subscription.userId);
    const recipient = await this.resolveRecipient('subscription.withdrawn', subscription.userId, profile);

    if (!recipient) {
      this.logger.warn(`No billing email for user ${subscription.userId}, skipping withdrawal email`);

      return;
    }

    const withdrawnAt = subscription.withdrawnAt ? subscription.withdrawnAt.toLocaleDateString() : undefined;

    await this.emailDispatcher.publish({
      eventType: 'subscription.withdrawn',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-withdrawn',
      templateContext: {
        recipientName: this.greeting(profile),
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

    const effectiveDate = subscription.cancelEffectiveAt
      ? subscription.cancelEffectiveAt.toLocaleDateString()
      : undefined;

    await this.emailDispatcher.publish({
      eventType: 'subscription.cancel_scheduled',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-cancel-scheduled',
      templateContext: {
        recipientName: this.greeting(profile),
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

    const effectiveDate = subscription.cancelEffectiveAt
      ? subscription.cancelEffectiveAt.toLocaleDateString()
      : undefined;

    await this.emailDispatcher.publish({
      eventType: 'subscription.canceled',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-canceled',
      templateContext: {
        recipientName: this.greeting(profile),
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

    await this.emailDispatcher.publish({
      eventType: 'shipment.shipped',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'shipment-shipped',
      templateContext: {
        recipientName: this.greeting(profile),
        shipmentNumber: shipment.shipmentNumber,
        ...(shipment.carrierLabel ? { carrierLabel: shipment.carrierLabel } : {}),
        ...(shipment.trackingNumber ? { trackingNumber: shipment.trackingNumber } : {}),
        ...(shipment.trackingUrl ? { trackingUrl: shipment.trackingUrl } : {}),
        items: shipment.items.map((item) => ({
          name: item.name,
          articleNumber: item.articleNumber,
          quantity: formatShipmentQuantity(item.quantity),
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

    await this.emailDispatcher.publish({
      eventType: 'subscription.resumed',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'subscription-resumed',
      templateContext: {
        recipientName: this.greeting(profile),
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

    await this.emailDispatcher.publish({
      eventType: 'subscription.ssh_access_granted',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'ssh-access-granted',
      templateContext: {
        recipientName: this.greeting(profile),
        planName,
        subscriptionNumber: subscription.number ?? '',
        hostname: context.hostname ?? '',
        grantedAt: context.grantedAt.toLocaleString(),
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

    await this.emailDispatcher.publish({
      eventType: 'subscription.price_changed',
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey: 'price-change',
      correlationId: `price-recalc:${params.tenantId}:${params.userId}:${params.runDate}`,
      templateContext: {
        recipientName: this.greeting(profile),
        withdrawalPeriodDays: params.withdrawalPeriodDays,
        changes: params.changes.map((change) => {
          // Each subscription is priced in its own currency.
          const currency = change.currency || 'EUR';

          return {
            ...(change.subscriptionNumber ? { subscriptionNumber: change.subscriptionNumber } : {}),
            productName: change.productName,
            oldNet: this.formatAmount(change.oldNet, currency),
            oldTax: this.formatAmount(change.oldTax, currency),
            oldTotal: this.formatAmount(change.oldTotal, currency),
            newNet: this.formatAmount(change.newNet, currency),
            newTax: this.formatAmount(change.newTax, currency),
            newTotal: this.formatAmount(change.newTotal, currency),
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

    await this.emailDispatcher.publish({
      eventType,
      scopeKey: getTenantIdOrDefault(),
      ...recipient,
      templateKey,
      templateContext: {
        recipientName: this.greeting(profile),
        invoiceNumber: invoice.invoiceNumber,
        amountLabel: this.formatAmount(Number(invoice.totalGross), invoice.currency),
        ...context,
      },
    });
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

    await this.emailDispatcher.publish({
      eventType: 'customer_profile.notification_routing_changed',
      scopeKey: getTenantIdOrDefault(),
      to,
      ...(cc.length ? { cc } : {}),
      templateKey: 'notification-routing-changed',
      templateContext: {
        recipientName: this.greeting(profile),
        groups: groups.map((group) => NOTIFICATION_ROUTING_GROUP_LABELS[group] ?? group),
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

    const groupRoute = this.profileRoute(profile, NOTIFICATION_ROUTING_GROUP_BY_EVENT[eventType]);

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

  private greeting(profile: CustomerProfileEntity | null): string {
    return profile?.firstName?.trim() || 'Customer';
  }

  /** `12.34 EUR` with the currency's decimals (JPY none, KWD three). */
  private formatAmount(amount: number, currency: string): string {
    return `${formatCurrencyAmount(amount, currency)} ${currency}`;
  }

  private formatDueDate(dueDate?: Date | string | null): string | undefined {
    if (dueDate == null || dueDate === '') {
      return undefined;
    }

    const parsed = dueDate instanceof Date ? dueDate : new Date(dueDate);

    if (Number.isNaN(parsed.getTime())) {
      return undefined;
    }

    return parsed.toLocaleDateString();
  }
}

/** Readable group names of the routing change notice (email bodies are English like the other templates). */
const NOTIFICATION_ROUTING_GROUP_LABELS: Readonly<Record<NotificationRoutingGroup, string>> = {
  invoicing: 'Invoices and credit notes',
  payments: 'Payments and dunning notices',
  sales: 'Offers and orders',
  contracts: 'Contracts',
  service: 'Service and technical notices',
};

function toRecipient(route: { email: string; cc: string[] }): BillingEmailRecipient {
  return route.cc.length > 0 ? { to: route.email, cc: [...route.cc] } : { to: route.email };
}

/** Whole numbers without decimals, fractions with up to three. */
function formatShipmentQuantity(quantity: number): string {
  return Number.isInteger(quantity) ? String(quantity) : String(Number(quantity.toFixed(3)));
}

/** "Your reference" line of a document email (the customer's order reference), omitted when none. */
function customerReferenceContext(document: CustomerReferenceSnapshot): { customerReference?: string } {
  const customerReference = normalizeCustomerReference(document.customerOrderReference);

  return customerReference ? { customerReference } : {};
}
