import { localizedRuleName } from './alert-rule-name.utils';

describe('localizedRuleName', () => {
  it('takes the German name only in German', () => {
    expect(localizedRuleName('Full', 'Voll', 'de-DE')).toBe('Voll');
    expect(localizedRuleName('Full', null, 'de')).toBe('Full');
    expect(localizedRuleName('Full', 'Voll', 'en')).toBe('Full');
  });
});
