import type { PublicExchangeRates } from '@decabill/tax-currency-api';
import { Public } from '@forepath/shared/backend/util-access';
import { Controller, Get, Header } from '@nestjs/common';

import { ExchangeRateOverviewService } from '../services/exchange-rate-overview.service';

@Controller('public/exchange-rates')
@Public({ reason: 'The website shows prices in other currencies', protectedBy: 'only public exchange rates' })
export class PublicExchangeRatesController {
  constructor(private readonly overviews: ExchangeRateOverviewService) {}

  @Get()
  @Header('Cache-Control', 'public, max-age=900')
  async current(): Promise<PublicExchangeRates> {
    return await this.overviews.getPublicRates();
  }
}
