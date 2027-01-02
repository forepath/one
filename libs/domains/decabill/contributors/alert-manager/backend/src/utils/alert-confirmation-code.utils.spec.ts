import {
  alertCodeRecent,
  assertAlertCodeNotRecent,
  generateAlertCode,
  isAlertCode,
} from './alert-confirmation-code.utils';

describe('confirmation codes', () => {
  it('have six letters and digits', () => {
    expect(generateAlertCode()).toMatch(/^[A-Z0-9]{6}$/);
  });

  it('match whatever the spelling, and only as a whole', () => {
    expect(isAlertCode(' ab12cd ', 'AB12CD')).toBe(true);
    expect(isAlertCode('AB12CE', 'AB12CD')).toBe(false);
    expect(isAlertCode('AB12C', 'AB12CD')).toBe(false);
    expect(isAlertCode('AB12CD', null)).toBe(false);
  });

  it('are sent at most every 30 seconds', () => {
    const sent = (seconds: number): never => ({ confirmationSentAt: new Date(seconds * 1000) }) as never;
    const now = new Date(60_000);

    expect(() => assertAlertCodeNotRecent(sent(31), now)).toThrow(alertCodeRecent());
    expect(() => assertAlertCodeNotRecent(sent(30), now)).not.toThrow();
    expect(() => assertAlertCodeNotRecent({ confirmationSentAt: null } as never, now)).not.toThrow();
  });
});
