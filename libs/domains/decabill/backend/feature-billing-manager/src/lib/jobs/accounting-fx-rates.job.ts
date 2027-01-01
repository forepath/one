import { defineJob, type JobRunner, runWithTenantId } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { AccountingConfigService } from '../accounting/services/accounting-config.service';
import { AccountingFxService } from '../accounting/services/accounting-fx.service';
import { BillingTenantService } from '../services/billing-tenant.service';

@Injectable()
export class AccountingFxRatesRunner implements JobRunner<object> {
  constructor(
    private readonly tenants: BillingTenantService,
    private readonly accounting: AccountingConfigService,
    private readonly fx: AccountingFxService,
  ) {}

  /** Only fetched when a tenant needs them, so that an installation with euros alone calls nobody. */
  async run(): Promise<void> {
    let accounting = false;
    const currencies: string[] = [];

    for (const tenantId of this.tenants.getConfiguredTenants()) {
      await runWithTenantId(tenantId, async () => {
        accounting ||= this.accounting.isEnabled();
        currencies.push(this.fx.functionalCurrency(), process.env.BILLING_DEFAULT_CURRENCY || 'EUR');
      });
    }

    if (accounting || (await this.fx.ratesNeeded(currencies))) {
      await this.fx.fetchEcbRates();
    }
  }
}

/** Reference rates of the European Central Bank, published at about 16:00 on working days. */
export const accountingFxRatesJob = defineJob({
  name: 'accounting-fx-rates',
  unitName: 'accounting-fx-rates.coordinator',
  queue: 'accounting',
  schedule: { cron: '30 16 * * 1-5', setting: 'BILLING_ACCOUNTING_FX_CRON', tz: 'Europe/Berlin' },
  run: AccountingFxRatesRunner,
  timeout: '5m',
});
