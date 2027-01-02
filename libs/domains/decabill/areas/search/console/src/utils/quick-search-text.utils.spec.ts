import { containsAllWords, normalizeSearchText, searchWords } from './quick-search-text.utils';

describe('text of the quick search', () => {
  it('ignores case and accents', () => {
    expect(normalizeSearchText('Übersicht GRÖSSE ß')).toBe('ubersicht grosse ss');
    expect(searchWords('  Acme   Shop ')).toEqual(['acme', 'shop']);
  });

  it('wants every word, in any of the texts', () => {
    expect(containsAllWords(['Acme', null, 'Shop'], ['shop', 'acme'])).toBe(true);
    expect(containsAllWords(['Acme', undefined], ['acme', 'shop'])).toBe(false);
  });
});
