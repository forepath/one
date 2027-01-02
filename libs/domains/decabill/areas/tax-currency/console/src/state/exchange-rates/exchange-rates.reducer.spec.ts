import { createTestOverview, createTestRate } from '../../testing/exchange-rates.testing';

import { ExchangeRatesActions } from './exchange-rates.actions';
import { exchangeRatesReducer, INITIAL_EXCHANGE_RATES_STATE } from './exchange-rates.reducer';

describe('exchangeRatesReducer', () => {
  const input = { currency: 'USD', rateDate: '2026-12-01', rate: 1.05 };
  const reduce = (...actions: Parameters<typeof exchangeRatesReducer>[1][]) =>
    actions.reduce(exchangeRatesReducer, INITIAL_EXCHANGE_RATES_STATE);

  it('keeps the last overview when it cannot be loaded again', () => {
    const overview = createTestOverview();
    const failed = reduce(
      ExchangeRatesActions.loadOverviewSuccess({ overview }),
      ExchangeRatesActions.loadOverviewFailure({ error: 'Down' }),
    );

    expect(failed).toMatchObject({ overview, overviewError: 'Down' });
    expect(
      exchangeRatesReducer(failed, ExchangeRatesActions.loadOverviewSuccess({ overview })).overviewError,
    ).toBeNull();
  });

  it('shows a page of rates', () => {
    const query = { currency: 'USD', limit: 25, offset: 0 };
    const loading = reduce(ExchangeRatesActions.loadRates({ query }));

    expect(loading).toMatchObject({ query, isLoading: true });

    const page = { items: [createTestRate()], total: 1 };

    expect(exchangeRatesReducer(loading, ExchangeRatesActions.loadRatesSuccess({ page }))).toMatchObject({
      rates: page.items,
      total: 1,
      isLoading: false,
    });
    expect(exchangeRatesReducer(loading, ExchangeRatesActions.loadRatesFailure({ error: 'Down' }))).toMatchObject({
      isLoading: false,
      error: 'Down',
    });
  });

  it('does not show that it loads in the background', () => {
    expect(reduce(ExchangeRatesActions.reload()).isLoading).toBe(false);
  });

  it('shows why a rate was not saved, until the form opens again', () => {
    const failed = reduce(
      ExchangeRatesActions.setRate({ input }),
      ExchangeRatesActions.setRateFailure({ error: 'Rate exists' }),
    );

    expect(failed).toMatchObject({ isSaving: false, saveError: 'Rate exists' });
    expect(exchangeRatesReducer(failed, ExchangeRatesActions.openForm()).saveError).toBeNull();
    expect(exchangeRatesReducer(failed, ExchangeRatesActions.setRate({ input }))).toMatchObject({
      isSaving: true,
      saveError: null,
    });
    expect(
      reduce(ExchangeRatesActions.setRate({ input }), ExchangeRatesActions.setRateSuccess({ input })).isSaving,
    ).toBe(false);
  });

  it.each([
    ExchangeRatesActions.fetchEcbRatesSuccess({ stored: 3 }),
    ExchangeRatesActions.fetchEcbRatesFailure({ error: 'Down' }),
  ])('fetches until there is an answer', (answer) => {
    const fetching = reduce(ExchangeRatesActions.fetchEcbRates());

    expect(fetching.isFetching).toBe(true);
    expect(exchangeRatesReducer(fetching, answer).isFetching).toBe(false);
  });
});
