import type { CurrencyUsageApi, DocumentCurrencyCount } from '@decabill/tax-currency-api';
import { Injectable, Optional } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { ProviderModuleRegistryService } from '../services/provider-module-registry.service';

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

/** Tells areas which currencies the installation uses, in the tables of everything that is not an area yet. */
@Injectable()
export class CurrencyUsageService implements CurrencyUsageApi {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @Optional() private readonly providerModules?: ProviderModuleRegistryService,
  ) {}

  async listTenantDocumentCurrencies(tenantId: string): Promise<DocumentCurrencyCount[]> {
    return await this.dataSource.query(TENANT_CURRENCIES_SQL, [tenantId]);
  }

  /** `billing_catalog_prices` never holds EUR. A provider counts when an active service type uses it. */
  async needsForeignRates(): Promise<boolean> {
    const foreignCatalogProviders = (this.providerModules?.list() ?? [])
      .filter((m) => (m.catalogCurrency || 'EUR').trim().toUpperCase() !== 'EUR')
      .map((m) => m.id);
    const providerCheck = foreignCatalogProviders.length
      ? `
            OR EXISTS (SELECT 1 FROM billing_service_types
                       WHERE is_active AND (provider = ANY($1::text[]) OR allowed_providers ?| $1::text[]))`
      : '';
    const [row] = await this.dataSource.query(
      `SELECT (EXISTS (SELECT 1 FROM billing_invoices WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_supplier_invoices WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_offers WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_projects WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_inventory_articles WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_employee_profiles
                       WHERE hourly_cost_rate_currency IS NOT NULL AND UPPER(hourly_cost_rate_currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_customer_profiles
                       WHERE billing_currency IS NOT NULL AND UPPER(billing_currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_subscriptions WHERE UPPER(currency) <> 'EUR')
            OR EXISTS (SELECT 1 FROM billing_catalog_prices)${providerCheck}) AS needed`,
      ...(foreignCatalogProviders.length ? [[foreignCatalogProviders]] : []),
    );

    return Boolean(row?.needed);
  }
}
