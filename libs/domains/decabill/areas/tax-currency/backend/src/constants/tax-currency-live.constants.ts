import { TAX_CURRENCY_AREA } from '@decabill/tax-currency-api';
import { live } from '@forepath/shared/backend/util-live';

import { ExchangeRatesLiveAccess } from '../guards/exchange-rates-live.access';

/** Changed exchange rates. They are written by query, so the service sends the notice itself. */
export const TAX_CURRENCY_LIVE = live(TAX_CURRENCY_AREA, {
  access: ExchangeRatesLiveAccess,
  scope: 'billing:admin',
});
