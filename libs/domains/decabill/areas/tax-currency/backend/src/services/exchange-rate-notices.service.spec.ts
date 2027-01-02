import { TAX_CURRENCY_LIVE } from '../constants/tax-currency-live.constants';

import { ExchangeRateNoticesService } from './exchange-rate-notices.service';

describe('ExchangeRateNoticesService', () => {
  const before = process.env.TENANTS;

  afterAll(() => {
    if (before === undefined) delete process.env.TENANTS;
    else process.env.TENANTS = before;
  });

  it('tells every tenant, because the rates apply to all of them', () => {
    const live = { changed: jest.fn() };

    process.env.TENANTS = 'acme';
    new ExchangeRateNoticesService(live as never).announceChange();

    expect(live.changed.mock.calls).toEqual([
      [TAX_CURRENCY_LIVE, { action: 'updated' }, 'default'],
      [TAX_CURRENCY_LIVE, { action: 'updated' }, 'acme'],
    ]);
  });
});
