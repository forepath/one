import { BadRequestException } from '@nestjs/common';

/**
 * Thrown when a price is needed in a currency without an explicit price and no exchange rate (EUR → currency, at most
 * 14 days old) exists. Callers that charge money must not fall back to the EUR amount.
 */
export class CurrencyPriceUnavailableException extends BadRequestException {
  constructor(
    readonly currency: string,
    readonly date: string,
  ) {
    super(`No price in ${currency} is available: no exchange rate from EUR on or before ${date}; try again later`);
  }
}
