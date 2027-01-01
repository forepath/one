import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { UsersRepository } from '@forepath/identity/backend';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, NotFoundException, Optional } from '@nestjs/common';

import {
  CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY,
  CustomerCloudAccountMode,
} from '../../cloud-accounts/constants/customer-cloud.constants';
import { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { TaxCategory } from '../../constants/tax-category.constants';
import type { PaginatedBillingAuditLogsResponseDto } from '../../dto/admin-billing.dto';
import { shouldNotify, type MarkDocumentSentDto } from '../../dto/document-delivery.dto';
import { BillingEmailPublisher } from '../../email/billing-email.publisher';
import { InventoryArticlesRepository } from '../../inventory/repositories/inventory-articles.repository';
import { assertInventoryArticlesExist } from '../../inventory/utils/inventory-article-references.util';
import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { CustomerProfilesRepository } from '../../repositories/customer-profiles.repository';
import { mapOfferToSearchDocument } from '../../search/billing-search-document.mapper';
import { BillingSearchIndexService } from '../../search/billing-search-index.service';
import { BillingAuditLogService } from '../../services/billing-audit-log.service';
import { BillingDocumentTermsConfigService } from '../../services/billing-document-terms-config.service';
import { CustomerCurrencyService } from '../../services/customer-currency.service';
import { InvoiceTaxContextService } from '../../services/invoice-tax-context.service';
import { SubscriptionCurrencyPricingService } from '../../services/subscription-currency-pricing.service';
import { TaxCalculationService } from '../../services/tax-calculation.service';
import { DocumentDeliveryService, type SpooledDeliveryChannel } from '../../spooler/document-delivery.service';
import { recordOfferTransition } from '../../utils/billing-metrics.utils';
import { resolveCustomerNamesByUserId } from '../../utils/customer-display-name.util';
import { customerReferencesFromPayload } from '../../utils/customer-reference.utils';
import { normalizeDocumentNote } from '../../utils/document-note.utils';
import { resolvePlanTaxCategory } from '../../utils/plan-tax.utils';
import { OfferFulfillmentStatus } from '../constants/offer-fulfillment-status.constants';
import { OfferLineType } from '../constants/offer-line-type.constants';
import { OfferStatus } from '../constants/offer-status.constants';
import type {
  AcceptAdminOfferDto,
  DeclineAdminOfferDto,
  IssueHeldOfferInvoiceDto,
  OfferArticleLineDto,
  AdminOfferDetailResponseDto,
  AdminOfferListItemDto,
  ArchiveAdminOfferDto,
  CreateAdminOfferDto,
  OfferLineInputDto,
  OfferPlanTemplateLineDto,
  OfferProjectTemplateLineDto,
  OfferStandardLineDto,
  PaginatedAdminOffersResponseDto,
  RescheduleHeldOfferInvoiceDto,
  RevokeAdminOfferDto,
  UpdateAdminOfferDto,
} from '../dto/offer.dto';
import type { OfferLineItemEntity } from '../entities/offer-line-item.entity';
import type { OfferEntity } from '../entities/offer.entity';
import { OfferLineItemsRepository } from '../repositories/offer-line-items.repository';
import { OffersRepository } from '../repositories/offers.repository';
import {
  buildOfferProjectTemplatePayload,
  mapOfferLineItemToResponse,
  mapOfferPlanTemplateLineToTaxInput,
  mapOfferProjectTemplateLineToTaxInput,
  mapOfferStandardLineToTaxInput,
  resolveOfferProjectTemplateLinePricing,
} from '../utils/map-offer-line-items.util';
import {
  offerCapabilityFlags,
  offerConfirmationFields,
  offerCustomerReferenceFields,
  offerDeliveryFields,
  offerResponseFlags,
} from '../utils/offer-capabilities.util';
import { assertOfferCurrencySupported } from '../utils/offer-currency.util';
import { buildOfferDraftDocumentTerms, mapAdminOfferDocumentTerms } from '../utils/offer-document-terms.util';
import { buildOfferDraftInvoicing, mapAdminOfferInvoicing, mapHeldOfferInvoice } from '../utils/offer-invoicing.util';
import { assertOfferRevocable } from '../utils/offer-mutability.util';
import { assertOfferDeletable, assertOfferDraftEditable } from '../utils/offer-mutability.util';

import { OfferArchiveService } from './offer-archive.service';
import { OfferConfirmationService } from './offer-confirmation.service';
import { OfferInvoiceReleaseService } from './offer-invoice-release.service';
import { OfferInvoicingConfigService } from './offer-invoicing-config.service';
import { OfferResponseService } from './offer-response.service';
import {
  SubscriptionOrderPreparationService,
  type PreparedPlanOrderContext,
} from './subscription-order-preparation.service';

interface BuiltOfferLine {
  taxInput: ReturnType<typeof mapOfferStandardLineToTaxInput>;
  entity: Partial<OfferLineItemEntity>;
  prepared?: PreparedPlanOrderContext;
}

@Injectable()
export class OffersAdminService {
  constructor(
    private readonly offersRepository: OffersRepository,
    private readonly offerLineItemsRepository: OfferLineItemsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly auditLog: BillingAuditLogService,
    private readonly subscriptionOrderPreparationService: SubscriptionOrderPreparationService,
    private readonly offerArchiveService: OfferArchiveService,
    private readonly billingNotificationPublisher: BillingNotificationPublisher,
    private readonly billingSearchIndexService: BillingSearchIndexService,
    private readonly documentTermsConfig: BillingDocumentTermsConfigService,
    private readonly inventoryArticlesRepository: InventoryArticlesRepository,
    private readonly offerInvoicingConfig: OfferInvoicingConfigService,
    @Optional() private readonly customerProfilesRepository?: CustomerProfilesRepository,
    @Optional() private readonly billingEmailPublisher?: BillingEmailPublisher,
    @Optional() private readonly offerResponseService?: OfferResponseService,
    @Optional() private readonly documentDelivery?: DocumentDeliveryService,
    @Optional() private readonly customerCurrencyService?: CustomerCurrencyService,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
    @Optional() private readonly offerConfirmationService?: OfferConfirmationService,
    @Optional() private readonly offerInvoiceReleaseService?: OfferInvoiceReleaseService,
  ) {}

  async list(
    limit: number,
    offset: number,
    search?: string,
    userId?: string,
  ): Promise<PaginatedAdminOffersResponseDto> {
    const { items, total } = await this.offersRepository.findAllForAdmin({ limit, offset, search, userId });

    return {
      items: await this.mapListItems(items),
      total,
      limit,
      offset,
    };
  }

  async get(id: string): Promise<AdminOfferDetailResponseDto> {
    const offer = await this.offersRepository.findByIdOrThrow(id, true);

    return await this.mapDetail(offer);
  }

  async create(dto: CreateAdminOfferDto, adminUserId?: string): Promise<AdminOfferDetailResponseDto> {
    await this.assertUserExists(dto.userId);
    this.assertHasLines(dto.lineItems);

    const { offerData, lineEntities, preparedLines } = await this.buildDraftOffer(dto);
    const offer = await this.offersRepository.create(offerData);

    await this.offerLineItemsRepository.createMany(
      lineEntities.map((line) => ({
        ...line,
        offerId: offer.id,
      })),
    );

    await this.auditLog.log({
      process: 'offer.create',
      level: 'info',
      message: 'Admin created offer draft',
      offerId: offer.id,
      userId: dto.userId,
      context: { adminUserId, lineCount: lineEntities.length },
    });

    for (const prepared of preparedLines) {
      await this.auditLog.log({
        process: 'offer.line.plan_prepared',
        level: 'info',
        message: 'Plan template line prepared for offer draft',
        userId: dto.userId,
        context: {
          adminUserId,
          offerId: offer.id,
          planId: prepared.plan.id,
          planName: prepared.planName,
          periodTotalPrice: prepared.periodTotalPrice,
        },
      });
    }

    this.billingNotificationPublisher.publishOffer(
      'offer.created',
      await this.offersRepository.findByIdOrThrow(offer.id),
    );
    this.billingSearchIndexService.scheduleUpsert(
      'offers',
      mapOfferToSearchDocument(await this.offersRepository.findByIdOrThrow(offer.id), getRequiredTenantId()),
    );

    return await this.get(offer.id);
  }

  async archive(id: string, adminUserId?: string, dto?: ArchiveAdminOfferDto): Promise<AdminOfferDetailResponseDto> {
    await this.assertStoredOfferCurrencySupported(id);

    return await this.offerArchiveService.archive(id, adminUserId, {
      notifyCustomer: dto?.notifyCustomer,
      notifyOnExpiry: dto?.notifyOnExpiry,
    });
  }

  /** Spools the email of an offer archived without notification (counts as sent right away; released on failure). */
  async send(id: string, adminUserId?: string): Promise<AdminOfferDetailResponseDto> {
    return await this.spoolSend(id, DocumentDeliveryChannel.EMAIL, adminUserId);
  }

  /** Spools an offer archived without notification as a physical letter (postal provider). */
  async sendLetter(id: string, adminUserId?: string): Promise<AdminOfferDetailResponseDto> {
    return await this.spoolSend(id, DocumentDeliveryChannel.LETTER, adminUserId);
  }

  private async spoolSend(
    id: string,
    channel: SpooledDeliveryChannel,
    adminUserId?: string,
  ): Promise<AdminOfferDetailResponseDto> {
    if (!this.documentDelivery) {
      throw new BadRequestException('Document delivery is not available');
    }

    await this.assertStoredOfferCurrencySupported(id);

    const { job } = await this.documentDelivery.spoolOffer(id, channel, adminUserId);

    return { ...(await this.offerArchiveService.afterDelivery(id)), spoolJobId: job.id };
  }

  async markSent(id: string, adminUserId?: string, dto?: MarkDocumentSentDto): Promise<AdminOfferDetailResponseDto> {
    return await this.offerArchiveService.markSent(id, adminUserId, dto);
  }

  async revoke(id: string, adminUserId?: string, dto?: RevokeAdminOfferDto): Promise<AdminOfferDetailResponseDto> {
    const offer = await this.offersRepository.findByIdOrThrow(id);

    assertOfferRevocable(offer);

    const revoked = await this.offersRepository.update(id, {
      status: OfferStatus.REVOKED,
      revokedAt: new Date(),
    });
    // Like a void: the customer is told unless suppressed; drafts never reached the customer.
    const notifyCustomer = shouldNotify(dto?.notifyCustomer) && offer.status === OfferStatus.ARCHIVED;
    const emailed = notifyCustomer
      ? ((await this.billingEmailPublisher?.publishOfferRevoked(revoked)) ?? false)
      : false;

    await this.auditLog.log({
      process: 'offer.revoke',
      level: 'info',
      message: 'Admin revoked offer',
      offerId: id,
      userId: offer.userId,
      context: { adminUserId, offerNumber: revoked.offerNumber, customerNotified: emailed },
    });

    this.billingNotificationPublisher.publishOffer('offer.revoked', revoked);
    recordOfferTransition(OfferStatus.REVOKED);
    this.billingSearchIndexService.scheduleUpsert('offers', mapOfferToSearchDocument(revoked, getRequiredTenantId()));

    return await this.get(id);
  }

  /** Records the customer's acceptance given outside the system (same checks and fulfillment as the customer path). */
  async accept(id: string, adminUserId?: string, dto?: AcceptAdminOfferDto): Promise<AdminOfferDetailResponseDto> {
    const offer = await this.offersRepository.findByIdOrThrow(id);

    await this.requireOfferResponseService().accept(
      offer,
      { kind: 'admin', adminUserId },
      {
        notifyCustomer: dto?.notifyCustomer,
        notifyInvoices: dto?.notifyInvoices,
        customerReferences: dto?.customerReferences,
        cloudAccountSelections: dto?.cloudAccountSelections,
      },
    );

    return await this.get(id);
  }

  /** Records the customer's decline given outside the system. */
  async decline(id: string, adminUserId?: string, dto?: DeclineAdminOfferDto): Promise<AdminOfferDetailResponseDto> {
    const offer = await this.offersRepository.findByIdOrThrow(id);

    await this.requireOfferResponseService().decline(
      offer,
      { kind: 'admin', adminUserId },
      { notifyCustomer: dto?.notifyCustomer },
    );

    return await this.get(id);
  }

  /** Order confirmation PDF of an accepted offer (rendered and stored first when missing). */
  async readConfirmationPdf(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const offer = await this.offersRepository.findByIdOrThrow(id);

    return await this.requireOfferConfirmationService().getPdfBuffer(offer);
  }

  /** Spools the email of an order confirmation that was not sent yet (e.g. acceptance recorded without notification). */
  async sendConfirmation(id: string, adminUserId?: string): Promise<AdminOfferDetailResponseDto> {
    return await this.spoolConfirmation(id, DocumentDeliveryChannel.EMAIL, adminUserId);
  }

  /** Spools an unsent order confirmation as a physical letter (postal provider). */
  async sendConfirmationLetter(id: string, adminUserId?: string): Promise<AdminOfferDetailResponseDto> {
    return await this.spoolConfirmation(id, DocumentDeliveryChannel.LETTER, adminUserId);
  }

  private async spoolConfirmation(
    id: string,
    channel: SpooledDeliveryChannel,
    adminUserId?: string,
  ): Promise<AdminOfferDetailResponseDto> {
    if (!this.documentDelivery) {
      throw new BadRequestException('Document delivery is not available');
    }

    const { job } = await this.documentDelivery.spoolOrderConfirmation(id, channel, adminUserId);

    return { ...(await this.get(id)), spoolJobId: job.id };
  }

  /** Issues a draft invoice held for the accepted offer now (number, booking, email unless suppressed). */
  async issueHeldInvoice(
    id: string,
    invoiceId: string,
    adminUserId?: string,
    dto?: IssueHeldOfferInvoiceDto,
  ): Promise<AdminOfferDetailResponseDto> {
    await this.offersRepository.findByIdOrThrow(id);
    await this.requireOfferInvoiceReleaseService().release(invoiceId, {
      releasedBy: 'admin',
      adminUserId,
      notifyCustomer: shouldNotify(dto?.notifyCustomer),
      offerId: id,
    });

    return await this.get(id);
  }

  /** Moves the release date of a held invoice (null: hold until an admin issues it). */
  async rescheduleHeldInvoice(
    id: string,
    invoiceId: string,
    adminUserId?: string,
    dto?: RescheduleHeldOfferInvoiceDto,
  ): Promise<AdminOfferDetailResponseDto> {
    await this.offersRepository.findByIdOrThrow(id);

    const scheduledIssueAt = dto?.scheduledIssueAt ? new Date(dto.scheduledIssueAt) : null;

    if (scheduledIssueAt && Number.isNaN(scheduledIssueAt.getTime())) {
      throw new BadRequestException('scheduledIssueAt must be an ISO 8601 date');
    }

    await this.requireOfferInvoiceReleaseService().reschedule(id, invoiceId, scheduledIssueAt, adminUserId);

    return await this.get(id);
  }

  async getAuditLogs(id: string, limit: number, offset: number): Promise<PaginatedBillingAuditLogsResponseDto> {
    await this.offersRepository.findByIdOrThrow(id);
    const result = await this.auditLog.listForOffer(id, limit, offset);

    return {
      items: result.items,
      total: result.total,
      limit,
      offset,
    };
  }

  async readPdf(id: string): Promise<{ buffer: Buffer; filename: string }> {
    const offer = await this.offersRepository.findByIdOrThrow(id);

    return {
      buffer: await this.offerArchiveService.getPdfBuffer(offer),
      filename: `${offer.offerNumber ?? offer.id}.pdf`,
    };
  }

  async expireOffer(id: string): Promise<void> {
    const offer = await this.offersRepository.findByIdOrThrow(id);

    if (offer.status !== OfferStatus.ARCHIVED) {
      return;
    }

    const expired = await this.offersRepository.update(id, {
      status: OfferStatus.EXPIRED,
      expiredAt: new Date(),
    });
    // The expiry email was chosen when archiving.
    const emailed = expired.notifyOnExpiry
      ? ((await this.billingEmailPublisher?.publishOfferExpired(expired)) ?? false)
      : false;

    await this.auditLog.log({
      process: 'offer.expire',
      level: 'info',
      message: 'Offer expired',
      offerId: id,
      userId: offer.userId,
      context: { offerNumber: expired.offerNumber, customerNotified: emailed },
    });

    this.billingNotificationPublisher.publishOffer('offer.expired', expired);
    recordOfferTransition(OfferStatus.EXPIRED);
    this.billingSearchIndexService.scheduleUpsert('offers', mapOfferToSearchDocument(expired, getRequiredTenantId()));
  }

  async update(id: string, dto: UpdateAdminOfferDto, adminUserId?: string): Promise<AdminOfferDetailResponseDto> {
    const existing = await this.offersRepository.findByIdOrThrow(id);

    assertOfferDraftEditable(existing);
    await this.assertUserExists(dto.userId);
    this.assertHasLines(dto.lineItems);

    const { offerData, lineEntities, preparedLines } = await this.buildDraftOffer({
      ...dto,
      currency: dto.currency ?? existing.currency,
    });

    await this.offerLineItemsRepository.deleteByOfferId(id);
    await this.offersRepository.update(id, offerData);
    await this.offerLineItemsRepository.createMany(
      lineEntities.map((line) => ({
        ...line,
        offerId: id,
      })),
    );

    await this.auditLog.log({
      process: 'offer.update',
      level: 'info',
      message: 'Admin updated offer draft',
      userId: dto.userId,
      context: { adminUserId, offerId: id, lineCount: lineEntities.length },
    });

    for (const prepared of preparedLines) {
      await this.auditLog.log({
        process: 'offer.line.plan_prepared',
        level: 'info',
        message: 'Plan template line prepared for offer draft',
        userId: dto.userId,
        context: {
          adminUserId,
          offerId: id,
          planId: prepared.plan.id,
          planName: prepared.planName,
          periodTotalPrice: prepared.periodTotalPrice,
        },
      });
    }

    this.billingNotificationPublisher.publishOffer('offer.updated', await this.offersRepository.findByIdOrThrow(id));

    return await this.get(id);
  }

  async delete(id: string, adminUserId?: string): Promise<void> {
    const offer = await this.offersRepository.findByIdOrThrow(id);

    assertOfferDeletable(offer);
    await this.offerLineItemsRepository.deleteByOfferId(id);
    await this.offersRepository.delete(id);

    await this.auditLog.log({
      process: 'offer.delete',
      level: 'info',
      message: 'Admin deleted offer draft',
      userId: offer.userId,
      context: { adminUserId, offerId: id },
    });
    this.billingNotificationPublisher.publishOfferDeleted(offer);
  }

  private async buildDraftOffer(dto: CreateAdminOfferDto): Promise<{
    offerData: Partial<OfferEntity>;
    lineEntities: Partial<OfferLineItemEntity>[];
    preparedLines: PreparedPlanOrderContext[];
  }> {
    // Before any line is prepared: plan lines / open positions need the customer's billing currency.
    assertOfferCurrencySupported(
      dto.currency,
      dto.billToOpenPositions,
      dto.lineItems.map((line) => line.lineType),
      await this.customerBillingCurrency(dto.userId),
    );

    const taxContext = await this.invoiceTaxContextService.resolveForUser(dto.userId);

    await assertInventoryArticlesExist(
      this.inventoryArticlesRepository,
      dto.lineItems
        .filter((line) => line.lineType === OfferLineType.ARTICLE)
        .map((line) => (line.payload as OfferArticleLineDto).inventoryArticleId),
    );

    const offerCurrency = normalizeCurrency(dto.currency);
    const builtLines = await Promise.all(dto.lineItems.map((line) => this.buildLine(dto.userId, line, offerCurrency)));
    const totals = this.taxCalculationService.computeLines(
      builtLines.map((line) => line.taxInput),
      {
        taxTreatment: taxContext.treatment,
        forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
      },
    );
    const lineEntities = builtLines.map((built, index) => {
      const computed = totals.lines[index]!;

      return {
        ...built.entity,
        position: index,
        description: computed.description,
        quantity: computed.quantity,
        unitPriceNet: computed.unitPriceNet,
        taxCategory: computed.taxCategory,
        taxRate: computed.taxRate,
        lineNet: computed.lineNet,
        lineTax: computed.lineTax,
        lineGross: computed.lineGross,
      };
    });

    return {
      offerData: {
        userId: dto.userId,
        status: OfferStatus.DRAFT,
        currency: normalizeCurrency(dto.currency),
        subtotalNet: totals.subtotalNet,
        taxTotal: totals.taxTotal,
        totalGross: totals.totalGross,
        taxMode: taxContext.treatment.taxMode,
        taxCountryCode: taxContext.treatment.taxCountryCode,
        taxNote: taxContext.treatment.invoiceNote || null,
        einvoiceTaxCategoryCode: taxContext.treatment.einvoiceTaxCategoryCode,
        resolvedTaxRate: totals.resolvedTaxRate ?? null,
        buyerVatId: taxContext.buyerVatId,
        buyerCountry: taxContext.buyerCountry,
        buyerCustomerType: taxContext.buyerCustomerType,
        issuerCountry: taxContext.issuerCountry,
        issuerIsInEu: taxContext.treatment.issuerIsInEu,
        expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
        billToOpenPositions: dto.billToOpenPositions ?? false,
        ...buildOfferDraftDocumentTerms(dto),
        ...buildOfferDraftInvoicing(dto),
        note: normalizeDocumentNote(dto.note),
        ...customerReferencesFromPayload(dto.customerReferences),
        customerReferenceRequired: dto.customerReferenceRequired ?? false,
      },
      lineEntities,
      preparedLines: builtLines.flatMap((line) => (line.prepared ? [line.prepared] : [])),
    };
  }

  private async buildLine(
    userId: string,
    line: OfferLineInputDto,
    currency: string = DEFAULT_CURRENCY,
  ): Promise<BuiltOfferLine> {
    switch (line.lineType) {
      case OfferLineType.STANDARD:
        return this.buildStandardLine(line.payload as OfferStandardLineDto);
      case OfferLineType.ARTICLE:
        return this.buildArticleLine(line.payload as OfferArticleLineDto);
      case OfferLineType.PROJECT_TEMPLATE:
        return this.buildProjectTemplateLine(line.payload as OfferProjectTemplateLineDto);
      case OfferLineType.PLAN_TEMPLATE:
        return await this.buildPlanTemplateLine(userId, line.payload as OfferPlanTemplateLineDto, currency);
      default:
        throw new BadRequestException(`Unsupported offer line type: ${line.lineType as string}`);
    }
  }

  private buildStandardLine(payload: OfferStandardLineDto): BuiltOfferLine {
    return {
      taxInput: mapOfferStandardLineToTaxInput(payload),
      entity: {
        lineType: OfferLineType.STANDARD,
        description: payload.description,
        quantity: payload.quantity,
        unitLabel: payload.unitLabel ?? null,
        unitPriceNet: payload.unitPriceNet,
        taxCategory: payload.taxCategory ?? TaxCategory.STANDARD,
        scheduledAt: payload.scheduledAt ? new Date(payload.scheduledAt) : null,
        fulfillmentStatus: OfferFulfillmentStatus.PENDING,
      },
    };
  }

  private buildArticleLine(payload: OfferArticleLineDto): BuiltOfferLine {
    const standard = this.buildStandardLine(payload);

    return {
      ...standard,
      entity: { ...standard.entity, lineType: OfferLineType.ARTICLE, inventoryArticleId: payload.inventoryArticleId },
    };
  }

  private buildProjectTemplateLine(payload: OfferProjectTemplateLineDto): BuiltOfferLine {
    const { quantity, unitPriceNet, unitLabel } = resolveOfferProjectTemplateLinePricing(payload);

    return {
      taxInput: mapOfferProjectTemplateLineToTaxInput(payload),
      entity: {
        lineType: OfferLineType.PROJECT_TEMPLATE,
        description: payload.description,
        quantity,
        unitLabel,
        unitPriceNet,
        taxCategory: TaxCategory.STANDARD,
        scheduledAt: payload.scheduledAt ? new Date(payload.scheduledAt) : null,
        fulfillmentStatus: OfferFulfillmentStatus.PENDING,
        projectTemplatePayload: buildOfferProjectTemplatePayload(payload),
      },
    };
  }

  private async buildPlanTemplateLine(
    userId: string,
    payload: OfferPlanTemplateLineDto,
    currency: string = DEFAULT_CURRENCY,
  ): Promise<BuiltOfferLine> {
    // Customer cloud lines: forced by plans that require it, impossible for plans that prohibit it.
    const customerCloudMode = await this.subscriptionOrderPreparationService.customerCloudModeOf(payload.planId);
    const customerCloud =
      customerCloudMode === CustomerCloudAccountMode.REQUIRED ||
      (customerCloudMode === CustomerCloudAccountMode.OPTIONAL && payload.customerCloud === true);
    const requestedConfig = { ...(payload.requestedConfig ?? {}) };

    // The customer picks the account when accepting; an account in the request is never taken over.
    delete requestedConfig[CUSTOMER_CLOUD_ACCOUNT_CONFIG_KEY];

    const prepared = await this.subscriptionOrderPreparationService.prepareForUser(
      userId,
      {
        planId: payload.planId,
        requestedConfig,
        addonIds: payload.addonIds,
        addonConfigs: payload.addonConfigs,
        preferredAlternatives: payload.preferredAlternatives,
        autoBackorder: payload.autoBackorder,
        promotionCode: payload.promotionCode,
        promotionBenefitStartsAt: payload.promotionBenefitStartsAt,
      },
      {
        throwOnUnavailable: true,
        lineDescription: payload.description,
        allowInactivePlan: true,
        customerCloudPending: customerCloud,
      },
    );

    this.subscriptionOrderPreparationService.assertOfferable(prepared);

    const recommendedCloudAccountId = customerCloud
      ? await this.subscriptionOrderPreparationService.assertRecommendedCloudAccount(
          userId,
          prepared.plan,
          payload.recommendedCloudAccountId,
        )
      : null;
    const taxCategory = resolvePlanTaxCategory(prepared.plan);
    // Offers in the customer's (non-EUR) billing currency price the period in that currency (the subscription it
    // creates bills this price); the pricing snapshot (previews, totals) is in the offer currency too.
    const priced =
      currency === DEFAULT_CURRENCY
        ? null
        : await this.subscriptionOrderPreparationService.priceInCurrency(prepared, userId, currency);
    const periodUnitPriceNet = priced ? priced.periodUnitPriceNet : prepared.periodUnitPriceNet;
    const pricingSnapshot = priced ? priced.pricingSnapshot : prepared.pricingSnapshot;
    const startPrices = await this.subscriptionOrderPreparationService.startPricesForOffer(
      prepared,
      pricingSnapshot,
      currency,
      payload,
    );

    return {
      taxInput: mapOfferPlanTemplateLineToTaxInput(payload.description, periodUnitPriceNet, taxCategory),
      prepared,
      entity: {
        lineType: OfferLineType.PLAN_TEMPLATE,
        description: payload.description,
        quantity: 1,
        unitLabel: prepared.unitLabel,
        unitPriceNet: periodUnitPriceNet,
        taxCategory,
        scheduledAt: payload.scheduledAt ? new Date(payload.scheduledAt) : null,
        fulfillmentStatus: OfferFulfillmentStatus.PENDING,
        planId: prepared.plan.id,
        effectiveConfigSnapshot: prepared.effectiveConfig,
        addonConfigsSnapshot: prepared.addonConfigs ?? null,
        addonIds: prepared.addonIds,
        preferredAlternatives: payload.preferredAlternatives ?? null,
        // Customer cloud services are never backordered (no platform capacity involved).
        autoBackorder: customerCloud ? false : (payload.autoBackorder ?? false),
        customerCloud,
        recommendedCloudAccountId,
        promotionCode: payload.promotionCode?.trim() || null,
        pricingSnapshot: {
          ...pricingSnapshot,
          ...startPrices,
          // Shown again when the draft is edited.
          negotiatedStartPrices: {
            setupFeeNet: payload.setupFeeNet ?? null,
            firstPeriodNet: payload.firstPeriodNet ?? null,
          },
        },
        planNameSnapshot: prepared.planName,
        availabilityCheckedAt: prepared.availabilityCheckedAt,
      },
    };
  }

  private async mapListItems(offers: OfferEntity[]): Promise<AdminOfferListItemDto[]> {
    const customerNameById = await resolveCustomerNamesByUserId(
      this.customerProfilesRepository,
      offers.map((offer) => offer.userId),
    );

    return await Promise.all(offers.map((offer) => this.mapListItem(offer, customerNameById.get(offer.userId))));
  }

  private async mapListItem(offer: OfferEntity, customerName?: string): Promise<AdminOfferListItemDto> {
    const user = await this.usersRepository.findByIdForTenant(offer.userId);

    return {
      id: offer.id,
      userId: offer.userId,
      userEmail: user?.email,
      customerName,
      offerNumber: offer.offerNumber ?? null,
      status: offer.status,
      currency: offer.currency,
      totalGross: Number(offer.totalGross),
      expiresAt: offer.expiresAt?.toISOString() ?? null,
      createdAt: offer.createdAt.toISOString(),
      updatedAt: offer.updatedAt.toISOString(),
      ...offerCapabilityFlags(offer),
      ...offerDeliveryFields(offer),
      ...offerResponseFlags(offer),
      ...offerConfirmationFields(offer),
      ...offerCustomerReferenceFields(offer),
    };
  }

  private async mapDetail(offer: OfferEntity): Promise<AdminOfferDetailResponseDto> {
    const lines = offer.lineItems ?? (await this.offerLineItemsRepository.findByOfferId(offer.id));

    return {
      ...(await this.mapListItem(offer)),
      subtotalNet: Number(offer.subtotalNet),
      taxTotal: Number(offer.taxTotal),
      billToOpenPositions: offer.billToOpenPositions,
      lineItems: lines.map((line) => mapOfferLineItemToResponse(line, { includeInternal: true })),
      taxMode: offer.taxMode ?? null,
      taxNote: offer.taxNote ?? null,
      ...mapAdminOfferDocumentTerms(offer, this.documentTermsConfig),
      note: offer.note ?? null,
      ...mapAdminOfferInvoicing(offer, this.offerInvoicingConfig),
      heldInvoices:
        offer.status === OfferStatus.ACCEPTED && this.offerInvoiceReleaseService
          ? (await this.offerInvoiceReleaseService.listHeld(offer.id)).map(mapHeldOfferInvoice)
          : [],
    };
  }

  private requireOfferConfirmationService(): OfferConfirmationService {
    if (!this.offerConfirmationService) {
      throw new Error('OfferConfirmationService is not available');
    }

    return this.offerConfirmationService;
  }

  private requireOfferInvoiceReleaseService(): OfferInvoiceReleaseService {
    if (!this.offerInvoiceReleaseService) {
      throw new Error('OfferInvoiceReleaseService is not available');
    }

    return this.offerInvoiceReleaseService;
  }

  private requireOfferResponseService(): OfferResponseService {
    if (!this.offerResponseService) {
      throw new Error('OfferResponseService is not available');
    }

    return this.offerResponseService;
  }

  private async assertUserExists(userId: string): Promise<void> {
    const user = await this.usersRepository.findByIdForTenant(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }
  }

  /** The customer's billing currency (EUR without the currency service). */
  private async customerBillingCurrency(userId: string): Promise<string> {
    return normalizeCurrency(await this.customerCurrencyService?.resolve(userId));
  }

  /**
   * Stored drafts (e.g. from before the currency check) must not be sent when a non-EUR offer has plan template lines
   * or bills to open positions: both would book offer-currency amounts as EUR.
   */
  private async assertStoredOfferCurrencySupported(id: string): Promise<void> {
    const offer = await this.offersRepository.findByIdOrThrow(id, true);
    const lines = offer.lineItems ?? (await this.offerLineItemsRepository.findByOfferId(id));

    assertOfferCurrencySupported(
      offer.currency,
      offer.billToOpenPositions,
      lines.map((line) => line.lineType),
      await this.customerBillingCurrency(offer.userId),
    );
  }

  private assertHasLines(lineItems: OfferLineInputDto[]): void {
    if (!lineItems.length) {
      throw new BadRequestException('Offer must contain at least one line item');
    }
  }
}
