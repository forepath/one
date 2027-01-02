import { consoleOutputLanguage } from './console-language.utils';

const locale = jest.fn();

jest.mock('@forepath/decabill/frontend/ui-billing-format', () => ({ billingLocale: () => locale() as string }));

describe('consoleOutputLanguage', () => {
  it.each([
    ['de-AT', 'de'],
    ['en-US', 'en'],
    ['fr', 'en'],
  ])('turns %s into %s', (from, to) => {
    locale.mockReturnValue(from);

    expect(consoleOutputLanguage()).toBe(to);
  });
});
