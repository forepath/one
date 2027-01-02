import { formatCurrencyAmounts, profileDisplayName, sortedPageTabs } from './profile-detail.utils';

describe('utilities of the detail pages', () => {
  it('names a profile by company, person or fallback', () => {
    expect(profileDisplayName({ company: 'ACME', firstName: 'A', lastName: 'B' })).toBe('ACME');
    expect(profileDisplayName({ firstName: 'Ada', lastName: 'Lovelace' })).toBe('Ada Lovelace');
    expect(profileDisplayName({ company: '  ' }, 'C-1')).toBe('C-1');
    expect(profileDisplayName(null, 'x')).toBe('x');
  });

  it('never add up different currencies', () => {
    expect(formatCurrencyAmounts([])).toBe('-');
    expect(formatCurrencyAmounts(null)).toBe('-');
    expect(
      formatCurrencyAmounts([
        { currency: 'EUR', amount: 1 },
        { currency: 'USD', amount: 2 },
      ]).split(' / '),
    ).toHaveLength(2);
  });

  it('sort tabs by their place, those without one last', () => {
    const tabs = [
      { id: 'c', label: 'C' },
      { id: 'b', label: 'B', position: 20 },
      { id: 'a', label: 'A', position: 10 },
    ];

    expect(sortedPageTabs(tabs).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
  });
});
