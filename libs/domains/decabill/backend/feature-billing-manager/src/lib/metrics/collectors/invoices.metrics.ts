import { type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { Inject, Injectable } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import { InvoiceStatus, OPEN_OVERDUE_INVOICE_STATUSES } from '../../constants/invoice-status.constants';
import { InvoicesRepository } from '../../repositories/invoices.repository';
import { OpenPositionsRepository } from '../../repositories/open-positions.repository';
import { InvoiceCreationService } from '../../services/invoice-creation.service';
import type { MetricsCollector } from '../metrics-collector.types';
import { TenantGaugesService } from '../tenant-gauges.service';

/**
 * The unbilled total prices every open position (charge periods, promotions, meters, minimum amounts) per customer;
 * it cannot be reduced to one aggregate query, so it is recomputed at most every 15 minutes per tenant.
 */
const UNBILLED_TOTAL_REFRESH_MS = 15 * 60_000;

interface UnbilledTotalSnapshot {
  currency: string;
  total: number;
  computedAt: number;
}

@Injectable()
export class InvoicesMetrics implements MetricsCollector {
  readonly area = 'invoices';
  private readonly unbilledTotals = new Map<string, UnbilledTotalSnapshot>();

  constructor(
    private readonly gauges: TenantGaugesService,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly invoiceCreationService: InvoiceCreationService,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
  ) {}

  async collect(tenantId: string): Promise<void> {
    for (const status of OPEN_OVERDUE_INVOICE_STATUSES) {
      const count = await this.invoicesRepository.countByStatus(status);

      this.gauges.set('decabill.invoices.open', count, { tenant_id: tenantId, status });
    }

    const overdueCount = await this.invoicesRepository.countByStatus(InvoiceStatus.OVERDUE);

    this.gauges.set('decabill.invoices.overdue', overdueCount, { tenant_id: tenantId });

    // Amounts in the tenant's functional currency (today's rate); balances without a rate are left out.
    const currency = this.fx.functionalCurrency();
    const openOverdue = await this.invoicesRepository.findGlobalOpenOverdueSummary(currency);

    this.gauges.setAmount('decabill.invoices.open_total', openOverdue.totalBalance, tenantId, currency);

    const userIdsWithUnbilled = await this.openPositionsRepository.findDistinctUserIdsWithUnbilled();
    const unbilledTotal = await this.resolveUnbilledTotal(tenantId, currency, userIdsWithUnbilled);

    this.gauges.setAmount('decabill.open_positions.unbilled_total', unbilledTotal, tenantId, currency);
    this.gauges.set('decabill.open_positions.unbilled_users', userIdsWithUnbilled.length, {
      tenant_id: tenantId,
    });
  }

  /**
   * Same total as the admin billing summary: every customer's unbilled amounts (per currency) converted into the
   * functional currency at today's rate. Cached per tenant for `UNBILLED_TOTAL_REFRESH_MS`.
   */
  private async resolveUnbilledTotal(tenantId: string, currency: string, userIds: string[]): Promise<number> {
    const cached = this.unbilledTotals.get(tenantId);

    if (cached && cached.currency === currency && Date.now() - cached.computedAt < UNBILLED_TOTAL_REFRESH_MS) {
      return cached.total;
    }

    // Unbilled usage is in the subscription currencies: converted into the functional currency at today's rate.
    const unbilledBatch = this.fx.batch(currency);
    const today = new Date().toISOString().slice(0, 10);
    let unbilledTotal = 0;

    for (const userId of userIds) {
      for (const entry of await this.invoiceCreationService.getUnbilledTotalsForUser(userId)) {
        unbilledTotal += (await unbilledBatch.convert(entry.amount, entry.currency, today)) ?? 0;
      }
    }

    const total = Math.round(unbilledTotal * 100) / 100;

    this.unbilledTotals.set(tenantId, { currency, total, computedAt: Date.now() });

    return total;
  }
}
