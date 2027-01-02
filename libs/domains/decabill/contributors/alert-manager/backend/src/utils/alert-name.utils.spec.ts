import { normalizeAlertName } from './alert-name.utils';

describe('names', () => {
  it('are trimmed and never empty or in several lines', () => {
    expect(normalizeAlertName(' CPU ')).toBe('CPU');
    expect(() => normalizeAlertName('  ')).toThrow();
    expect(() => normalizeAlertName('a\nb')).toThrow();
  });
});
