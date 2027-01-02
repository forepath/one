import { normalizeVatCountryCode, TaxCategory, TaxMode } from '@decabill/tax-currency-api';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable } from '@nestjs/common';

import { EU_VAT_RATES } from '../constants/eu-vat-rates.constants';
import { TAX_CURRENCY_SETTINGS } from '../constants/tax-currency.settings';
import type { ResolveTaxRateParams } from '../types/tax-rates.types';

const ZERO_RATE_MODES = new Set<TaxMode>([
  TaxMode.EU_REVERSE_CHARGE,
  TaxMode.THIRD_COUNTRY_B2B_NO_VAT,
  TaxMode.THIRD_COUNTRY_B2C_NO_DOMESTIC_VAT,
]);

@Injectable()
export class TaxRateConfigService {
  constructor(
    @Inject(TAX_CURRENCY_SETTINGS.token) private readonly settings: SettingsOf<typeof TAX_CURRENCY_SETTINGS>,
  ) {}

  resolveRate(params: ResolveTaxRateParams | TaxCategory): number {
    // With only a category, the rates from the settings count.
    if (typeof params === 'string') {
      return this.resolveIssuerOverrideRate(params);
    }

    const { taxCategory, taxMode, forceChargeNonEuIssuerEuB2b } = params;

    if (ZERO_RATE_MODES.has(taxMode)) {
      return 0;
    }

    if (taxMode === TaxMode.NON_EU_ISSUER_EU_B2B && !forceChargeNonEuIssuerEuB2b) {
      return 0;
    }

    const countryCode = normalizeVatCountryCode(params.countryCode);
    const entry = countryCode ? EU_VAT_RATES[countryCode] : undefined;

    if (entry) {
      if (taxCategory === TaxCategory.REDUCED) {
        return entry.reduced ?? entry.standard;
      }

      return entry.standard;
    }

    // The settings count for countries that are not in the table.
    return this.resolveIssuerOverrideRate(taxCategory);
  }

  resolveIssuerOverrideRate(taxCategory: TaxCategory): number {
    return taxCategory === TaxCategory.REDUCED ? this.settings.reducedRate : this.settings.standardRate;
  }
}
