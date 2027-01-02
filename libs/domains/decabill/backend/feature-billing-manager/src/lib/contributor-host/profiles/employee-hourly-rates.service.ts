import type { CurrencyPrice, EmployeeRatesApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { CatalogPriceTargetType } from '../../constants/catalog-price.constants';
import {
  ProjectCostValuationService,
  tenantFunctionalCurrency,
} from '../../projects/services/project-cost-valuation.service';
import { CatalogPricesService } from '../../services/catalog-prices.service';

const TARGET = CatalogPriceTargetType.EMPLOYEE_HOURLY_RATE;

/** Rates of employees are prices of the catalog, and projects value recorded hours with them. */
@Injectable()
export class EmployeeHourlyRatesService implements EmployeeRatesApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  functionalCurrency(): string {
    return tenantFunctionalCurrency();
  }

  validateRate({ currency, amount }: CurrencyPrice, baseCurrency: string): CurrencyPrice {
    return this.prices().validatePrice(TARGET, currency, amount, baseCurrency);
  }

  async listRates(profileId: string): Promise<CurrencyPrice[]> {
    return (await this.prices().listForTargets(TARGET, [profileId])).get(profileId) ?? [];
  }

  async replaceRates(profileId: string, rates: readonly CurrencyPrice[], baseCurrency: string): Promise<void> {
    await this.prices().replaceAll(TARGET, profileId, [...rates], undefined, baseCurrency);
  }

  async deleteRate(profileId: string, currency: string): Promise<void> {
    await this.prices().delete(TARGET, profileId, currency);
  }

  async deleteAllRates(profileId: string): Promise<void> {
    await this.prices().deleteForTarget(TARGET, profileId);
  }

  async valuePendingHours(tenantId: string): Promise<void> {
    await this.valuation().valuePending({ tenantId });
  }

  async revalueHours(
    tenantId: string,
    userId: string,
    period: { from?: string | null; to?: string | null },
  ): Promise<{ cleared: number; valued: number }> {
    const { cleared, result } = await this.valuation().revalue(tenantId, userId, period);

    return { cleared, valued: (result?.timeEntries ?? 0) + (result?.trips ?? 0) };
  }

  /** Taken when needed: both belong to the billing module, which itself needs the areas to start. */
  private prices(): CatalogPricesService {
    return this.moduleRef.get(CatalogPricesService, { strict: false });
  }

  private valuation(): ProjectCostValuationService {
    return this.moduleRef.get(ProjectCostValuationService, { strict: false });
  }
}
