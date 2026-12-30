import { IIdentityNotificationPublisher } from '@forepath/identity/backend';
import { getTenantIdOrDefault, NotificationDispatcherService, runWithTenantId } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import type { AccountingAccountEntity } from '../accounting/entities/accounting-account.entity';
import type { AccountingBankImportEntity } from '../accounting/entities/accounting-bank-import.entity';
import type { AccountingBankTransactionEntity } from '../accounting/entities/accounting-bank-transaction.entity';
import type { AccountingChartEntity } from '../accounting/entities/accounting-chart.entity';
import type { AccountingFinancialAccountEntity } from '../accounting/entities/accounting-financial-account.entity';
import type { AccountingFiscalYearEntity } from '../accounting/entities/accounting-fiscal-year.entity';
import type { AccountingFixedAssetEntity } from '../accounting/entities/accounting-fixed-asset.entity';
import type { AccountingJournalEntryEntity } from '../accounting/entities/accounting-journal-entry.entity';
import type { AccountingPeriodEntity } from '../accounting/entities/accounting-period.entity';
import type { AccountingPostingIssueEntity } from '../accounting/entities/accounting-posting-issue.entity';
import type { AccountingVatReturnEntity } from '../accounting/entities/accounting-vat-return.entity';
import type { DnsZoneGrantEntity } from '../dns/entities/dns-zone-grant.entity';
import type { DnsZoneEntity } from '../dns/entities/dns-zone.entity';
import type { DunningNoticeEntity } from '../dunning/entities/dunning-notice.entity';
import type { AddonEntity } from '../entities/addon.entity';
import type { CustomerProfileEntity } from '../entities/customer-profile.entity';
import type { DatevExportEntity } from '../entities/datev-export.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { PostalLetterEntity } from '../entities/postal-letter.entity';
import type { ScriptEntity } from '../entities/script.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionAddonEntity } from '../entities/subscription-addon.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import type { OfferLineItemEntity } from '../offers/entities/offer-line-item.entity';
import type { OfferEntity } from '../offers/entities/offer.entity';
import type { ProjectMilestoneResponseDto } from '../projects/dto/project-milestone.dto';
import type { ProjectTicketCommentResponseDto, ProjectTicketResponseDto } from '../projects/dto/project-ticket.dto';
import type { ProjectTimeEntryResponseDto } from '../projects/dto/project-time-entry.dto';
import type { ProjectResponseDto } from '../projects/dto/project.dto';
import type { ProjectMilestoneEntity } from '../projects/entities/project-milestone.entity';
import type { ProjectTicketEntity } from '../projects/entities/project-ticket.entity';
import type { ProjectTimeEntryEntity } from '../projects/entities/project-time-entry.entity';
import type { ProjectEntity } from '../projects/entities/project.entity';
import type { SpoolJobEntity } from '../spooler/entities/spool-job.entity';
import { toCustomerReferencesPayload } from '../utils/customer-reference.utils';

import { BILLING_NOTIFICATION_EVENTS, type BillingNotificationEventType } from './billing-notification.events';
import {
  toDocumentPartyWebhookPayload,
  toDocumentWebhookPayload,
  type DocumentPartyCounts,
  type DocumentPartyWebhookSource,
  type DocumentWebhookSource,
} from './billing-notification.payloads';

export { BILLING_NOTIFICATION_EVENTS, type BillingNotificationEventType };

/** Webhook-safe provision failure text: no multiline blobs or overly long provider dumps. */
export function sanitizeProvisioningErrorMessage(message: string): string {
  const normalized = message.replace(/[\r\n\t]+/g, ' ').trim();

  if (!normalized) {
    return 'Provisioning failed';
  }

  return normalized.length > 240 ? `${normalized.slice(0, 237)}...` : normalized;
}

export type SubscriptionPlanBillingFields = Pick<ServicePlanEntity, 'billInAdvance' | 'billingIntervalType'>;

export type SubscriptionWebhookEventType =
  | 'subscription.created'
  | 'subscription.updated'
  | 'subscription.cancel_scheduled'
  | 'subscription.canceled'
  | 'subscription.resumed'
  | 'subscription.config_change_requested'
  | 'subscription.config_changed'
  | 'subscription.config_change_failed'
  | 'subscription.ssh_access_granted'
  | 'subscription.provisioned'
  | 'subscription.provision_failed'
  | 'subscription.confirmation_pending'
  | 'subscription.confirmed'
  | 'subscription.declined';

/**
 * Config-change webhook context. Only identifiers and status live here: the requested payload can
 * carry addon credentials and must never leave the database.
 */
export type ConfigChangeNotificationContext = {
  configChangeId: string;
  appliedSteps?: string[];
  billingOutcome?: string | null;
  errorCode?: string | null;
};

export type MilestoneNotificationPayload = {
  id: string;
  projectId: string;
  name?: string | null;
  description?: string | null;
  targetDate?: string | null;
  sortOrder?: number | null;
  lockedAt?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type TimeEntryNotificationPayload = {
  id: string;
  projectId: string;
  ticketId?: string | null;
  recordedByUserId?: string | null;
  durationMinutes?: number | null;
  description?: string | null;
  startedAt?: string | null;
  endedAt?: string | null;
  invoiceId?: string | null;
  billedAt?: string | null;
  createdAt?: string | null;
};

export type TicketNotificationPayload = {
  id: string;
  projectId: string;
  parentId?: string | null;
  milestoneId?: string | null;
  title?: string | null;
  status?: string | null;
  priority?: string | null;
  locked?: boolean | null;
  createdByUserId?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};

export type TicketCommentNotificationPayload = {
  id: string;
  ticketId: string;
  projectId: string;
  userId?: string | null;
  body: string;
  createdAt: string;
};

/** How a bank line was matched (payload `matchMode`). */
export type BankMatchMode = 'manual' | 'auto' | 'rule';

/**
 * Origin of a settlement-driven status change (payload fields `source`, `bankTransactionId`, `matchMode`), e.g.
 * `bank_match` or `processor_sync` (the settlement source).
 */
export type SettlementNotificationContext = {
  source: string;
  bankTransactionId?: string | null;
  matchMode?: BankMatchMode | null;
};

/** Channel a document was sent on (`manual` = marked as sent outside Decabill). */
export type DocumentSentChannel = 'email' | 'letter' | 'manual';

export type DocumentSentContext = {
  channel: DocumentSentChannel;
  sentAt: Date | string;
  spoolJobId?: string | null;
  /** Letter posted in addition to the email (customer preference); the document's sent state is the email's. */
  supplementary?: boolean;
};

export type LetterWebhookEventType =
  | 'letter.submitted'
  | 'letter.sent'
  | 'letter.delivered'
  | 'letter.undeliverable'
  | 'letter.action_required'
  | 'letter.canceled';

const LETTER_EVENT_BY_STATUS: Record<string, LetterWebhookEventType> = {
  submitted: 'letter.submitted',
  sent: 'letter.sent',
  delivered: 'letter.delivered',
  undeliverable: 'letter.undeliverable',
  action_required: 'letter.action_required',
  cancelled: 'letter.canceled',
};

/** Webhook event of a postal letter status (one event per status); `null` for unknown statuses. */
export function letterEventTypeForStatus(status: string): LetterWebhookEventType | null {
  return LETTER_EVENT_BY_STATUS[status] ?? null;
}

/** Generic spool job failure codes (never provider or exception text). */
export type SpoolJobFailureCode = 'no_handler' | 'permanent_error' | 'retries_exhausted';

/** Observer of published billing events (event type, tenant scope, webhook payload, owning customer user id). */
export type BillingNotificationListener = (
  type: BillingNotificationEventType,
  scopeKey: string,
  data: Readonly<Record<string, unknown>>,
  clientId?: string,
) => void;

@Injectable()
export class BillingNotificationPublisher implements IIdentityNotificationPublisher {
  private readonly listeners = new Set<BillingNotificationListener>();

  constructor(private readonly dispatcher: NotificationDispatcherService) {}

  /**
   * In-process observers of every published event (e.g. the action center's change signal). Listener errors never
   * affect the publisher.
   */
  addListener(listener: BillingNotificationListener): () => void {
    this.listeners.add(listener);

    return () => this.listeners.delete(listener);
  }

  publish(type: BillingNotificationEventType, data: Record<string, unknown>, clientId?: string): void {
    const scopeKey = getTenantIdOrDefault();

    this.dispatcher.publishFireAndForget({
      type,
      scopeKey,
      clientId,
      data,
    });

    for (const listener of this.listeners) {
      try {
        listener(type, scopeKey, data, clientId);
      } catch {
        // Observers are best effort.
      }
    }
  }

  /** Document lifecycle webhooks (allowlisted payload, see `toDocumentWebhookPayload`). */
  publishDocument(
    type:
      | 'document.created'
      | 'document.updated'
      | 'document.sent'
      | 'document.completed'
      | 'document.declined'
      | 'document.voided'
      | 'document.expired'
      | 'document.deleted'
      | 'document.delivered',
    document: DocumentWebhookSource,
    extra: { counts?: DocumentPartyCounts; documentIdShort?: string | null; channel?: string | null } = {},
  ): void {
    this.publish(type, toDocumentWebhookPayload(document, extra), document.customerUserId ?? undefined);
  }

  /** Party webhooks of a document (invited, viewed, signed, declined); no names or emails. */
  publishDocumentParty(
    type: 'document.party.invited' | 'document.party.viewed' | 'document.party.signed' | 'document.party.declined',
    document: DocumentWebhookSource,
    party: DocumentPartyWebhookSource,
    counts?: DocumentPartyCounts,
  ): void {
    this.publish(type, toDocumentPartyWebhookPayload(document, party, counts), document.customerUserId ?? undefined);
  }

  /** A template version was published (ids, number, version and languages only). */
  publishDocumentTemplateVersionPublished(data: {
    templateId: string;
    number: string;
    version: number;
    versionId: string;
    languages: string[];
  }): void {
    this.publish('document_template.version_published', {
      templateId: data.templateId,
      number: data.number,
      version: data.version,
      versionId: data.versionId,
      languages: [...data.languages],
    });
  }

  /** A building block version was published (ids, number, version and languages only). */
  publishDocumentBuildingBlockVersionPublished(data: {
    buildingBlockId: string;
    number: string;
    version: number;
    versionId: string;
    languages: string[];
  }): void {
    this.publish('document_building_block.version_published', {
      buildingBlockId: data.buildingBlockId,
      number: data.number,
      version: data.version,
      versionId: data.versionId,
      languages: [...data.languages],
    });
  }

  publishUserCreated(data: Record<string, unknown>): void {
    this.publish('user.created', data);
  }

  publishUserUpdated(data: Record<string, unknown>): void {
    this.publish('user.updated', data);
  }

  publishUserDeleted(data: Record<string, unknown>): void {
    this.publish('user.deleted', data);
  }

  publishMcpSettingsUpdated(data: Record<string, unknown>): void {
    this.publish('mcp.settings_updated', data);
  }

  publishClientUserCreated(_data: Record<string, unknown>, _clientId: string): void {
    // Decabill does not use client-user membership webhooks.
  }

  publishClientUserDeleted(_data: Record<string, unknown>, _clientId: string): void {
    // Decabill does not use client-user membership webhooks.
  }

  publishInvoice(
    type:
      | 'invoice.created'
      | 'invoice.issued'
      | 'invoice.voided'
      | 'invoice.paid'
      | 'invoice.unpaid'
      | 'invoice.overdue'
      | 'invoice.credited'
      | 'invoice.written_off'
      | 'invoice.refunded'
      | 'invoice.settlement_recorded',
    invoice: InvoiceEntity,
    context?: SettlementNotificationContext,
  ): void {
    this.publish(
      type,
      { ...this.toInvoicePayload(invoice), ...(context ? this.toSettlementContextPayload(context) : {}) },
      invoice.userId,
    );
  }

  publishOffer(
    type:
      | 'offer.created'
      | 'offer.updated'
      | 'offer.archived'
      | 'offer.revoked'
      | 'offer.accepted'
      | 'offer.declined'
      | 'offer.expired',
    offer: OfferEntity,
  ): void {
    this.publish(type, this.toOfferPayload(offer), offer.userId);
  }

  publishOfferLineFulfilled(
    offer: OfferEntity,
    line: OfferLineItemEntity,
    context: Record<string, unknown> = {},
  ): void {
    this.publish(
      'offer.line.fulfilled',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        lineId: line.id,
        lineType: line.lineType,
        ...context,
      },
      offer.userId,
    );
  }

  /** Draft invoice held for an accepted offer (`delayed` / `manual` invoicing): not numbered, booked or sent yet. */
  publishOfferInvoiceHeld(
    offer: Pick<OfferEntity, 'id' | 'offerNumber' | 'userId'>,
    invoice: Pick<InvoiceEntity, 'id' | 'totalGross' | 'currency' | 'scheduledIssueAt'>,
  ): void {
    this.publish(
      'offer.invoice.held',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        invoiceId: invoice.id,
        totalGross: Number(invoice.totalGross),
        currency: invoice.currency,
        scheduledIssueAt: invoice.scheduledIssueAt?.toISOString() ?? null,
      },
      offer.userId,
    );
  }

  /** A held draft of an accepted offer was issued (`schedule`: release date reached, `admin`: issued by an admin). */
  publishOfferInvoiceReleased(
    offer: Pick<OfferEntity, 'id' | 'offerNumber' | 'userId'>,
    invoice: Pick<InvoiceEntity, 'id' | 'invoiceNumber' | 'totalGross' | 'currency' | 'issuedAt'>,
    releasedBy: 'schedule' | 'admin',
  ): void {
    this.publish(
      'offer.invoice.released',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber ?? null,
        totalGross: Number(invoice.totalGross),
        currency: invoice.currency,
        issuedAt: invoice.issuedAt?.toISOString() ?? null,
        releasedBy,
      },
      offer.userId,
    );
  }

  publishOfferLineFulfillmentFailed(offer: OfferEntity, line: OfferLineItemEntity, message: string): void {
    this.publish(
      'offer.line.fulfillment_failed',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        lineId: line.id,
        lineType: line.lineType,
        message,
      },
      offer.userId,
    );
  }

  publishPayment(
    type: 'payment.initiated' | 'payment.succeeded' | 'payment.failed' | 'payment.refunded',
    invoice: InvoiceEntity,
    context: Record<string, unknown> = {},
  ): void {
    this.publish(type, { ...this.toInvoicePayload(invoice), ...context }, invoice.userId);
  }

  publishSubscription(
    type: SubscriptionWebhookEventType,
    subscription: SubscriptionEntity,
    plan?: SubscriptionPlanBillingFields,
    extras?: { addons?: Array<{ id: string; key: string; name: string; periodPrice?: number }> },
  ): void {
    this.publish(
      type,
      {
        ...this.toSubscriptionPayload(subscription, plan),
        // Add-on period prices are in the subscription currency (`addonsCurrency`, additive; EUR by default).
        ...(extras?.addons && extras.addons.length > 0
          ? { addons: extras.addons, addonsCurrency: subscription.currency || 'EUR' }
          : {}),
      },
      subscription.userId,
    );
  }

  /**
   * Metadata-only SSH access grant webhook. Never include private key material.
   */
  publishSshAccessGranted(params: {
    subscription: SubscriptionEntity;
    itemId: string;
    hostname?: string;
    grantedAt: Date;
  }): void {
    this.publish(
      'subscription.ssh_access_granted',
      {
        subscriptionId: params.subscription.id,
        subscriptionNumber: params.subscription.number ?? null,
        itemId: params.itemId,
        hostname: params.hostname ?? null,
        grantedAt: this.toIsoString(params.grantedAt),
      },
      params.subscription.userId,
    );
  }

  /**
   * Fired when a subscription item finishes cloud provisioning successfully.
   */
  publishSubscriptionProvisioned(params: {
    subscription: SubscriptionEntity;
    plan?: SubscriptionPlanBillingFields;
    itemId: string;
    hostname?: string | null;
    service?: string | null;
    providerReference?: string | null;
    /** Canonical OS image id the server was created from (null for providers without OS image support). */
    osImage?: string | null;
  }): void {
    this.publish(
      'subscription.provisioned',
      {
        ...this.toSubscriptionPayload(params.subscription, params.plan),
        itemId: params.itemId,
        hostname: params.hostname ?? null,
        service: params.service ?? null,
        providerReference: params.providerReference ?? null,
        osImage: params.osImage ?? null,
      },
      params.subscription.userId,
    );
  }

  /**
   * Fired when cloud provisioning fails for a subscription item.
   * Never include secrets from config snapshots. Error text is sanitized for webhooks.
   */
  publishSubscriptionProvisionFailed(params: {
    subscription: SubscriptionEntity;
    plan?: SubscriptionPlanBillingFields;
    itemId: string;
    errorMessage: string;
    providerReference?: string | null;
  }): void {
    this.publish(
      'subscription.provision_failed',
      {
        ...this.toSubscriptionPayload(params.subscription, params.plan),
        itemId: params.itemId,
        errorMessage: sanitizeProvisioningErrorMessage(params.errorMessage),
        providerReference: params.providerReference ?? null,
      },
      params.subscription.userId,
    );
  }

  publishAddon(
    type: 'addon.activated' | 'addon.deactivated' | 'addon.provision_failed' | 'addon.teardown_failed',
    params: {
      subscription: SubscriptionEntity;
      plan: Pick<ServicePlanEntity, 'id' | 'name' | 'billInAdvance' | 'billingIntervalType'>;
      addon: Pick<AddonEntity, 'id' | 'key' | 'name'>;
      subscriptionAddon: Pick<SubscriptionAddonEntity, 'id' | 'status' | 'activatedAt' | 'deactivatedAt'>;
      errorMessage?: string;
    },
  ): void {
    this.publish(
      type,
      {
        subscriptionId: params.subscription.id,
        subscriptionNumber: params.subscription.number ?? null,
        planId: params.plan.id,
        planName: params.plan.name,
        billInAdvance: params.plan.billInAdvance,
        billingIntervalType: params.plan.billingIntervalType,
        addonId: params.addon.id,
        addonKey: params.addon.key,
        addonName: params.addon.name,
        subscriptionAddonId: params.subscriptionAddon.id,
        status: params.subscriptionAddon.status,
        activatedAt: this.toIsoString(params.subscriptionAddon.activatedAt),
        deactivatedAt: this.toIsoString(params.subscriptionAddon.deactivatedAt),
        ...(params.errorMessage ? { errorMessage: params.errorMessage } : {}),
      },
      params.subscription.userId,
    );
  }

  publishConfigChangeRequested(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.publishConfigChange('subscription.config_change_requested', subscription, plan, context);
  }

  publishConfigChanged(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.publishConfigChange('subscription.config_changed', subscription, plan, context);
  }

  publishConfigChangeFailed(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.publishConfigChange('subscription.config_change_failed', subscription, plan, context);
  }

  private publishConfigChange(
    type: 'subscription.config_change_requested' | 'subscription.config_changed' | 'subscription.config_change_failed',
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: ConfigChangeNotificationContext,
  ): void {
    this.publish(
      type,
      {
        ...this.toSubscriptionPayload(subscription, plan),
        configChangeId: context.configChangeId,
        appliedSteps: context.appliedSteps ?? [],
        billingOutcome: context.billingOutcome ?? null,
        errorCode: context.errorCode ?? null,
      },
      subscription.userId,
    );
  }

  publishPeriodCharged(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    billUntil: Date,
    periodStart: Date,
    periodEnd: Date,
    meterCharges?: Array<Record<string, unknown>>,
  ): void {
    this.publish(
      'subscription.period_charged',
      {
        ...this.toSubscriptionPayload(subscription, plan),
        billUntil: billUntil.toISOString(),
        chargedPeriodStart: periodStart.toISOString(),
        chargedPeriodEnd: periodEnd.toISOString(),
        meterCharges: meterCharges ?? [],
        // Meter charge amounts are in the subscription currency (additive; EUR by default).
        currency: subscription.currency || 'EUR',
      },
      subscription.userId,
    );
  }

  publishProject(
    type: 'project.created' | 'project.updated' | 'project.deleted',
    project: ProjectEntity | ProjectResponseDto,
  ): void {
    this.publish(type, this.toProjectPayload(project), project.userId);
  }

  publishMilestone(
    type: 'milestone.created' | 'milestone.updated' | 'milestone.deleted',
    projectUserId: string,
    milestone: ProjectMilestoneEntity | ProjectMilestoneResponseDto | MilestoneNotificationPayload,
  ): void {
    this.publish(type, this.toMilestonePayload(milestone), projectUserId);
  }

  publishTimeEntry(
    type: 'time_entry.created' | 'time_entry.updated' | 'time_entry.deleted',
    projectUserId: string,
    entry: ProjectTimeEntryEntity | ProjectTimeEntryResponseDto | TimeEntryNotificationPayload,
  ): void {
    this.publish(type, this.toTimeEntryPayload(entry), projectUserId);
  }

  publishTicket(
    type: 'ticket.created' | 'ticket.updated' | 'ticket.deleted',
    projectUserId: string,
    ticket: ProjectTicketEntity | ProjectTicketResponseDto | TicketNotificationPayload,
  ): void {
    this.publish(type, this.toTicketPayload(ticket), projectUserId);
  }

  publishTicketComment(
    projectUserId: string,
    projectId: string,
    comment: ProjectTicketCommentResponseDto | TicketCommentNotificationPayload,
  ): void {
    this.publish('ticket.comment.created', this.toTicketCommentPayload(projectId, comment), projectUserId);
  }

  publishDatevExport(
    type: 'datev_export.started' | 'datev_export.completed' | 'datev_export.failed',
    exportRecord: DatevExportEntity,
  ): void {
    this.publish(type, this.toDatevExportPayload(exportRecord));
  }

  publishDebtorRangeExhausted(payload: {
    tenantId: string;
    nextCandidate: number;
    rangeStart: number;
    rangeEnd: number;
    allocationScope: string;
  }): void {
    this.publish('datev.debtor_range_exhausted', {
      tenantId: payload.tenantId,
      nextCandidate: payload.nextCandidate,
      rangeStart: payload.rangeStart,
      rangeEnd: payload.rangeEnd,
      allocationScope: payload.allocationScope,
    });
  }

  publishCreditorRangeExhausted(payload: {
    tenantId: string;
    nextCandidate: number;
    rangeStart: number;
    rangeEnd: number;
    allocationScope: string;
  }): void {
    this.publish('datev.creditor_range_exhausted', {
      tenantId: payload.tenantId,
      nextCandidate: payload.nextCandidate,
      rangeStart: payload.rangeStart,
      rangeEnd: payload.rangeEnd,
      allocationScope: payload.allocationScope,
    });
  }

  /**
   * Customer profile lifecycle. Identifiers only (same as `customer_profile.custom_data_*`): address, contact and tax
   * fields are PII and never part of the payload; consumers fetch the profile via the API (`customer_profile:*`).
   */
  /** `changed` names the updated aspect when it is not a profile form save (e.g. `currency`, `vat_id_validated`). */
  publishCustomerProfile(
    type: 'customer_profile.created' | 'customer_profile.updated' | 'customer_profile.deleted',
    profile: Pick<CustomerProfileEntity, 'id' | 'userId'> & {
      customerNumber?: string | null;
      language?: string | null;
    },
    changed?: string[],
  ): void {
    this.publish(
      type,
      {
        profileId: profile.id,
        userId: profile.userId,
        customerNumber: profile.customerNumber ?? null,
        language: profile.language ?? null,
        ...(changed?.length ? { changed: [...changed] } : {}),
      },
      profile.userId,
    );
  }

  /**
   * Employee profile events: thin payload (ids and the employee number). No client id: employee data is
   * administrative and never routed to the account's own client-scoped deliveries.
   */
  publishEmployeeProfile(
    type: 'employee_profile.created' | 'employee_profile.updated' | 'employee_profile.deleted',
    profile: { id: string; userId: string; employeeNumber: string; language?: string | null },
    changed?: string[],
  ): void {
    this.publish(type, {
      profileId: profile.id,
      userId: profile.userId,
      employeeNumber: profile.employeeNumber,
      language: profile.language ?? null,
      ...(changed?.length ? { changed: [...changed] } : {}),
    });
  }

  publishSupplierProfileCreated(payload: { profileId: string; supplierNumber: string }): void {
    this.publish('supplier_profile.created', payload);
  }

  publishSupplierProfileUpdated(payload: { profileId: string; supplierNumber: string }): void {
    this.publish('supplier_profile.updated', payload);
  }

  publishSupplierProfileDeleted(payload: { profileId: string; supplierNumber: string }): void {
    this.publish('supplier_profile.deleted', payload);
  }

  publishSupplierProfileCustomDataAdded(payload: { profileId: string; key: string }): void {
    this.publish('supplier_profile.custom_data_added', payload);
  }

  publishSupplierProfileCustomDataUpdated(payload: { profileId: string; key: string }): void {
    this.publish('supplier_profile.custom_data_updated', payload);
  }

  publishSupplierProfileCustomDataDeleted(payload: { profileId: string; key: string }): void {
    this.publish('supplier_profile.custom_data_deleted', payload);
  }

  publishSupplierInvoiceCreated(
    payload: { invoiceId: string; supplierId: string } & SupplierInvoiceReferencePayload,
  ): void {
    this.publish('supplier_invoice.created', { ...payload, ...supplierInvoiceReferencePayload(payload) });
  }

  publishSupplierInvoiceIssued(
    payload: { invoiceId: string; supplierId: string; invoiceNumber?: string } & SupplierInvoiceReferencePayload,
  ): void {
    this.publish('supplier_invoice.issued', { ...payload, ...supplierInvoiceReferencePayload(payload) });
  }

  publishSupplierInvoiceVoided(payload: { invoiceId: string; supplierId: string; invoiceNumber?: string }): void {
    this.publish('supplier_invoice.voided', payload);
  }

  publishSupplierInvoicePaid(
    payload: { invoiceId: string; supplierId: string },
    context?: SettlementNotificationContext,
  ): void {
    this.publish('supplier_invoice.marked_paid', {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId,
      ...(context ? this.toSettlementContextPayload(context) : {}),
    });
  }

  publishSupplierInvoiceUnpaid(
    payload: { invoiceId: string; supplierId: string },
    context?: SettlementNotificationContext,
  ): void {
    this.publish('supplier_invoice.marked_unpaid', {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId,
      ...(context ? this.toSettlementContextPayload(context) : {}),
    });
  }

  publishSupplierInvoiceDocumentUploaded(payload: { invoiceId: string; supplierId?: string }): void {
    this.publish('supplier_invoice.document_uploaded', {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId ?? null,
    });
  }

  publishSupplierCreditorAllocated(payload: { tenantId: string; supplierId: string; creditorNumber: number }): void {
    this.publish('supplier_creditor.allocated', payload);
  }

  // ---- Catalog, promotions, drafts and master data (allowlist payloads: ids and metadata only) ----

  /** Catalog service type CRUD; never the provider config, schema or defaults. */
  publishServiceType(
    type: 'service_type.created' | 'service_type.updated' | 'service_type.deleted',
    serviceType: { id: string; key?: string | null; name?: string | null; isActive?: boolean | null },
  ): void {
    this.publish(type, {
      id: serviceType.id,
      key: serviceType.key ?? null,
      name: serviceType.name ?? null,
      isActive: serviceType.isActive ?? null,
    });
  }

  /** Catalog service plan CRUD; never provider config defaults, prices or descriptions. */
  publishServicePlan(
    type: 'service_plan.created' | 'service_plan.updated' | 'service_plan.deleted',
    plan: Pick<ServicePlanEntity, 'id'> &
      Partial<Pick<ServicePlanEntity, 'name' | 'serviceTypeId' | 'isActive' | 'billingIntervalType' | 'billInAdvance'>>,
  ): void {
    this.publish(type, {
      id: plan.id,
      name: plan.name ?? null,
      serviceTypeId: plan.serviceTypeId ?? null,
      isActive: plan.isActive ?? null,
      billingIntervalType: plan.billingIntervalType ?? null,
      billInAdvance: plan.billInAdvance ?? null,
    });
  }

  /** Catalog addon CRUD; never scripts, config schema or default values. */
  publishCatalogAddon(
    type: 'addon.created' | 'addon.updated' | 'addon.deleted',
    addon: Pick<AddonEntity, 'id'> &
      Partial<Pick<AddonEntity, 'key' | 'name' | 'implementationType' | 'isActive' | 'priceIntervalType'>>,
  ): void {
    this.publish(type, {
      id: addon.id,
      key: addon.key ?? null,
      name: addon.name ?? null,
      implementationType: addon.implementationType ?? null,
      isActive: addon.isActive ?? null,
      billingIntervalType: addon.priceIntervalType ?? null,
    });
  }

  /**
   * Catalog script CRUD (admin scripts and integrated scripts of the integrated stacks); never templates, environment
   * variables, default values or images.
   */
  publishScript(
    type: 'script.created' | 'script.updated' | 'script.deleted',
    script: Pick<ScriptEntity, 'id'> &
      Partial<Pick<ScriptEntity, 'key' | 'name' | 'provisioningMode' | 'isActive' | 'isIntegrated' | 'moduleKey'>>,
  ): void {
    this.publish(type, {
      id: script.id,
      key: script.key ?? null,
      name: script.name ?? null,
      provisioningMode: script.provisioningMode ?? null,
      isActive: script.isActive ?? null,
      integrated: script.isIntegrated === true,
      moduleKey: script.moduleKey ?? null,
    });
  }

  /** DNS zone administration; never provider credentials. */
  publishDnsZone(
    type:
      | 'dns_zone.created'
      | 'dns_zone.updated'
      | 'dns_zone.deleted'
      | 'dns_zone.verified'
      | 'dns_zone.activated'
      | 'dns_zone.expiring'
      | 'dns_zone.expired'
      | 'dns_zone.records_left',
    zone: Pick<DnsZoneEntity, 'id' | 'name' | 'kind' | 'providerType' | 'status' | 'isServiceHostnameZone'> &
      Partial<Pick<DnsZoneEntity, 'ownerUserId' | 'customerDnsAccountId'>>,
    extra: { removalAt?: string; records?: string } = {},
  ): void {
    this.publish(
      type,
      {
        id: zone.id,
        name: zone.name,
        kind: zone.kind,
        providerType: zone.providerType,
        status: zone.status,
        isServiceHostnameZone: zone.isServiceHostnameZone,
        ownerUserId: zone.ownerUserId ?? null,
        customerDnsAccountId: zone.customerDnsAccountId ?? null,
        ...extra,
      },
      zone.ownerUserId ?? undefined,
    );
  }

  /** Zone grant of a service (DNS Manager add-on). */
  publishDnsZoneGrant(
    type: 'dns_zone.grant.created' | 'dns_zone.grant.updated' | 'dns_zone.grant.deleted',
    grant: Pick<DnsZoneGrantEntity, 'id' | 'subscriptionId' | 'zoneId' | 'scope' | 'label' | 'access' | 'origin'>,
  ): void {
    this.publish(type, {
      id: grant.id,
      subscriptionId: grant.subscriptionId,
      zoneId: grant.zoneId,
      scope: grant.scope,
      label: grant.scope === 'subdomain' ? grant.label : null,
      access: grant.access,
      origin: grant.origin,
    });
  }

  /** Record change through the DNS Manager; never the record content (may hold verification tokens). */
  publishDnsRecord(
    type: 'dns_zone.record.created' | 'dns_zone.record.updated' | 'dns_zone.record.deleted',
    payload: {
      /** Null: changed on the Domains page, not through a service. */
      subscriptionId: string | null;
      grantId: string | null;
      zoneId: string;
      recordId: string;
      recordType: string;
      name: string;
      actor: 'admin' | 'customer';
    },
  ): void {
    this.publish(type, payload);
  }

  /** Promotion master data; never the description or the advantage configuration. */
  publishPromotion(
    type: 'promotion.created' | 'promotion.updated' | 'promotion.deactivated',
    promotion: {
      id: string;
      code: string;
      isActive: boolean;
      advantageType: string;
      redeemableFrom: Date | string;
      redeemableTo: Date | string;
      maxTotalRedemptions?: number | null;
      maxPerUserRedemptions?: number | null;
      planScope?: string | null;
      applicablePlanIds?: string[] | null;
      articleScope?: string | null;
      applicableArticleIds?: string[] | null;
      subscriptionEligibility?: string | null;
    },
  ): void {
    this.publish(type, {
      id: promotion.id,
      code: promotion.code,
      isActive: promotion.isActive,
      advantageType: promotion.advantageType,
      redeemableFrom: this.toIsoString(promotion.redeemableFrom),
      redeemableTo: this.toIsoString(promotion.redeemableTo),
      maxTotalRedemptions: promotion.maxTotalRedemptions ?? null,
      maxPerUserRedemptions: promotion.maxPerUserRedemptions ?? null,
      planScope: promotion.planScope ?? null,
      applicablePlanIds: promotion.applicablePlanIds ? [...promotion.applicablePlanIds] : null,
      articleScope: promotion.articleScope ?? null,
      applicableArticleIds: promotion.applicableArticleIds ? [...promotion.applicableArticleIds] : null,
      subscriptionEligibility: promotion.subscriptionEligibility ?? null,
    });
  }

  publishPromotionRedemptionCreated(redemption: {
    promotionId: string;
    redemptionId: string;
    /** Subscription redemptions (`null` for article orders). */
    subscriptionId: string | null;
    /** Article order redemptions (`null` for subscriptions). */
    articleOrderId?: string | null;
    code: string;
    userId: string;
    currency?: string | null;
  }): void {
    this.publish(
      'promotion.redemption.created',
      {
        promotionId: redemption.promotionId,
        redemptionId: redemption.redemptionId,
        subscriptionId: redemption.subscriptionId,
        articleOrderId: redemption.articleOrderId ?? null,
        code: redemption.code,
        userId: redemption.userId,
        currency: redemption.currency ?? null,
      },
      redemption.userId,
    );
  }

  /** Manual invoice drafts: `invoice.updated` carries the invoice payload, `invoice.deleted` the identifiers. */
  publishInvoiceDraft(type: 'invoice.updated' | 'invoice.deleted', invoice: InvoiceEntity): void {
    const payload =
      type === 'invoice.updated'
        ? this.toInvoicePayload(invoice)
        : {
            id: invoice.id,
            subscriptionId: invoice.subscriptionId ?? null,
            projectId: invoice.projectId ?? null,
            offerId: invoice.offerId ?? null,
            userId: invoice.userId,
            status: invoice.status,
          };

    this.publish(type, payload, invoice.userId);
  }

  publishSupplierInvoiceDraft(
    type: 'supplier_invoice.updated' | 'supplier_invoice.deleted',
    payload: { invoiceId: string; supplierId: string } & SupplierInvoiceReferencePayload,
  ): void {
    this.publish(type, {
      invoiceId: payload.invoiceId,
      supplierId: payload.supplierId,
      ...(type === 'supplier_invoice.updated' ? supplierInvoiceReferencePayload(payload) : {}),
    });
  }

  publishWarehouse(
    type: 'warehouse.created' | 'warehouse.updated' | 'warehouse.deleted',
    warehouse: { id: string; code: string; isActive?: boolean | null },
  ): void {
    this.publish(type, { id: warehouse.id, code: warehouse.code, isActive: warehouse.isActive ?? null });
  }

  publishWarehouseCompartment(
    type: 'warehouse.compartment.created' | 'warehouse.compartment.updated' | 'warehouse.compartment.deleted',
    compartment: { id: string; code: string; warehouseId: string; isActive?: boolean | null },
  ): void {
    this.publish(type, {
      id: compartment.id,
      code: compartment.code,
      warehouseId: compartment.warehouseId,
      isActive: compartment.isActive ?? null,
    });
  }

  /** Backorders; never the requested config snapshot, provider errors or failure reasons. */
  publishBackorder(
    type: 'backorder.created' | 'backorder.fulfilled' | 'backorder.canceled',
    backorder: { id: string; userId: string; serviceTypeId: string; planId: string; status: string },
    context: { subscriptionId?: string | null } = {},
  ): void {
    this.publish(
      type,
      {
        backorderId: backorder.id,
        userId: backorder.userId,
        serviceTypeId: backorder.serviceTypeId,
        planId: backorder.planId,
        status: backorder.status,
        subscriptionId: context.subscriptionId ?? null,
      },
      backorder.userId,
    );
  }

  /** Tenant dunning levels replaced or reset; level names and notice texts stay out. */
  publishDunningLevelsUpdated(view: {
    reset: boolean;
    defaults: boolean;
    levels: Array<{
      level: number;
      daysAfterPrevious: number;
      paymentDeadlineDays: number;
      costReimbursement: number;
    }>;
  }): void {
    this.publish('dunning_level.updated', {
      reset: view.reset,
      defaults: view.defaults,
      levels: view.levels.map((level) => ({
        level: level.level,
        daysAfterPrevious: level.daysAfterPrevious,
        paymentDeadlineDays: level.paymentDeadlineDays,
        costReimbursement: Number(level.costReimbursement),
      })),
    });
  }

  /** Settings override written or reset; never the value. `tenantId` is null for the override of all tenants. */
  publishSetting(
    type: 'setting.updated' | 'setting.deleted',
    setting: { key: string; level: string; tenantId?: string | null; isSecret: boolean },
  ): void {
    this.publishInTenant(setting.tenantId ?? null, type, {
      key: setting.key,
      level: setting.level,
      isSecret: setting.isSecret,
    });
  }

  /** Stored file registered (generated or uploaded document); never the storage key or file name. */
  publishFileCreated(file: {
    id: string;
    tenantId: string;
    scope: string;
    contentSha256?: string | null;
    byteSize?: string | number | null;
  }): void {
    this.publishInTenant(file.tenantId, 'file.created', {
      fileId: file.id,
      scope: file.scope,
      sha256: file.contentSha256 ?? null,
      byteSize: file.byteSize == null ? null : Number(file.byteSize),
    });
  }

  publishServicePlanPriceRecalculated(
    servicePlan: Pick<ServicePlanEntity, 'id' | 'name'>,
    context: {
      runDate: string;
      oldPeriodPriceNet?: number | null;
      newPeriodPriceNet?: number | null;
      subscriptionsAffected?: number;
    },
  ): void {
    this.publish('service_plan.price_recalculated', {
      servicePlanId: servicePlan.id,
      servicePlanName: servicePlan.name,
      runDate: context.runDate,
      oldPeriodPriceNet: context.oldPeriodPriceNet ?? null,
      newPeriodPriceNet: context.newPeriodPriceNet ?? null,
      subscriptionsAffected: context.subscriptionsAffected ?? null,
    });
  }

  publishServiceTypeAllowedProvidersChanged(payload: {
    serviceTypeId: string;
    serviceTypeKey: string;
    tenantId: string;
    previousPrimary: string | null;
    previousAllowedProviders: string[];
    nextPrimary: string | null;
    nextAllowedProviders: string[];
  }): void {
    this.publish('service_type.allowed_providers_changed', {
      serviceTypeId: payload.serviceTypeId,
      serviceTypeKey: payload.serviceTypeKey,
      tenantId: payload.tenantId,
      previousPrimary: payload.previousPrimary,
      previousAllowedProviders: payload.previousAllowedProviders,
      nextPrimary: payload.nextPrimary,
      nextAllowedProviders: payload.nextAllowedProviders,
    });
  }

  publishServicePlanAllowedProvidersChanged(payload: {
    servicePlanId: string;
    servicePlanName: string;
    tenantId: string;
    serviceTypeId: string | null;
    previousAllowCustomerProviderSelection: boolean;
    previousAllowedProviders: string[];
    nextAllowCustomerProviderSelection: boolean;
    nextAllowedProviders: string[];
  }): void {
    this.publish('service_plan.allowed_providers_changed', {
      servicePlanId: payload.servicePlanId,
      servicePlanName: payload.servicePlanName,
      tenantId: payload.tenantId,
      serviceTypeId: payload.serviceTypeId,
      previousAllowCustomerProviderSelection: payload.previousAllowCustomerProviderSelection,
      previousAllowedProviders: payload.previousAllowedProviders,
      nextAllowCustomerProviderSelection: payload.nextAllowCustomerProviderSelection,
      nextAllowedProviders: payload.nextAllowedProviders,
    });
  }

  /** Customer OS image selection or the allowed OS images of a plan changed (catalog ids only). */
  publishServicePlanAllowedOsImagesChanged(payload: {
    servicePlanId: string;
    servicePlanName: string;
    tenantId: string;
    serviceTypeId: string | null;
    previousAllowCustomerOsImageSelection: boolean;
    previousAllowedOsImages: string[];
    nextAllowCustomerOsImageSelection: boolean;
    nextAllowedOsImages: string[];
  }): void {
    this.publish('service_plan.allowed_os_images_changed', {
      servicePlanId: payload.servicePlanId,
      servicePlanName: payload.servicePlanName,
      tenantId: payload.tenantId,
      serviceTypeId: payload.serviceTypeId,
      previousAllowCustomerOsImageSelection: payload.previousAllowCustomerOsImageSelection,
      previousAllowedOsImages: payload.previousAllowedOsImages,
      nextAllowCustomerOsImageSelection: payload.nextAllowCustomerOsImageSelection,
      nextAllowedOsImages: payload.nextAllowedOsImages,
    });
  }

  publishSubscriptionPriceChanged(
    subscription: SubscriptionEntity,
    plan: SubscriptionPlanBillingFields,
    context: {
      runDate: string;
      productName: string;
      oldNet: number;
      oldTax: number;
      oldTotal: number;
      newNet: number;
      newTax: number;
      newTotal: number;
      /** Currency of the amounts (default: the subscription currency). */
      currency?: string;
    },
  ): void {
    this.publish(
      'subscription.price_changed',
      {
        ...this.toSubscriptionPayload(subscription, plan),
        runDate: context.runDate,
        productName: context.productName,
        oldNet: context.oldNet,
        oldTax: context.oldTax,
        oldTotal: context.oldTotal,
        newNet: context.newNet,
        newTax: context.newTax,
        newTotal: context.newTotal,
        // Amounts are in the subscription currency (EUR unless the subscription was ordered in another currency).
        currency: context.currency || subscription.currency || 'EUR',
      },
      subscription.userId,
    );
  }

  /** Draft offer deleted: identifiers only. */
  publishOfferDeleted(offer: Pick<OfferEntity, 'id' | 'offerNumber' | 'userId'>): void {
    this.publish('offer.deleted', { offerId: offer.id, offerNumber: offer.offerNumber ?? null }, offer.userId);
  }

  /** Invoice or credit note (of a voided invoice) sent to the customer, by the spooler or marked as sent. */
  publishInvoiceSent(
    invoice: Pick<InvoiceEntity, 'id' | 'userId' | 'invoiceNumber'>,
    documentKind: 'invoice' | 'credit_note',
    context: DocumentSentContext,
  ): void {
    this.publish(
      'invoice.sent',
      {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber ?? null,
        userId: invoice.userId,
        documentKind,
        ...this.toDocumentSentPayload(context),
      },
      invoice.userId,
    );
  }

  publishOfferSent(offer: Pick<OfferEntity, 'id' | 'userId' | 'offerNumber'>, context: DocumentSentContext): void {
    this.publish(
      'offer.sent',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        userId: offer.userId,
        ...this.toDocumentSentPayload(context),
      },
      offer.userId,
    );
  }

  /** Order confirmation of an accepted offer sent to the customer (on acceptance or by the spooler). */
  publishOfferConfirmationSent(
    offer: Pick<OfferEntity, 'id' | 'userId' | 'offerNumber' | 'confirmationNumber'>,
    context: DocumentSentContext,
  ): void {
    this.publish(
      'offer.confirmation.sent',
      {
        offerId: offer.id,
        offerNumber: offer.offerNumber ?? null,
        confirmationNumber: offer.confirmationNumber ?? null,
        userId: offer.userId,
        ...this.toDocumentSentPayload(context),
      },
      offer.userId,
    );
  }

  publishDunningNoticeSent(
    notice: Pick<DunningNoticeEntity, 'id' | 'number' | 'invoiceId' | 'level' | 'userId'>,
    context: DocumentSentContext,
  ): void {
    this.publish(
      'dunning_notice.sent',
      {
        noticeId: notice.id,
        noticeNumber: notice.number,
        invoiceId: notice.invoiceId,
        level: notice.level,
        ...this.toDocumentSentPayload(context),
      },
      notice.userId,
    );
  }

  /**
   * Postal letter lifecycle (one event per status), in the letter's tenant. Never the recipient address, country or
   * the provider's status reason.
   */
  publishLetter(
    type: LetterWebhookEventType,
    letter: Pick<
      PostalLetterEntity,
      | 'id'
      | 'tenantId'
      | 'userId'
      | 'provider'
      | 'externalId'
      | 'status'
      | 'documentType'
      | 'documentId'
      | 'documentNumber'
      | 'supplementary'
      | 'pageCount'
    >,
    context: { previousStatus?: string | null; documentEffect?: string | null } = {},
  ): void {
    this.publishInTenant(
      letter.tenantId,
      type,
      {
        letterId: letter.id,
        provider: letter.provider,
        externalId: letter.externalId,
        status: letter.status,
        previousStatus: context.previousStatus ?? null,
        documentType: letter.documentType,
        documentId: letter.documentId,
        documentNumber: letter.documentNumber ?? null,
        supplementary: letter.supplementary === true,
        pageCount: letter.pageCount ?? null,
        documentEffect: context.documentEffect ?? null,
      },
      letter.userId,
    );
  }

  /** Spool job reached a final state. No title, payload or file name; failures carry a generic code only. */
  publishSpoolJob(
    type: 'spool_job.completed' | 'spool_job.failed' | 'spool_job.canceled',
    job: Pick<
      SpoolJobEntity,
      'id' | 'tenantId' | 'kind' | 'outputTarget' | 'documentType' | 'documentId' | 'attempts' | 'createdByUserId'
    >,
    context: { status: string; finishedAt?: Date | string | null; errorCode?: SpoolJobFailureCode | null },
  ): void {
    this.publishInTenant(job.tenantId, type, {
      spoolJobId: job.id,
      kind: job.kind,
      outputTarget: job.outputTarget,
      status: context.status,
      documentType: job.documentType ?? null,
      documentId: job.documentId ?? null,
      attempts: job.attempts,
      createdByUserId: job.createdByUserId ?? null,
      finishedAt: this.toIsoString(context.finishedAt ?? null),
      ...(type === 'spool_job.failed' ? { errorCode: context.errorCode ?? null } : {}),
    });
  }

  /** Manual journal entry posted or reversed. Description and line texts are never included. */
  publishAccountingJournalEntry(
    type: 'accounting.journal_entry.posted' | 'accounting.journal_entry.reversed',
    entry: Pick<
      AccountingJournalEntryEntity,
      | 'id'
      | 'entryNumber'
      | 'fiscalYearId'
      | 'periodId'
      | 'postingDate'
      | 'documentDate'
      | 'documentNumber'
      | 'kind'
      | 'sourceType'
      | 'currency'
      | 'total'
      | 'tenantId'
      | 'reversalOfEntryId'
      | 'createdByUserId'
    >,
  ): void {
    this.publishInTenant(entry.tenantId ?? null, type, {
      entryId: entry.id,
      entryNumber: entry.entryNumber,
      fiscalYearId: entry.fiscalYearId,
      periodId: entry.periodId,
      postingDate: entry.postingDate,
      documentDate: entry.documentDate,
      documentNumber: entry.documentNumber ?? null,
      kind: entry.kind,
      sourceType: entry.sourceType,
      currency: entry.currency,
      total: Number(entry.total),
      reversalOfEntryId: entry.reversalOfEntryId ?? null,
      createdByUserId: entry.createdByUserId ?? null,
    });
  }

  /** Posting issue recorded (first failed attempt) or resolved. The error text is never included. */
  publishAccountingPostingIssue(
    type: 'accounting.posting_issue.created' | 'accounting.posting_issue.resolved',
    issue: Pick<
      AccountingPostingIssueEntity,
      'id' | 'sourceType' | 'sourceId' | 'sourceEvent' | 'tenantId' | 'attempts' | 'resolvedAt'
    >,
  ): void {
    this.publishInTenant(issue.tenantId ?? null, type, {
      issueId: issue.id,
      sourceType: issue.sourceType,
      sourceId: issue.sourceId,
      sourceEvent: issue.sourceEvent,
      attempts: issue.attempts,
      resolvedAt: this.toIsoString(issue.resolvedAt ?? null),
    });
  }

  /** Bank statement import finished, failed or was rolled back. No file name, contents or parser messages. */
  publishAccountingBankImport(
    type: 'accounting.bank_import.completed' | 'accounting.bank_import.failed' | 'accounting.bank_import.rolled_back',
    record: Pick<
      AccountingBankImportEntity,
      | 'id'
      | 'tenantId'
      | 'financialAccountId'
      | 'format'
      | 'status'
      | 'statementCount'
      | 'transactionCount'
      | 'duplicateCount'
      | 'matchedCount'
      | 'uploadedByUserId'
      | 'completedAt'
    >,
  ): void {
    this.publishInTenant(record.tenantId ?? null, type, {
      importId: record.id,
      financialAccountId: record.financialAccountId ?? null,
      format: record.format ?? null,
      status: record.status,
      statementCount: record.statementCount,
      transactionCount: record.transactionCount,
      duplicateCount: record.duplicateCount,
      matchedCount: record.matchedCount,
      uploadedByUserId: record.uploadedByUserId ?? null,
      completedAt: this.toIsoString(record.completedAt ?? null),
    });
  }

  /**
   * Bank line matched, unmatched or ignored. Counterparty name, IBAN and purpose texts are never included; `targets`
   * list the matched documents / ledger accounts (`{ type, id }`).
   */
  publishAccountingBankTransaction(
    type:
      | 'accounting.bank_transaction.matched'
      | 'accounting.bank_transaction.unmatched'
      | 'accounting.bank_transaction.ignored',
    tx: Pick<
      AccountingBankTransactionEntity,
      | 'id'
      | 'tenantId'
      | 'financialAccountId'
      | 'importId'
      | 'bookingDate'
      | 'valueDate'
      | 'amount'
      | 'currency'
      | 'matchStatus'
      | 'journalEntryId'
    >,
    context: {
      matchMode?: BankMatchMode | null;
      targets?: Array<{ type: string; id: string }>;
      userId?: string | null;
    } = {},
  ): void {
    this.publishInTenant(tx.tenantId ?? null, type, {
      transactionId: tx.id,
      financialAccountId: tx.financialAccountId,
      importId: tx.importId,
      bookingDate: tx.bookingDate,
      valueDate: tx.valueDate ?? null,
      amount: Number(tx.amount),
      currency: tx.currency,
      matchStatus: tx.matchStatus,
      matchMode: context.matchMode ?? null,
      targets: (context.targets ?? []).map((target) => ({ type: target.type, id: target.id })),
      journalEntryId: tx.journalEntryId ?? null,
      userId: context.userId ?? null,
    });
  }

  /** Processor balance sync failed for a financial account (generic code only, no provider message). */
  publishAccountingFinancialAccountSyncFailed(
    account: Pick<
      AccountingFinancialAccountEntity,
      'id' | 'tenantId' | 'kind' | 'processor' | 'currency' | 'lastSyncedAt'
    >,
    errorCode: string,
  ): void {
    this.publishInTenant(account.tenantId ?? null, 'accounting.financial_account.sync_failed', {
      financialAccountId: account.id,
      kind: account.kind,
      processor: account.processor ?? null,
      currency: account.currency,
      lastSyncedAt: this.toIsoString(account.lastSyncedAt ?? null),
      errorCode,
    });
  }

  publishAccountingPeriodLocked(
    period: Pick<
      AccountingPeriodEntity,
      'id' | 'fiscalYearId' | 'periodIndex' | 'startDate' | 'endDate' | 'status' | 'lockedAt' | 'lockedByUserId'
    >,
  ): void {
    this.publish('accounting.period.locked', {
      periodId: period.id,
      fiscalYearId: period.fiscalYearId,
      periodIndex: period.periodIndex,
      startDate: period.startDate,
      endDate: period.endDate,
      status: period.status,
      lockedAt: this.toIsoString(period.lockedAt ?? null),
      lockedByUserId: period.lockedByUserId ?? null,
    });
  }

  publishAccountingFiscalYear(
    type: 'accounting.fiscal_year.opened' | 'accounting.fiscal_year.closed',
    year: Pick<
      AccountingFiscalYearEntity,
      'id' | 'name' | 'startDate' | 'endDate' | 'chartId' | 'status' | 'closedAt' | 'closedByUserId'
    >,
  ): void {
    this.publish(type, {
      fiscalYearId: year.id,
      name: year.name,
      startDate: year.startDate,
      endDate: year.endDate,
      chartId: year.chartId,
      status: year.status,
      closedAt: this.toIsoString(year.closedAt ?? null),
      closedByUserId: year.closedByUserId ?? null,
    });
  }

  /** VAT return computed, submitted or paid. Figures, filing reference and notes are never included. */
  publishAccountingVatReturn(
    type: 'accounting.vat_return.computed' | 'accounting.vat_return.submitted' | 'accounting.vat_return.paid',
    vatReturn: Pick<
      AccountingVatReturnEntity,
      | 'id'
      | 'definitionKey'
      | 'periodStart'
      | 'periodEnd'
      | 'status'
      | 'vatBasis'
      | 'currency'
      | 'resultAmount'
      | 'functionalResultAmount'
      | 'computedAt'
      | 'submittedAt'
      | 'paymentEntryId'
    >,
  ): void {
    this.publish(type, {
      vatReturnId: vatReturn.id,
      definitionKey: vatReturn.definitionKey,
      periodStart: vatReturn.periodStart,
      periodEnd: vatReturn.periodEnd,
      status: vatReturn.status,
      vatBasis: vatReturn.vatBasis,
      currency: vatReturn.currency ?? null,
      resultAmount: vatReturn.resultAmount != null ? Number(vatReturn.resultAmount) : null,
      functionalResultAmount:
        vatReturn.functionalResultAmount != null ? Number(vatReturn.functionalResultAmount) : null,
      computedAt: this.toIsoString(vatReturn.computedAt ?? null),
      submittedAt: this.toIsoString(vatReturn.submittedAt ?? null),
      paymentEntryId: vatReturn.paymentEntryId ?? null,
    });
  }

  /** Ledger account lifecycle. Names and descriptions (admin-entered text) are never included. */
  publishAccountingAccount(
    type: 'accounting.account.created' | 'accounting.account.updated' | 'accounting.account.deleted',
    account: Pick<AccountingAccountEntity, 'id' | 'chartId' | 'number' | 'type' | 'role' | 'isActive' | 'isAutomatic'>,
  ): void {
    this.publish(type, {
      accountId: account.id,
      chartId: account.chartId,
      number: account.number,
      type: account.type,
      role: account.role ?? null,
      isActive: account.isActive,
      isAutomatic: account.isAutomatic,
    });
  }

  publishAccountingChart(
    type: 'accounting.chart.created' | 'accounting.chart.accounts_imported',
    chart: Pick<AccountingChartEntity, 'id' | 'code' | 'country' | 'templateKey' | 'accountLength'>,
    context: { count?: number } = {},
  ): void {
    this.publish(type, {
      chartId: chart.id,
      code: chart.code,
      country: chart.country ?? null,
      templateKey: chart.templateKey ?? null,
      accountLength: chart.accountLength,
      ...(type === 'accounting.chart.accounts_imported' ? { count: context.count ?? 0 } : {}),
    });
  }

  /** Fixed asset created or disposed. Name and note are never included. */
  publishAccountingFixedAsset(
    type: 'accounting.fixed_asset.created' | 'accounting.fixed_asset.disposed',
    asset: Pick<
      AccountingFixedAssetEntity,
      | 'id'
      | 'tenantId'
      | 'assetNumber'
      | 'acquisitionDate'
      | 'acquisitionCost'
      | 'method'
      | 'usefulLifeMonths'
      | 'assetAccountNumber'
      | 'residualValue'
      | 'accumulatedDepreciation'
      | 'depreciatedThrough'
      | 'status'
      | 'supplierInvoiceId'
      | 'disposalDate'
      | 'disposalProceeds'
    >,
  ): void {
    this.publishInTenant(asset.tenantId ?? null, type, {
      assetId: asset.id,
      assetNumber: asset.assetNumber,
      acquisitionDate: asset.acquisitionDate,
      acquisitionCost: Number(asset.acquisitionCost),
      method: asset.method,
      usefulLifeMonths: asset.usefulLifeMonths,
      assetAccountNumber: asset.assetAccountNumber,
      residualValue: Number(asset.residualValue),
      accumulatedDepreciation: Number(asset.accumulatedDepreciation),
      depreciatedThrough: asset.depreciatedThrough ?? null,
      status: asset.status,
      supplierInvoiceId: asset.supplierInvoiceId ?? null,
      disposalDate: asset.disposalDate ?? null,
      disposalProceeds: asset.disposalProceeds != null ? Number(asset.disposalProceeds) : null,
    });
  }

  /** Depreciation run booked (only when it booked anything). Amount in the functional currency. */
  publishAccountingDepreciationBooked(run: {
    through: string;
    assetCount: number;
    amount: number;
    currency: string;
    userId?: string | null;
  }): void {
    this.publish('accounting.depreciation.booked', {
      through: run.through,
      assetCount: run.assetCount,
      amount: run.amount,
      currency: run.currency,
      userId: run.userId ?? null,
    });
  }

  /**
   * Publishes in the scope of the tenant that owns the record (global views may write another tenant's data);
   * records without a tenant (entity-wide) go to the current scope. The payload carries `tenantId`.
   */
  private publishInTenant(
    tenantId: string | null,
    type: BillingNotificationEventType,
    data: Record<string, unknown>,
    clientId?: string,
  ): void {
    const payload = { tenantId, ...data };

    if (tenantId) {
      runWithTenantId(tenantId, () => this.publish(type, payload, clientId));
    } else {
      this.publish(type, payload, clientId);
    }
  }

  private toSettlementContextPayload(context: SettlementNotificationContext): Record<string, unknown> {
    return {
      source: context.source,
      bankTransactionId: context.bankTransactionId ?? null,
      matchMode: context.matchMode ?? null,
    };
  }

  private toDocumentSentPayload(context: DocumentSentContext): Record<string, unknown> {
    return {
      channel: context.channel,
      sentAt: this.toIsoString(context.sentAt),
      spoolJobId: context.spoolJobId ?? null,
      supplementary: context.supplementary === true,
    };
  }

  private toInvoicePayload(invoice: InvoiceEntity): Record<string, unknown> {
    return {
      id: invoice.id,
      subscriptionId: invoice.subscriptionId ?? null,
      projectId: invoice.projectId ?? null,
      offerId: invoice.offerId ?? null,
      userId: invoice.userId,
      invoiceNumber: invoice.invoiceNumber ?? null,
      status: invoice.status,
      currency: invoice.currency,
      totalGross: Number(invoice.totalGross),
      balanceDue: Number(invoice.balanceDue),
      issuedAt: invoice.issuedAt?.toISOString() ?? null,
      voidedAt: invoice.voidedAt?.toISOString() ?? null,
      paidAt: invoice.paidAt?.toISOString() ?? null,
      // The customer's references (purchase order number, ...): business identifiers integrations match invoices on.
      customerReferences: toCustomerReferencesPayload(invoice),
      createdAt: invoice.createdAt.toISOString(),
    };
  }

  private toOfferPayload(offer: OfferEntity): Record<string, unknown> {
    return {
      id: offer.id,
      userId: offer.userId,
      offerNumber: offer.offerNumber ?? null,
      status: offer.status,
      currency: offer.currency,
      totalGross: Number(offer.totalGross),
      expiresAt: offer.expiresAt?.toISOString() ?? null,
      archivedAt: offer.archivedAt?.toISOString() ?? null,
      acceptedAt: offer.acceptedAt?.toISOString() ?? null,
      declinedAt: offer.declinedAt?.toISOString() ?? null,
      expiredAt: offer.expiredAt?.toISOString() ?? null,
      revokedAt: offer.revokedAt?.toISOString() ?? null,
      acceptedByAdmin: offer.acceptedByAdmin === true,
      invoicingMode: offer.invoicingMode ?? null,
      invoiceDelayDays: offer.invoiceDelayDays ?? null,
      confirmationNumber: offer.confirmationNumber ?? null,
      customerReferences: toCustomerReferencesPayload(offer),
      customerReferenceRequired: offer.customerReferenceRequired === true,
      createdAt: offer.createdAt.toISOString(),
      updatedAt: offer.updatedAt.toISOString(),
    };
  }

  private toSubscriptionPayload(
    subscription: SubscriptionEntity,
    plan?: SubscriptionPlanBillingFields,
  ): Record<string, unknown> {
    return {
      id: subscription.id,
      number: subscription.number,
      planId: subscription.planId,
      userId: subscription.userId,
      status: subscription.status,
      currentPeriodStart: subscription.currentPeriodStart?.toISOString() ?? null,
      currentPeriodEnd: subscription.currentPeriodEnd?.toISOString() ?? null,
      nextBillingAt: subscription.nextBillingAt?.toISOString() ?? null,
      cancelRequestedAt: subscription.cancelRequestedAt?.toISOString() ?? null,
      cancelEffectiveAt: subscription.cancelEffectiveAt?.toISOString() ?? null,
      billInAdvance: plan?.billInAdvance === true,
      billingIntervalType: plan?.billingIntervalType ?? null,
      customerReferences: toCustomerReferencesPayload(subscription),
      createdAt: subscription.createdAt.toISOString(),
      updatedAt: subscription.updatedAt.toISOString(),
    };
  }

  private toProjectPayload(project: ProjectEntity | ProjectResponseDto): Record<string, unknown> {
    return {
      id: project.id,
      userId: project.userId,
      name: project.name,
      description: project.description ?? null,
      status: project.status,
      hourlyRateNet: Number(project.hourlyRateNet),
      pricingModel: project.pricingModel ?? 'hourly',
      priceLimitNet: project.priceLimitNet != null ? Number(project.priceLimitNet) : null,
      targetHours: project.targetHours != null ? Number(project.targetHours) : null,
      currency: project.currency,
      // Frozen by the first bill; null before (the customer's billing currency applies).
      billingCurrency: project.billingCurrency ?? null,
      customerReferences:
        'customerReferences' in project ? (project.customerReferences ?? null) : toCustomerReferencesPayload(project),
      createdAt: this.toIsoString(project.createdAt),
      updatedAt: this.toIsoString(project.updatedAt),
    };
  }

  private toMilestonePayload(
    milestone: ProjectMilestoneEntity | ProjectMilestoneResponseDto | MilestoneNotificationPayload,
  ): Record<string, unknown> {
    return {
      id: milestone.id,
      projectId: milestone.projectId,
      name: 'name' in milestone ? (milestone.name ?? null) : null,
      description: 'description' in milestone ? (milestone.description ?? null) : null,
      targetDate: 'targetDate' in milestone ? this.toIsoString(milestone.targetDate) : null,
      sortOrder: 'sortOrder' in milestone ? (milestone.sortOrder ?? null) : null,
      lockedAt: 'lockedAt' in milestone ? this.toIsoString(milestone.lockedAt) : null,
      createdAt: this.toIsoString(milestone.createdAt),
      updatedAt: this.toIsoString(milestone.updatedAt),
    };
  }

  private toTimeEntryPayload(
    entry: ProjectTimeEntryEntity | ProjectTimeEntryResponseDto | TimeEntryNotificationPayload,
  ): Record<string, unknown> {
    return {
      id: entry.id,
      projectId: entry.projectId,
      ticketId: 'ticketId' in entry ? (entry.ticketId ?? null) : null,
      recordedByUserId: 'recordedByUserId' in entry ? (entry.recordedByUserId ?? null) : null,
      // Employee whose hours these are (null = the recording account); never the internal cost rate.
      employeeUserId: 'employeeUserId' in entry ? (entry.employeeUserId ?? null) : null,
      durationMinutes: 'durationMinutes' in entry ? (entry.durationMinutes ?? null) : null,
      description: 'description' in entry ? (entry.description ?? null) : null,
      startedAt: 'startedAt' in entry ? this.toIsoString(entry.startedAt) : null,
      endedAt: 'endedAt' in entry ? this.toIsoString(entry.endedAt) : null,
      invoiceId: 'invoiceId' in entry ? (entry.invoiceId ?? null) : null,
      billedAt: 'billedAt' in entry ? this.toIsoString(entry.billedAt) : null,
      createdAt: this.toIsoString(entry.createdAt),
    };
  }

  private toTicketPayload(
    ticket: ProjectTicketEntity | ProjectTicketResponseDto | TicketNotificationPayload,
  ): Record<string, unknown> {
    return {
      id: ticket.id,
      projectId: ticket.projectId,
      parentId: 'parentId' in ticket ? (ticket.parentId ?? null) : null,
      milestoneId: 'milestoneId' in ticket ? (ticket.milestoneId ?? null) : null,
      title: 'title' in ticket ? (ticket.title ?? null) : null,
      status: 'status' in ticket ? (ticket.status ?? null) : null,
      priority: 'priority' in ticket ? (ticket.priority ?? null) : null,
      locked: 'locked' in ticket ? (ticket.locked ?? null) : null,
      createdByUserId: 'createdByUserId' in ticket ? (ticket.createdByUserId ?? null) : null,
      createdAt: this.toIsoString(ticket.createdAt),
      updatedAt: this.toIsoString(ticket.updatedAt),
    };
  }

  private toTicketCommentPayload(
    projectId: string,
    comment: ProjectTicketCommentResponseDto | TicketCommentNotificationPayload,
  ): Record<string, unknown> {
    return {
      id: comment.id,
      ticketId: comment.ticketId,
      projectId: 'projectId' in comment ? comment.projectId : projectId,
      userId: 'userId' in comment ? (comment.userId ?? null) : null,
      body: comment.body,
      createdAt: this.toIsoString(comment.createdAt),
    };
  }

  private toDatevExportPayload(exportRecord: DatevExportEntity): Record<string, unknown> {
    return {
      id: exportRecord.id,
      scope: exportRecord.scope,
      tenantId: exportRecord.tenantId,
      periodYear: exportRecord.periodYear,
      periodMonth: exportRecord.periodMonth,
      status: exportRecord.status,
      fileName: exportRecord.fileName ?? null,
      bookingCount: exportRecord.bookingCount,
      invoiceCount: exportRecord.invoiceCount,
      debtorCount: exportRecord.debtorCount,
      includedTenantIds: exportRecord.includedTenantIds ?? null,
      triggeredBy: exportRecord.triggeredBy ?? null,
      errorMessage: exportRecord.errorMessage ?? null,
      startedAt: this.toIsoString(exportRecord.startedAt),
      completedAt: this.toIsoString(exportRecord.completedAt),
      createdAt: this.toIsoString(exportRecord.createdAt),
      updatedAt: this.toIsoString(exportRecord.updatedAt),
    };
  }

  private toIsoString(value: Date | string | null | undefined): string | null {
    if (value == null) {
      return null;
    }

    return value instanceof Date ? value.toISOString() : value;
  }
}

/** Our order reference / buyer reference on a supplier invoice (business identifiers for ERP matching). */
export interface SupplierInvoiceReferencePayload {
  ourOrderReference?: string | null;
  ourOrderDate?: string | null;
  buyerReference?: string | null;
}

function supplierInvoiceReferencePayload(
  source: SupplierInvoiceReferencePayload,
): Required<SupplierInvoiceReferencePayload> {
  return {
    ourOrderReference: source.ourOrderReference ?? null,
    ourOrderDate: source.ourOrderDate ?? null,
    buyerReference: source.buyerReference ?? null,
  };
}
