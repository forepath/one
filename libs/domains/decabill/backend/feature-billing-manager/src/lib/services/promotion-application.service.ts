import type { OutputLanguage } from '@forepath/shared/backend';
import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Injectable, Logger, Optional } from '@nestjs/common';

import {
  PromotionAdvantageType,
  PromotionRedemptionStatus,
  type FreeDaysAdvantageConfig,
} from '../constants/promotion.constants';
import { TaxCategory } from '../constants/tax-category.constants';
import type { InvoicePromotionApplicationDraft } from '../dto/promotion.dto';
import type { PromotionRedemptionEntity } from '../entities/promotion-redemption.entity';
import { InvoicePromotionApplicationsRepository } from '../repositories/invoice-promotion-applications.repository';
import { PromotionRedemptionsRepository } from '../repositories/promotion-redemptions.repository';
import { DEFAULT_LINE_LANGUAGE, formatLinePercent, lineText } from '../utils/line-text.util';
import {
  calculatePromotionOverlapDiscount,
  estimateArticleDiscounts,
  isPlanEligible,
  percentageConfig,
  roundMoney,
} from '../utils/promotion-advantage.util';

import { CurrencyPricingService } from './currency-pricing.service';
import type { LineItemInput } from './tax-calculation.service';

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
  previousStatus: PromotionRedemptionStatus;
}

@Injectable()
export class PromotionApplicationService {
  private readonly logger = new Logger(PromotionApplicationService.name);

  constructor(
    private readonly promotionRedemptionsRepository: PromotionRedemptionsRepository,
    private readonly invoicePromotionApplicationsRepository: InvoicePromotionApplicationsRepository,
    @Optional() private readonly currencyPricing?: CurrencyPricingService,
  ) {}

  async calculatePromotions(params: {
    userId: string;
    subscriptionId: string;
    chargeLines: LineItemInput[];
    defaultTaxCategory: TaxCategory;
    chargePeriod?: { start: Date; end: Date };
    subscriptionChargeNet?: number;
    /**
     * Currency of the charge lines (the invoice currency). Default: the subscription's currency. Fixed-amount credit
     * is only used in the currency it was redeemed in (never converted).
     */
    currency?: string;
    /** Language of the invoice the discount lines go on (default: English). */
    language?: OutputLanguage;
  }): Promise<PromotionApplicationResult & { redemptionUpdates: PromotionRedemptionUpdate[] }> {
    const language = params.language ?? DEFAULT_LINE_LANGUAGE;
    const rawSubtotalNet = roundMoney(
      params.chargeLines.reduce((sum, line) => sum + line.quantity * line.unitPriceNet, 0),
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

      remainingCharge = roundMoney(Math.max(0, remainingCharge - calculated.application.amountAppliedNet));
    }

    const discountTotal = roundMoney(applications.reduce((sum, item) => sum + item.amountAppliedNet, 0));

    return {
      discountLines,
      applications,
      redemptionUpdates,
      rawSubtotalNet,
      adjustedSubtotalNet: roundMoney(Math.max(0, rawSubtotalNet - discountTotal)),
    };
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
        patch.remainingAmountNet = roundMoney(Number(redemption.remainingAmountNet) + amountAppliedNet);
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
        );
      case PromotionAdvantageType.FREE_DAYS:
        return this.calculateFreeDays(
          redemption,
          chargeNet,
          defaultTaxCategory,
          chargePeriod,
          subscriptionChargeNet,
          language,
        );
      case PromotionAdvantageType.FIXED_AMOUNT_NET:
        return this.calculateFixedAmount(redemption, chargeNet, defaultTaxCategory, language);
      case PromotionAdvantageType.PERCENTAGE:
        return this.calculatePercentage(
          redemption,
          chargeNet,
          defaultTaxCategory,
          subscriptionChargeNet,
          maxDiscountNet,
          language,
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
  ): { application: InvoicePromotionApplicationDraft; redemptionUpdate?: PromotionRedemptionUpdate } {
    const periods = redemption.remainingBillingPeriods ?? 0;

    if (periods <= 0) {
      return { application: this.emptyApplication(redemption, taxCategory, language) };
    }

    const waiverBase = subscriptionChargeNet ?? chargeNet;
    const amountAppliedNet = roundMoney(Math.min(waiverBase, chargeNet));
    const remaining = periods - 1;

    return {
      application: {
        redemptionId: redemption.id,
        amountAppliedNet,
        periodsConsumed: 1,
        description: lineText(language, 'promotionFreePeriod', { code: redemption.codeSnapshot }),
        taxCategory,
      },
      redemptionUpdate: {
        redemptionId: redemption.id,
        remainingBillingPeriods: remaining,
        status: remaining <= 0 ? PromotionRedemptionStatus.EXHAUSTED : PromotionRedemptionStatus.ACTIVE,
      },
    };
  }

  private calculateFreeDays(
    redemption: PromotionRedemptionEntity,
    chargeNet: number,
    taxCategory: TaxCategory,
    chargePeriod?: { start: Date; end: Date },
    subscriptionChargeNet?: number,
    language: OutputLanguage = DEFAULT_LINE_LANGUAGE,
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
      amountAppliedNet = calculatePromotionOverlapDiscount(
        prorationBase,
        chargePeriod.start,
        chargePeriod.end,
        benefitStart,
        benefitEnd,
      );
    }

    amountAppliedNet = roundMoney(Math.min(amountAppliedNet, chargeNet));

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
  ): { application: InvoicePromotionApplicationDraft; redemptionUpdate?: PromotionRedemptionUpdate } {
    const periods = redemption.remainingBillingPeriods;

    if (periods != null && periods <= 0) {
      return {
        application: this.emptyApplication(redemption, taxCategory, language),
        redemptionUpdate: { redemptionId: redemption.id, status: PromotionRedemptionStatus.EXHAUSTED },
      };
    }

    const { percent } = percentageConfig(redemption.promotion!);
    const base = subscriptionChargeNet ?? chargeNet;
    let amountAppliedNet = (Math.max(0, base) * percent) / 100;

    if (maxDiscountNet != null) {
      amountAppliedNet = Math.min(amountAppliedNet, maxDiscountNet);
    }

    amountAppliedNet = roundMoney(Math.min(amountAppliedNet, chargeNet));

    if (amountAppliedNet <= 0) {
      return { application: this.emptyApplication(redemption, taxCategory, language) };
    }

    const remaining = periods != null ? periods - 1 : undefined;

    return {
      application: {
        redemptionId: redemption.id,
        amountAppliedNet,
        periodsConsumed: 1,
        description: lineText(language, 'promotionPercent', {
          code: redemption.codeSnapshot,
          percent: formatLinePercent(language, percent),
        }),
        taxCategory,
      },
      redemptionUpdate:
        remaining !== undefined
          ? {
              redemptionId: redemption.id,
              remainingBillingPeriods: remaining,
              status: remaining <= 0 ? PromotionRedemptionStatus.EXHAUSTED : PromotionRedemptionStatus.ACTIVE,
            }
          : undefined,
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
    const remainingNet = params.lines.map((line) => roundMoney(Math.max(0, Number(line.lineNet))));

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

        remainingNet[index] = roundMoney(remainingNet[index]! - discount);
        byCategory.set(entry.line.taxCategory, roundMoney((byCategory.get(entry.line.taxCategory) ?? 0) + discount));
        applied = roundMoney(applied + discount);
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
          ? { remainingAmountNet: roundMoney(Math.max(0, Number(redemption.remainingAmountNet ?? 0) - applied)) }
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

    const amountAppliedNet = roundMoney(Math.min(remaining, chargeNet));
    const newRemaining = roundMoney(remaining - amountAppliedNet);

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
