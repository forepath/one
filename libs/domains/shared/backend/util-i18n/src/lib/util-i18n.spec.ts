import { createLocalizedHandlebars } from './localized-handlebars';
import { MessageCatalog, findMessageCatalogMismatches, type LanguageMessageCatalogs } from './message-catalog';
import { outputFormatter } from './output-formatter';
import { normalizeOutputLanguage, resolveOutputLanguage } from './output-languages';

const catalogs: LanguageMessageCatalogs = {
  en: {
    'doc.title': 'Invoice {number}',
    'doc.items': { one: '{count} item', other: '{count} items' },
    'doc.html': '<b>{name}</b>',
  },
  de: {
    'doc.title': 'Rechnung {number}',
    'doc.items': { one: '{count} Position', other: '{count} Positionen' },
    'doc.html': '<b>{name}</b>',
  },
};

describe('output languages', () => {
  it('normalizes language tags', () => {
    expect(normalizeOutputLanguage(' DE-de ')).toBe('de');
    expect(normalizeOutputLanguage('en_US')).toBe('en');
    expect(normalizeOutputLanguage('fr')).toBeNull();
    expect(normalizeOutputLanguage(null)).toBeNull();
  });

  it('resolves the first supported candidate and falls back to en', () => {
    expect(resolveOutputLanguage(null, '', 'fr', 'de', 'en')).toBe('de');
    expect(resolveOutputLanguage(undefined)).toBe('en');
  });
});

describe('MessageCatalog', () => {
  const catalog = new MessageCatalog(catalogs);

  it('interpolates parameters per language', () => {
    expect(catalog.translate('en', 'doc.title', { number: 'INV-1' })).toBe('Invoice INV-1');
    expect(catalog.translate('de', 'doc.title', { number: 'INV-1' })).toBe('Rechnung INV-1');
  });

  it('selects plural forms by count', () => {
    expect(catalog.translate('en', 'doc.items', { count: 1 })).toBe('1 item');
    expect(catalog.translate('de', 'doc.items', { count: 3 })).toBe('3 Positionen');
  });

  it('throws for unknown keys', () => {
    expect(() => catalog.translate('en', 'missing')).toThrow('Unknown message key "missing"');
  });

  it('rejects duplicate keys when merging', () => {
    expect(() => MessageCatalog.merge(catalogs, catalogs)).toThrow('Duplicate message key');
  });

  it('reports missing keys and differing parameters', () => {
    expect(findMessageCatalogMismatches(catalogs)).toEqual([]);
    expect(
      findMessageCatalogMismatches({ en: { a: 'x {p}', b: 'y' }, de: { a: 'x {q}' } as Record<string, string> }),
    ).toEqual(['de: parameters of "a" differ from en', 'de: missing "b"']);
  });
});

describe('outputFormatter', () => {
  it('formats dates per language', () => {
    expect(outputFormatter('en').date('2026-12-19')).toBe('19 Dec 2026');
    expect(outputFormatter('de').date('2026-12-19')).toBe('19.12.2026');
    expect(outputFormatter('de').dateTime(new Date('2026-12-19T13:05:00Z'), 'Europe/Berlin')).toBe('19.12.2026, 14:05');
    expect(outputFormatter('en').date(null)).toBe('');
  });

  it('formats amounts and numbers per language', () => {
    expect(outputFormatter('en').amount(1234.5, 'eur')).toBe('1,234.50 EUR');
    expect(outputFormatter('de').amount('1234.5', 'EUR')).toBe('1.234,50 EUR');
    expect(outputFormatter('de').number(12.345, 1)).toBe('12,3');
    expect(outputFormatter('en').percent(19)).toBe('19%');
    expect(outputFormatter('de').percent(7.5)).toBe('7,50 %');
  });

  it('names countries per language', () => {
    expect(outputFormatter('de').country('de')).toBe('Deutschland');
    expect(outputFormatter('en').country('DE')).toBe('Germany');
  });
});

describe('createLocalizedHandlebars', () => {
  const env = createLocalizedHandlebars(new MessageCatalog(catalogs));

  it('renders t and formatter helpers in the context language and escapes output', () => {
    const template = env.compile(
      '{{t "doc.title" number=nr}} | {{formatAmount total "EUR"}} | {{t "doc.html" name=n}}',
    );

    expect(template({ lang: 'de', nr: 'R-1', total: 10, n: 'x' })).toBe(
      'Rechnung R-1 | 10,00 EUR | &lt;b&gt;x&lt;/b&gt;',
    );
    expect(template({ lang: 'en', nr: 'R-1', total: 10, n: 'x' })).toBe(
      'Invoice R-1 | 10.00 EUR | &lt;b&gt;x&lt;/b&gt;',
    );
  });

  it('keeps partials isolated per environment', () => {
    const other = createLocalizedHandlebars(new MessageCatalog(catalogs));

    env.registerPartial('layout', 'A');
    other.registerPartial('layout', 'B');

    expect(env.compile('{{> layout}}')({})).toBe('A');
    expect(other.compile('{{> layout}}')({})).toBe('B');
  });
});
