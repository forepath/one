import { areaApi } from '@forepath/shared/shared/util-contributor-contract';

import type {
  ExchangeRatesApi,
  OssThresholdApi,
  TaxCalculationApi,
  TaxContextApi,
  VatIdsApi,
} from './tax-currency.api';

/** On the server, inject it as `ExchangeRatesApi<EntityManager>`. */
export const EXCHANGE_RATES = areaApi<ExchangeRatesApi>('tax-currency', 1, 'exchange-rates');
export const TAX_CALCULATION = areaApi<TaxCalculationApi>('tax-currency', 1, 'tax-calculation');
export const TAX_CONTEXT = areaApi<TaxContextApi>('tax-currency', 1, 'tax-context');
export const OSS_THRESHOLD = areaApi<OssThresholdApi>('tax-currency', 1, 'oss-threshold');
export const VAT_IDS = areaApi<VatIdsApi>('tax-currency', 1, 'vat-ids');

export * from './tax-currency.api';
export * from './constants/eu-member-states.constants';
export * from './constants/fx-report.constants';
export * from './constants/tax-category.constants';
export * from './constants/tax-currency.constants';
export * from './constants/tax-currency.tokens';
export * from './constants/tax-mode.constants';
export * from './constants/tax-notes.constants';
export * from './constants/vat-accounting-currency.constants';
export * from './constants/vat-id-validation.constants';
export * from './types/books.types';
export * from './types/buyer-profiles.types';
export * from './types/currency-usage.types';
export * from './types/exchange-rates.types';
export * from './types/oss-threshold.types';
export * from './types/tax-calculation.types';
export * from './types/tax-preview.types';
export * from './types/tax-treatment.types';
export * from './types/vat-ids.types';
export * from './utils/fx-report.utils';
export * from './utils/oss-ledger.utils';
export * from './utils/tax-note.utils';
export * from './utils/vat-accounting-currency.utils';
export * from './utils/vat-country.utils';
export * from './utils/vat-id.utils';
