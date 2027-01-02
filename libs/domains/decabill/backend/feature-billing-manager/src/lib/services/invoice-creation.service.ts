import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import {
  customerReferenceGroupKey,
  type CustomerReferenceSnapshot,
  hasCustomerReferences,
  pickCustomerReferences,
} from '@decabill/profiles-api';
import { EUR_LIMITS, type EurLimitsApi } from '@decabill/tax-currency-api';
import {
  type LineItemInput,
  type TaxCalculationApi,
  TAX_CALCULATION,
  type TaxContextApi,
  TAX_CONTEXT,
} from '@decabill/tax-currency-api';
import type { OutputLanguage } from '@forepath/shared/backend';
import {
  DEFAULT_CURRENCY,
  formatCurrencyAmount,
  minBillableAmount,
  normalizeCurrency,
  openPositionCurrency,
  roundCurrencyAmount,
} from '@forepath/shared/shared/util-currency';
import { BadRequestException, Injectable, Logger, Optional, Inject } from '@nestjs/common';

import { planPricingViewFor } from '../catalog/utils/customer-cloud-pricing.utils';
import { resolveSubscriptionBillingBaseOverride } from '../catalog/utils/period-price.utils';
import { getMinCheckoutPaymentAmount } from '../constants/payment-amount.constants';
import type { InvoicePromotionApplicationDraft } from '../dto/promotion.dto';
import type { OpenPositionEntity } from '../entities/open-position.entity';
import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { InventoryWithdrawalRequestsService } from '../inventory/services/inventory-withdrawal-requests.service';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { UsageRecordsRepository } from '../repositories/usage-records.repository';
import { ignoreProviderPriceUnavailable } from '../servers/utils/provider-price.utils';
import { SHIPPING_ADJUSTMENT_KIND, SHIPPING_LINE_KIND } from '../shipping/constants/shipping.constants';
import { addonRatedPrice, firstRateAdjustment, subscriptionFirstRate } from '../utils/first-rate.util';
import { customerLineLanguage, DEFAULT_LINE_LANGUAGE, lineText } from '../utils/line-text.util';
import {
  earliestBillFrom,
  groupOpenPositionsBySubscription,
  type OpenPositionBillingGroup,
} from '../utils/open-position-grouping.util';
import { subscriptionPlan } from '../utils/plan-commercial-pricing.utils';
import { resolvePlanTaxCategory } from '../utils/plan-tax.utils';
import { extractSubscriptionCurrencyPricing } from '../utils/subscription-currency-pricing.util';
import { unconvertedEurLimits } from '../utils/unconverted-eur-limits.utils';

import { CustomerBillingLockService } from './customer-billing-lock.service';
import { InvoiceService } from './invoice.service';
import { MeterBillingService, type MeterChargeLine } from './meter-billing.service';
import { PricingService } from './pricing.service';
import { PromotionApplicationService, type PromotionRedemptionUpdate } from './promotion-application.service';
import { ProviderServerTypesService } from './provider-server-types.service';
import { SubscriptionChargePeriodService, type SubscriptionChargePeriod } from './subscription-charge-period.service';
import { SubscriptionCurrencyPricingService } from './subscription-currency-pricing.service';

interface InvoiceCreationOptions {
  billUntil?: Date;
  skipIfNoBillableAmount?: boolean;
}

type ChargePeriodResult = SubscriptionChargePeriod;

/** Without the injected service (unit tests) limits compare unconverted amounts. */

/** Result of an accumulated run: the first invoice plus all invoices (one per currency of the open positions). */
export interface AccumulatedInvoiceResult {
  invoiceRefId: string;
  /** Every invoice created by the run (more than one when open positions are in several currencies). */
  invoiceRefIds?: string[];
}

@Injectable()
export class InvoiceCreationService {
  private readonly logger = new Logger(InvoiceCreationService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly pricingService: PricingService,
    private readonly invoiceService: InvoiceService,
    private readonly usageRecordsRepository: UsageRecordsRepository,
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly providerServerTypesService: ProviderServerTypesService,
    private readonly promotionApplicationService: PromotionApplicationService,
    private readonly subscriptionChargePeriodService: SubscriptionChargePeriodService,
    @Inject(TAX_CALCULATION) private readonly taxCalculationService: TaxCalculationApi,
    @Inject(TAX_CONTEXT) private readonly invoiceTaxContextService: TaxContextApi,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly meterBillingService: MeterBillingService,
    private readonly inventoryWithdrawalRequests: InventoryWithdrawalRequestsService,
    @Optional() private readonly subscriptionCurrencyPricing?: SubscriptionCurrencyPricingService,
    @Optional() @Inject(EUR_LIMITS) private readonly eurLimits?: EurLimitsApi,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly languages?: OutputLanguageApi,
    @Optional() private readonly billingLock?: CustomerBillingLockService,
  ) {}

  async createInvoice(subscriptionId: string, userId: string, description?: string, options?: InvoiceCreationOptions) {
    const create = async () => await this.createSubscriptionInvoice(subscriptionId, userId, description, options);

    return this.billingLock ? await this.billingLock.run(userId, create) : await create();
  }

  private async createSubscriptionInvoice(
    subscriptionId: string,
    userId: string,
    description?: string,
    options?: InvoiceCreationOptions,
  ) {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (subscription.userId !== userId) {
      throw new BadRequestException('Subscription does not belong to user');
    }

    const plan = await this.planOf(subscription);

    // The open position already carries the whole period: a second invoice up to today would charge it twice.
    if (plan.billInAdvance === true && plan.billingIntervalType !== BillingIntervalType.ONCE) {
      if (options?.skipIfNoBillableAmount) {
        return undefined;
      }

      throw new BadRequestException(
        'Plans billed in advance are invoiced from their open position; use "Bill now" to invoice it early',
      );
    }

    // Generated line texts are in the language the invoice is issued in (frozen on issue).
    const language = await this.documentLanguage(userId);
    // Every amount of the invoice is in the subscription currency (EUR unless ordered in another currency).
    const currency = normalizeCurrency(subscription.currency);
    const minBillable = minBillableAmount(currency);
    const pricing = await this.resolveSubscriptionPricing(subscription, plan);
    const now = new Date();
    const billUntil = options?.billUntil && options.billUntil < now ? options.billUntil : now;
    // Periods that wait for their invoice are part of this one.
    const waiting = await this.openPositionsRepository.findUnbilledPeriodCharges(subscriptionId);
    const chargePeriod = await this.subscriptionChargePeriodService.resolveChargePeriod(
      subscription,
      plan,
      pricing.totalPrice,
      { from: earliestBillFrom(waiting), until: billUntil },
      now,
      [{ regularNet: pricing.totalPrice, rate: subscriptionFirstRate(plan, subscription) }],
    );

    if (!chargePeriod) {
      if (options?.skipIfNoBillableAmount) {
        return undefined;
      }

      throw new BadRequestException('No billable amount since last invoice');
    }

    const hasMeterAttachments = await this.meterBillingService.hasAnyMeterAttachments(subscription, plan.serviceTypeId);
    const usageCost =
      plan.billInAdvance === true || hasMeterAttachments
        ? 0
        : await this.usageCostIn(currency, await this.legacyUsageCost(subscriptionId, chargePeriod));
    const meterLines = hasMeterAttachments
      ? await this.meterBillingService.buildMeterChargeLines({
          subscription,
          plan,
          periodStart: chargePeriod.periodStart,
          periodEnd: chargePeriod.periodEnd,
          periods: chargePeriod.periods,
          language,
        })
      : [];
    const meterTotal = meterLines.reduce((sum, line) => sum + line.unitPriceNet, 0);
    const taxCategory = resolvePlanTaxCategory(plan);
    const billableAddons = await this.subscriptionAddonsRepository.findBillableBySubscriptionId(subscriptionId);
    const addonChargeLines = this.buildAddonChargeLines(
      subscription,
      plan,
      billableAddons,
      chargePeriod,
      taxCategory,
      currency,
      language,
    );
    const addonTotal = addonChargeLines.reduce((sum, line) => sum + line.unitPriceNet, 0);
    const total = chargePeriod.baseAmount + usageCost + addonTotal + meterTotal;

    if (total < minBillable) {
      if (options?.skipIfNoBillableAmount) {
        return undefined;
      }

      throw new BadRequestException('No billable amount since last invoice');
    }

    const roundedTotal = roundCurrencyAmount(chargePeriod.baseAmount + usageCost, currency);
    const chargeLine = {
      description: description || lineText(language, 'subscriptionCharge'),
      quantity: 1,
      unitPriceNet: roundedTotal,
      taxCategory,
    };
    const meterChargeLines = this.mapMeterLinesToInputs(meterLines, taxCategory);
    const promoResult = await this.promotionApplicationService.calculatePromotions({
      userId,
      subscriptionId,
      chargeLines: [chargeLine, ...addonChargeLines, ...meterChargeLines],
      defaultTaxCategory: taxCategory,
      chargePeriod: { start: chargePeriod.periodStart, end: chargePeriod.periodEnd },
      // Add-ons are discounted with the plan, as on the invoices of the billing day.
      subscriptionChargeNet: roundCurrencyAmount(chargePeriod.baseAmount + addonTotal, currency),
      periods: chargePeriod.periods,
      ...promotionCurrency(currency),
      language,
    });
    const lineInputs = withServicePlan(
      [...promoResult.discountLines, chargeLine, ...addonChargeLines, ...meterChargeLines],
      plan.id,
    );
    const taxContext = await this.invoiceTaxContextService.resolveForUser(userId);
    const totals = this.taxCalculationService.computeLines(lineInputs, {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    });

    // Align with accumulate/hold: do not issue positive balances below the Checkout minimum.
    if (totals.totalGross > 0 && !(await this.meetsMinCheckoutPayment(totals.totalGross, currency))) {
      const minimumLabel = await this.minCheckoutPaymentLabel(currency);

      if (options?.skipIfNoBillableAmount) {
        this.logger.debug(
          `Skipping invoice for subscription ${subscriptionId}: payable amount ${formatCurrencyAmount(totals.totalGross, currency)} is below minimum ${minimumLabel}`,
        );

        return undefined;
      }

      throw new BadRequestException(`Invoice amount is below the minimum payment amount of ${minimumLabel}`);
    }

    const issued = await this.issueInvoiceWithPromotionCommit({
      subscriptionId,
      userId,
      currency,
      lineInputs,
      promotionApplications: promoResult.applications,
      redemptionUpdates: promoResult.redemptionUpdates,
      language,
      servicePeriod: { start: chargePeriod.periodStart, end: chargePeriod.periodEnd },
    });

    await this.markSubscriptionInvoiced(subscription, waiting, chargePeriod, issued.invoiceRefId);

    // Per-period plan articles: requested once the period invoice is issued (accepted separately in the inventory).
    await this.inventoryWithdrawalRequests.raiseForSubscriptionPeriod(
      { id: issued.invoiceRefId, invoiceNumber: issued.invoiceNumber, userId },
      subscription,
      plan,
      startedPeriods(chargePeriod),
    );

    return issued;
  }

  /** Remembers up to when a manual invoice charged the subscription: its next charge starts there. */
  private async markSubscriptionInvoiced(
    subscription: SubscriptionEntity,
    waiting: OpenPositionEntity[],
    chargePeriod: ChargePeriodResult,
    invoiceRefId: string,
  ): Promise<void> {
    for (const position of waiting) {
      await this.openPositionsRepository.markPeriodChargeBilled(position.id, invoiceRefId, position.billUntil);
    }

    if (!waiting.some((position) => position.billUntil >= chargePeriod.periodEnd)) {
      await this.openPositionsRepository.create({
        subscriptionId: subscription.id,
        userId: subscription.userId,
        billFrom: chargePeriod.periodStart,
        billUntil: chargePeriod.periodEnd,
        invoiceRefId,
        ...openPositionCurrency(subscription.currency),
      });
    }
  }

  /**
   * Bills a customer's open positions. Positions are billed per currency (subscriptions and their open positions
   * carry the subscription currency): one invoice per currency, each held or skipped on its own (minimum payable
   * amount, credits exceeding charges). Returns the first invoice created (and all of them in `invoiceRefIds`).
   */
  async createAccumulatedInvoice(
    userId: string,
    positions: OpenPositionEntity[],
  ): Promise<AccumulatedInvoiceResult | undefined> {
    if (positions.length === 0) {
      return undefined;
    }

    // One invoice per currency and reference set: an invoice carries exactly one order / contract / project / buyer
    // reference of the customer (positions without references keep billing together as before).
    const billingGroups = await this.groupPositionsForInvoices(positions);

    if (billingGroups.length === 1) {
      const [group] = billingGroups;

      return await this.createAccumulatedInvoiceInCurrency(userId, group.positions, group.currency, group.references);
    }

    const invoiceRefIds: string[] = [];
    let firstError: unknown;

    for (const group of billingGroups) {
      try {
        const result = await this.createAccumulatedInvoiceInCurrency(
          userId,
          group.positions,
          group.currency,
          group.references,
        );

        if (result) {
          invoiceRefIds.push(result.invoiceRefId);
        }
      } catch (error) {
        // One group failing (e.g. no exchange rate for a usage price) must not hold the others back.
        this.logger.error(
          `Failed to bill ${group.currency} open positions for user ${userId}: ${(error as Error).message ?? String(error)}`,
        );
        firstError ??= error;
      }
    }

    if (invoiceRefIds.length === 0) {
      if (firstError) {
        throw firstError;
      }

      return undefined;
    }

    return { invoiceRefId: invoiceRefIds[0], invoiceRefIds };
  }

  /**
   * Billing groups of open positions: per currency and customer reference set. A position's references are its own
   * (e.g. an accepted offer's one-off lines), else its subscription's current references (recurring charges).
   */
  private async groupPositionsForInvoices(
    positions: OpenPositionEntity[],
  ): Promise<
    Array<{ currency: string; references: Required<CustomerReferenceSnapshot>; positions: OpenPositionEntity[] }>
  > {
    const subscriptionReferences = new Map<string, Required<CustomerReferenceSnapshot>>();
    const groups = new Map<
      string,
      { currency: string; references: Required<CustomerReferenceSnapshot>; positions: OpenPositionEntity[] }
    >();

    for (const position of positions) {
      let references = pickCustomerReferences(position);

      if (!hasCustomerReferences(references)) {
        let subscriptionRefs = subscriptionReferences.get(position.subscriptionId);

        if (!subscriptionRefs) {
          subscriptionRefs = pickCustomerReferences(
            await this.subscriptionsRepository.findByIdOrThrow(position.subscriptionId),
          );
          subscriptionReferences.set(position.subscriptionId, subscriptionRefs);
        }

        references = subscriptionRefs;
      }

      const currency = normalizeCurrency(position.currency);
      const key = `${currency}\u0001${customerReferenceGroupKey(references)}`;
      const group = groups.get(key) ?? { currency, references, positions: [] };

      group.positions.push(position);
      groups.set(key, group);
    }

    return [...groups.values()];
  }

  /** One accumulated invoice for the positions of one currency and reference set (all amounts in `currency`). */
  private async createAccumulatedInvoiceInCurrency(
    userId: string,
    positions: OpenPositionEntity[],
    currency: string,
    customerReferences?: Required<CustomerReferenceSnapshot>,
  ): Promise<{ invoiceRefId: string } | undefined> {
    const minBillable = minBillableAmount(currency);
    const language = await this.documentLanguage(userId);
    const adjustmentPositions = positions.filter((position) => this.parseAdjustmentNet(position) != null);
    const groups = groupOpenPositionsBySubscription(
      positions.filter((position) => this.parseAdjustmentNet(position) == null),
    );
    const billableGroups: {
      group: (typeof groups)[number];
      chargePeriod: ChargePeriodResult;
      amount: number;
      meterLines: MeterChargeLine[];
    }[] = [];

    for (const group of groups) {
      if (group.representative.userId !== userId) {
        throw new BadRequestException('Position does not belong to user');
      }

      const charge = await this.getBillableChargeForGroup(group, currency, language);

      if (charge && charge.amount >= minBillable) {
        billableGroups.push({
          group,
          chargePeriod: charge.chargePeriod,
          amount: charge.amount,
          meterLines: charge.meterLines,
        });
      }
    }

    const adjustmentLines = await this.buildAdjustmentLines(adjustmentPositions, userId, currency, language);
    const recurringTotal = billableGroups.reduce((sum, entry) => sum + entry.amount, 0);
    const adjustmentTotal = adjustmentLines.reduce((sum, line) => sum + line.unitPriceNet, 0);

    if (billableGroups.length === 0 && adjustmentLines.length === 0) {
      return undefined;
    }

    if (Math.abs(roundCurrencyAmount(recurringTotal + adjustmentTotal, currency)) < minBillable) {
      return undefined;
    }

    const lineInputs: LineItemInput[] = [];
    const promotionApplications: InvoicePromotionApplicationDraft[] = [];
    const redemptionUpdates: PromotionRedemptionUpdate[] = [];
    const billedSubscriptions: Array<{
      subscription: SubscriptionEntity;
      plan: ServicePlanEntity;
      periods: number;
    }> = [];

    for (const { group, amount, chargePeriod, meterLines } of billableGroups) {
      const subscription = await this.subscriptionsRepository.findByIdOrThrow(group.subscriptionId);
      const plan = await this.planOf(subscription);

      billedSubscriptions.push({ subscription, plan, periods: startedPeriods(chargePeriod) });
      const taxCategory = resolvePlanTaxCategory(plan);
      const billableAddons = await this.subscriptionAddonsRepository.findBillableBySubscriptionId(group.subscriptionId);
      const addonChargeLines = this.buildAddonChargeLines(
        subscription,
        plan,
        billableAddons,
        chargePeriod,
        taxCategory,
        currency,
        language,
      );
      const meterChargeLines = this.mapMeterLinesToInputs(meterLines, taxCategory);
      const addonTotal = addonChargeLines.reduce((sum, line) => sum + line.unitPriceNet, 0);
      const meterTotal = meterChargeLines.reduce((sum, line) => sum + line.unitPriceNet, 0);
      const planAmount = Math.max(0, roundCurrencyAmount(amount - addonTotal - meterTotal, currency));
      const chargeLine = {
        description: group.representative.description ?? lineText(language, 'subscription'),
        quantity: 1,
        unitPriceNet: planAmount,
        taxCategory,
      };
      const promoResult = await this.promotionApplicationService.calculatePromotions({
        userId,
        subscriptionId: group.subscriptionId,
        chargeLines: [chargeLine, ...addonChargeLines, ...meterChargeLines],
        defaultTaxCategory: taxCategory,
        chargePeriod: { start: chargePeriod.periodStart, end: chargePeriod.periodEnd },
        subscriptionChargeNet: roundCurrencyAmount(chargePeriod.baseAmount, currency),
        periods: chargePeriod.periods,
        ...promotionCurrency(currency),
        language,
      });

      lineInputs.push(
        ...withServicePlan(
          [...promoResult.discountLines, chargeLine, ...addonChargeLines, ...meterChargeLines],
          plan.id,
        ),
      );
      promotionApplications.push(...promoResult.applications);
      redemptionUpdates.push(...promoResult.redemptionUpdates);
    }

    lineInputs.push(...adjustmentLines);

    const primarySubscriptionId = billableGroups[0]?.group.subscriptionId ?? adjustmentPositions[0].subscriptionId;
    const taxContext = await this.invoiceTaxContextService.resolveForUser(userId);
    const totals = this.taxCalculationService.computeLines(lineInputs, {
      taxTreatment: taxContext.treatment,
      forceChargeNonEuIssuerEuB2b: taxContext.forceChargeNonEuIssuerEuB2b,
    });

    // A credit-heavy run must not become a negative invoice; hold the positions so the credit
    // nets against the next charge instead.
    if (totals.totalGross < 0) {
      this.logger.debug(
        `Holding open positions for user ${userId}: credits exceed charges by ${formatCurrencyAmount(Math.abs(totals.totalGross), currency)}`,
      );

      return undefined;
    }

    // Hold unbilled positions when there is a positive payable amount below the Checkout minimum.
    // Zero-gross (e.g. fully promotional) invoices are still issued.
    if (totals.totalGross > 0 && !(await this.meetsMinCheckoutPayment(totals.totalGross, currency))) {
      this.logger.debug(
        `Holding open positions for user ${userId}: payable amount ${formatCurrencyAmount(totals.totalGross, currency)} is below minimum ${await this.minCheckoutPaymentLabel(currency)}`,
      );

      return undefined;
    }

    const result = await this.issueInvoiceWithPromotionCommit({
      subscriptionId: primarySubscriptionId,
      userId,
      currency,
      lineInputs,
      promotionApplications,
      redemptionUpdates,
      language,
      // The group's references (never the primary subscription's alone, which may differ for other groups).
      customerReferences: customerReferences ?? null,
      servicePeriod: servicePeriodOf(billableGroups.map(({ chargePeriod }) => chargePeriod)),
    });

    for (const { group } of billableGroups) {
      for (const position of group.positions) {
        await this.openPositionsRepository.markPeriodChargeBilled(position.id, result.invoiceRefId, position.billUntil);
      }
    }

    await this.openPositionsRepository.markManyBilled(
      adjustmentPositions.map((position) => position.id),
      result.invoiceRefId,
    );

    for (const { subscription, plan, periods } of billedSubscriptions) {
      await this.inventoryWithdrawalRequests.raiseForSubscriptionPeriod(
        { id: result.invoiceRefId, invoiceNumber: result.invoiceNumber, userId },
        subscription,
        plan,
        periods,
      );
    }

    return { invoiceRefId: result.invoiceRefId };
  }

  /**
   * Unbilled net amount of a customer in EUR (open positions in EUR only). Use {@link getUnbilledTotalsForUser} for
   * customers with positions in other currencies.
   */
  async getUnbilledTotalForUser(userId: string): Promise<number> {
    return (
      (await this.getUnbilledTotalsForUser(userId)).find((entry) => entry.currency === DEFAULT_CURRENCY)?.amount ?? 0
    );
  }

  /**
   * Unbilled net amounts of a customer per currency of the open positions (only currencies with positions). Display
   * only: subscriptions whose price is unavailable are left out (never use for charging).
   */
  async getUnbilledTotalsForUser(userId: string): Promise<Array<{ currency: string; amount: number }>> {
    const positions = await this.openPositionsRepository.findUnbilledByUserId(userId);
    const byCurrency = new Map<string, OpenPositionEntity[]>();

    for (const position of positions) {
      const currency = normalizeCurrency(position.currency);
      const list = byCurrency.get(currency) ?? [];

      list.push(position);
      byCurrency.set(currency, list);
    }

    const totals: Array<{ currency: string; amount: number }> = [];

    for (const [currency, currencyPositions] of byCurrency) {
      const minBillable = minBillableAmount(currency);
      const groups = groupOpenPositionsBySubscription(
        currencyPositions.filter((position) => this.parseAdjustmentNet(position) == null),
      );
      let total = currencyPositions.reduce((sum, position) => sum + (this.parseAdjustmentNet(position) ?? 0), 0);

      for (const group of groups) {
        // Display only (summaries, metrics): a provider catalog that cannot be read (missing credentials, outage) or
        // a missing exchange rate leaves this subscription out instead of failing the whole summary.
        const netTotal = await this.getBillableNetTotalAfterPromotionsForGroup(group, userId, currency).catch(
          ignoreProviderPriceUnavailable,
        );

        if (netTotal === undefined) {
          this.logger.warn(`Unbilled total of a subscription of user ${userId} left out: price unavailable`);
          continue;
        }

        if (netTotal >= minBillable) {
          total += netTotal;
        }
      }

      totals.push({ currency, amount: roundCurrencyAmount(total, currency) });
    }

    return totals;
  }

  /**
   * Signed corrections (e.g. mid-life configuration changes) carry their own frozen amount and
   * bypass period pricing, which would otherwise reprice them at the current configuration.
   */
  private async buildAdjustmentLines(
    positions: OpenPositionEntity[],
    userId: string,
    currency: string = DEFAULT_CURRENCY,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
  ): Promise<LineItemInput[]> {
    const lines: LineItemInput[] = [];
    const minBillable = minBillableAmount(currency);

    for (const position of positions) {
      if (position.userId !== userId) {
        throw new BadRequestException('Position does not belong to user');
      }

      const amount = this.parseAdjustmentNet(position);

      if (amount == null || Math.abs(amount) < minBillable) {
        continue;
      }

      const subscription = await this.subscriptionsRepository.findByIdOrThrow(position.subscriptionId);
      const plan = await this.planOf(subscription);
      // Shipping of a plan that ships goods: the plan's VAT (the main service), own line kind, plan cost center.
      const shipping = position.adjustmentKind === SHIPPING_ADJUSTMENT_KIND;

      lines.push({
        description: position.description ?? lineText(language, 'adjustment'),
        quantity: 1,
        unitPriceNet: roundCurrencyAmount(amount, currency),
        taxCategory: resolvePlanTaxCategory(plan),
        ...(shipping ? { lineKind: SHIPPING_LINE_KIND, servicePlanId: plan.id } : {}),
      });
    }

    return lines;
  }

  private parseAdjustmentNet(position: OpenPositionEntity): number | null {
    if (position.adjustmentNet == null) {
      return null;
    }

    const parsed = Number(position.adjustmentNet);

    return Number.isFinite(parsed) ? parsed : null;
  }

  private async getBillableNetTotalAfterPromotionsForGroup(
    group: OpenPositionBillingGroup,
    userId: string,
    currency: string = DEFAULT_CURRENCY,
  ): Promise<number> {
    const position = group.representative;
    const charge = await this.getBillableChargeForGroup(group, currency);

    if (!charge) {
      return 0;
    }

    const subscription = await this.subscriptionsRepository.findByIdOrThrow(position.subscriptionId);
    const plan = await this.planOf(subscription);
    const taxCategory = resolvePlanTaxCategory(plan);
    const chargeLine = {
      description: position.description ?? lineText(DEFAULT_LINE_LANGUAGE, 'subscription'),
      quantity: 1,
      unitPriceNet: roundCurrencyAmount(charge.amount, currency),
      taxCategory,
    };
    const promoResult = await this.promotionApplicationService.calculatePromotions({
      userId,
      subscriptionId: position.subscriptionId,
      chargeLines: [chargeLine],
      defaultTaxCategory: taxCategory,
      chargePeriod: { start: charge.chargePeriod.periodStart, end: charge.chargePeriod.periodEnd },
      subscriptionChargeNet: roundCurrencyAmount(charge.chargePeriod.baseAmount, currency),
      periods: charge.chargePeriod.periods,
      ...promotionCurrency(currency),
    });

    return promoResult.adjustedSubtotalNet;
  }

  /**
   * Recurring charge of a subscription for the time its positions cover, in the subscription currency. A position in
   * another currency than its subscription (`currency`, the run's currency) is left unbilled (never mixed).
   */
  private async getBillableChargeForGroup(
    group: OpenPositionBillingGroup,
    currency: string = DEFAULT_CURRENCY,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
  ): Promise<{ amount: number; chargePeriod: ChargePeriodResult; meterLines: MeterChargeLine[] } | null> {
    const position = group.representative;
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(position.subscriptionId);

    if (subscription.userId !== position.userId) {
      throw new BadRequestException('Subscription does not belong to user');
    }

    if (normalizeCurrency(subscription.currency) !== currency) {
      this.logger.warn(
        `Open position ${position.id} is in ${currency}, subscription ${subscription.id} bills in ${normalizeCurrency(subscription.currency)}; left unbilled`,
      );

      return null;
    }

    const minBillable = minBillableAmount(currency);
    const plan = await this.planOf(subscription);
    const pricing = await this.resolveSubscriptionPricing(subscription, plan);
    const billableAddons = await this.subscriptionAddonsRepository.findBillableBySubscriptionId(
      position.subscriptionId,
    );
    const addonsFullPeriod = billableAddons.reduce((sum, row) => {
      const price = Number(row.unitPriceSnapshot ?? 0);

      return sum + (Number.isFinite(price) && price > 0 ? price : 0);
    }, 0);
    const chargePeriod = await this.subscriptionChargePeriodService.resolveChargePeriod(
      subscription,
      plan,
      pricing.totalPrice + addonsFullPeriod,
      { from: group.billFrom, until: group.billUntil },
      undefined,
      [
        { regularNet: pricing.totalPrice, rate: subscriptionFirstRate(plan, subscription) },
        ...billableAddons.map((row) => addonRatedPrice(plan, subscription, row)),
      ],
    );

    if (!chargePeriod) {
      if (position.skipIfNoBillableAmount) {
        return null;
      }

      throw new BadRequestException('No billable amount since last invoice');
    }

    const hasMeterAttachments = await this.meterBillingService.hasAnyMeterAttachments(subscription, plan.serviceTypeId);
    const usageCost =
      plan.billInAdvance === true || hasMeterAttachments
        ? 0
        : await this.usageCostIn(currency, await this.legacyUsageCost(position.subscriptionId, chargePeriod));
    const meterLines = hasMeterAttachments
      ? await this.meterBillingService.buildMeterChargeLines({
          subscription,
          plan,
          periodStart: chargePeriod.periodStart,
          periodEnd: chargePeriod.periodEnd,
          periods: chargePeriod.periods,
          language,
        })
      : [];
    const meterTotal = meterLines.reduce((sum, line) => sum + line.unitPriceNet, 0);
    const total = chargePeriod.baseAmount + usageCost + meterTotal;

    if (total < minBillable) {
      if (position.skipIfNoBillableAmount) {
        return null;
      }

      throw new BadRequestException('No billable amount since last invoice');
    }

    return { amount: total, chargePeriod, meterLines };
  }

  /** Prorated addon lines of a charge period (frozen addon prices, already in the subscription currency). */
  private buildAddonChargeLines(
    subscription: SubscriptionEntity,
    plan: ServicePlanEntity,
    billableAddons: Awaited<ReturnType<SubscriptionAddonsRepository['findBillableBySubscriptionId']>>,
    chargePeriod: ChargePeriodResult,
    taxCategory: ReturnType<typeof resolvePlanTaxCategory>,
    currency: string,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
  ): Array<LineItemInput & { addonId: string }> {
    const minBillable = minBillableAmount(currency);

    return billableAddons
      .map((row) => {
        const { regularNet, rate } = addonRatedPrice(plan, subscription, row);
        const prorated =
          regularNet * chargePeriod.units +
          firstRateAdjustment(plan, subscription, rate, regularNet, chargePeriod.periodStart, chargePeriod.periodEnd);

        if (prorated < minBillable) {
          return null;
        }

        return {
          description: lineText(language, 'addon', { name: row.addonNameSnapshot }),
          quantity: 1,
          unitPriceNet: roundCurrencyAmount(prorated, currency),
          taxCategory,
          addonId: row.addonId,
        };
      })
      .filter((line): line is NonNullable<typeof line> => line != null);
  }

  /** Language of the customer's next invoice (generated line texts are made in it); English without the service. */
  private async documentLanguage(userId: string): Promise<OutputLanguage> {
    return await customerLineLanguage(this.languages, userId);
  }

  /** Legacy usage cost (provider usage payload, EUR) in the subscription currency at today's rate. */
  private async usageCostIn(currency: string, eurUsageCost: number): Promise<number> {
    if (currency === DEFAULT_CURRENCY || eurUsageCost === 0) {
      return eurUsageCost;
    }

    if (!this.subscriptionCurrencyPricing) {
      throw new BadRequestException(`Usage prices in ${currency} are not available`);
    }

    return await this.subscriptionCurrencyPricing.eurAmountIn(eurUsageCost, currency);
  }

  /**
   * Whether a payable amount reaches the minimum payable amount (`BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT`, EUR). EUR is
   * compared directly (as before); other currencies are converted to EUR at today's rate (`EUR_LIMITS`).
   */
  private async meetsMinCheckoutPayment(amount: number, currency: string): Promise<boolean> {
    if (currency === DEFAULT_CURRENCY) {
      return amount >= getMinCheckoutPaymentAmount();
    }

    return await (this.eurLimits ?? unconvertedEurLimits).meetsMinCheckoutPayment(amount, currency);
  }

  /** The minimum payable amount for messages: `1.00` for EUR (as before), `1.08 USD` in other currencies. */
  private async minCheckoutPaymentLabel(currency: string): Promise<string> {
    if (currency === DEFAULT_CURRENCY) {
      return getMinCheckoutPaymentAmount().toFixed(2);
    }

    const minimum = await (this.eurLimits ?? unconvertedEurLimits).minCheckoutPaymentIn(currency);

    return `${formatCurrencyAmount(minimum, currency)} ${currency}`;
  }

  private mapMeterLinesToInputs(
    meterLines: MeterChargeLine[] | undefined,
    taxCategory: ReturnType<typeof resolvePlanTaxCategory>,
  ): LineItemInput[] {
    return (meterLines ?? []).map((line) => ({
      description: line.description,
      quantity: line.quantity,
      unitPriceNet: line.unitPriceNet,
      taxCategory,
    }));
  }

  /**
   * Usage cost reported without a meter (provider payload, EUR): the latest record of each charged period, so a record
   * is charged once and not again with every later invoice.
   */
  private async legacyUsageCost(subscriptionId: string, chargePeriod: ChargePeriodResult): Promise<number> {
    const records = (await this.usageRecordsRepository.findBySubscriptionId(subscriptionId)).filter(
      (record) => !record.meterId,
    );
    const periods: { start: Date; end: Date }[] =
      chargePeriod.periods.length > 0
        ? chargePeriod.periods
        : [{ start: chargePeriod.periodStart, end: chargePeriod.periodEnd }];

    return periods.reduce((sum, period) => {
      const latest = records.find((record) => record.periodEnd > period.start && record.periodEnd <= period.end);

      return sum + this.extractUsageCost(latest?.usagePayload ?? {});
    }, 0);
  }

  private extractUsageCost(payload: Record<string, unknown> | undefined): number {
    if (!payload) {
      return 0;
    }

    const direct = this.parseNumeric(payload['totalCost']) ?? this.parseNumeric(payload['usageCost']);

    if (direct !== null) {
      return direct;
    }

    const units = this.parseNumeric(payload['units']);
    const unitPrice = this.parseNumeric(payload['unitPrice']);

    if (units !== null && unitPrice !== null) {
      return units * unitPrice;
    }

    return 0;
  }

  private parseNumeric(value: unknown): number | null {
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }

    if (typeof value === 'string' && value.trim().length > 0) {
      const parsed = Number(value);

      return Number.isFinite(parsed) ? parsed : null;
    }

    return null;
  }

  private async issueInvoiceWithPromotionCommit(params: {
    subscriptionId: string;
    userId: string;
    /** Invoice currency (the subscription / open position currency; EUR is the invoice default). */
    currency?: string;
    lineInputs: LineItemInput[];
    promotionApplications: InvoicePromotionApplicationDraft[];
    redemptionUpdates: PromotionRedemptionUpdate[];
    /** Omitted: the subscription's references (single subscription invoices). */
    customerReferences?: CustomerReferenceSnapshot | null;
    /** Language the generated line texts were made in: frozen on the issued invoice. */
    language?: OutputLanguage;
    servicePeriod?: { start: Date; end: Date };
  }): Promise<{ invoiceRefId: string; invoiceNumber?: string }> {
    const rollback = await this.promotionApplicationService.commitRedemptionUpdatesWithRollback(
      params.redemptionUpdates,
    );

    try {
      return await this.invoiceService.createAndIssue({
        subscriptionId: params.subscriptionId,
        userId: params.userId,
        ...(params.currency && params.currency !== DEFAULT_CURRENCY ? { currency: params.currency } : {}),
        lineInputs: params.lineInputs,
        promotionApplications: params.promotionApplications,
        ...(params.customerReferences !== undefined ? { customerReferences: params.customerReferences } : {}),
        ...(params.language ? { language: params.language } : {}),
        ...(params.servicePeriod ? { servicePeriod: params.servicePeriod } : {}),
      });
    } catch (error) {
      await this.promotionApplicationService.rollbackRedemptionUpdates(rollback);
      throw error;
    }
  }

  private async planOf(subscription: SubscriptionEntity): Promise<ServicePlanEntity> {
    return subscriptionPlan(await this.servicePlansRepository.findByIdOrThrow(subscription.planId), subscription);
  }

  /**
   * Plan price per billing period (net, without addons) in the subscription currency. EUR: `PricingService` with the
   * subscription's infrastructure base (unchanged); other currencies: the frozen currency pricing snapshot.
   */
  private async resolveSubscriptionPricing(
    subscription: Pick<SubscriptionEntity, 'id' | 'currency' | 'priceVariant'>,
    standardPlan: ServicePlanEntity,
  ): Promise<{ totalPrice: number }> {
    // Customer cloud subscriptions bill the plan's customer cloud price set.
    const plan = planPricingViewFor(standardPlan, subscription.priceVariant);
    const items = await this.subscriptionItemsRepository.findBySubscription(subscription.id);
    const basePriceOverride = await resolveSubscriptionBillingBaseOverride(
      items,
      plan,
      this.providerServerTypesService,
    );
    const currency = normalizeCurrency(subscription.currency);

    if (currency === DEFAULT_CURRENCY) {
      return this.pricingService.calculate(plan, basePriceOverride);
    }

    if (!this.subscriptionCurrencyPricing) {
      throw new BadRequestException(`Subscription prices in ${currency} are not available`);
    }

    return {
      totalPrice: await this.subscriptionCurrencyPricing.planPeriodNet({
        currency,
        plan,
        eurBase: basePriceOverride,
        snapshot: extractSubscriptionCurrencyPricing(items),
      }),
    };
  }
}

/** Billing periods that begin within a charge (per-period articles are sent once per period; one-time plans: one). */
function startedPeriods(chargePeriod: ChargePeriodResult): number {
  return chargePeriod.periods.length === 0 ? 1 : chargePeriod.periods.filter((period) => period.startsPeriod).length;
}

/** Time all period charges of an invoice cover together. */
function servicePeriodOf(charges: ChargePeriodResult[]): { start: Date; end: Date } | undefined {
  return charges.reduce<{ start: Date; end: Date } | undefined>(
    (span, { periodStart, periodEnd }) => ({
      start: span && span.start < periodStart ? span.start : periodStart,
      end: span && span.end > periodEnd ? span.end : periodEnd,
    }),
    undefined,
  );
}

/** Cost accounting: remembers the billed service plan on each line (accumulated invoices span subscriptions). */
function withServicePlan<T extends LineItemInput>(lines: T[], servicePlanId: string): T[] {
  return lines.map((line) => ({ ...line, servicePlanId }));
}

/** Invoice currency for promotion calculation (EUR: omitted, the subscription currency is the default anyway). */
function promotionCurrency(currency: string): { currency?: string } {
  return currency === DEFAULT_CURRENCY ? {} : { currency };
}
