import type { ExchangeRate } from '@decabill/tax-currency-api';
import { formatBillingDate } from '@forepath/decabill/frontend/ui-billing-format';
import type { FpcTableColumn } from '@forepath/shared/frontend/ui-components';

import { describeRateSource } from '../labels/exchange-rate.labels';
import { formatExchangeRate } from '../utils/exchange-rate.utils';

export const EXCHANGE_RATE_COLUMNS: FpcTableColumn<ExchangeRate>[] = [
  {
    id: 'date',
    label: $localize`:@@tax-currency-colDate:Date`,
    value: (rate) => formatBillingDate(rate.rateDate),
    required: true,
  },
  {
    id: 'currency',
    label: $localize`:@@tax-currency-colCurrency:Currency`,
    value: (rate) => rate.currency,
    mono: true,
    required: true,
  },
  {
    id: 'rate',
    label: $localize`:@@tax-currency-colRate:Rate per 1 EUR`,
    value: (rate) => formatExchangeRate(rate.rate),
    align: 'end',
    mono: true,
  },
  {
    id: 'source',
    label: $localize`:@@tax-currency-colSource:Source`,
    value: (rate) => describeRateSource(rate.source),
    priority: 1,
  },
];
