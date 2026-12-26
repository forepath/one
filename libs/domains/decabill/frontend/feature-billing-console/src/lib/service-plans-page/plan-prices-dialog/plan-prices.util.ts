import type {
  ServicePlanPriceChange,
  ServicePlanPriceVariant,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Row of the price table: the stored price of a variant and its price after the next run. */
export interface PlanPriceRow {
  id: string;
  providerId: string;
  region: string;
  serverType: string;
  /** Monthly provider price in EUR (null: not stored yet). */
  basePrice: number | null;
  /** Price per billing period including margins (null: not stored yet). */
  periodPrice: number | null;
  /** Monthly provider price after the next run (null: unknown or no longer listed). */
  nextBasePrice: number | null;
  isAvailable: boolean;
  isOrderable: boolean;
}

export interface PlanSubscriptionPriceRow {
  id: string;
  planName: string;
  subscriptionNumber: string;
  currency: string;
  oldPrice: number;
  newPrice: number;
}

const variantKey = (row: { providerId: string; region: string; serverType: string }) =>
  [row.providerId, row.region, row.serverType].join('|');

/** Stored variants and the ones the next run adds, sorted by provider, region and price. */
export function planPriceRows(
  stored: readonly ServicePlanPriceVariant[],
  change: Pick<ServicePlanPriceChange, 'variants'> | null | undefined,
): PlanPriceRow[] {
  const upcoming = new Map((change?.variants ?? []).map((variant) => [variantKey(variant), variant]));
  const rows: PlanPriceRow[] = stored.map((variant) => {
    const id = variantKey(variant);
    const next = upcoming.get(id);

    upcoming.delete(id);

    return {
      id,
      providerId: variant.providerId,
      region: variant.region,
      serverType: variant.serverType,
      basePrice: variant.basePrice,
      periodPrice: variant.periodPrice,
      nextBasePrice: next?.newBasePrice ?? null,
      isAvailable: variant.isAvailable,
      isOrderable: variant.isOrderable,
    };
  });

  for (const [id, variant] of upcoming) {
    rows.push({
      id,
      providerId: variant.providerId,
      region: variant.region,
      serverType: variant.serverType,
      basePrice: null,
      periodPrice: null,
      nextBasePrice: variant.newBasePrice,
      isAvailable: variant.isAvailable,
      isOrderable: variant.isOrderable,
    });
  }

  const price = (row: PlanPriceRow) => row.basePrice ?? row.nextBasePrice ?? 0;

  return rows.sort(
    (left, right) =>
      left.providerId.localeCompare(right.providerId) ||
      left.region.localeCompare(right.region) ||
      price(left) - price(right) ||
      left.serverType.localeCompare(right.serverType),
  );
}

/** Day of the last run (YYYY-MM-DD), null before the first one. */
export function lastPriceRun(stored: readonly ServicePlanPriceVariant[]): string | null {
  return stored.reduce<string | null>((last, row) => (last === null || row.runDate > last ? row.runDate : last), null);
}

/** Subscriptions whose price the next run changes. */
export function subscriptionPriceRows(changes: readonly ServicePlanPriceChange[]): PlanSubscriptionPriceRow[] {
  return changes.flatMap((change) =>
    change.subscriptions.map((subscription) => ({
      id: subscription.subscriptionId,
      planName: change.planName,
      subscriptionNumber: subscription.subscriptionNumber ?? '',
      currency: subscription.currency,
      oldPrice: subscription.oldPeriodPriceNet,
      newPrice: subscription.newPeriodPriceNet,
    })),
  );
}
