import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { ForbiddenException, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { AccountingFxService } from '../accounting/services/accounting-fx.service';
import type { ExchangeRateCurrencyStatusDto, ExchangeRatesOverviewDto } from '../dto/exchange-rates.dto';

import { BillingTenantService } from './billing-tenant.service';
import { TenantsGlobalViewsConfigService } from './tenants-global-views-config.service';

/** Document currencies of the request tenant (invoices, supplier invoices, offers, projects) with their counts. */
const TENANT_CURRENCIES_SQL = `
  SELECT currency, SUM(cnt)::int AS count FROM (
    SELECT UPPER(inv.currency) AS currency, COUNT(*) AS cnt
      FROM billing_invoices inv JOIN users u ON u.id = inv.user_id
     WHERE u.tenant_id = $1 GROUP BY 1
    UNION ALL
    SELECT UPPER(si.currency), COUNT(*)
      FROM billing_supplier_invoices si JOIN billing_supplier_profiles s ON s.id = si.supplier_id
     WHERE s.tenant_id = $1 GROUP BY 1
    UNION ALL
    SELECT UPPER(o.currency), COUNT(*)
      FROM billing_offers o JOIN users u ON u.id = o.user_id
     WHERE u.tenant_id = $1 GROUP BY 1
    UNION ALL
    SELECT UPPER(p.currency), COUNT(*)
      FROM billing_projects p JOIN users u ON u.id = p.user_id
     WHERE u.tenant_id = $1 GROUP BY 1
  ) used
  WHERE currency IS NOT NULL AND currency <> ''
  GROUP BY currency
  ORDER BY currency`;

/**
 * Exchange rates outside accounting: the installation-wide rate table (ECB and manual rates) plus the currency status
 * of the request tenant. Rates have no tenant column, so changing them is limited to tenants on
 * TENANTS_ALLOW_GLOBAL_VIEWS, or to installations with a single configured tenant.
 */
@Injectable()
export class ExchangeRatesService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly fx: AccountingFxService,
    private readonly globalViews: TenantsGlobalViewsConfigService,
    private readonly tenants: BillingTenantService,
  ) {}

  /** Whether the request tenant may change the installation-wide rates. */
  canEdit(): boolean {
    return (
      this.globalViews.isGlobalViewsAllowedForTenant(getRequiredTenantId()) ||
      this.tenants.getConfiguredTenants().length <= 1
    );
  }

  assertCanEdit(): void {
    if (!this.canEdit()) {
      throw new ForbiddenException(
        'Exchange rates apply to every tenant and can only be changed by a tenant on TENANTS_ALLOW_GLOBAL_VIEWS',
      );
    }
  }

  async overview(today = new Date().toISOString().slice(0, 10)): Promise<ExchangeRatesOverviewDto> {
    const functionalCurrency = this.fx.functionalCurrency();
    const rows: Array<{ currency: string; count: number | string }> = await this.dataSource.query(
      TENANT_CURRENCIES_SQL,
      [getRequiredTenantId()],
    );
    const counts = new Map<string, number>();

    for (const row of rows) {
      const currency = String(row.currency).trim().toUpperCase();

      if (/^[A-Z]{3}$/.test(currency) && currency !== 'EUR') {
        counts.set(currency, (counts.get(currency) ?? 0) + Number(row.count ?? 0));
      }
    }

    if (functionalCurrency !== 'EUR' && !counts.has(functionalCurrency)) {
      counts.set(functionalCurrency, 0);
    }

    const currencies: ExchangeRateCurrencyStatusDto[] = [];

    for (const currency of [...counts.keys()].sort()) {
      const rate = await this.fx.findRate(currency, today, 'EUR');

      currencies.push({
        currency,
        documentCount: counts.get(currency) ?? 0,
        rate: rate?.rate ?? null,
        rateDate: rate?.rateDate ?? null,
        source: rate?.source ?? null,
        hasCurrentRate: rate !== null,
      });
    }

    const [latest] = await this.dataSource.query(
      `SELECT MAX(rate_date)::text AS latest FROM billing_accounting_fx_rates WHERE source = 'ecb'`,
    );

    return {
      functionalCurrency,
      currencies,
      missingCurrencies: currencies.filter((c) => !c.hasCurrentRate).map((c) => c.currency),
      latestEcbRateDate: latest?.latest ?? null,
      canEdit: this.canEdit(),
    };
  }
}
