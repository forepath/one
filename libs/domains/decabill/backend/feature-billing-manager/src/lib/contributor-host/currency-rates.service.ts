import { EXCHANGE_RATES, type ExchangeRatesApi } from '@decabill/tax-currency-api';
import { isoToday } from '@forepath/decabill/backend/util-booking-date';
import type { CurrencyRatesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

/** Tells contributors the exchange rates of today. */
@Injectable()
export class CurrencyRatesService implements CurrencyRatesApi {
  constructor(@Inject(EXCHANGE_RATES) private readonly rates: ExchangeRatesApi) {}

  async findRatePerEuro(currency: string): Promise<number | null> {
    const found = await this.rates.findRate(currency, isoToday(), 'EUR');

    return found && found.rate > 0 ? found.rate : null;
  }
}
