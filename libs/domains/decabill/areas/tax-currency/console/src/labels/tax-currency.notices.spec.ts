import { taxCurrencyNotices } from './tax-currency.notices';

describe('taxCurrencyNotices', () => {
  const { events = {} } = taxCurrencyNotices();

  it('tells staff from when on the VAT of other countries applies', () => {
    const presenter = events['oss.threshold_exceeded'];
    const event = { params: { calendarYear: 2026, thresholdEur: 10000 } } as never;
    const format = { money: (value: number, currency: string) => `${value} ${currency}` } as never;

    expect(Object.keys(events)).toEqual(['oss.threshold_exceeded']);
    expect(typeof presenter.message === 'function' && presenter.message(event, format)).toBe(
      'Cross-border B2C sales of 2026 exceed 10000 EUR. Destination country VAT applies from now on.',
    );
    expect(presenter.link?.(event)).toEqual({ commands: ['/administration/accounting', 'vat-returns'] });
  });
});
