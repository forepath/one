import { consoleOutputLanguage } from './output-language.utils';

describe('output language', () => {
  it('derives the prefill from the console locale', () => {
    const localize = globalThis as { $localize?: { locale?: string } };
    const previous = localize.$localize;

    localize.$localize = { ...(previous ?? {}), locale: 'de' } as typeof previous;
    expect(consoleOutputLanguage()).toBe('de');

    localize.$localize = { ...(previous ?? {}), locale: 'fr-FR' } as typeof previous;
    expect(consoleOutputLanguage()).toBe('en');

    localize.$localize = previous;
  });
});
