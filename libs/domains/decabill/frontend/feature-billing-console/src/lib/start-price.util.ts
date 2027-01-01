import type {
  PricingPreviewResponse,
  ServicePlanResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';
import { formatBillingDate, formatBillingMoney } from '@forepath/decabill/frontend/ui-billing-format';

export interface StartPriceRow {
  label: string;
  amount: number;
}

/** Setup fee and first price of an order (gross); the later price always stands below a different first one. */
export function orderStartPriceRows(pricing: PricingPreviewResponse | null | undefined): StartPriceRow[] {
  if (!pricing || pricing.priceUnavailable) return [];

  const { setup, firstRate, firstPeriod } = pricing;

  return [
    ...(setup ? [{ label: $localize`:@@featurePricing-setupOnce:Setup fee (once)`, amount: setup.totalGross }] : []),
    ...(firstPeriod
      ? [
          {
            label: $localize`:@@featurePricing-firstPeriodUntil:First period until ${formatBillingDate(firstPeriod.endsAt)}:date: (${firstPeriod.days}:days: of ${firstPeriod.fullDays}:fullDays: days)`,
            amount: firstPeriod.totalGross,
          },
        ]
      : []),
    ...(firstRate
      ? [
          {
            label: $localize`:@@featurePricing-priceUntil:Price until ${formatBillingDate(firstRate.endsAt)}:date:`,
            amount: firstRate.totalGross,
          },
          { label: $localize`:@@featurePricing-priceAfter:Price after that`, amount: pricing.totalGross },
        ]
      : []),
  ];
}

/** Setup fee and first price of a plan before it is configured (net, like the plan price shown with it). */
export function planStartPriceNote(
  plan: Pick<ServicePlanResponse, 'currency' | 'priceUnavailable'>,
  setupFee: number | null | undefined,
  firstPrice: number | null | undefined,
): string | null {
  if (plan.priceUnavailable) return null;

  const money = (amount: number): string => formatBillingMoney(amount, plan.currency);

  return (
    [
      setupFee ? $localize`:@@featurePricing-planSetup:plus ${money(setupFee)}:amount: setup fee, once` : null,
      firstPrice !== null && firstPrice !== undefined
        ? $localize`:@@featurePricing-planFirstPrice:first period ${money(firstPrice)}:amount:`
        : null,
    ]
      .filter(Boolean)
      .join(', ') || null
  );
}
