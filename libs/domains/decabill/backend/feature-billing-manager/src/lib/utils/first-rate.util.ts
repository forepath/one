import type { SubscriptionEntity } from '../entities/subscription.entity';

import { chargedUnits } from './billing-proration.util';
import { type BillingIntervalPlan, subscriptionStartedAt } from './first-billing-period.util';

/**
 * Price of the first full interval of a subscription or add-on. It ends one interval after the start, not with the
 * (possibly much shorter) first billing period: a first month that starts on the 28th still lasts a month.
 */
export interface FirstRate {
  /** Net price per billing period while the rate applies. */
  periodNet: number;
  from: Date;
  until: Date;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** One interval after `start` (31 January plus one month: the last day of February). */
export function firstRateEnd(plan: BillingIntervalPlan, start: Date): Date {
  const value = Math.max(1, Number(plan.billingIntervalValue) || 1);
  const type = String(plan.billingIntervalType);

  if (type === 'hour') {
    return new Date(start.getTime() + (value * DAY_MS) / 24);
  }

  const end = new Date(start);

  if (type === 'day') {
    end.setDate(end.getDate() + value);

    return end;
  }

  const day = end.getDate();

  end.setDate(1);
  end.setMonth(end.getMonth() + value * (type === 'year' ? 12 : 1));
  end.setDate(Math.min(day, new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate()));

  return end;
}

/** Stored first price with its time; null when the regular price applies from the start. */
export function firstRateOf(
  plan: BillingIntervalPlan,
  periodNet: string | number | null | undefined,
  start: Date | null | undefined,
): FirstRate | null {
  if (periodNet === null || periodNet === undefined || periodNet === '' || !start) {
    return null;
  }

  const net = Number(periodNet);

  // One-time plans have a single price.
  if (!Number.isFinite(net) || net < 0 || String(plan.billingIntervalType) === 'once') {
    return null;
  }

  return { periodNet: net, from: start, until: firstRateEnd(plan, start) };
}

type RatedSubscription = Pick<SubscriptionEntity, 'createdAt' | 'confirmationDecidedAt' | 'currentPeriodEnd'>;

/** Period prices of the part of `from` to `until` the first rate applies to. */
export function firstRateUnits(
  plan: BillingIntervalPlan,
  subscription: RatedSubscription,
  rate: FirstRate | null,
  from: Date,
  until: Date,
): number {
  if (!rate) {
    return 0;
  }

  const start = from > rate.from ? from : rate.from;
  const end = until < rate.until ? until : rate.until;

  return end > start ? chargedUnits(plan, subscription, start, end) : 0;
}

/**
 * What the first rate changes on a charge of `from` to `until` at the regular price: negative for a cheaper start.
 * Zero without a first rate, so those charges stay exactly the regular ones.
 */
export function firstRateAdjustment(
  plan: BillingIntervalPlan,
  subscription: RatedSubscription,
  rate: FirstRate | null,
  regularPeriodNet: number,
  from: Date,
  until: Date,
): number {
  const units = firstRateUnits(plan, subscription, rate, from, until);

  return rate && units > 0 ? (rate.periodNet - regularPeriodNet) * units : 0;
}

/** Start of a subscription's first rate: the order or its confirmation. */
export function subscriptionFirstRate(
  plan: BillingIntervalPlan,
  subscription: Pick<SubscriptionEntity, 'createdAt' | 'confirmationDecidedAt'> & {
    firstPeriodNet?: string | null;
  },
): FirstRate | null {
  return firstRateOf(plan, subscription.firstPeriodNet, subscriptionStartedAt(subscription));
}

/** Add-ons ordered with the subscription are stored a moment after it: closer starts are the same one. */
const SAME_START_MS = 10 * 60 * 1000;

/** First rate of an add-on: from the start of the subscription, or from the day it was added later. */
export function addonFirstRate(
  plan: BillingIntervalPlan,
  subscription: Pick<SubscriptionEntity, 'createdAt' | 'confirmationDecidedAt'>,
  row: { firstUnitPriceSnapshot?: string | null; createdAt?: Date },
): FirstRate | null {
  const started = subscriptionStartedAt(subscription);
  const added = row.createdAt;
  const start = started && (!added || added.getTime() - started.getTime() <= SAME_START_MS) ? started : added;

  return firstRateOf(plan, row.firstUnitPriceSnapshot, start);
}

/** A regular period price together with the first rate that replaces it at the start. */
export interface RatedPrice {
  regularNet: number;
  rate: FirstRate | null;
}

/** Regular price and first rate of an add-on of a subscription. */
export function addonRatedPrice(
  plan: BillingIntervalPlan,
  subscription: Pick<SubscriptionEntity, 'createdAt' | 'confirmationDecidedAt'>,
  row: { unitPriceSnapshot?: string | null; firstUnitPriceSnapshot?: string | null; createdAt?: Date },
): RatedPrice {
  const price = Number(row.unitPriceSnapshot ?? 0);

  return {
    regularNet: Number.isFinite(price) && price > 0 ? price : 0,
    rate: addonFirstRate(plan, subscription, row),
  };
}

type StoredRates = { added: StoredRate[]; removed: StoredRate[] };
type StoredRate = { regularNet: number; firstNet: number; from: string };

/** First rates of a configuration change as frozen when it was accepted. */
export function restorePriceChangeRates(
  plan: BillingIntervalPlan,
  stored: StoredRates | null | undefined,
): { added: RatedPrice[]; removed: RatedPrice[] } | undefined {
  const restore = (rates: StoredRate[]) =>
    rates.map(({ regularNet, firstNet, from }) => ({ regularNet, rate: firstRateOf(plan, firstNet, new Date(from)) }));

  return stored ? { added: restore(stored.added), removed: restore(stored.removed) } : undefined;
}
