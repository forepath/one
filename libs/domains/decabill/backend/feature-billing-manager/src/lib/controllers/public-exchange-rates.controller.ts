import { Public } from '@forepath/identity/backend';
import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Controller, Get, Header } from '@nestjs/common';

import { AccountingFxService } from '../accounting/services/accounting-fx.service';
import type { PublicExchangeRatesDto } from '../dto/public-exchange-rates.dto';

/**
 * Current exchange rates for marketing sites (landing pages convert their fixed EUR prices into the visitor's currency).
 * Public data only: ECB reference rates and the operator's manual rates, no tenant data besides the default currency.
 */
@Controller('public/exchange-rates')
@Public({ reason: 'The website shows prices in other currencies', protectedBy: 'only public exchange rates' })
export class PublicExchangeRatesController {
  constructor(private readonly fx: AccountingFxService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=900')
  async current(): Promise<PublicExchangeRatesDto> {
    const today = new Date().toISOString().slice(0, 10);
    const rates = (await this.fx.currentRates(today)).filter(
      (r) => r.currency !== 'EUR' && isKnownCurrency(r.currency) && r.rate > 0,
    );
    const defaultCurrency = normalizeCurrency(process.env['BILLING_DEFAULT_CURRENCY'], DEFAULT_CURRENCY);

    return {
      base: 'EUR',
      defaultCurrency: isKnownCurrency(defaultCurrency) ? defaultCurrency : DEFAULT_CURRENCY,
      rates: [{ currency: 'EUR', rate: 1, rateDate: today }, ...rates],
    };
  }
}
