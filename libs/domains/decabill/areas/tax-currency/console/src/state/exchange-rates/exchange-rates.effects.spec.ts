import type { Store } from '@ngrx/store';
import { firstValueFrom, of, throwError } from 'rxjs';

import type { ExchangeRatesService } from '../../services/exchange-rates.service';
import { createTestOverview, createTestRate } from '../../testing/exchange-rates.testing';

import { ExchangeRatesActions } from './exchange-rates.actions';
import { exchangeRatesEffects } from './exchange-rates.effects';

describe('effects of the exchange rates', () => {
  const query = { currency: 'USD', limit: 25, offset: 25 };
  const input = { currency: 'USD', rateDate: '2026-12-01', rate: 1.05 };
  const store = { select: () => of(query) } as unknown as Store;
  const refused = () => throwError(() => ({ error: { message: 'Forbidden resource' } }));
  const offline = () => throwError(() => new Error('offline'));
  const service = (answers: Partial<ExchangeRatesService>) => answers as ExchangeRatesService;
  const changes = [
    ExchangeRatesActions.reload(),
    ExchangeRatesActions.setRateSuccess({ input }),
    ExchangeRatesActions.fetchEcbRatesSuccess({ stored: 3 }),
  ];

  it.each([ExchangeRatesActions.loadOverview(), ...changes])('loads the overview after $type', async (action) => {
    const overview = createTestOverview();

    await expect(
      firstValueFrom(exchangeRatesEffects.loadOverview(of(action), service({ getOverview: () => of(overview) }))),
    ).resolves.toEqual(ExchangeRatesActions.loadOverviewSuccess({ overview }));
  });

  it.each([ExchangeRatesActions.loadRates({ query }), ...changes])(
    'loads the page that is shown after $type',
    async (action) => {
      const page = { items: [createTestRate()], total: 26 };
      const list = jest.fn(() => of(page));

      await expect(
        firstValueFrom(exchangeRatesEffects.loadRates(of(action), store, service({ list }))),
      ).resolves.toEqual(ExchangeRatesActions.loadRatesSuccess({ page }));
      expect(list).toHaveBeenCalledWith(query);
    },
  );

  it('says why something could not be loaded', async () => {
    await expect(
      firstValueFrom(
        exchangeRatesEffects.loadOverview(of(ExchangeRatesActions.loadOverview()), service({ getOverview: refused })),
      ),
    ).resolves.toEqual(ExchangeRatesActions.loadOverviewFailure({ error: 'Forbidden resource' }));
    await expect(
      firstValueFrom(
        exchangeRatesEffects.loadRates(of(ExchangeRatesActions.reload()), store, service({ list: offline })),
      ),
    ).resolves.toEqual(ExchangeRatesActions.loadRatesFailure({ error: 'The exchange rates could not be loaded.' }));
  });

  it('saves a rate', async () => {
    const action = of(ExchangeRatesActions.setRate({ input }));
    const setRate = jest.fn(() => of(createTestRate()));

    await expect(firstValueFrom(exchangeRatesEffects.setRate(action, service({ setRate })))).resolves.toEqual(
      ExchangeRatesActions.setRateSuccess({ input }),
    );
    expect(setRate).toHaveBeenCalledWith(input);
    await expect(firstValueFrom(exchangeRatesEffects.setRate(action, service({ setRate: refused })))).resolves.toEqual(
      ExchangeRatesActions.setRateFailure({ error: 'Forbidden resource' }),
    );
  });

  it('fetches the rates of the bank', async () => {
    const action = of(ExchangeRatesActions.fetchEcbRates());

    await expect(
      firstValueFrom(exchangeRatesEffects.fetchEcbRates(action, service({ fetchEcbRates: () => of({ stored: 3 }) }))),
    ).resolves.toEqual(ExchangeRatesActions.fetchEcbRatesSuccess({ stored: 3 }));
    await expect(
      firstValueFrom(exchangeRatesEffects.fetchEcbRates(action, service({ fetchEcbRates: offline }))),
    ).resolves.toEqual(ExchangeRatesActions.fetchEcbRatesFailure({ error: 'The ECB rates could not be fetched.' }));
  });

  it('tells what happened, but leaves a failed save to the form', () => {
    const notify = { success: jest.fn(), error: jest.fn() };
    const actions = of(
      ExchangeRatesActions.setRateSuccess({ input }),
      ExchangeRatesActions.fetchEcbRatesSuccess({ stored: 3 }),
      ExchangeRatesActions.setRateFailure({ error: 'one' }),
      ExchangeRatesActions.fetchEcbRatesFailure({ error: 'two' }),
    );

    exchangeRatesEffects.reportResults(actions as never, notify as never).subscribe();
    expect(notify.success.mock.calls).toEqual([
      [expect.stringMatching(/^Rate for USD on .*2026.* saved\.$/)],
      ['ECB reference rates fetched: 3 rates stored.'],
    ]);
    expect(notify.error.mock.calls).toEqual([['two']]);
  });
});
