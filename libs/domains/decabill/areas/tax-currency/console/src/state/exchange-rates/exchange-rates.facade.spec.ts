import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';

import { ExchangeRatesActions } from './exchange-rates.actions';
import { ExchangeRatesFacade } from './exchange-rates.facade';
import { INITIAL_EXCHANGE_RATES_STATE } from './exchange-rates.reducer';

describe('ExchangeRatesFacade', () => {
  it('shows the state and turns every call into its action', () => {
    TestBed.configureTestingModule({
      providers: [
        ExchangeRatesFacade,
        provideMockStore({ initialState: { exchangeRates: { ...INITIAL_EXCHANGE_RATES_STATE, total: 3 } } }),
      ],
    });
    const facade = TestBed.inject(ExchangeRatesFacade);
    const dispatch = jest.spyOn(TestBed.inject(MockStore), 'dispatch');
    const input = { currency: 'USD', rateDate: '2026-12-01', rate: 1.05 };

    expect(facade.total()).toBe(3);
    expect(facade.overview()).toBeNull();
    facade.loadOverview();
    facade.loadRates({ limit: 25 });
    facade.reload();
    facade.openForm();
    facade.setRate(input);
    facade.fetchEcbRates();
    expect(dispatch.mock.calls.map(([action]) => action)).toEqual([
      ExchangeRatesActions.loadOverview(),
      ExchangeRatesActions.loadRates({ query: { limit: 25 } }),
      ExchangeRatesActions.reload(),
      ExchangeRatesActions.openForm(),
      ExchangeRatesActions.setRate({ input }),
      ExchangeRatesActions.fetchEcbRates(),
    ]);
  });
});
