import { createEmailFormat } from './email-format.utils';

describe('createEmailFormat', () => {
  const translate = jest.fn((_language, _key, { dateTime }) => `${dateTime} UTC`);
  const german = createEmailFormat('de', { translate } as never);
  const english = createEmailFormat('en', { translate } as never);

  it('writes amounts with the decimals of the currency', () => {
    expect(german.amount(1234.5, 'EUR')).toBe('1.234,50 EUR');
    expect(english.amount(1234.5, 'EUR')).toBe('1,234.50 EUR');
    expect(english.amount(1234, 'JPY')).toBe('1,234 JPY');
  });

  it('leaves out missing dates', () => {
    expect(german.date(new Date('2027-01-02T12:00:00Z'))).toMatch(/2027/);
    expect(german.date(null)).toBeUndefined();
  });

  it('keeps labels that are texts already', () => {
    expect(german.dateLabel(' January ')).toBe('January');
    expect(german.dateLabel('  ')).toBeUndefined();
    expect(german.dateLabel(undefined)).toBeUndefined();
  });

  it('says that a time is in UTC', () => {
    expect(german.dateTimeUtc(new Date('2027-01-02T12:00:00Z'))).toMatch(/UTC$/);
  });
});
