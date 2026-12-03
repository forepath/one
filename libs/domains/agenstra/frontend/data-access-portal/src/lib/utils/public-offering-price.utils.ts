import { formatNumber, getCurrencySymbol } from '@angular/common';

import type { PublicServicePlanOffering } from '../types/portal-service-plans.types';

/** Currency of offerings without one (older APIs; Agenstra prices are EUR by default). */
export const DEFAULT_PUBLIC_OFFERING_CURRENCY = 'EUR';

export interface PublicOfferingPriceDisplay {
  prefix: string;
  /** Gross amount in `currency`; `null` when the offering has no price in it. */
  amount: number | null;
  /** ISO 4217 code of `amount`. */
  currency: string;
  /** No price in `currency` (no explicit price and no exchange rate). */
  unavailable: boolean;
}

export function formatPublicOfferingPrice(plan: PublicServicePlanOffering): PublicOfferingPriceDisplay {
  const currency = plan.currency || DEFAULT_PUBLIC_OFFERING_CURRENCY;

  if (plan.priceUnavailable || plan.totalGross === null || plan.totalGross === undefined) {
    return { prefix: '', amount: null, currency, unavailable: true };
  }

  if (plan.allowCustomerServerTypeSelection && plan.totalGrossFrom != null && plan.totalGrossFrom < plan.totalGross) {
    return { prefix: 'from ', amount: plan.totalGrossFrom, currency, unavailable: false };
  }

  return { prefix: '', amount: plan.totalGross, currency, unavailable: false };
}

/**
 * Price text of marketing cards: the currency symbol followed by the amount with two decimals in the page locale
 * (`€12.34`, `$12.34`, `CHF 12.34`). EUR keeps exactly the former `€` + number output.
 */
export function formatPublicOfferingAmount(
  amount: number,
  currency: string | null | undefined,
  locale: string,
): string {
  const code = (currency || DEFAULT_PUBLIC_OFFERING_CURRENCY).toUpperCase();
  const value = formatNumber(amount, locale, '1.2-2');

  if (code === DEFAULT_PUBLIC_OFFERING_CURRENCY) {
    return `€${value}`;
  }

  const symbol = getCurrencySymbol(code, 'narrow', locale);

  // Letter symbols (CHF, kr, zł) need a space; sign symbols ($, £, ¥) are written directly before the amount.
  return /\p{L}$/u.test(symbol) ? `${symbol} ${value}` : `${symbol}${value}`;
}
