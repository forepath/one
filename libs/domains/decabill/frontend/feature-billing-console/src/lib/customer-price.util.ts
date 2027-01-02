import { formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';
import type { FpcMoneyOptions } from '@forepath/shared/frontend/ui-components';

/** Shown instead of a price that does not exist in the customer's currency (no explicit price, no exchange rate). */
export function priceUnavailableLabel(): string {
  return $localize`:@@featureBillingCurrency-priceUnavailable:Not available in your currency`;
}

/** Hint next to items that cannot be ordered because they have no price in the customer's currency. */
export function priceUnavailableHint(): string {
  return $localize`:@@featureBillingCurrency-priceUnavailableHint:Not available in your billing currency right now. Please try again later or contact us.`;
}

/**
 * A customer-facing catalog price in the currency of its response (`currency`, EUR when missing). Items flagged
 * `priceUnavailable` (or without an amount while flagged) show `priceUnavailableLabel()`.
 */
export function formatCustomerPrice(
  amount: number | string | null | undefined,
  currency: string | null | undefined,
  options: FpcMoneyOptions & { unavailable?: boolean } = {},
): string {
  const { unavailable, ...moneyOptions } = options;

  if (unavailable) {
    return priceUnavailableLabel();
  }

  return formatBillingMoney(amount, currency, moneyOptions);
}

/** Unit price of a meter shown on order forms (`€0.01 / GB`), in the meter's currency. */
export function formatCustomerMeterPrice(meter: {
  effectiveUnitPriceNet: number | null;
  unitLabel?: string | null;
  currency?: string | null;
  priceUnavailable?: boolean;
}): string {
  if (meter.priceUnavailable || meter.effectiveUnitPriceNet === null) {
    return priceUnavailableLabel();
  }

  const price = formatBillingMoney(meter.effectiveUnitPriceNet, meter.currency, { unitPrice: true });
  const unit = meter.unitLabel?.trim();

  return unit ? `${price} / ${unit}` : price;
}
