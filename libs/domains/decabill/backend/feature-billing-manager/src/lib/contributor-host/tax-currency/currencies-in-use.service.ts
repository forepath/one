import { CUSTOMER_CURRENCIES, type CustomerCurrenciesApi } from '@decabill/profiles-api';
import type { CustomerCurrenciesInUseApi } from '@decabill/tax-currency-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

/** Tells the area tax-currency in which currencies customers pay. Goes with the area profiles. */
@Injectable()
export class CurrenciesInUseService implements CustomerCurrenciesInUseApi {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(CUSTOMER_CURRENCIES) private readonly customerCurrency: CustomerCurrenciesApi,
  ) {}

  async listInUse(): Promise<string[]> {
    const rows: Array<{ currency: string }> = await this.dataSource.query(
      `SELECT DISTINCT UPPER(p.billing_currency) AS currency
       FROM billing_customer_profiles p JOIN users u ON u.id = p.user_id
       WHERE u.tenant_id = $1 AND p.billing_currency IS NOT NULL AND UPPER(p.billing_currency) <> 'EUR'`,
      [getRequiredTenantId()],
    );
    const used = (rows ?? []).map((row) => normalizeCurrency(row.currency, '')).filter((code) => isKnownCurrency(code));
    const found = new Set([this.customerCurrency.tenantDefaultCurrency(), ...used]);

    found.delete(DEFAULT_CURRENCY);

    return [...found].sort();
  }
}
