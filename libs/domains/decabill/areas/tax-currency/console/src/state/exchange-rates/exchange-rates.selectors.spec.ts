import { createTestOverview, createTestRate } from '../../testing/exchange-rates.testing';

import { EXCHANGE_RATES_STATE, type ExchangeRatesState } from './exchange-rates.reducer';
import * as selectors from './exchange-rates.selectors';

describe('selectors of the exchange rates', () => {
  it('read one value each', () => {
    const state: ExchangeRatesState = {
      overview: createTestOverview(),
      overviewError: 'one',
      query: { limit: 25 },
      rates: [createTestRate()],
      total: 7,
      isLoading: true,
      error: 'two',
      isSaving: true,
      saveError: 'three',
      isFetching: true,
    };
    const root = { [EXCHANGE_RATES_STATE]: state };

    expect({
      overview: selectors.selectOverview(root),
      overviewError: selectors.selectOverviewError(root),
      query: selectors.selectRatesQuery(root),
      rates: selectors.selectRates(root),
      total: selectors.selectRatesTotal(root),
      isLoading: selectors.selectIsLoadingRates(root),
      error: selectors.selectRatesError(root),
      isSaving: selectors.selectIsSavingRate(root),
      saveError: selectors.selectSaveError(root),
      isFetching: selectors.selectIsFetchingRates(root),
    }).toEqual(state);
  });
});
