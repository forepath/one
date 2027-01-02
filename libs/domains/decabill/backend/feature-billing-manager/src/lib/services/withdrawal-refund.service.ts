import {
  AUDIT_LOGS,
  type AuditLogsApi,
  ISSUER_PROFILES,
  type IssuerProfilesApi,
  OUTPUT_LANGUAGE,
  type OutputLanguageApi,
} from '@decabill/platform-api';
import { CUSTOMERS, type CustomersApi } from '@decabill/profiles-api';
import {
  OSS_THRESHOLD,
  type OssThresholdApi,
  TAX_CALCULATION,
  TAX_CONTEXT,
  type TaxCalculationApi,
  TaxCategory,
  type TaxContextApi,
  invoiceCountsTowardOssLedger,
} from '@decabill/tax-currency-api';
import {
  DEFAULT_CURRENCY,
  minBillableAmount,
  normalizeCurrency,
  openPositionCurrency,
  roundCurrencyAmount,
} from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { ACCOUNTING_POSTING_PORT, type AccountingPostingPort } from '../accounting/ports/accounting-posting.port';
import { planPricingViewFor } from '../catalog/utils/customer-cloud-pricing.utils';
import { resolveSubscriptionBillingBaseOverride } from '../catalog/utils/period-price.utils';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { SettlementDocumentType, SettlementSource, SettlementType } from '../constants/settlement.constants';
import type { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { OpenPositionEntity } from '../entities/open-position.entity';
import { PaymentRefundStatus } from '../entities/payment-refund.entity';
import { BillingIntervalType } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { InvoicesEmailsService } from '../notifications/invoices/invoices-emails.service';
import { InvoicesEventsService } from '../notifications/invoices/invoices-events.service';
import { PaymentsEventsService } from '../notifications/payments/payments-events.service';
import { PaymentProcessorFactory } from '../payment-processors/payment-processor.factory';
import { InvoiceCreditDocumentsRepository } from '../repositories/invoice-credit-documents.repository';
import { InvoiceLineItemsRepository } from '../repositories/invoice-line-items.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { PaymentAttemptsRepository } from '../repositories/payment-attempts.repository';
import { PaymentRefundsRepository } from '../repositories/payment-refunds.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { ignoreProviderPriceUnavailable } from '../servers/utils/provider-price.utils';
import { recordDocumentIssued } from '../utils/billing-metrics.utils';
import { chargedUnits, unusedPeriodAmount } from '../utils/billing-proration.util';
import { creditFromInvoiceSnapshot, creditedNetOf } from '../utils/credit-snapshot.util';
import { subscriptionStartedAt } from '../utils/first-billing-period.util';
import { addonRatedPrice, firstRateAdjustment, subscriptionFirstRate } from '../utils/first-rate.util';
import { customerLineLanguage, lineText } from '../utils/line-text.util';
import { subscriptionPlan } from '../utils/plan-commercial-pricing.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { extractSubscriptionCurrencyPricing } from '../utils/subscription-currency-pricing.util';

import { DocumentSettlementService } from './document-settlement.service';
import { documentLanguageOf } from './invoice-pdf-amount.util';
import { InvoicePdfService } from './invoice-pdf.service';
import { resolveInvoicingPeriod } from './invoicing-period.util';
import { PricingService } from './pricing.service';
import { PromotionApplicationService } from './promotion-application.service';
import { ProviderServerTypesService } from './provider-server-types.service';
import { resolvePurchaseOrderReference } from './purchase-order-reference.util';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';

/** `billing_open_positions.adjustment_kind` of a refund taken off corrections that were not invoiced yet. */
export const WITHDRAWAL_CREDIT_KIND = 'withdrawal_credit';

const later = (left: Date, right: Date) => (left > right ? left : right);

export type PaymentRefundOutcome = 'not_applicable' | 'pending' | 'succeeded' | 'failed';

export interface WithdrawalRefundResult {
  refundNet?: number;
  refundGross?: number;
  creditNoteNumber?: string;
  paymentRefundStatus: PaymentRefundOutcome;
}

@Injectable()
export class WithdrawalRefundService {
  private readonly logger = new Logger(WithdrawalRefundService.name);

  constructor(
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly pricingService: PricingService,
    @Inject(TAX_CALCULATION) private readonly taxCalculationService: TaxCalculationApi,
    @Inject(TAX_CONTEXT) private readonly invoiceTaxContextService: TaxContextApi,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly invoiceLineItemsRepository: InvoiceLineItemsRepository,
    private readonly invoiceCreditDocumentsRepository: InvoiceCreditDocumentsRepository,
    private readonly paymentAttemptsRepository: PaymentAttemptsRepository,
    private readonly paymentRefundsRepository: PaymentRefundsRepository,
    private readonly paymentProcessorFactory: PaymentProcessorFactory,
    @Inject(CUSTOMERS) private readonly customerProfilesRepository: CustomersApi,
    @Inject(ISSUER_PROFILES) private readonly billingIssuerConfig: IssuerProfilesApi,
    private readonly invoicePdfService: InvoicePdfService,
    private readonly billingEmailPublisher: InvoicesEmailsService,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    private readonly dataSource: DataSource,
    private readonly documentSettlementService: DocumentSettlementService,
    @Optional() private readonly billingNotificationPublisher?: InvoicesEventsService,
    @Optional() private readonly paymentEvents?: PaymentsEventsService,
    @Optional() @Inject(ACCOUNTING_POSTING_PORT) private readonly postingPort?: AccountingPostingPort,
    @Optional() @Inject(OSS_THRESHOLD) private readonly ossThresholdService?: OssThresholdApi,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
    @Optional() private readonly subscriptionAddonsRepository?: SubscriptionAddonsRepository,
    @Optional() private readonly promotions?: PromotionApplicationService,
    @Optional() private readonly openPositionsRepository?: OpenPositionsRepository,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly languages?: OutputLanguageApi,
  ) {}

  /**
   * Display estimate (subscription views, withdrawal confirmation): `undefined` when the price cannot be determined
   * right now (provider catalog unreadable, missing exchange rate). The refund itself ({@link
   * applyProvisionedWithdrawalRefund}) still fails loudly.
   */
  async estimateRefundGross(subscription: SubscriptionEntity, undelivered = false): Promise<number | undefined> {
    const plan = await this.servicePlansRepository.findByIdOrThrow(subscription.planId);
    const amounts = await this.calculateRefundAmounts(
      subscription,
      new Date(),
      undelivered || plan.billingIntervalType === BillingIntervalType.ONCE,
    ).catch(ignoreProviderPriceUnavailable);
    const setupGross = await this.estimateSetupFeesGross(subscription);

    return amounts || setupGross > 0
      ? roundCurrencyAmount((amounts?.refundGross ?? 0) + setupGross, subscription.currency)
      : undefined;
  }

  /**
   * Gives the setup fees of a withdrawn subscription back in full: not invoiced yet: dropped; invoiced: credited on
   * their invoice. Safe to repeat.
   */
  async refundSetupFees(subscription: SubscriptionEntity, withdrawnAt: Date): Promise<void> {
    for (const { position, invoice } of await this.setupFees(subscription)) {
      if (!position.invoiceRefId) {
        await this.openPositionsRepository?.deleteUnbilled(position.id);
        continue;
      }

      const sourceRef = `withdrawal_setup:${position.id}`;

      if (!invoice || (await this.invoiceCreditDocumentsRepository.findBySourceRef(sourceRef))) {
        continue;
      }

      await this.creditInvoice(
        subscription,
        invoice,
        Number(position.adjustmentNet),
        withdrawnAt,
        'setupFeeRefund',
        sourceRef,
      );
    }
  }

  private async estimateSetupFeesGross(subscription: SubscriptionEntity): Promise<number> {
    let gross = 0;

    for (const { position, invoice } of await this.setupFees(subscription)) {
      if (invoice) {
        gross += (await this.capToInvoice(invoice, Number(position.adjustmentNet))).refundGross;
      }
    }

    return gross;
  }

  /** Setup fees with the invoice they are on (null: not invoiced, or the invoice was voided). */
  private async setupFees(
    subscription: SubscriptionEntity,
  ): Promise<Array<{ position: OpenPositionEntity; invoice: InvoiceEntity | null }>> {
    const positions = (await this.openPositionsRepository?.findSetupFees(subscription.id)) ?? [];

    return await Promise.all(
      positions.map(async (position) => {
        const invoice = position.invoiceRefId ? await this.invoicesRepository.findById(position.invoiceRefId) : null;
        const voided = !invoice?.invoiceNumber || invoice.status === InvoiceStatus.VOID;

        return { position, invoice: voided ? null : invoice };
      }),
    );
  }

  async applyProvisionedWithdrawalRefund(
    subscription: SubscriptionEntity,
    withdrawnAt: Date,
    /** The service was never delivered, or a one-time plan was withdrawn: the whole invoiced price is given back. */
    wholePrice = false,
  ): Promise<WithdrawalRefundResult> {
    const sourceRef = `withdrawal:${subscription.id}:${withdrawnAt.getTime()}`;
    const amounts = await this.calculateRefundAmounts(subscription, withdrawnAt, wholePrice);

    if (!amounts) {
      return { paymentRefundStatus: 'not_applicable' };
    }

    const periodInvoice = await this.invoicesRepository.findLatestBillableBySubscription(subscription.id);

    if (!periodInvoice?.invoiceNumber) {
      return {
        refundNet: amounts.refundNet,
        refundGross: amounts.refundGross,
        paymentRefundStatus: 'not_applicable',
      };
    }

    // The invoice of the period first. A price increase after it was charged separately: what is left is credited on
    // the invoices of such corrections, and taken off the ones that still wait for their invoice.
    const corrections = await this.invoicesRepository.findBillableWithCorrections(
      subscription.id,
      subscription.currentPeriodStart ?? subscription.createdAt,
    );
    const invoices = [periodInvoice, ...corrections.filter(({ id }) => id !== periodInvoice.id)];
    const results: WithdrawalRefundResult[] = [];
    let left = amounts.refundNet;

    for (const [index, invoice] of invoices.entries()) {
      if (left < minBillableAmount(invoice.currency)) {
        break;
      }

      const ref = index === 0 ? sourceRef : `${sourceRef}:${index}`;
      // The job runs again when a later step failed: the credit exists already.
      const existing = await this.invoiceCreditDocumentsRepository.findBySourceRef(ref);

      if (existing) {
        this.logger.warn(`Withdrawal of subscription ${subscription.id} was credited before; not credited again`);
        left -= Number(existing.creditNet ?? 0);
        continue;
      }

      const result = await this.creditInvoice(
        subscription,
        invoice,
        left,
        withdrawnAt,
        wholePrice ? 'withdrawnPrice' : 'unusedPeriod',
        ref,
      );

      if (result) {
        left -= result.refundNet ?? 0;
        results.push(result);
      }
    }

    await this.reduceUnbilledCorrections(subscription, left, withdrawnAt, sourceRef);

    return combinedRefund(results);
  }

  /** Takes a refund that no invoice can carry off the corrections that still wait for their invoice (never more). */
  private async reduceUnbilledCorrections(
    subscription: SubscriptionEntity,
    refundNet: number,
    at: Date,
    sourceRef: string,
  ): Promise<void> {
    const minimum = minBillableAmount(subscription.currency);
    const ref = `${sourceRef}:rest`;

    if (!this.openPositionsRepository || refundNet < minimum) {
      return;
    }

    if (await this.openPositionsRepository.findBySourceRef(ref)) {
      return;
    }

    const net = roundCurrencyAmount(
      Math.min(refundNet, await this.openPositionsRepository.sumUnbilledCorrections(subscription.id)),
      normalizeCurrency(subscription.currency),
    );

    if (net < minimum) {
      return;
    }

    await this.openPositionsRepository.createUniqueBySourceRef({
      subscriptionId: subscription.id,
      userId: subscription.userId,
      // Printed on the customer's next invoice: in the customer's language.
      description: lineText(await customerLineLanguage(this.languages, subscription.userId), 'unusedPeriod', {
        number: subscription.number,
      }),
      billUntil: at,
      skipIfNoBillableAmount: true,
      adjustmentNet: (-net).toFixed(4),
      adjustmentKind: WITHDRAWAL_CREDIT_KIND,
      sourceRef: ref,
      ...openPositionCurrency(subscription.currency),
    });
  }

  /** Issues one credit note, never more than the invoice has left; undefined when nothing is left on it. */
  private async creditInvoice(
    subscription: SubscriptionEntity,
    invoice: InvoiceEntity,
    refundNet: number,
    withdrawnAt: Date,
    textKey: 'withdrawnPrice' | 'unusedPeriod' | 'setupFeeRefund',
    sourceRef: string,
  ): Promise<WithdrawalRefundResult | undefined> {
    // Credit from the invoice that was actually issued (its tax snapshot).
    const snapshotAmounts = await this.capToInvoice(invoice, refundNet);

    if (snapshotAmounts.refundGross < minBillableAmount(invoice.currency)) {
      return undefined;
    }

    const suffix = `${withdrawnAt.getTime().toString(36)}${textKey === 'setupFeeRefund' ? `-${sourceRef.slice(-6)}` : ''}`;
    // The credit note is in the language of the invoice it corrects (its line text too).
    const lineDescription = lineText(documentLanguageOf(invoice), textKey, {
      number: subscription.number,
    });
    const buyer = await this.customerProfilesRepository.findByUserId(subscription.userId);

    if (!buyer) {
      throw new Error('Customer profile not found for withdrawal refund');
    }

    const issuer = this.billingIssuerConfig.getConfig();
    const plan = subscriptionPlan(await this.servicePlansRepository.findByIdOrThrow(subscription.planId), subscription);
    const taxCategory = resolvePlanTaxCategory(plan);
    const purchaseOrderReference = resolvePurchaseOrderReference(subscription.number, subscription.id);
    const invoicingPeriod = resolveInvoicingPeriod(invoice, subscription, plan);
    const { storageKey, documentNumber } = await this.invoicePdfService.generatePartialCreditDocumentAndStore(
      invoice,
      withdrawnAt,
      issuer,
      buyer,
      purchaseOrderReference,
      invoicingPeriod,
      snapshotAmounts.refundNet,
      snapshotAmounts.refundGross,
      lineDescription,
      suffix,
      taxCategory,
    );
    const settled = await this.dataSource.transaction(async (manager) => {
      const credit = await this.invoiceCreditDocumentsRepository.create(
        {
          invoiceId: invoice.id,
          documentNumber,
          creditNet: snapshotAmounts.refundNet,
          creditGross: snapshotAmounts.refundGross,
          creditTax: Math.round((snapshotAmounts.refundGross - snapshotAmounts.refundNet) * 100) / 100,
          taxRate: snapshotAmounts.taxRate,
          pdfStorageKey: storageKey,
          // Credit notes are in the language of the invoice they correct.
          language: documentLanguageOf(invoice),
          reason: 'withdrawal',
          withdrawnAt,
          taxCategory,
          description: lineDescription,
          sourceRef,
          settlementComplete: true,
        },
        manager,
      );

      await this.postingPort?.onCreditDocumentCreated(manager, credit.id);

      return await this.documentSettlementService.apply(
        {
          documentType: SettlementDocumentType.INVOICE,
          documentId: invoice.id,
          type: SettlementType.CREDIT,
          amount: snapshotAmounts.refundGross,
          currency: invoice.currency,
          occurredAt: withdrawnAt,
          source: SettlementSource.CREDIT_DOCUMENT,
          sourceRef: `credit:${credit.id}`,
          creditDocumentId: credit.id,
        },
        manager,
      );
    });

    await this.reverseOssShare(invoice, snapshotAmounts.refundNet);
    await this.billingEmailPublisher.publishPartialCreditDocument(
      invoice,
      storageKey,
      documentNumber,
      snapshotAmounts.refundGross,
    );
    this.billingNotificationPublisher?.publishInvoice('invoice.settlement_recorded', settled.document as InvoiceEntity);
    recordDocumentIssued('credit_document');
    this.billingNotificationPublisher?.publish(
      'credit_note.created',
      {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        creditNoteNumber: documentNumber,
        creditNet: snapshotAmounts.refundNet,
        creditGross: snapshotAmounts.refundGross,
        reason: 'withdrawal',
      },
      invoice.userId,
    );

    let paymentRefundStatus: PaymentRefundOutcome = 'not_applicable';
    // Customer credit left after the credit note (negative balance) is paid back through the processor.
    const customerCredit = Math.max(0, -Number(settled.document.balanceDue));
    const refundPaymentAmount = roundCurrencyAmount(
      Math.min(snapshotAmounts.refundGross, customerCredit),
      invoice.currency,
    );

    if (refundPaymentAmount >= minBillableAmount(invoice.currency)) {
      paymentRefundStatus = await this.attemptPaymentRefund(invoice, refundPaymentAmount, withdrawnAt);
    }

    if (settled.becameSettled) {
      const finalInvoice = await this.invoicesRepository.findById(invoice.id);

      if (finalInvoice) {
        this.billingNotificationPublisher?.publishInvoice(
          finalInvoice.status === InvoiceStatus.PAID ? 'invoice.paid' : 'invoice.credited',
          finalInvoice,
        );
      }
    }

    await this.auditLog.log({
      process: 'subscription.withdraw.refund',
      level: 'info',
      message: 'Applied withdrawal partial refund',
      userId: subscription.userId,
      invoiceId: invoice.id,
      context: {
        subscriptionId: subscription.id,
        refundNet: snapshotAmounts.refundNet,
        refundGross: snapshotAmounts.refundGross,
        creditNoteNumber: documentNumber,
        paymentRefundStatus,
      },
    });

    return {
      refundNet: snapshotAmounts.refundNet,
      refundGross: snapshotAmounts.refundGross,
      creditNoteNumber: documentNumber,
      paymentRefundStatus,
    };
  }

  /**
   * Re-prices the credit with the original invoice's tax snapshot (rate of the matching line, or no VAT for
   * zero-rated modes) and caps it at the invoiced net, so a credit never exceeds what was charged.
   */
  /** Credit notes reduce the OSS cross-border B2C total the invoice added. */
  /**
   * Statutory withdrawal of an article order whose invoice was paid (fully or in part) before fulfilment started:
   * the whole invoice is credited (one credit note per tax rate, mirroring the invoice's lines incl. discounts, its
   * tax snapshot) and the customer credit that results is refunded through the payment processor, like the partial
   * credit of a plan withdrawal.
   *
   * @param taxCategoryByArticle Tax category of the order's articles (invoice lines only carry the rate).
   */
  async applyArticleOrderWithdrawalCredit(params: {
    invoice: InvoiceEntity;
    orderId: string;
    orderNumber: string;
    taxCategoryByArticle: Map<string, TaxCategory>;
    withdrawnAt: Date;
    /** Only these lines (default: the whole invoice), e.g. the shipping lines of a withdrawn subscription. */
    lineFilter?: (line: InvoiceLineItemEntity) => boolean;
    /** What is credited: an article order (default) or the shipping of a withdrawn subscription. */
    subject?: 'article_order' | 'subscription_shipping';
    /** Tax category of the credited lines when no article tells it (subscription shipping: the plan's). */
    fallbackTaxCategory?: TaxCategory;
  }): Promise<WithdrawalRefundResult & { creditNoteNumbers: string[] }> {
    const { invoice, withdrawnAt } = params;
    const shipping = params.subject === 'subscription_shipping';

    if (!invoice.invoiceNumber) {
      return { paymentRefundStatus: 'not_applicable', creditNoteNumbers: [] };
    }

    const lines = (await this.invoiceLineItemsRepository.findByInvoiceId(invoice.id)).filter(
      (line) => !params.lineFilter || params.lineFilter(line),
    );

    if (lines.length === 0) {
      return { paymentRefundStatus: 'not_applicable', creditNoteNumbers: [] };
    }

    const groups = new Map<number, { net: number; tax: number; category: TaxCategory | null }>();

    for (const line of lines) {
      const rate = Number(line.taxRate ?? 0);
      const group = groups.get(rate) ?? { net: 0, tax: 0, category: null };
      const category = line.inventoryArticleId ? params.taxCategoryByArticle.get(line.inventoryArticleId) : undefined;

      group.net += Number(line.lineNet ?? 0);
      group.tax += Number(line.lineTax ?? 0);
      group.category = group.category ?? category ?? null;
      groups.set(rate, group);
    }

    const buyer = await this.customerProfilesRepository.findByUserId(invoice.userId);

    if (!buyer) {
      throw new Error('Customer profile not found for withdrawal refund');
    }

    const issuer = this.billingIssuerConfig.getConfig();
    const purchaseOrderReference = resolvePurchaseOrderReference(params.orderNumber, params.orderId);
    const invoicingPeriod = resolveInvoicingPeriod(invoice);
    const creditNoteNumbers: string[] = [];
    let creditedNet = 0;
    let creditedGross = 0;
    let settled: Awaited<ReturnType<DocumentSettlementService['apply']>> | null = null;
    let index = 0;

    for (const [rate, group] of [...groups.entries()].sort((a, b) => b[0] - a[0])) {
      const net = roundCurrencyAmount(group.net, invoice.currency);
      const gross = roundCurrencyAmount(group.net + group.tax, invoice.currency);

      if (net <= 0 || gross <= 0) {
        continue;
      }

      const taxCategory = group.category ?? params.fallbackTaxCategory ?? TaxCategory.STANDARD;
      const suffix = `${withdrawnAt.getTime().toString(36)}${index > 0 ? `-${index}` : ''}`;
      const description = lineText(documentLanguageOf(invoice), shipping ? 'orderShippingRefund' : 'orderWithdrawal', {
        number: params.orderNumber,
      });

      index += 1;

      const { storageKey, documentNumber } = await this.invoicePdfService.generatePartialCreditDocumentAndStore(
        invoice,
        withdrawnAt,
        issuer,
        buyer,
        purchaseOrderReference,
        invoicingPeriod,
        net,
        gross,
        description,
        suffix,
        taxCategory,
      );
      const sourceRef = `withdrawal:${shipping ? 'shipping' : 'order'}:${params.orderId}:${withdrawnAt.getTime()}:${rate}`;

      settled = await this.dataSource.transaction(async (manager) => {
        const credit = await this.invoiceCreditDocumentsRepository.create(
          {
            invoiceId: invoice.id,
            documentNumber,
            creditNet: net,
            creditGross: gross,
            creditTax: roundCurrencyAmount(gross - net, invoice.currency),
            taxRate: rate,
            pdfStorageKey: storageKey,
            // Credit notes are in the language of the invoice they correct.
            language: documentLanguageOf(invoice),
            reason: 'withdrawal',
            withdrawnAt,
            taxCategory,
            description,
            sourceRef,
            settlementComplete: true,
          },
          manager,
        );

        await this.postingPort?.onCreditDocumentCreated(manager, credit.id);

        return await this.documentSettlementService.apply(
          {
            documentType: SettlementDocumentType.INVOICE,
            documentId: invoice.id,
            type: SettlementType.CREDIT,
            amount: gross,
            currency: invoice.currency,
            occurredAt: withdrawnAt,
            source: SettlementSource.CREDIT_DOCUMENT,
            sourceRef: `credit:${credit.id}`,
            creditDocumentId: credit.id,
          },
          manager,
        );
      });

      await this.reverseOssShare(invoice, net);
      await this.billingEmailPublisher.publishPartialCreditDocument(invoice, storageKey, documentNumber, gross);
      this.billingNotificationPublisher?.publishInvoice(
        'invoice.settlement_recorded',
        settled.document as InvoiceEntity,
      );
      recordDocumentIssued('credit_document');
      this.billingNotificationPublisher?.publish(
        'credit_note.created',
        {
          invoiceId: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          creditNoteNumber: documentNumber,
          creditNet: net,
          creditGross: gross,
          reason: 'withdrawal',
        },
        invoice.userId,
      );
      creditNoteNumbers.push(documentNumber);
      creditedNet += net;
      creditedGross += gross;
    }

    if (!settled) {
      return { paymentRefundStatus: 'not_applicable', creditNoteNumbers };
    }

    let paymentRefundStatus: PaymentRefundOutcome = 'not_applicable';
    // What the customer paid comes back through the processor (the credit leaves a negative balance).
    const customerCredit = Math.max(0, -Number(settled.document.balanceDue));
    const refundPaymentAmount = roundCurrencyAmount(Math.min(creditedGross, customerCredit), invoice.currency);

    if (refundPaymentAmount >= minBillableAmount(invoice.currency)) {
      paymentRefundStatus = await this.attemptPaymentRefund(invoice, refundPaymentAmount, withdrawnAt);
    }

    if (settled.becameSettled) {
      const finalInvoice = await this.invoicesRepository.findById(invoice.id);

      if (finalInvoice) {
        this.billingNotificationPublisher?.publishInvoice(
          finalInvoice.status === InvoiceStatus.PAID ? 'invoice.paid' : 'invoice.credited',
          finalInvoice,
        );
      }
    }

    await this.auditLog.log({
      process: shipping ? 'subscription.withdraw.shipping_refund' : 'article_order.withdraw.refund',
      level: 'info',
      message: shipping
        ? 'Credited the shipping of a withdrawn subscription'
        : 'Credited the invoice of a withdrawn article order',
      userId: invoice.userId,
      invoiceId: invoice.id,
      context: {
        ...(shipping ? { subscriptionId: params.orderId } : { articleOrderId: params.orderId }),
        refundNet: roundCurrencyAmount(creditedNet, invoice.currency),
        refundGross: roundCurrencyAmount(creditedGross, invoice.currency),
        creditNoteNumbers,
        paymentRefundStatus,
      },
    });

    return {
      refundNet: roundCurrencyAmount(creditedNet, invoice.currency),
      refundGross: roundCurrencyAmount(creditedGross, invoice.currency),
      creditNoteNumber: creditNoteNumbers[0],
      creditNoteNumbers,
      paymentRefundStatus,
    };
  }

  private async reverseOssShare(invoice: InvoiceEntity, creditNet: number): Promise<void> {
    if (this.ossThresholdService && invoice.issuedAt && invoiceCountsTowardOssLedger(invoice)) {
      await this.ossThresholdService.reverseCrossBorderB2cNet({
        netAmount: creditNet,
        currency: invoice.currency,
        invoiceId: invoice.id,
        at: new Date(invoice.issuedAt),
      });
    }
  }

  private async capToInvoice(
    invoice: InvoiceEntity,
    refundNet: number,
  ): Promise<{ refundNet: number; refundGross: number; taxRate: number }> {
    const lines = await this.invoiceLineItemsRepository.findByInvoiceId(invoice.id);
    const credit = creditFromInvoiceSnapshot(
      invoice,
      lines,
      refundNet,
      creditedNetOf(await this.invoiceCreditDocumentsRepository.findByInvoiceId(invoice.id)),
    );

    return { refundNet: credit.net, refundGross: credit.gross, taxRate: credit.taxRate };
  }

  private async calculateRefundAmounts(
    subscription: SubscriptionEntity,
    withdrawnAt: Date,
    wholePrice = false,
  ): Promise<{ refundNet: number; refundGross: number } | undefined> {
    const plan = planPricingViewFor(
      subscriptionPlan(await this.servicePlansRepository.findByIdOrThrow(subscription.planId), subscription),
      subscription.priceVariant,
    );
    const oneTime = plan.billingIntervalType === BillingIntervalType.ONCE;
    const periodStart = subscription.currentPeriodStart ?? subscription.createdAt;
    const unusedFrom = wholePrice ? periodStart : withdrawnAt;
    const periodEnd = subscription.currentPeriodEnd ?? unusedFrom;

    // Billed afterwards: the running period was never invoiced. One-time plans have no unused time: all or nothing.
    if (oneTime ? !wholePrice : plan.billInAdvance !== true || unusedFrom >= periodEnd) {
      return undefined;
    }

    const items = await this.subscriptionItemsRepository.findBySubscription(subscription.id);
    const basePriceOverride = await resolveSubscriptionBillingBaseOverride(
      items,
      plan,
      this.providerServerTypesService,
    );
    // The refund is in the subscription currency (the currency its period invoices are in).
    const currency = normalizeCurrency(subscription.currency);
    const periodPrice =
      currency === DEFAULT_CURRENCY || !this.subscriptionCurrencyPricing
        ? this.pricingService.calculate(plan, basePriceOverride).totalPrice
        : await this.subscriptionCurrencyPricing.planPeriodNet({
            currency,
            plan,
            eurBase: basePriceOverride,
            snapshot: extractSubscriptionCurrencyPricing(items),
          });
    // The period was invoiced with its add-ons, less the promotions of that invoice.
    const addons = (await this.subscriptionAddonsRepository?.findBillableBySubscriptionId(subscription.id)) ?? [];
    const fullPrice = addons.reduce(
      (sum, addon) => sum + Math.max(0, Number(addon.unitPriceSnapshot ?? 0) || 0),
      periodPrice,
    );
    // The time of a first rate is given back at the price it was charged at.
    const ratedPrices = [
      { regularNet: periodPrice, rate: subscriptionFirstRate(plan, subscription) },
      ...addons.map((row) => addonRatedPrice(plan, subscription, row)),
    ];
    const startAdjustment = (from: Date) =>
      ratedPrices.reduce(
        (sum, { regularNet, rate }) => sum + firstRateAdjustment(plan, subscription, rate, regularNet, from, periodEnd),
        0,
      );
    const invoice = await this.invoicesRepository.findLatestBillableBySubscription(subscription.id);

    if (wholePrice && !invoice) {
      return undefined;
    }

    // The invoice may charge earlier periods as well (its promotions discounted all of them).
    const servicePeriodStart = invoice?.servicePeriodStart ? new Date(invoice.servicePeriodStart) : periodStart;
    const startedAt = subscriptionStartedAt(subscription) ?? periodStart;
    const invoicedFrom = servicePeriodStart < periodStart ? later(servicePeriodStart, startedAt) : periodStart;
    const discountShare =
      invoice && this.promotions
        ? await this.promotions.invoicedDiscountShare({
            invoiceId: invoice.id,
            subscriptionId: subscription.id,
            chargedNet: oneTime
              ? fullPrice
              : fullPrice * chargedUnits(plan, subscription, invoicedFrom, periodEnd) + startAdjustment(invoicedFrom),
            from: unusedFrom,
            until: periodEnd,
            currency,
          })
        : 0;
    const refundNet =
      (oneTime
        ? fullPrice
        : unusedPeriodAmount(plan, subscription, fullPrice, unusedFrom) + startAdjustment(unusedFrom)) *
      (1 - discountShare);

    if (refundNet < minBillableAmount(currency)) {
      return undefined;
    }

    const roundedNet = roundCurrencyAmount(refundNet, currency);
    const taxCategory = resolvePlanTaxCategory(plan);
    const taxContext = await this.invoiceTaxContextService.resolveForUser(subscription.userId);
    const totals = this.taxCalculationService.computeLines(
      [
        {
          description: 'Unused subscription period',
          quantity: 1,
          unitPriceNet: roundedNet,
          taxCategory,
        },
      ],
      {
        taxTreatment: taxContext.treatment,
        forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
      },
    );

    return { refundNet: roundedNet, refundGross: totals.totalGross };
  }

  private async attemptPaymentRefund(
    invoice: { id: string; externalPaymentId?: string; paymentProcessor?: string; currency: string },
    amount: number,
    withdrawnAt: Date,
  ): Promise<PaymentRefundOutcome> {
    const processorType = invoice.paymentProcessor ?? process.env.BILLING_DEFAULT_PAYMENT_PROCESSOR ?? 'stripe';
    const checkoutSessionId = invoice.externalPaymentId;
    const attempt = await this.paymentAttemptsRepository.findLatestSucceededByInvoiceId(invoice.id);
    // Prefer the payment that actually succeeded (auto charges store a PaymentIntent, checkouts a session).
    const externalId = attempt?.externalId ?? checkoutSessionId;

    if (!externalId) {
      this.logger.warn(`No checkout session found for invoice ${invoice.id}; skipping payment refund`);

      return 'failed';
    }

    const refundRecord = await this.paymentRefundsRepository.create({
      invoiceId: invoice.id,
      amount,
      currency: invoice.currency,
      processor: processorType,
      reason: 'withdrawal',
    });

    try {
      const processor = this.paymentProcessorFactory.getProcessor(processorType);
      const result = await processor.refundPayment({
        externalCheckoutSessionId: externalId,
        amount,
        currency: invoice.currency,
        idempotencyKey: `withdraw-refund-${invoice.id}-${withdrawnAt.getTime()}`,
      });

      await this.paymentRefundsRepository.update(refundRecord.id, {
        status: PaymentRefundStatus.SUCCEEDED,
        externalRefundId: result.externalRefundId,
      });
      await this.documentSettlementService.apply({
        documentType: SettlementDocumentType.INVOICE,
        documentId: invoice.id,
        type: SettlementType.REFUND,
        amount,
        currency: invoice.currency,
        occurredAt: new Date(),
        source: SettlementSource.PROCESSOR_WEBHOOK,
        sourceRef: `refund:${refundRecord.id}`,
        processor: processorType,
        externalId: result.externalRefundId,
        paymentRefundId: refundRecord.id,
      });
      this.paymentEvents?.publishPayment(
        'payment.refunded',
        (await this.invoicesRepository.findById(invoice.id)) ?? (invoice as InvoiceEntity),
        { processor: processorType, externalRefundId: result.externalRefundId, amount },
      );

      return 'succeeded';
    } catch (error) {
      this.logger.error(`Payment refund failed for invoice ${invoice.id}: ${(error as Error).message}`);

      await this.paymentRefundsRepository.update(refundRecord.id, {
        status: PaymentRefundStatus.FAILED,
      });

      return 'failed';
    }
  }
}

/** Several credit notes of one refund as one result; a failed payment refund is reported before the others. */
function combinedRefund(results: WithdrawalRefundResult[]): WithdrawalRefundResult {
  const [first, ...others] = results;

  if (!first) {
    return { paymentRefundStatus: 'not_applicable' };
  }

  return others.reduce<WithdrawalRefundResult>(
    (sum, result) => ({
      ...sum,
      refundNet: roundMoney((sum.refundNet ?? 0) + (result.refundNet ?? 0)),
      refundGross: roundMoney((sum.refundGross ?? 0) + (result.refundGross ?? 0)),
      paymentRefundStatus:
        (['failed', 'pending', 'succeeded'] as const).find((status) =>
          [sum.paymentRefundStatus, result.paymentRefundStatus].includes(status),
        ) ?? 'not_applicable',
    }),
    first,
  );
}

const roundMoney = (value: number) => Math.round(value * 100) / 100;
