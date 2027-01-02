import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { accountingFxRatesJob, AccountingFxRatesJob } from './accounting-fx-rates.job';

describe('AccountingFxRatesJob', () => {
  const before = process.env.TENANTS;
  const rates = { functionalCurrency: jest.fn(), fetchEcbRates: jest.fn() };
  const books = { isEnabled: jest.fn() };
  const usage = { needsForeignRates: jest.fn() };
  const settings = { defaultCurrency: 'EUR' };
  const job = new AccountingFxRatesJob(rates as never, books as never, usage as never, settings as never);

  beforeEach(() => {
    jest.resetAllMocks();
    process.env.TENANTS = 'acme';
    settings.defaultCurrency = 'EUR';
    rates.functionalCurrency.mockReturnValue('EUR');
    books.isEnabled.mockReturnValue(false);
    usage.needsForeignRates.mockResolvedValue(false);
  });

  afterAll(() => {
    if (before === undefined) delete process.env.TENANTS;
    else process.env.TENANTS = before;
  });

  it('asks nobody when only euros are used', async () => {
    await job.run();

    expect(usage.needsForeignRates).toHaveBeenCalledTimes(1);
    expect(rates.fetchEcbRates).not.toHaveBeenCalled();
  });

  it.each([
    ['accounting is on', () => books.isEnabled.mockReturnValue(true)],
    ['the books are in another currency', () => rates.functionalCurrency.mockReturnValue('CHF')],
    ['customers pay in another currency', () => (settings.defaultCurrency = 'usd')],
    ['a document has another currency', () => usage.needsForeignRates.mockResolvedValue(true)],
  ])('fetches the rates when %s', async (_when, prepare) => {
    prepare();
    await job.run();

    expect(rates.fetchEcbRates).toHaveBeenCalledTimes(1);
  });

  it('treats blank currencies as euros', async () => {
    settings.defaultCurrency = ' ';
    rates.functionalCurrency.mockReturnValue('');
    await job.run();

    expect(rates.fetchEcbRates).not.toHaveBeenCalled();
  });

  it('looks at every tenant', async () => {
    books.isEnabled.mockImplementation(() => getTenantIdOrDefault() === 'acme');
    await job.run();

    expect(rates.fetchEcbRates).toHaveBeenCalledTimes(1);
  });

  it('runs on working days after the rates are published', () => {
    expect(accountingFxRatesJob).toMatchObject({
      name: 'accounting-fx-rates',
      schedule: { cron: '30 16 * * 1-5', setting: 'BILLING_ACCOUNTING_FX_CRON', tz: 'Europe/Berlin' },
    });
  });
});
