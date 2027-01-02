import { userOf, visibleErrorCode } from './domain-actors.utils';

describe('people who work with domains', () => {
  it('see trouble with the operator account only as a delay, unless they are staff', () => {
    const operator = { customerCloudAccountId: null };

    expect(visibleErrorCode(operator, 'insufficient_balance', { userId: 'u1' })).toBe('delayed');
    expect(visibleErrorCode(operator, 'insufficient_balance', { asAdmin: true })).toBe('insufficient_balance');
    expect(visibleErrorCode({ customerCloudAccountId: 'a1' }, 'rate_limited', { userId: 'u1' })).toBe('rate_limited');
    expect(visibleErrorCode(operator, 'invalid_contact', { userId: 'u1' })).toBe('invalid_contact');
    expect(visibleErrorCode(operator, null, { userId: 'u1' })).toBeNull();
  });

  it('have to be signed in', () => {
    expect(userOf({ userId: 'u1' })).toBe('u1');
    expect(() => userOf({})).toThrow('User not authenticated');
  });
});
