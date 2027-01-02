import { countryText } from './country-text.utils';

it('names a country', () => {
  const names = new Map([['DE', 'Germany']]);

  expect([countryText(names, ' DE '), countryText(names, 'XX'), countryText(names, null)]).toEqual([
    'Germany',
    'XX',
    'N/A',
  ]);
});
