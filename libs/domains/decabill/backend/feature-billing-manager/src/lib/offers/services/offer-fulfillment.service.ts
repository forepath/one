import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { InventoryWithdrawalRequestsService } from '../../inventory/services/inventory-withdrawal-requests.service';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import type { CreateAdminProjectDto } from '../../projects/dto/project.dto';
import { ProjectPricingModel } from '../../projects/entities/project.enums';
import { ProjectsAdminService } from '../../projects/services/projects-admin.service';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { OpenPositionsRepository } from '../../repositories/open-positions.repository';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { CustomerCurrencyService } from '../../services/customer-currency.service';
import { InvoiceIssuanceService } from '../../services/invoice-issuance.service';
import { InvoiceService } from '../../services/invoice.service';
import { SubscriptionService } from '../../services/subscription.service';
import { openPositionCurrency } from '../../utils/currency-amount.util';
import { pickCustomerReferences, toCustomerReferencesPayload } from '../../utils/customer-reference.utils';
import { documentTermsLayerFromFields } from '../../utils/document-terms.utils';
import { OfferFulfillmentStatus } from '../constants/offer-fulfillment-status.constants';
import { OfferInvoicingMode } from '../constants/offer-invoicing.constants';
import { OfferLineType } from '../constants/offer-line-type.constants';
import { OfferStatus } from '../constants/offer-status.constants';
import type { OfferLineItemEntity } from '../entities/offer-line-item.entity';
import type { OfferEntity } from '../entities/offer.entity';
import { OfferLineItemsRepository } from '../repositories/offer-line-items.repository';
import { OffersRepository } from '../repositories/offers.repository';
import { offerStartPricesOf } from '../utils/map-offer-line-items.util';
import { offerCurrencyViolation } from '../utils/offer-currency.util';

import { OfferInvoicingConfigService, type ResolvedOfferInvoicing } from './offer-invoicing-config.service';
import { SubscriptionOrderPreparationService } from './subscription-order-preparation.service';

const IMMEDIATE_INVOICING: ResolvedOfferInvoicing = { mode: OfferInvoicingMode.IMMEDIATE, delayDays: 0 };

function addDays(from: Date, days: number): Date {
  return new Date(from.getTime() + days * 86_400_000);
}

export interface FulfillAcceptedOfferOptions {
  /** Issue the invoices of this fulfillment without emailing them (they can be sent later). */
  skipInvoiceNotification?: boolean;
}

@Injectable()
export class OfferFulfillmentService {
  private readonly logger = new Logger(OfferFulfillmentService.name);

  constructor(
    private readonly offersRepository: OffersRepository,
    private readonly offerLineItemsRepository: OfferLineItemsRepository,
    private readonly subscriptionService: SubscriptionService,
    private readonly subscriptionOrderPreparationService: SubscriptionOrderPreparationService,
    private readonly projectsAdminService: ProjectsAdminService,
    private readonly invoiceService: InvoiceService,
    private readonly invoiceIssuanceService: InvoiceIssuanceService,
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly inventoryWithdrawalRequests: InventoryWithdrawalRequestsService,
    private readonly invoicesRepository: InvoicesRepository,
    @Optional() private readonly customerCurrencyService?: CustomerCurrencyService,
    @Optional() private readonly offerInvoicingConfig?: OfferInvoicingConfigService,
  ) {}

  /** The customer's billing currency (EUR without the currency service). */
  private async customerBillingCurrency(userId: string): Promise<string> {
    return normalizeCurrency(await this.customerCurrencyService?.resolve(userId));
  }

  async fulfillAcceptedOffer(offerId: string, options: FulfillAcceptedOfferOptions = {}): Promise<void> {
    const offer = await this.offersRepository.findByIdOrThrow(offerId, true);
    const lines = offer.lineItems ?? (await this.offerLineItemsRepository.findByOfferId(offerId));
    let anchorSubscriptionId: string | undefined;

    for (const line of lines) {
      if (line.fulfillmentStatus === OfferFulfillmentStatus.COMPLETED) {
        if (line.resultSubscriptionId) {
          anchorSubscriptionId = line.resultSubscriptionId;
        }

        continue;
      }

      if (line.scheduledAt && line.scheduledAt.getTime() > Date.now()) {
        await this.markScheduled(offer, line);
        continue;
      }

      if (line.lineType === OfferLineType.PLAN_TEMPLATE) {
        anchorSubscriptionId = await this.fulfillPlanLine(offer, line);
        continue;
      }

      if (line.lineType === OfferLineType.PROJECT_TEMPLATE) {
        await this.fulfillProjectLine(offer, line);
        continue;
      }
    }

    // Article lines are billed like standard lines (and additionally request their withdrawal).
    const standardLines = lines.filter(
      (line) =>
        (line.lineType === OfferLineType.STANDARD || line.lineType === OfferLineType.ARTICLE) &&
        line.fulfillmentStatus !== OfferFulfillmentStatus.COMPLETED &&
        !(line.scheduledAt && line.scheduledAt.getTime() > Date.now()),
    );

    if (standardLines.length > 0) {
      await this.fulfillStandardLines(offer, standardLines, anchorSubscriptionId, options);
    }
  }

  async fulfillLine(offerId: string, lineItemId: string): Promise<void> {
    const offer = await this.offersRepository.findByIdOrThrow(offerId, true);
    const line = await this.offerLineItemsRepository.findByIdOrThrow(lineItemId);

    if (line.offerId !== offerId) {
      throw new Error('Offer line does not belong to offer');
    }

    if (line.fulfillmentStatus === OfferFulfillmentStatus.COMPLETED) {
      return;
    }

    if (offer.status !== OfferStatus.ACCEPTED) {
      throw new Error('Offer is not accepted');
    }

    switch (line.lineType) {
      case OfferLineType.PLAN_TEMPLATE:
        await this.fulfillPlanLine(offer, line);
        break;
      case OfferLineType.PROJECT_TEMPLATE:
        await this.fulfillProjectLine(offer, line);
        break;
      case OfferLineType.STANDARD:
      case OfferLineType.ARTICLE:
        await this.fulfillStandardLines(offer, [line]);
        break;
      default:
        throw new Error(`Unsupported offer line type: ${line.lineType as string}`);
    }
  }

  private async markScheduled(offer: OfferEntity, line: OfferLineItemEntity): Promise<void> {
    await this.offerLineItemsRepository.update(line.id, {
      fulfillmentStatus: OfferFulfillmentStatus.SCHEDULED,
    });

    await this.auditLog.log({
      process: 'offer.line.scheduled',
      level: 'info',
      message: 'Offer line scheduled for deferred fulfillment',
      offerId: offer.id,
      userId: offer.userId,
      correlationId: `offer-fulfillment:${line.id}`,
      context: { lineId: line.id, scheduledAt: line.scheduledAt?.toISOString() },
    });
  }

  private async fulfillPlanLine(offer: OfferEntity, line: OfferLineItemEntity): Promise<string | undefined> {
    try {
      if (!line.planId) {
        throw new Error('Plan template line is missing planId');
      }

      // Subscriptions bill in the customer's billing currency: only an offer in that currency can create one.
      const currencyViolation = offerCurrencyViolation(
        offer.currency,
        false,
        [line.lineType],
        await this.customerBillingCurrency(offer.userId),
      );

      if (currencyViolation) {
        throw new Error(currencyViolation);
      }

      const prepared = await this.subscriptionOrderPreparationService.prepareForUser(
        offer.userId,
        {
          planId: line.planId,
          requestedConfig: line.effectiveConfigSnapshot ?? undefined,
          addonIds: line.addonIds ?? undefined,
          addonConfigs: line.addonConfigsSnapshot ?? undefined,
          preferredAlternatives: (line.preferredAlternatives as Record<string, unknown> | undefined) ?? undefined,
          autoBackorder: line.autoBackorder,
          promotionCode: line.promotionCode ?? undefined,
        },
        { throwOnUnavailable: !line.autoBackorder, lineDescription: line.description, allowInactivePlan: true },
      );
      const currency = normalizeCurrency(offer.currency);
      // Non-EUR offers: the subscription bills the accepted offer line price in the offer currency (EUR subscriptions
      // bill the catalog price, as before).
      const subscription = await this.subscriptionService.createSubscriptionFromPrepared(offer.userId, prepared, {
        promotionCode: line.promotionCode ?? undefined,
        autoBackorder: line.autoBackorder,
        ...(currency !== DEFAULT_CURRENCY ? { currency, fixedPeriodNet: Number(line.unitPriceNet) } : {}),
        fixedStartRates: offerStartPricesOf(line).startRates,
        // The accepted offer's (frozen) references carry over to the subscription and its invoices.
        customerReferences: pickCustomerReferences(offer),
      });

      await this.completeLine(offer, line, { resultSubscriptionId: subscription.id });
      this.billingNotificationPublisher.publishOfferLineFulfilled(offer, line, {
        resultSubscriptionId: subscription.id,
      });

      return subscription.id;
    } catch (error) {
      await this.failLine(offer, line, error as Error);
      throw error;
    }
  }

  private async fulfillProjectLine(offer: OfferEntity, line: OfferLineItemEntity): Promise<void> {
    try {
      const payload = (line.projectTemplatePayload ?? {}) as Record<string, unknown>;
      const dto: CreateAdminProjectDto = {
        userId: offer.userId,
        name: String(payload.name ?? line.description),
        description: payload.description != null ? String(payload.description) : undefined,
        hourlyRateNet: Number(payload.hourlyRateNet ?? line.unitPriceNet),
        targetHours: payload.targetHours != null ? Number(payload.targetHours) : undefined,
        currency: payload.currency != null ? String(payload.currency) : offer.currency,
        // Payloads stored before pricing models existed carry neither key and stay hourly.
        pricingModel: parseProjectPricingModel(payload.pricingModel),
        priceLimitNet: payload.priceLimitNet != null ? Number(payload.priceLimitNet) : null,
        customerReferences: toCustomerReferencesPayload(offer) ?? undefined,
      };
      const project = await this.projectsAdminService.create(dto);

      await this.completeLine(offer, line, { resultProjectId: project.id });
      this.billingNotificationPublisher.publishOfferLineFulfilled(offer, line, {
        resultProjectId: project.id,
      });
    } catch (error) {
      await this.failLine(offer, line, error as Error);
      throw error;
    }
  }

  private async fulfillStandardLines(
    offer: OfferEntity,
    lines: OfferLineItemEntity[],
    anchorSubscriptionId?: string,
    options: FulfillAcceptedOfferOptions = {},
  ): Promise<void> {
    try {
      if (offer.billToOpenPositions && anchorSubscriptionId) {
        // Open positions bill in the customer's billing currency: only an offer in that currency can use them.
        const currencyViolation = offerCurrencyViolation(
          offer.currency,
          true,
          [],
          await this.customerBillingCurrency(offer.userId),
        );

        if (currencyViolation) {
          throw new Error(currencyViolation);
        }

        for (const line of lines) {
          await this.openPositionsRepository.createUniqueBySourceRef({
            subscriptionId: anchorSubscriptionId,
            userId: offer.userId,
            description: line.description,
            billUntil: new Date(),
            skipIfNoBillableAmount: false,
            adjustmentNet: Number(line.lineNet).toFixed(4),
            adjustmentKind: 'offer_standard_line',
            sourceRef: `offer:${offer.id}:line:${line.id}`,
            ...openPositionCurrency(offer.currency),
            ...pickCustomerReferences(offer),
          });

          await this.completeLine(offer, line, {});
          await this.auditLog.log({
            process: 'offer.open_position.created',
            level: 'info',
            message: 'Created open position from accepted offer line',
            offerId: offer.id,
            userId: offer.userId,
            correlationId: `offer-fulfillment:${line.id}`,
            context: { lineId: line.id, subscriptionId: anchorSubscriptionId },
          });
          this.billingNotificationPublisher.publishOfferLineFulfilled(offer, line, {});
        }

        await this.inventoryWithdrawalRequests.raiseForOfferLines(offer, lines);

        return;
      }

      const draft = await this.invoiceService.createDraft({
        userId: offer.userId,
        currency: offer.currency,
        offerId: offer.id,
        // The invoice of an accepted offer keeps the offer's (frozen) language.
        language: offer.language ?? null,
        customerReferences: pickCustomerReferences(offer),
        lineInputs: lines.map((line) => ({
          description: line.description,
          quantity: Number(line.quantity),
          unitPriceNet: Number(line.unitPriceNet),
          taxCategory: line.taxCategory,
        })),
      });

      await this.offersRepository.update(offer.id, {});

      const invoicing = this.offerInvoicingConfig?.resolve(offer) ?? IMMEDIATE_INVOICING;

      if (invoicing.mode !== OfferInvoicingMode.IMMEDIATE) {
        await this.holdDraft(offer, lines, draft, invoicing);

        return;
      }

      // The accepted offer's (frozen) payment / delivery terms carry over to its invoice.
      const issued = await this.invoiceIssuanceService.issueDraft(draft.id, {
        terms: documentTermsLayerFromFields(offer),
        skipNotification: options.skipInvoiceNotification,
      });

      for (const line of lines) {
        await this.completeLine(offer, line, { resultInvoiceId: issued.id });
        await this.auditLog.log({
          process: 'offer.invoice.created',
          level: 'info',
          message: 'Created invoice from accepted offer',
          offerId: offer.id,
          invoiceId: issued.id,
          userId: offer.userId,
          correlationId: `offer-fulfillment:${line.id}`,
          context: { lineId: line.id, invoiceNumber: issued.invoiceNumber },
        });
        this.billingNotificationPublisher.publishOfferLineFulfilled(offer, line, {
          resultInvoiceId: issued.id,
        });
      }

      // The invoice lines carry no article: the offer line itself requests the withdrawal (exactly once).
      await this.inventoryWithdrawalRequests.raiseForOfferLines(offer, lines);
    } catch (error) {
      for (const line of lines) {
        await this.failLine(offer, line, error as Error);
      }

      throw error;
    }
  }

  /**
   * `delayed` / `manual` invoicing: the draft stays unnumbered and unbooked, carries the offer's frozen terms and (for
   * `delayed`) its release date; `OfferInvoiceReleaseService` issues it later. The lines count as fulfilled (the
   * services are provided), and article withdrawals are requested right away.
   */
  private async holdDraft(
    offer: OfferEntity,
    lines: OfferLineItemEntity[],
    draft: InvoiceEntity,
    invoicing: ResolvedOfferInvoicing,
  ): Promise<void> {
    const scheduledIssueAt =
      invoicing.mode === OfferInvoicingMode.DELAYED ? addDays(new Date(), invoicing.delayDays) : null;
    const held = await this.invoicesRepository.update(draft.id, {
      scheduledIssueAt,
      paymentDueDays: offer.paymentDueDays ?? null,
      deliveryTermsCode: offer.deliveryTermsCode ?? null,
      deliveryTermsPlace: offer.deliveryTermsPlace ?? null,
      deliveryTermsText: offer.deliveryTermsText ?? null,
    });

    for (const line of lines) {
      await this.completeLine(offer, line, { resultInvoiceId: held.id });
      this.billingNotificationPublisher.publishOfferLineFulfilled(offer, line, { resultInvoiceId: held.id });
    }

    await this.auditLog.log({
      process: 'offer.invoice.held',
      level: 'info',
      message:
        invoicing.mode === OfferInvoicingMode.DELAYED
          ? `Held invoice of accepted offer until ${scheduledIssueAt?.toISOString()}`
          : 'Held invoice of accepted offer until an admin issues it',
      offerId: offer.id,
      invoiceId: held.id,
      userId: offer.userId,
      context: {
        invoicingMode: invoicing.mode,
        scheduledIssueAt: scheduledIssueAt?.toISOString() ?? null,
        lineIds: lines.map((line) => line.id),
      },
    });
    this.billingNotificationPublisher.publishOfferInvoiceHeld(offer, held);

    await this.inventoryWithdrawalRequests.raiseForOfferLines(offer, lines);
  }

  private async completeLine(
    offer: OfferEntity,
    line: OfferLineItemEntity,
    result: Partial<Pick<OfferLineItemEntity, 'resultSubscriptionId' | 'resultProjectId' | 'resultInvoiceId'>>,
  ): Promise<void> {
    await this.offerLineItemsRepository.update(line.id, {
      fulfillmentStatus: OfferFulfillmentStatus.COMPLETED,
      fulfilledAt: new Date(),
      fulfillmentError: null,
      ...result,
    });

    await this.auditLog.log({
      process: 'offer.line.fulfilled',
      level: 'info',
      message: 'Offer line fulfilled',
      offerId: offer.id,
      userId: offer.userId,
      correlationId: `offer-fulfillment:${line.id}`,
      context: { lineId: line.id, lineType: line.lineType, ...result },
    });
  }

  private async failLine(offer: OfferEntity, line: OfferLineItemEntity, error: Error): Promise<void> {
    this.logger.error(`Offer line ${line.id} fulfillment failed: ${error.message}`);

    await this.offerLineItemsRepository.update(line.id, {
      fulfillmentStatus: OfferFulfillmentStatus.FAILED,
      fulfillmentError: error.message,
    });

    await this.auditLog.log({
      process: 'offer.line.fulfillment_failed',
      level: 'error',
      message: 'Offer line fulfillment failed',
      offerId: offer.id,
      userId: offer.userId,
      correlationId: `offer-fulfillment:${line.id}`,
      context: { lineId: line.id, error: error.message },
    });

    this.billingNotificationPublisher.publishOfferLineFulfillmentFailed(offer, line, error.message);
  }
}

function parseProjectPricingModel(value: unknown): ProjectPricingModel {
  return Object.values(ProjectPricingModel).includes(value as ProjectPricingModel)
    ? (value as ProjectPricingModel)
    : ProjectPricingModel.HOURLY;
}
