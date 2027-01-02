import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { Inject, Injectable } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { OfferStatus } from '../../offers/constants/offer-status.constants';
import { OffersRepository } from '../../offers/repositories/offers.repository';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class OffersMetrics implements MetricsCollector {
  readonly area = 'offers';

  constructor(
    private readonly gauges: TenantGaugesService,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    private readonly offersRepository: OffersRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    this.gauges.setStates(
      'decabill.offers',
      tenantId,
      Object.values(OfferStatus),
      await this.offersRepository.countGroupedByStatus(),
    );

    // Pending = sent (archived) offers, gross at today's rate in the functional currency.
    const currency = this.fx.functionalCurrency();
    const pending = await this.offersRepository.sumGrossByStatus(OfferStatus.ARCHIVED, currency);

    this.gauges.setAmount('decabill.offers.pending_total', Math.round(pending.total * 100) / 100, tenantId, currency);
  }
}
