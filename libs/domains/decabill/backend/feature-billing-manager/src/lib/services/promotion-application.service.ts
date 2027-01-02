import { CURRENCY_PRICING, type CurrencyPricingApi } from '@decabill/tax-currency-api';
import { TaxCategory, type LineItemInput } from '@decabill/tax-currency-api';
import type { OutputLanguage } from '@forepath/shared/backend';
import { DEFAULT_CURRENCY, normalizeCurrency, roundCurrencyAmount } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import {
  PromotionAdvantageType,
  PromotionRedemptionStatus,
  type FreeDaysAdvantageConfig,
} from '../constants/promotion.constants';
import type { InvoicePromotionApplicationDraft } from '../dto/promotion.dto';
import type { PromotionRedemptionEntity } from '../entities/promotion-redemption.entity';
import type { PromotionChargePeriod } from '../promotions/types/promotion-charge-period.types';
import { InvoicePromotionApplicationsRepository } from '../repositories/invoice-promotion-applications.repository';
import { PromotionRedemptionsRepository } from '../repositories/promotion-redemptions.repository';
import { DEFAULT_LINE_LANGUAGE, formatLinePercent, lineText } from '../utils/line-text.util';
import {
  calculatePromotionOverlapDiscount,
  estimateArticleDiscounts,
  isPlanEligible,
  percentageConfig,
} from '../utils/promotion-advantage.util';

/** Billing dates of one boundary may differ by a few minutes (see `chargedPeriods`). */
const PERIOD_TOLERANCE_MS = 10 * 60 * 1000;

export interface PromotionApplicationResult {
  discountLines: LineItemInput[];
  applications: InvoicePromotionApplicationDraft[];
  rawSubtotalNet: number;
  adjustedSubtotalNet: number;
}

export interface PromotionRedemptionUpdate {
  redemptionId: string;
  remainingAmountNet?: number;
  remainingBillingPeriods?: number;
  coveredUntil?: Date | null;
  status?: PromotionRedemptionStatus;
}

/** Article order line the promotions of the order are applied to (net = quantity x unit price). */
export interface ArticleOrderPromotionLine {
  articleId: string;
  lineNet: number;
  taxCategory: TaxCategory;
}

export interface RedemptionUpdateRollback {
  redemptionId: string;
  previousRemainingAmountNet?: number | null;
  previousRemainingBillingPeriods?: number | null;
  previousCoveredUntil?: Date | null;
  previousStatus: PromotionRedemptionStatus;
}

@Injectable()
export class PromotionApplicationService {
  private readonly logger = new Logger(PromotionApplicationService.name);

  constructor(
    private readonly promotionRedemptionsRepository: PromotionRedemptionsRepository,
    private readonly invoicePromotionApplicationsRepository: InvoicePromotionApplicationsRepository,
    @Optional() @Inject(CURRENCY_PRICING) private readonly currencyPricing?: CurrencyPricingApi,
  ) {}

  async calculatePromotions(params: {
    userId: string;
    subscriptionId: string;
    chargeLines: LineItemInput[];
    defaultTaxCategory: TaxCategory;
    chargePeriod?: { start: Date; end: Date };
    subscriptionChargeNet?: number;
    /** Billing periods (or parts of them) of the charge: promotions for N periods count each period once. */
    periods?: PromotionChargePeriod[];
    /**
     * Currency of the charge lines (the invoice currency). Default: the subscription's currency. Fixed-amount credit
     * is only used in the currency it was redeemed in (never converted).
     */
    currency?: string;
    /** Language of the invoice the discount lines go on (default: English). */
    language?: OutputLanguage;
  }): Promise<PromotionApplicationResult & { redemptionUpdates: PromotionRedemptionUpdate[] }> {
    const language = params.language ?? DEFAULT_LINE_LANGUAGE;
    const rawSubtotalNet = roundCurrencyAmount(
      params.chargeLines.reduce((sum, line) => sum + line.quantity * line.unitPriceNet, 0),
      params.currency,
    );

    if (rawSubtotalNet <= 0) {
      return {
        discountLines: [],
        applications: [],
        redemptionUpdates: [],
        rawSubtotalNet,
        adjustedSubtotalNet: rawSubtotalNet,
      };
    }

    const redemptions = await this.promotionRedemptionsRepository.findActiveBySubscription(params.subscriptionId);
    const discountLines: LineItemInput[] = [];
    const applications: InvoicePromotionApplicationDraft[] = [];
    const redemptionUpdates: PromotionRedemptionUpdate[] = [];
    let remainingCharge = rawSubtotalNet;

    for (const redemption of redemptions) {
      if (remainingCharge <= 0) {
        break;
      }

      const promotion = redemption.promotion;

      if (!promotion) {
        continue;
      }

      if (promotion.isActive === false) {
        continue;
      }

      const subscriptionPlanId = redemption.subscription?.planId;

      if (!subscriptionPlanId || !isPlanEligible(promotion, subscriptionPlanId)) {
        continue;
      }

      const chargeCurrency = normalizeCurrency(params.currency ?? redemption.subscription?.currency);

      if (promotion.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET) {
        const redemptionCurrency = normalizeCurrency(redemption.currency);

        if (chargeCurrency !== redemptionCurrency) {
          this.logger.warn(
            `Promotion redemption ${redemption.id} holds credit in ${redemptionCurrency}; not applied to a charge in ${chargeCurrency}`,
          );
          continue;
        }
      }

      const maxDiscount = await this.resolveMaxDiscount(redemption, chargeCurrency);

      if (maxDiscount === undefined) {
        continue;
      }

      const calculated = this.calculateSingleRedemption(
        redemption,
        remainingCharge,
        params.defaultTaxCategory,
        params.chargePeriod,
        params.subscriptionChargeNet,
        maxDiscount,
        language,
        params.periods,
        chargeCurrency,
      );

      if (calculated.application.amountAppliedNet <= 0) {
        if (calculated.redemptionUpdate) {
          redemptionUpdates.push(calculated.redemptionUpdate);
        }

        continue;
      }

      discountLines.push({
        description: calculated.application.description,
        quantity: 1,
        unitPriceNet: -calculated.application.amountAppliedNet,
        taxCategory: calculated.application.taxCategory,
      });
      applications.push(calculated.application);

      if (calculated.redemptionUpdate) {
        redemptionUpdates.push(calculated.redemptionUpdate);
      }

      remainingCharge = roundCurrencyAmount(
        Math.max(0, remainingCharge - calculated.application.amountAppliedNet),
        chargeCurrency,
      );
    }

    const discountTotal = roundCurrencyAmount(
      applications.reduce((sum, item) => sum + item.amountAppliedNet, 0),
      params.currency,
    );

    return {
      discountLines,
      applications,
      redemptionUpdates,
      rawSubtotalNet,
      adjustedSubtotalNet: roundCurrencyAmount(Math.max(0, rawSubtotalNet - discountTotal), params.currency),
    };
  }

  /**
   * Share of a price difference in the time `from` to `until` that promotions take off, as they also discount (or
   * discounted) the period charge itself: free periods all of it, percentages their percent, free days the overlap.
   * Fixed amounts do not depend on the price. `invoiceId`: the promotions applied to that invoice instead of the
   * active ones.
   */
  async priceDifferenceDiscountShare(params: {
    subscriptionId: string;
    from: Date;
    until: Date;
    /** The periods in that time: a promotion for N periods may cover only the first of them. */
    periods?: PromotionChargePeriod[];
    /** Period price; decides whether a percentage reached its maximum discount (then the price no longer matters). */
    periodNet: number;
    currency?: string;
    invoiceId?: string;
  }): Promise<number> {
    const redemptions = params.invoiceId
      ? (await this.invoicePromotionApplicationsRepository.findByInvoiceId(params.invoiceId))
          .map((application) => application.redemption)
          .filter((redemption) => redemption?.subscriptionId === params.subscriptionId)
      : (await this.promotionRedemptionsRepository.findActiveBySubscription(params.subscriptionId)).filter(
          ({ promotion, subscription }) =>
            promotion?.isActive !== false &&
            (!promotion || !subscription || isPlanEligible(promotion, subscription.planId)),
        );
    let retained = 1;

    for (const redemption of redemptions) {
      if (redemption?.promotion) {
        retained *= 1 - (await this.priceDifferenceShareOf(redemption, params));
      }
    }

    return Math.min(1, Math.max(0, 1 - retained));
  }

  private async priceDifferenceShareOf(
    redemption: PromotionRedemptionEntity,
    params: {
      from: Date;
      until: Date;
      periods?: PromotionChargePeriod[];
      periodNet: number;
      currency?: string;
      invoiceId?: string;
    },
  ): Promise<number> {
    const promotion = redemption.promotion!;

    // The invoice may charge several periods: the promotion must cover the one this is about.
    if (params.invoiceId && !coversTime(redemption, params.from)) {
      return 0;
    }

    // All periods are used up; only the rest of the last one is still covered.
    if (
      !params.invoiceId &&
      redemption.remainingBillingPeriods != null &&
      redemption.remainingBillingPeriods <= 0 &&
      !(redemption.coveredUntil && params.from < redemption.coveredUntil)
    ) {
      return 0;
    }

    // Not invoiced yet: the promotion will cover the same periods when they are.
    const covered = !params.invoiceId && params.periods?.length ? coveredPeriods(redemption, params.periods).share : 1;

    switch (promotion.advantageType) {
      case PromotionAdvantageType.FREE_BILLING_PERIODS:
        return covered;

      case PromotionAdvantageType.PERCENTAGE: {
        const share = percentageConfig(promotion).percent / 100;
        const cap = await this.resolveMaxDiscount(redemption, normalizeCurrency(params.currency));

        return cap === undefined || (cap !== null && params.periodNet * share >= cap) ? 0 : share * covered;
      }

      case PromotionAdvantageType.FREE_DAYS:
        return freeDaysShareOf(redemption, params);
      default:
        return 0;
    }
  }

  /**
   * Share of a period charge that promotions took off on its invoice; the rest is what the customer paid for the time
   * `from` to `until` of that period.
   */
  async invoicedDiscountShare(params: {
    invoiceId: string;
    subscriptionId: string;
    /** What the invoice charged for the subscription before promotions (all periods on it). */
    chargedNet: number;
    from: Date;
    until: Date;
    currency?: string;
  }): Promise<number> {
    const applications = (await this.invoicePromotionApplicationsRepository.findByInvoiceId(params.invoiceId)).filter(
      (application) => application.redemption?.subscriptionId === params.subscriptionId,
    );
    let share = 0;

    for (const { amountAppliedNet, redemption } of applications) {
      if (!redemption || !coversTime(redemption, params.from)) {
        continue;
      }

      const applied = Number(amountAppliedNet ?? 0);

      switch (redemption.promotion?.advantageType) {
        case PromotionAdvantageType.FREE_DAYS:
          share += freeDaysShare(redemption, params.from, params.until);
          break;
        case PromotionAdvantageType.FREE_BILLING_PERIODS:
          share += 1;
          break;

        case PromotionAdvantageType.PERCENTAGE: {
          const cap = await this.resolveMaxDiscount(redemption, normalizeCurrency(params.currency));

          // At its maximum a discount is a fixed amount, spread over what the invoice charged.
          share +=
            cap != null && applied >= cap
              ? averageShare(applied, params.chargedNet)
              : percentageConfig(redemption.promotion).percent / 100;
          break;
        }

        default:
          share += averageShare(applied, params.chargedNet);
      }
    }

    return Math.min(1, Math.max(0, share));
  }

  async commitRedemptionUpdates(updates: PromotionRedemptionUpdate[]): Promise<void> {
    for (const update of updates) {
      await this.applyRedemptionUpdate(update);
    }
  }

  async commitRedemptionUpdatesWithRollback(updates: PromotionRedemptionUpdate[]): Promise<RedemptionUpdateRollback[]> {
    if (updates.length === 0) {
      return [];
    }

    const rollbacks: RedemptionUpdateRollback[] = [];

    for (const update of updates) {
      const redemption = await this.promotionRedemptionsRepository.findByIdOrThrow(update.redemptionId);

      rollbacks.push({
        redemptionId: update.redemptionId,
        previousRemainingAmountNet: redemption.remainingAmountNet,
        previousRemainingBillingPeriods: redemption.remainingBillingPeriods,
        previousCoveredUntil: redemption.coveredUntil ?? null,
        previousStatus: redemption.status,
      });
    }

    await this.commitRedemptionUpdates(updates);

    return rollbacks;
  }

  async rollbackRedemptionUpdates(rollbacks: RedemptionUpdateRollback[]): Promise<void> {
    for (const rollback of rollbacks) {
      await this.promotionRedemptionsRepository.update(rollback.redemptionId, {
        remainingAmountNet: rollback.previousRemainingAmountNet ?? undefined,
        remainingBillingPeriods: rollback.previousRemainingBillingPeriods ?? undefined,
        coveredUntil: rollback.previousCoveredUntil ?? null,
        status: rollback.previousStatus,
      });
    }
  }

  async revertPromotionApplicationsForInvoice(invoiceId: string): Promise<void> {
    const applications = await this.invoicePromotionApplicationsRepository.findByInvoiceId(invoiceId);

    for (const application of applications) {
      const redemption = application.redemption;

      if (!redemption) {
        continue;
      }

      const patch: Partial<PromotionRedemptionEntity> = {};
      const amountAppliedNet = Number(application.amountAppliedNet ?? 0);
      const periodsConsumed = application.periodsConsumed ?? 0;
      // Lifetime percentage discounts have no period counter: nothing to give back.
      const lifetimePercentage =
        redemption.promotion?.advantageType === PromotionAdvantageType.PERCENTAGE &&
        redemption.remainingBillingPeriods == null;

      if (periodsConsumed > 0 && !lifetimePercentage) {
        patch.remainingBillingPeriods = (redemption.remainingBillingPeriods ?? 0) + periodsConsumed;
        patch.coveredUntil = application.previousCoveredUntil ?? null;
        patch.status = PromotionRedemptionStatus.ACTIVE;
      }

      // The rest of a period that was counted on an earlier invoice: covered again when it is charged again.
      if (
        periodsConsumed === 0 &&
        amountAppliedNet > 0 &&
        redemption.coveredUntil &&
        redemption.status === PromotionRedemptionStatus.EXHAUSTED
      ) {
        patch.status = PromotionRedemptionStatus.ACTIVE;
      }

      // Article orders: the one-time discount becomes usable again (a cancelled order cancels it afterwards).
      if (
        redemption.articleOrderId &&
        amountAppliedNet > 0 &&
        redemption.status !== PromotionRedemptionStatus.CANCELLED
      ) {
        patch.status = PromotionRedemptionStatus.ACTIVE;
      }

      if (amountAppliedNet > 0 && redemption.remainingAmountNet != null) {
        patch.remainingAmountNet = roundCurrencyAmount(
          Number(redemption.remainingAmountNet) + amountAppliedNet,
          redemption.currency,
        );
        patch.status = PromotionRedemptionStatus.ACTIVE;
      }

      if (redemption.status === PromotionRedemptionStatus.EXPIRED && periodsConsumed === 0 && amountAppliedNet > 0) {
        patch.status = PromotionRedemptionStatus.ACTIVE;
      }

      if (Object.keys(patch).length > 0) {
        await this.promotionRedemptionsRepository.update(redemption.id, patch);
      }
    }
  }

  private calculateSingleRedemption(
    redemption: PromotionRedemptionEntity,
    chargeNet: number,
    defaultTaxCategory: TaxCategory,
    chargePeriod?: { start: Date; end: Date },
    subscriptionChargeNet?: number,
    maxDiscountNet: number | null = null,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
    chargedPeriods?: PromotionChargePeriod[],
    currency?: string,
  ): { application: InvoicePromotionApplicationDraft; redemptionUpdate?: PromotionRedemptionUpdate } {
    const promotion = redemption.promotion!;

    switch (promotion.advantageType) {
      case PromotionAdvantageType.FREE_BILLING_PERIODS:
        return this.calculateFreeBillingPeriods(
          redemption,
          chargeNet,
          defaultTaxCategory,
          subscriptionChargeNet,
          language,
          chargedPeriods,
          currency,
        );
      case PromotionAdvantageType.FREE_DAYS:
        return this.calculateFreeDays(
          redemption,
          chargeNet,
          defaultTaxCategory,
          chargePeriod,
          subscriptionChargeNet,
          language,
          chargedPeriods,
          currency,
        );
      case PromotionAdvantageType.FIXED_AMOUNT_NET:
        return this.calculateFixedAmount(redemption, chargeNet, defaultTaxCategory, language, currency);
      case PromotionAdvantageType.PERCENTAGE:
        return this.calculatePercentage(
          redemption,
          chargeNet,
          defaultTaxCategory,
          subscriptionChargeNet,
          maxDiscountNet,
          language,
          chargedPeriods,
          currency,
        );
      default:
        return { application: this.emptyApplication(redemption, defaultTaxCategory, language) };
    }
  }

  private calculateFreeBillingPeriods(
    redemption: PromotionRedemptionEntity,
    chargeNet: number,
    taxCategory: TaxCategory,
    subscriptionChargeNet?: number,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
    chargedPeriods?: PromotionChargePeriod[],
    currency?: string,
  ): { application: InvoicePromotionApplicationDraft; redemptionUpdate?: PromotionRedemptionUpdate } {
    const periods = redemption.remainingBillingPeriods ?? 0;
    const waived = coveredPeriods(redemption, chargedPeriods);

    if (waived.share <= 0) {
      return {
        application: this.emptyApplication(redemption, taxCategory, language),
        redemptionUpdate: { redemptionId: redemption.id, status: PromotionRedemptionStatus.EXHAUSTED },
      };
    }

    const waiverBase = (subscriptionChargeNet ?? chargeNet) * waived.share;
    const amountAppliedNet = roundCurrencyAmount(Math.min(waiverBase, chargeNet), currency);

    return {
      application: {
        redemptionId: redemption.id,
        amountAppliedNet,
        periodsConsumed: waived.count,
        previousCoveredUntil: redemption.coveredUntil ?? null,
        description: lineText(language, 'promotionFreePeriod', { code: redemption.codeSnapshot }),
        taxCategory,
      },
      redemptionUpdate: periodCounterUpdate(redemption, periods, waived),
    };
  }

  private calculateFreeDays(
    redemption: PromotionRedemptionEntity,
    chargeNet: number,
    taxCategory: TaxCategory,
    chargePeriod?: { start: Date; end: Date },
    subscriptionChargeNet?: number,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
    chargedPeriods: PromotionChargePeriod[] = [],
    currency?: string,
  ): { application: InvoicePromotionApplicationDraft; redemptionUpdate?: PromotionRedemptionUpdate } {
    const benefitStart = redemption.benefitStartsAt ?? chargePeriod?.start ?? new Date();
    const benefitEnd =
      redemption.benefitEndsAt ??
      (() => {
        const end = new Date(benefitStart);
        const days = redemption.promotion?.advantageConfig
          ? ((redemption.promotion.advantageConfig as FreeDaysAdvantageConfig).days ?? 0)
          : 0;

        end.setDate(end.getDate() + days);

        return end;
      })();

    if (chargePeriod && chargePeriod.end <= chargePeriod.start) {
      return { application: this.emptyApplication(redemption, taxCategory, language) };
    }

    if (chargePeriod && chargePeriod.end.getTime() <= benefitStart.getTime()) {
      return { application: this.emptyApplication(redemption, taxCategory, language) };
    }

    let amountAppliedNet = 0;
    const prorationBase = subscriptionChargeNet ?? chargeNet;

    if (chargePeriod && chargePeriod.end > chargePeriod.start) {
      // A day costs differently in a short and a long period: each period of the charge is discounted on its own.
      const units = chargedPeriods.reduce((sum, period) => sum + period.units, 0);
      const parts =
        units > 0
          ? chargedPeriods.map(({ start, end, units: share }) => ({ start, end, net: (prorationBase * share) / units }))
          : [{ ...chargePeriod, net: prorationBase }];

      amountAppliedNet = parts.reduce(
        (sum, { start, end, net }) =>
          sum + calculatePromotionOverlapDiscount(net, start, end, benefitStart, benefitEnd),
        0,
      );
    }

    amountAppliedNet = roundCurrencyAmount(Math.min(amountAppliedNet, chargeNet), currency);

    const benefitFullyPastCharge = chargePeriod != null && benefitEnd.getTime() <= chargePeriod.end.getTime();
    const redemptionUpdate: PromotionRedemptionUpdate | undefined = benefitFullyPastCharge
      ? { redemptionId: redemption.id, status: PromotionRedemptionStatus.EXPIRED }
      : undefined;

    if (amountAppliedNet <= 0) {
      return { application: this.emptyApplication(redemption, taxCategory, language), redemptionUpdate };
    }

    return {
      application: {
        redemptionId: redemption.id,
        amountAppliedNet,
        periodsConsumed: 0,
        description: lineText(language, 'promotionFreeDays', { code: redemption.codeSnapshot }),
        taxCategory,
      },
      redemptionUpdate,
    };
  }

  /**
   * Percent of the period charge (`subscriptionChargeNet`, else the whole charge), capped per invoice and at the
   * charge. Limited discounts count down `remainingBillingPeriods` (exhausted at 0); lifetime discounts have none.
   */
  private calculatePercentage(
    redemption: PromotionRedemptionEntity,
    chargeNet: number,
    taxCategory: TaxCategory,
    subscriptionChargeNet?: number,
    maxDiscountNet: number | null = null,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
    chargedPeriods?: PromotionChargePeriod[],
    currency?: string,
  ): { application: InvoicePromotionApplicationDraft; redemptionUpdate?: PromotionRedemptionUpdate } {
    const periods = redemption.remainingBillingPeriods;
    const discounted = coveredPeriods(redemption, chargedPeriods);

    if (discounted.share <= 0) {
      return {
        application: this.emptyApplication(redemption, taxCategory, language),
        redemptionUpdate: { redemptionId: redemption.id, status: PromotionRedemptionStatus.EXHAUSTED },
      };
    }

    const { percent } = percentageConfig(redemption.promotion!);
    const base = (subscriptionChargeNet ?? chargeNet) * discounted.share;
    let amountAppliedNet = (Math.max(0, base) * percent) / 100;

    if (maxDiscountNet != null) {
      amountAppliedNet = Math.min(amountAppliedNet, maxDiscountNet);
    }

    amountAppliedNet = roundCurrencyAmount(Math.min(amountAppliedNet, chargeNet), currency);

    if (amountAppliedNet <= 0) {
      return { application: this.emptyApplication(redemption, taxCategory, language) };
    }

    return {
      application: {
        redemptionId: redemption.id,
        amountAppliedNet,
        periodsConsumed: discounted.count,
        previousCoveredUntil: redemption.coveredUntil ?? null,
        description: lineText(language, 'promotionPercent', {
          code: redemption.codeSnapshot,
          percent: formatLinePercent(language, percent),
        }),
        taxCategory,
      },
      redemptionUpdate: periods != null ? periodCounterUpdate(redemption, periods, discounted) : undefined,
    };
  }

  /**
   * Promotions of an article order (applied once, on the order's invoice): each active redemption discounts only the
   * lines of the articles it covers, never below zero. Fixed amounts are the order credit split proportionally across
   * those lines; percentages take the percent of each line (total capped per invoice). Discounts are grouped per tax
   * category into negative lines. Every applied redemption is exhausted afterwards (reverted when the invoice is
   * voided or discarded).
   */
  async calculateArticleOrderPromotions(params: {
    articleOrderId: string;
    currency: string;
    lines: ArticleOrderPromotionLine[];
    /** Language of the order's invoice (default: English). */
    language?: OutputLanguage;
  }): Promise<{
    discountLines: LineItemInput[];
    applications: InvoicePromotionApplicationDraft[];
    redemptionUpdates: PromotionRedemptionUpdate[];
  }> {
    const discountLines: LineItemInput[] = [];
    const applications: InvoicePromotionApplicationDraft[] = [];
    const redemptionUpdates: PromotionRedemptionUpdate[] = [];
    const redemptions = await this.promotionRedemptionsRepository.findActiveByArticleOrder(params.articleOrderId);

    if (redemptions.length === 0) {
      return { discountLines, applications, redemptionUpdates };
    }

    const chargeCurrency = normalizeCurrency(params.currency);
    // Net still discountable per line (one code per line in the cart; guards against overlapping codes anyway).
    const remainingNet = params.lines.map((line) =>
      roundCurrencyAmount(Math.max(0, Number(line.lineNet)), chargeCurrency),
    );

    for (const redemption of redemptions) {
      const promotion = redemption.promotion;

      if (!promotion || promotion.isActive === false) {
        continue;
      }

      if (
        promotion.advantageType !== PromotionAdvantageType.FIXED_AMOUNT_NET &&
        promotion.advantageType !== PromotionAdvantageType.PERCENTAGE
      ) {
        continue;
      }

      if (normalizeCurrency(redemption.currency) !== chargeCurrency) {
        this.logger.warn(
          `Promotion redemption ${redemption.id} was redeemed in ${normalizeCurrency(redemption.currency)}; not applied to an order in ${chargeCurrency}`,
        );
        continue;
      }

      const maxDiscount = await this.resolveMaxDiscount(redemption, chargeCurrency);

      if (maxDiscount === undefined) {
        continue;
      }

      const covered = new Set(redemption.articleIds ?? []);
      const eligible = params.lines
        .map((line, index) => ({ key: String(index), net: remainingNet[index]!, line }))
        .filter((entry) => covered.has(entry.line.articleId) && entry.net > 0);
      const discounts = estimateArticleDiscounts(
        promotion,
        eligible.map(({ key, net }) => ({ key, net })),
        {
          fixedAmountNet:
            promotion.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET
              ? Number(redemption.remainingAmountNet ?? 0)
              : undefined,
          maxDiscountNet: maxDiscount,
          currency: chargeCurrency,
        },
      );
      const byCategory = new Map<TaxCategory, number>();
      let applied = 0;

      for (const entry of eligible) {
        const discount = discounts.get(entry.key) ?? 0;

        if (discount <= 0) {
          continue;
        }

        const index = Number(entry.key);

        remainingNet[index] = roundCurrencyAmount(remainingNet[index]! - discount, chargeCurrency);
        byCategory.set(
          entry.line.taxCategory,
          roundCurrencyAmount((byCategory.get(entry.line.taxCategory) ?? 0) + discount, chargeCurrency),
        );
        applied = roundCurrencyAmount(applied + discount, chargeCurrency);
      }

      const isFixed = promotion.advantageType === PromotionAdvantageType.FIXED_AMOUNT_NET;
      const language = params.language ?? DEFAULT_LINE_LANGUAGE;
      const description = isFixed
        ? lineText(language, 'promotionCredit', { code: redemption.codeSnapshot })
        : lineText(language, 'promotionPercent', {
            code: redemption.codeSnapshot,
            percent: formatLinePercent(language, percentageConfig(promotion).percent),
          });

      for (const [taxCategory, amount] of byCategory) {
        discountLines.push({ description, quantity: 1, unitPriceNet: -amount, taxCategory });
      }

      if (applied > 0) {
        applications.push({
          redemptionId: redemption.id,
          amountAppliedNet: applied,
          periodsConsumed: 0,
          description,
          taxCategory: [...byCategory.keys()][0],
        });
      }

      // One-time benefit: the order is invoiced once, so the redemption is used up (leftover credit included).
      redemptionUpdates.push({
        redemptionId: redemption.id,
        ...(isFixed
          ? {
              remainingAmountNet: roundCurrencyAmount(
                Math.max(0, Number(redemption.remainingAmountNet ?? 0) - applied),
                chargeCurrency,
              ),
            }
          : {}),
        status: PromotionRedemptionStatus.EXHAUSTED,
      });
    }

    return { discountLines, applications, redemptionUpdates };
  }

  /**
   * Per-invoice cap of a percentage redemption in the charge currency: `null` without a cap (or for other types);
   * `undefined` when it cannot be converted (no rate): the redemption is skipped for this invoice and stays unused.
   * The EUR cap is converted at the ECB rate of the redemption day, so it stays the same for the redemption's life.
   */
  private async resolveMaxDiscount(
    redemption: PromotionRedemptionEntity,
    currency: string,
  ): Promise<number | null | undefined> {
    const promotion = redemption.promotion;

    if (!promotion || promotion.advantageType !== PromotionAdvantageType.PERCENTAGE) {
      return null;
    }

    const { maxDiscountNet } = percentageConfig(promotion);

    if (maxDiscountNet == null) {
      return null;
    }

    if (currency === DEFAULT_CURRENCY || !this.currencyPricing) {
      return maxDiscountNet;
    }

    try {
      return (await this.currencyPricing.deriveFromEur(maxDiscountNet, currency, { date: redemption.redeemedAt }))
        .amount;
    } catch (error) {
      this.logger.warn(
        `Promotion redemption ${redemption.id}: discount cap not convertible into ${currency} (${(error as Error).message}); not applied`,
      );

      return undefined;
    }
  }

  private calculateFixedAmount(
    redemption: PromotionRedemptionEntity,
    chargeNet: number,
    taxCategory: TaxCategory,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
    currency?: string,
  ): { application: InvoicePromotionApplicationDraft; redemptionUpdate?: PromotionRedemptionUpdate } {
    const remaining = Number(redemption.remainingAmountNet ?? 0);

    if (remaining <= 0) {
      return {
        application: this.emptyApplication(redemption, taxCategory, language),
        redemptionUpdate: {
          redemptionId: redemption.id,
          status: PromotionRedemptionStatus.EXHAUSTED,
        },
      };
    }

    const amountAppliedNet = roundCurrencyAmount(Math.min(remaining, chargeNet), currency);
    const newRemaining = roundCurrencyAmount(remaining - amountAppliedNet, currency);

    return {
      application: {
        redemptionId: redemption.id,
        amountAppliedNet,
        periodsConsumed: 0,
        description: lineText(language, 'promotionCredit', { code: redemption.codeSnapshot }),
        taxCategory,
      },
      redemptionUpdate: {
        redemptionId: redemption.id,
        remainingAmountNet: newRemaining,
        status: newRemaining <= 0 ? PromotionRedemptionStatus.EXHAUSTED : PromotionRedemptionStatus.ACTIVE,
      },
    };
  }

  private async applyRedemptionUpdate(update: PromotionRedemptionUpdate): Promise<void> {
    const patch: Partial<PromotionRedemptionEntity> = {};

    if (update.remainingAmountNet != null) {
      patch.remainingAmountNet = update.remainingAmountNet;
    }

    if (update.remainingBillingPeriods != null) {
      patch.remainingBillingPeriods = update.remainingBillingPeriods;
    }

    if (update.coveredUntil !== undefined) {
      patch.coveredUntil = update.coveredUntil;
    }

    if (update.status != null) {
      patch.status = update.status;
    }

    if (Object.keys(patch).length === 0) {
      return;
    }

    await this.promotionRedemptionsRepository.update(update.redemptionId, patch);
  }

  private emptyApplication(
    redemption: PromotionRedemptionEntity,
    taxCategory: TaxCategory,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
  ): InvoicePromotionApplicationDraft {
    return {
      redemptionId: redemption.id,
      amountAppliedNet: 0,
      periodsConsumed: 0,
      description: lineText(language, 'promotion', { code: redemption.codeSnapshot }),
      taxCategory,
    };
  }
}

const averageShare = (applied: number, chargedNet: number) => (chargedNet > 0 ? applied / chargedNet : 0);

/** {@link freeDaysShare} of several periods, each weighted with what it costs. */
function freeDaysShareOf(
  redemption: PromotionRedemptionEntity,
  { from, until, periods = [] }: { from: Date; until: Date; periods?: PromotionChargePeriod[] },
): number {
  const units = periods.reduce((sum, period) => sum + period.units, 0);

  return units > 0
    ? periods.reduce((sum, period) => sum + period.units * freeDaysShare(redemption, period.start, period.end), 0) /
        units
    : freeDaysShare(redemption, from, until);
}

/** Whether a promotion for N periods covered the period `at` lies in (others, and older ones without a date: always). */
function coversTime(redemption: PromotionRedemptionEntity, at: Date): boolean {
  return !redemption.coveredUntil || at.getTime() < new Date(redemption.coveredUntil).getTime() - PERIOD_TOLERANCE_MS;
}

/** Part of the time `from` to `until` that lies in the free days of a redemption. */
function freeDaysShare(redemption: PromotionRedemptionEntity, from: Date, until: Date): number {
  if (!redemption.benefitStartsAt || !redemption.benefitEndsAt) {
    return 0;
  }

  return (
    calculatePromotionOverlapDiscount(1000, from, until, redemption.benefitStartsAt, redemption.benefitEndsAt) / 1000
  );
}

interface PeriodCoverage {
  /** Periods counted now (not the rest of a period that was counted on an earlier invoice). */
  count: number;
  /** Covered share of the charge. */
  share: number;
  /** End of the last covered period, when a part of it is still to be charged. */
  openUntil: Date | null;
  coveredUntil: Date | null;
}

/** The periods of a charge a promotion for N periods covers. A period charged in parts counts once. */
function coveredPeriods(redemption: PromotionRedemptionEntity, periods: PromotionChargePeriod[] = []): PeriodCoverage {
  const remaining = redemption.remainingBillingPeriods ?? (isLifetimeDiscount(redemption) ? Infinity : 0);
  const total = periods.reduce((sum, { units }) => sum + units, 0);
  let coveredUntil = redemption.coveredUntil ?? null;

  if (total <= 0) {
    return { count: remaining > 0 ? 1 : 0, share: remaining > 0 ? 1 : 0, openUntil: null, coveredUntil };
  }

  let count = 0;
  let covered = 0;

  for (const period of periods) {
    const countedBefore = coveredUntil != null && period.end.getTime() <= coveredUntil.getTime() + PERIOD_TOLERANCE_MS;

    if (!countedBefore && count >= remaining) {
      break;
    }

    if (!countedBefore) {
      count += 1;
      coveredUntil = period.periodEnd;
    }

    covered += period.units;
  }

  const chargedUntil = periods[periods.length - 1].end.getTime() + PERIOD_TOLERANCE_MS;

  return {
    count,
    share: covered / total,
    openUntil: coveredUntil && coveredUntil.getTime() > chargedUntil ? coveredUntil : null,
    coveredUntil,
  };
}

/** Used up once no period is left and the last one is charged completely. */
function periodCounterUpdate(
  redemption: PromotionRedemptionEntity,
  periods: number,
  coverage: PeriodCoverage,
): PromotionRedemptionUpdate {
  const remaining = periods - coverage.count;

  return {
    redemptionId: redemption.id,
    remainingBillingPeriods: remaining,
    ...(coverage.coveredUntil ? { coveredUntil: coverage.coveredUntil } : {}),
    status:
      remaining <= 0 && !coverage.openUntil ? PromotionRedemptionStatus.EXHAUSTED : PromotionRedemptionStatus.ACTIVE,
  };
}

function isLifetimeDiscount(redemption: PromotionRedemptionEntity): boolean {
  return redemption.promotion?.advantageType === PromotionAdvantageType.PERCENTAGE;
}
