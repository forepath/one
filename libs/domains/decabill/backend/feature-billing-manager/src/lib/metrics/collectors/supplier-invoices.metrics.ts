import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { Inject, Injectable } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { SupplierInvoicesRepository } from '../../repositories/supplier-invoices.repository';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

@Injectable()
export class SupplierInvoicesMetrics implements MetricsCollector {
  readonly area = 'supplier-invoices';

  constructor(
    private readonly gauges: TenantGaugesService,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    private readonly supplierInvoicesRepository: SupplierInvoicesRepository,
  ) {}

  async collect(tenantId: string): Promise<void> {
    const currency = this.fx.functionalCurrency();
    const stats = await this.supplierInvoicesRepository.summaryStats(currency);

    this.gauges.set('decabill.payables.open', stats.openCount, { tenant_id: tenantId });
    this.gauges.set('decabill.payables.draft', stats.draftCount, { tenant_id: tenantId });
    this.gauges.setAmount('decabill.payables.open_total', Math.round(stats.openGross * 100) / 100, tenantId, currency);
  }
}
