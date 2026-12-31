import { Injectable } from '@nestjs/common';

import { BillingIntervalType, type ServicePlanEntity } from '../entities/service-plan.entity';
import type { SubscriptionEntity } from '../entities/subscription.entity';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';
import { type ChargedPeriod, chargedPeriods, chargedUnits } from '../utils/billing-proration.util';
import { subscriptionStartedAt } from '../utils/first-billing-period.util';
import { type FirstRate, firstRateAdjustment, firstRateUnits, type RatedPrice } from '../utils/first-rate.util';
import { earliestBillFrom } from '../utils/open-position-grouping.util';
import { getEarliestProvisionedAt } from '../utils/provisioned-billing.util';

export interface SubscriptionChargePeriod {
  baseAmount: number;
  /** Period prices the charge costs (1 for a whole period); add-ons of the same charge use it too. */
  units: number;
  /** The billing periods of the charge (one-time plans: none). */
  periods: ChargedPeriod[];
  periodStart: Date;
  periodEnd: Date;
}

/** Time a charge covers: open positions know their start; without one it starts where the last charge ended. */
export interface ChargeSpan {
  from?: Date | null;
  until: Date;
}

/** How a price change within the running period is settled (see {@link SubscriptionChargePeriodService.priceChange}). */
export interface PriceChangeSettlement {
  /** The running period is on an invoice already; otherwise its later charge uses the new price throughout. */
  periodInvoiced: boolean;
  /** Net correction before discounts: positive is charged, negative is credited. */
  adjustmentNet: number;
  /** Time the correction is about. */
  from: Date;
  until: Date;
  /** The billing periods (or parts of them) in that time. */
  periods: ChargedPeriod[];
}

/** First rates a price change has to respect (see `priceChange`). */
export interface PriceChangeRates {
  fixed?: FirstRate | null;
  added?: readonly RatedPrice[];
  removed?: readonly RatedPrice[];
}

@Injectable()
export class SubscriptionChargePeriodService {
  constructor(
    private readonly invoicesRepository: InvoicesRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly openPositionsRepository: OpenPositionsRepository,
  ) {}

  /** Where the next charge of the subscription starts: the end of the last one, else the start of the subscription. */
  async nextChargeStart(subscription: SubscriptionEntity): Promise<Date> {
    return (
      (await this.openPositionsRepository.findChargedUntil(subscription.id)) ??
      subscriptionStartedAt(subscription) ??
      subscription.currentPeriodStart ??
      new Date()
    );
  }

  /** Amount of the time `span` covers. Null when there is nothing to charge. */
  async resolveChargePeriod(
    subscription: SubscriptionEntity,
    plan: ServicePlanEntity,
    fullPeriodPrice: number,
    span: ChargeSpan,
    now: Date = new Date(),
    /** Parts of `fullPeriodPrice` with another price during their first interval. */
    ratedPrices: readonly RatedPrice[] = [],
  ): Promise<SubscriptionChargePeriod | null> {
    if (plan.billingIntervalType === BillingIntervalType.ONCE) {
      return await this.resolveOneTimeCharge(subscription, fullPeriodPrice, now);
    }

    let from = span.from ?? (await this.nextChargeStart(subscription));
    let until = span.until;
    const startedAt = subscriptionStartedAt(subscription);

    // The schedule of a new subscription is calculated a moment before its row is created.
    if (startedAt && from < startedAt) {
      from = startedAt;
    }

    if (subscription.cancelEffectiveAt && subscription.cancelEffectiveAt < until) {
      until = subscription.cancelEffectiveAt;
    }

    // Billed afterwards: only time that has passed.
    if (plan.billInAdvance !== true && now < until) {
      until = now;
    }

    if (subscription.withdrawnAt) {
      const items = await this.subscriptionItemsRepository.findBySubscription(subscription.id);
      const provisionedFrom = getEarliestProvisionedAt(items);

      if (!provisionedFrom) {
        return null;
      }

      if (from < provisionedFrom) {
        from = provisionedFrom;
      }
    }

    const periods = chargedPeriods(plan, subscription, from, until);

    if (periods.length === 0) {
      return null;
    }

    const units = periods.reduce((sum, period) => sum + period.units, 0);
    const baseAmount = ratedPrices.reduce(
      (sum, { regularNet, rate }) => sum + firstRateAdjustment(plan, subscription, rate, regularNet, from, until),
      fullPeriodPrice * units,
    );

    return { baseAmount, units, periods, periodStart: from, periodEnd: until };
  }

  /**
   * Correction for a price change at `at` within the running period.
   *
   * - Period not invoiced yet (always when billed afterwards): the period is later charged at the new price as a whole,
   *   so the time used until now is corrected by the difference to the old price. This includes earlier periods that
   *   still wait for their invoice, and works for any number of changes in one period.
   * - Period already invoiced: only the rest of the period changes its price.
   *
   * `rates.fixed`: only the regular price changed. The time of the first rate keeps its price and is not corrected.
   * `rates.added` / `rates.removed`: first rates of add-ons that start or end with the change.
   */
  async priceChange(
    subscription: SubscriptionEntity,
    plan: ServicePlanEntity,
    periodDeltaNet: number,
    at: Date,
    rates: PriceChangeRates = {},
  ): Promise<PriceChangeSettlement> {
    const units = (start: Date, end: Date) =>
      chargedUnits(plan, subscription, start, end) -
      firstRateUnits(plan, subscription, rates.fixed ?? null, start, end);
    const adjustment = (prices: readonly RatedPrice[] | undefined, start: Date, end: Date) =>
      (prices ?? []).reduce(
        (sum, { regularNet, rate }) => sum + firstRateAdjustment(plan, subscription, rate, regularNet, start, end),
        0,
      );
    const unbilled = await this.openPositionsRepository.findUnbilledPeriodCharges(subscription.id);
    const periodInvoiced = plan.billInAdvance === true && unbilled.length === 0;

    if (plan.billingIntervalType === BillingIntervalType.ONCE) {
      // One-time plans are paid once at the price they were ordered for.
      return { periodInvoiced, adjustmentNet: periodInvoiced ? 0 : -periodDeltaNet, from: at, until: at, periods: [] };
    }

    if (periodInvoiced) {
      const until = subscription.currentPeriodEnd ?? at;

      return {
        periodInvoiced,
        adjustmentNet:
          periodDeltaNet * units(at, until) + adjustment(rates.added, at, until) - adjustment(rates.removed, at, until),
        from: at,
        until,
        periods: chargedPeriods(plan, subscription, at, until),
      };
    }

    const from = earliestBillFrom(unbilled) ?? (await this.nextChargeStart(subscription));

    return {
      periodInvoiced,
      // `|| 0`: a change at the very start of a period corrects nothing (not "-0").
      adjustmentNet: -periodDeltaNet * units(from, at) + adjustment(rates.removed, from, at) || 0,
      from,
      until: at,
      periods: chargedPeriods(plan, subscription, from, at),
    };
  }

  /**
   * One-time plans: the full price, exactly once (no invoice for the subscription yet). A withdrawal charges nothing:
   * the whole price would be given back.
   */
  private async resolveOneTimeCharge(
    subscription: SubscriptionEntity,
    fullPeriodPrice: number,
    now: Date,
  ): Promise<SubscriptionChargePeriod | null> {
    // An accumulated invoice names only one of its subscriptions: the invoiced position counts as well.
    if (
      (await this.openPositionsRepository.hasBilledPeriodCharge(subscription.id)) ||
      (await this.invoicesRepository.findLatestBySubscription(subscription.id))
    ) {
      return null;
    }

    if (subscription.withdrawnAt) {
      return null;
    }

    const start = subscription.createdAt ?? now;

    return { baseAmount: fullPeriodPrice, units: 1, periods: [], periodStart: start, periodEnd: now };
  }
}
