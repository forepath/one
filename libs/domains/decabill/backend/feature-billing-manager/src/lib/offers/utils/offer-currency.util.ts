import { DEFAULT_CURRENCY, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException } from '@nestjs/common';

import { OfferLineType } from '../constants/offer-line-type.constants';

/**
 * Subscriptions and open positions are billed in the customer's billing currency: an offer can only create them
 * (plan template lines, billing to open positions) when its currency is the customer's billing currency (EUR offers
 * for customers without another billing currency, as before). Other offers have to bill their lines with an invoice
 * in the offer currency.
 *
 * @param customerCurrency the customer's billing currency (`CustomerCurrencyService.resolve`; default EUR).
 */
export function offerCurrencyViolation(
  currency: string | null | undefined,
  billToOpenPositions: boolean | null | undefined,
  lineTypes: Iterable<string>,
  customerCurrency: string | null | undefined = DEFAULT_CURRENCY,
): string | null {
  const code = normalizeCurrency(currency);
  const billingCurrency = normalizeCurrency(customerCurrency);

  if (code === billingCurrency) {
    return null;
  }

  if ([...lineTypes].includes(OfferLineType.PLAN_TEMPLATE)) {
    return `Plan template lines are only supported for offers in the customer's billing currency (${billingCurrency}); this offer is in ${code}`;
  }

  if (billToOpenPositions) {
    return `Billing to open positions is only supported for offers in the customer's billing currency (${billingCurrency}); this offer is in ${code}`;
  }

  return null;
}

/** Throws 400 when the offer currency cannot be used with its plan template lines or open-position billing. */
export function assertOfferCurrencySupported(
  currency: string | null | undefined,
  billToOpenPositions: boolean | null | undefined,
  lineTypes: Iterable<string>,
  customerCurrency: string | null | undefined = DEFAULT_CURRENCY,
): void {
  const violation = offerCurrencyViolation(currency, billToOpenPositions, lineTypes, customerCurrency);

  if (violation) {
    throw new BadRequestException(violation);
  }
}
