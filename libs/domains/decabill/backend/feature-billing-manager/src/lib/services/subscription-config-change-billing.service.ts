import { minBillableAmount, openPositionCurrency, roundCurrencyAmount } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { ACCOUNTING_POSTING_PORT, type AccountingPostingPort } from '../accounting/ports/accounting-posting.port';
import { InvoiceStatus } from '../constants/invoice-status.constants';
import { SettlementDocumentType, SettlementSource, SettlementType } from '../constants/settlement.constants';
import { BillingEmailPublisher } from '../email/billing-email.publisher';
import type { InvoiceCreditDocumentEntity } from '../entities/invoice-credit-document.entity';
import { InvoiceLineItemEntity } from '../entities/invoice-line-item.entity';
import type { InvoiceEntity } from '../entities/invoice.entity';
import type { ServicePlanEntity } from '../entities/service-plan.entity';
import type {
  SubscriptionConfigChangeBillingOutcome,
  SubscriptionConfigChangeEntity,
} from '../entities/subscription-config-change.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { BillingNotificationPublisher } from '../notifications/billing-notification.publisher';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { InvoiceCreditDocumentsRepository } from '../repositories/invoice-credit-documents.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { recordDocumentIssued } from '../utils/billing-metrics.utils';
import {
  configChangeCarrySourceRef,
  configChangePrimarySourceRef,
} from '../utils/config-change-billing-source-ref.util';
import { creditedNetOf, creditFromInvoiceSnapshot } from '../utils/credit-snapshot.util';
import { restorePriceChangeRates } from '../utils/first-rate.util';
import { customerLineLanguage, lineText } from '../utils/line-text.util';
import { invoiceCountsTowardOssLedger } from '../utils/oss-ledger.util';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';

import { BillingAuditLogService } from './billing-audit-log.service';
import { BillingIssuerConfigService } from './billing-issuer-config.service';
import { BillingOutputLanguageService } from './billing-output-language.service';
import { CustomerBillingLockService } from './customer-billing-lock.service';
import { DocumentSettlementService } from './document-settlement.service';
import { documentLanguageOf } from './invoice-pdf-amount.util';
import { InvoicePdfService } from './invoice-pdf.service';
import { InvoiceTaxContextService } from './invoice-tax-context.service';
import { resolveInvoicingPeriod } from './invoicing-period.util';
import { OssThresholdService } from './oss-threshold.service';
import type {
  PeriodPriceChangeBillingOutcome,
  PeriodPriceChangeSettlementParams,
} from './period-price-change-billing.types';
import { PromotionApplicationService } from './promotion-application.service';
import { resolvePurchaseOrderReference } from './purchase-order-reference.util';
import { SubscriptionChargePeriodService } from './subscription-charge-period.service';
import { TaxCalculationService } from './tax-calculation.service';

/** Discriminators written to `billing_open_positions.adjustment_kind` by this service. */
export const CONFIG_CHANGE_ADJUSTMENT_KINDS = {
  /** Extra amount owed because the new configuration costs more. */
  CHARGE: 'config_change_charge',
  /** Amount owed back to the customer because the new configuration costs less. */
  CREDIT: 'config_change_credit',
} as const;

/** Credit document reason for config-change credits, distinct from statutory withdrawal credits. */
export const CONFIG_CHANGE_CREDIT_REASON = 'config_change';

/** Source reference suffix of the part of a credit that did not fit on the invoice (booked before the credit note). */
const CREDIT_REST_SUFFIX = ':rest';

/** Amounts of a settlement are in the subscription currency (EUR unless ordered in another currency). */
function settlementCurrency(params: { subscription: Pick<SubscriptionEntity, 'currency'> }): string | undefined {
  return params.subscription.currency;
}

export interface ConfigChangeBillingParams {
  subscription: SubscriptionEntity;
  plan: ServicePlanEntity;
  change: SubscriptionConfigChangeEntity;
  changedAt: Date;
}

/**
 * Settles the money side of an applied subscription configuration change.
 *
 * The prices come from the disclaimer snapshot frozen when the customer accepted the change, for the moment they
 * accepted it. How the difference is settled depends on whether the running period is on an invoice already at that
 * time (see `SubscriptionChargePeriodService.priceChange`; the preview shows the same amount, before promotions):
 *
 * - not invoiced yet (always for plans billed afterwards): the later invoice charges the whole period at the new price,
 *   so the difference for the time already used is corrected on the same invoice;
 * - already invoiced: the difference for the rest of the period is charged on the next invoice, or credited through a
 *   partial credit document.
 */
@Injectable()
export class SubscriptionConfigChangeBillingService {
  private readonly logger = new Logger(SubscriptionConfigChangeBillingService.name);

  constructor(
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly invoiceCreditDocumentsRepository: InvoiceCreditDocumentsRepository,
    private readonly customerProfilesRepository: CustomerProfilesRepository,
    private readonly taxCalculationService: TaxCalculationService,
    private readonly invoiceTaxContextService: InvoiceTaxContextService,
    private readonly promotionApplicationService: PromotionApplicationService,
    private readonly billingIssuerConfig: BillingIssuerConfigService,
    private readonly invoicePdfService: InvoicePdfService,
    private readonly billingEmailPublisher: BillingEmailPublisher,
    private readonly auditLog: BillingAuditLogService,
    private readonly dataSource: DataSource,
    private readonly documentSettlementService: DocumentSettlementService,
    private readonly chargePeriods: SubscriptionChargePeriodService,
    @Optional() private readonly billingNotificationPublisher?: BillingNotificationPublisher,
    @Optional() @Inject(ACCOUNTING_POSTING_PORT) private readonly postingPort?: AccountingPostingPort,
    @Optional() private readonly ossThresholdService?: OssThresholdService,
    @Optional() private readonly languages?: BillingOutputLanguageService,
    @Optional() private readonly billingLock?: CustomerBillingLockService,
  ) {}

  async apply(params: ConfigChangeBillingParams): Promise<SubscriptionConfigChangeBillingOutcome> {
    const snapshot = params.change.billingDisclaimerSnapshot;

    if (!snapshot) {
      this.logger.warn(`Config change ${params.change.id} has no disclaimer snapshot; skipping one-shot billing`);

      return 'none';
    }

    return await this.applySettlement(this.buildSettlementParams(params));
  }

  async applySettlement(params: PeriodPriceChangeSettlementParams): Promise<PeriodPriceChangeBillingOutcome> {
    const settle = async () => await this.settle(params);

    return this.billingLock ? await this.billingLock.run(params.subscription.userId, settle) : await settle();
  }

  private async settle(params: PeriodPriceChangeSettlementParams): Promise<PeriodPriceChangeBillingOutcome> {
    const existingOutcome = await this.findExistingOutcome(params);

    if (existingOutcome) {
      this.logger.log(
        `${params.auditIdKey} ${params.auditIdValue} already has billing side effects (${existingOutcome}); skipping re-settlement`,
      );

      return existingOutcome;
    }

    const { subscription, plan, changedAt, snapshot } = params;

    if (!Number.isFinite(snapshot.periodDeltaNet)) {
      this.logger.warn(
        `${params.auditIdKey} ${params.auditIdValue} has an unusable billing snapshot; skipping billing`,
      );

      return 'none';
    }

    // The prices are the accepted ones; the amount depends on whether the period was invoiced since then.
    const change = await this.chargePeriods.priceChange(
      subscription,
      plan,
      snapshot.periodDeltaNet,
      changedAt,
      params.rates,
    );
    const invoice = change.periodInvoiced
      ? await this.invoicesRepository.findLatestBillableBySubscription(subscription.id)
      : null;

    // The invoice of the period was voided and not replaced: the period costs nothing, at any price.
    if (change.periodInvoiced && !invoice && (await this.invoicesRepository.findVoidedPeriodInvoice(subscription.id))) {
      return 'none';
    }

    const discountShare = await this.promotionApplicationService.priceDifferenceDiscountShare({
      subscriptionId: subscription.id,
      from: change.from,
      until: change.until,
      periods: change.periods,
      periodNet: snapshot.currentPeriodNet,
      currency: settlementCurrency(params),
      ...(invoice ? { invoiceId: invoice.id } : {}),
    });
    const adjustmentNet = roundCurrencyAmount(change.adjustmentNet * (1 - discountShare), settlementCurrency(params));

    // The invoiced part of the period is credited on its invoice; everything else goes on the next one.
    return change.periodInvoiced && adjustmentNet < 0
      ? await this.applyPartialCredit(params, Math.abs(adjustmentNet), invoice)
      : await this.settleAdjustment(params, adjustmentNet);
  }

  private buildSettlementParams(params: ConfigChangeBillingParams): PeriodPriceChangeSettlementParams {
    const snapshot = params.change.billingDisclaimerSnapshot;

    return {
      subscription: params.subscription,
      plan: params.plan,
      changedAt: params.changedAt,
      snapshot: {
        currentPeriodNet: Number(snapshot?.currentPeriodNet),
        periodDeltaNet: Number(snapshot?.periodDeltaNet),
      },
      rates: restorePriceChangeRates(params.plan, snapshot?.addonFirstRates),
      primarySourceRef: configChangePrimarySourceRef(params.change.id),
      carrySourceRef: configChangeCarrySourceRef(params.change.id),
      adjustmentKinds: CONFIG_CHANGE_ADJUSTMENT_KINDS,
      creditReason: CONFIG_CHANGE_CREDIT_REASON,
      description: (language) =>
        lineText(language, 'configChange', { id: params.change.id, number: params.subscription.number }),
      creditLineDescription: (language) =>
        lineText(language, 'configChangeCredit', { id: params.change.id, number: params.subscription.number }),
      auditProcess: 'subscription.config_change.billing',
      auditIdKey: 'configChangeId',
      auditIdValue: params.change.id,
      legacyConfigChangeId: params.change.id,
    };
  }

  /** Books a signed correction as an open position so it lands on the customer's next invoice. */
  private async settleAdjustment(
    params: PeriodPriceChangeSettlementParams,
    adjustmentNet: number,
  ): Promise<PeriodPriceChangeBillingOutcome> {
    const gross = await this.computeGross(adjustmentNet, params.plan, params.subscription.userId);

    if (Math.abs(gross) < minBillableAmount(settlementCurrency(params))) {
      return 'none';
    }

    const kind = adjustmentNet < 0 ? params.adjustmentKinds.CREDIT : params.adjustmentKinds.CHARGE;
    const outcome: PeriodPriceChangeBillingOutcome = adjustmentNet < 0 ? 'credited' : 'charged';

    await this.recordAdjustmentPosition(params, adjustmentNet, kind);
    await this.logOutcome(params, outcome, { adjustmentNet, kind });

    return outcome;
  }

  /**
   * Issues a partial credit document against the invoice that already charged the old price
   * (resolved via open-position coverage, including accumulated invoices stamped with another
   * subscription). Promotions are already taken off. What is left of the invoice is the upper limit; see below for
   * the rest.
   */
  private async applyPartialCredit(
    params: PeriodPriceChangeSettlementParams,
    creditNetRequested: number,
    invoice: InvoiceEntity | null,
  ): Promise<PeriodPriceChangeBillingOutcome> {
    const { subscription } = params;

    if (!invoice?.invoiceNumber) {
      return await this.settleAdjustment(params, roundCurrencyAmount(-creditNetRequested, settlementCurrency(params)));
    }

    const existingCredit = await this.invoiceCreditDocumentsRepository.findBySourceRef(params.primarySourceRef);

    if (existingCredit) {
      await this.finalizePartialCreditSettlement(params, existingCredit);

      return 'credited';
    }

    const minimum = minBillableAmount(settlementCurrency(params));
    const primary = await this.creditOnInvoice(invoice, creditNetRequested);
    // More than the invoice has left: an earlier increase of this period was charged separately. The rest is credited
    // on the invoices of such corrections, else taken off the next invoice. The invoice of the period comes last, so a
    // repeated run (which stops at its credit note) has done the others already.
    let rest = roundCurrencyAmount(creditNetRequested - primary.net, settlementCurrency(params));
    let credited = false;

    if (rest >= minimum) {
      const corrections = await this.invoicesRepository.findBillableWithCorrections(
        subscription.id,
        subscription.currentPeriodStart ?? subscription.createdAt,
      );

      for (const [index, correction] of corrections.filter(({ id }) => id !== invoice.id).entries()) {
        if (rest < minimum) {
          break;
        }

        const net = await this.issueCredit(params, correction, rest, `${params.primarySourceRef}:${index + 1}`);

        credited ||= net > 0;
        rest = roundCurrencyAmount(rest - net, settlementCurrency(params));
      }
    }

    if (rest >= minimum) {
      await this.recordAdjustmentPosition(
        params,
        -rest,
        params.adjustmentKinds.CREDIT,
        `${params.primarySourceRef}${CREDIT_REST_SUFFIX}`,
      );
      credited = true;
    }

    const net = await this.issueCredit(params, invoice, primary.net, params.primarySourceRef);

    return net > 0 || credited ? 'credited' : 'none';
  }

  /** What a credit of `requestedNet` comes to on an invoice: its tax, and never more than it has left. */
  private async creditOnInvoice(invoice: InvoiceEntity, requestedNet: number) {
    const lines = await this.dataSource.getRepository(InvoiceLineItemEntity).find({ where: { invoiceId: invoice.id } });

    return creditFromInvoiceSnapshot(
      invoice,
      lines,
      requestedNet,
      creditedNetOf(await this.invoiceCreditDocumentsRepository.findByInvoiceId(invoice.id)),
    );
  }

  /** Issues the credit note `sourceRef` on an invoice (once); returns its net amount, 0 when nothing is left to credit. */
  private async issueCredit(
    params: PeriodPriceChangeSettlementParams,
    invoice: InvoiceEntity,
    requestedNet: number,
    sourceRef: string,
  ): Promise<number> {
    const { subscription, plan, changedAt } = params;
    const existing = await this.invoiceCreditDocumentsRepository.findBySourceRef(sourceRef);

    if (existing) {
      await this.finalizePartialCreditSettlement(params, existing);

      return Number(existing.creditNet ?? 0);
    }

    const snapshotCredit = await this.creditOnInvoice(invoice, requestedNet);
    const creditNet = snapshotCredit.net;
    const creditGross = snapshotCredit.gross;

    if (creditGross < minBillableAmount(invoice.currency)) {
      return 0;
    }

    const buyer = await this.customerProfilesRepository.findByUserId(subscription.userId);

    if (!buyer) {
      throw new Error('Customer profile not found for configuration change credit');
    }

    const taxCategory = resolvePlanTaxCategory(plan);
    // Credit notes are in the language of the invoice they correct (their line text too).
    const creditLineDescription = params.creditLineDescription(documentLanguageOf(invoice));
    const { storageKey, documentNumber } = await this.invoicePdfService.generatePartialCreditDocumentAndStore(
      invoice,
      changedAt,
      this.billingIssuerConfig.getConfig(),
      buyer,
      resolvePurchaseOrderReference(subscription.number, subscription.id),
      resolveInvoicingPeriod(invoice, subscription, plan),
      creditNet,
      creditGross,
      creditLineDescription,
      changedAt.getTime().toString(36),
      taxCategory,
    );
    const { created, entity: credit } = await this.invoiceCreditDocumentsRepository.createUniqueBySourceRef({
      invoiceId: invoice.id,
      documentNumber,
      creditNet,
      creditGross,
      creditTax: snapshotCredit.tax,
      taxRate: snapshotCredit.taxRate,
      pdfStorageKey: storageKey,
      // Credit notes are in the language of the invoice they correct.
      language: documentLanguageOf(invoice),
      reason: params.creditReason,
      withdrawnAt: changedAt,
      taxCategory,
      description: creditLineDescription,
      sourceRef,
    });

    if (!created) {
      await this.finalizePartialCreditSettlement(params, credit);

      return Number(credit.creditNet ?? creditNet);
    }

    await this.billingEmailPublisher.publishPartialCreditDocument(invoice, storageKey, documentNumber, creditGross);
    recordDocumentIssued('credit_document');
    this.billingNotificationPublisher?.publish(
      'credit_note.created',
      {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        creditNoteNumber: documentNumber,
        creditNet,
        creditGross,
        reason: params.creditReason,
      },
      invoice.userId,
    );

    if (this.ossThresholdService && invoice.issuedAt && invoiceCountsTowardOssLedger(invoice)) {
      await this.ossThresholdService.reverseCrossBorderB2cNet({
        netAmount: creditNet,
        currency: invoice.currency,
        invoiceId: invoice.id,
        at: new Date(invoice.issuedAt),
      });
    }

    const { carriedGross } = await this.finalizePartialCreditSettlement(params, credit);

    await this.logOutcome(params, 'credited', {
      creditNet,
      creditGross,
      creditNoteNumber: documentNumber,
      invoiceId: invoice.id,
      carriedGross,
    });

    return creditNet;
  }

  /**
   * Applies invoice balance reduction and any carry-forward OP inside a transaction so retries
   * can finish settlement after the credit row was persisted.
   */
  private async finalizePartialCreditSettlement(
    params: PeriodPriceChangeSettlementParams,
    credit: InvoiceCreditDocumentEntity,
  ): Promise<{ appliedGross: number; carriedGross: number }> {
    // The full credit note settles the invoice; whatever exceeds the open balance stays on it as customer credit
    // (negative balance) and is applied to the customer's next invoice. No negative revenue line is created, so
    // revenue and VAT are reduced exactly once (by the credit note).
    const result = await this.dataSource.transaction(async (manager) => {
      const lockedCredit = await this.invoiceCreditDocumentsRepository.findByIdForUpdate(credit.id, manager);

      if (!lockedCredit || lockedCredit.settlementComplete) {
        return null;
      }

      await this.postingPort?.onCreditDocumentCreated(manager, lockedCredit.id);

      const creditGross = Number(lockedCredit.creditGross);
      const applied = await this.documentSettlementService.apply(
        {
          documentType: SettlementDocumentType.INVOICE,
          documentId: lockedCredit.invoiceId,
          type: SettlementType.CREDIT,
          amount: creditGross,
          occurredAt: new Date(lockedCredit.withdrawnAt),
          source: SettlementSource.CREDIT_DOCUMENT,
          sourceRef: `credit:${lockedCredit.id}`,
          creditDocumentId: lockedCredit.id,
        },
        manager,
      );

      await this.invoiceCreditDocumentsRepository.markSettlementComplete(lockedCredit.id, manager);

      return { applied, creditGross };
    });

    if (!result) {
      return { appliedGross: 0, carriedGross: 0 };
    }

    const currency = result.applied.document.currency ?? settlementCurrency(params);
    const carriedGross = roundCurrencyAmount(Math.max(0, -Number(result.applied.document.balanceDue)), currency);

    if (result.applied.becameSettled) {
      this.billingNotificationPublisher?.publishInvoice(
        result.applied.document.status === InvoiceStatus.PAID ? 'invoice.paid' : 'invoice.credited',
        result.applied.document as InvoiceEntity,
      );
    }

    return { appliedGross: roundCurrencyAmount(result.creditGross - carriedGross, currency), carriedGross };
  }

  private async recordAdjustmentPosition(
    params: PeriodPriceChangeSettlementParams,
    adjustmentNet: number,
    adjustmentKind: string,
    sourceRef: string = params.primarySourceRef,
  ): Promise<void> {
    await this.openPositionsRepository.createUniqueBySourceRef({
      subscriptionId: params.subscription.id,
      userId: params.subscription.userId,
      // Printed on the customer's next invoice: in the customer's language.
      description: params.description(await customerLineLanguage(this.languages, params.subscription.userId)),
      billUntil: params.changedAt,
      skipIfNoBillableAmount: true,
      adjustmentNet: adjustmentNet.toFixed(4),
      adjustmentKind,
      sourceRef,
      ...openPositionCurrency(params.subscription.currency),
    });
  }

  /**
   * Idempotency guard: if an open position or credit document for this change already exists
   * (even after the position was invoiced), do not settle again.
   */
  private async findExistingOutcome(
    params: PeriodPriceChangeSettlementParams,
  ): Promise<PeriodPriceChangeBillingOutcome | null> {
    const credit = await this.invoiceCreditDocumentsRepository.findBySourceRef(params.primarySourceRef);

    if (credit) {
      if (credit.settlementComplete) {
        return 'credited';
      }

      await this.finalizePartialCreditSettlement(params, credit);

      return 'credited';
    }

    const primaryPosition = await this.openPositionsRepository.findBySourceRef(params.primarySourceRef);

    if (primaryPosition?.subscriptionId === params.subscription.id) {
      return this.deriveOutcomeFromOpenPosition(primaryPosition);
    }

    const carryPosition = await this.openPositionsRepository.findBySourceRef(params.carrySourceRef);

    if (carryPosition?.subscriptionId === params.subscription.id) {
      return 'credited';
    }

    if (!params.legacyConfigChangeId) {
      return null;
    }

    const matching = await this.openPositionsRepository.findConfigChangeAdjustment(
      params.subscription.id,
      params.legacyConfigChangeId,
    );

    if (matching && !matching.sourceRef?.endsWith(CREDIT_REST_SUFFIX)) {
      return this.deriveOutcomeFromOpenPosition(matching);
    }

    const legacyCredit = await this.invoiceCreditDocumentsRepository.findConfigChangeCredit(
      params.legacyConfigChangeId,
    );

    if (legacyCredit) {
      return 'credited';
    }

    return null;
  }

  private deriveOutcomeFromOpenPosition(position: {
    adjustmentNet?: string | null;
    adjustmentKind?: string | null;
    currency?: string | null;
  }): PeriodPriceChangeBillingOutcome {
    const net = Number(position.adjustmentNet ?? 0);

    if (net < 0) {
      return 'credited';
    }

    if (Math.abs(net) < minBillableAmount(position.currency)) {
      return 'none';
    }

    return 'charged';
  }

  private async computeGross(net: number, plan: ServicePlanEntity, userId: string): Promise<number> {
    const taxContext = await this.invoiceTaxContextService.resolveForUser(userId);

    return this.taxCalculationService.computeLines(
      [
        {
          description: 'Configuration change adjustment',
          quantity: 1,
          unitPriceNet: net,
          taxCategory: resolvePlanTaxCategory(plan),
        },
      ],
      {
        taxTreatment: taxContext.treatment,
        forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
      },
    ).totalGross;
  }

  private async logOutcome(
    params: PeriodPriceChangeSettlementParams,
    outcome: PeriodPriceChangeBillingOutcome,
    context: Record<string, unknown>,
  ): Promise<void> {
    await this.auditLog.log({
      process: params.auditProcess,
      level: 'info',
      message: `Settled period price change with outcome ${outcome}`,
      userId: params.subscription.userId,
      context: {
        subscriptionId: params.subscription.id,
        [params.auditIdKey]: params.auditIdValue,
        outcome,
        ...context,
      },
    });
  }
}
