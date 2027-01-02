import { secureRandomString } from './app-store-random.utils';

describe('random strings', () => {
  it('creates uniform random strings of the requested charset', () => {
    expect(secureRandomString(64, 'hex')).toMatch(/^[0-9a-f]{64}$/);
    expect(secureRandomString(40, 'safe')).not.toMatch(/['"$\\\s]/);
    expect(new Set(Array.from({ length: 20 }, () => secureRandomString(16, 'alnum'))).size).toBe(20);
  });
});
