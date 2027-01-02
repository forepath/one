import type { ExchangeRatePage, ExchangeRatesOverview } from '@decabill/tax-currency-api';
import { createActionGroup, emptyProps, props } from '@ngrx/store';

import type { ExchangeRateInput, ExchangeRateQuery } from '../../types/exchange-rates.types';

export const ExchangeRatesActions = createActionGroup({
  source: 'Exchange Rates',
  events: {
    'Load Overview': emptyProps(),
    'Load Overview Success': props<{ overview: ExchangeRatesOverview }>(),
    'Load Overview Failure': props<{ error: string }>(),
    'Load Rates': props<{ query: ExchangeRateQuery }>(),
    'Load Rates Success': props<{ page: ExchangeRatePage }>(),
    'Load Rates Failure': props<{ error: string }>(),
    /** The overview and the same rates again, in the background. */
    Reload: emptyProps(),
    /** A new form does not show the error of the last one. */
    'Open Form': emptyProps(),
    'Set Rate': props<{ input: ExchangeRateInput }>(),
    'Set Rate Success': props<{ input: ExchangeRateInput }>(),
    'Set Rate Failure': props<{ error: string }>(),
    'Fetch Ecb Rates': emptyProps(),
    'Fetch Ecb Rates Success': props<{ stored: number }>(),
    'Fetch Ecb Rates Failure': props<{ error: string }>(),
  },
});
