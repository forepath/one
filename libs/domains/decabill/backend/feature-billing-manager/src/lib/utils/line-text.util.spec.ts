import { customerLineLanguage, formatLinePercent, lineText, renderLocalizedText } from './line-text.util';

describe('line-text.util', () => {
  it('renders system-made line texts per language', () => {
    expect(lineText('en', 'unusedPeriod', { number: 'SUB-1' })).toBe('Unused subscription period (SUB-1)');
    expect(lineText('de', 'unusedPeriod', { number: 'SUB-1' })).toBe('Nicht genutzter Abonnementzeitraum (SUB-1)');
    expect(lineText('de', 'shipping')).toBe('Versand');
  });

  it('selects plural forms by count', () => {
    expect(lineText('en', 'trips', { count: 1 })).toBe('1 trip');
    expect(lineText('en', 'trips', { count: 3 })).toBe('3 trips');
    expect(lineText('de', 'trips', { count: 1 })).toBe('1 Fahrt');
    expect(lineText('de', 'trips', { count: 2 })).toBe('2 Fahrten');
  });

  it('formats percentages without trailing zeros in the language', () => {
    expect(formatLinePercent('en', 15)).toBe('15%');
    expect(formatLinePercent('en', 12.5)).toBe('12.5%');
    expect(formatLinePercent('de', 12.5)).toBe('12,5 %');
    expect(formatLinePercent('de', 33.333)).toBe('33,33 %');
  });

  it('renders texts given per language and passes plain texts through', () => {
    expect(renderLocalizedText((language) => lineText(language, 'orderNote', { number: 'O-1' }), 'de')).toBe(
      'Bestellung O-1',
    );
    expect(renderLocalizedText('as typed', 'de')).toBe('as typed');
    expect(renderLocalizedText(null, 'de')).toBeNull();
  });

  it('resolves the customer language, English without the language service', async () => {
    const languages = { forCustomer: jest.fn().mockResolvedValue('de') };

    await expect(customerLineLanguage(languages as never, 'user-1')).resolves.toBe('de');
    expect(languages.forCustomer).toHaveBeenCalledWith('user-1');
    await expect(customerLineLanguage(undefined, 'user-1')).resolves.toBe('en');
  });
});
