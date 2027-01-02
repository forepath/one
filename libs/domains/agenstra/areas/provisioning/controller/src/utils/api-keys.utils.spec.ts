import { createApiKey } from './api-keys.utils';

describe('createApiKey', () => {
  it('creates a new key of letters and digits each time', () => {
    const keys = Array.from({ length: 20 }, createApiKey);

    expect(keys.every((key) => /^[A-Za-z0-9]{32}$/.test(key))).toBe(true);
    expect(new Set(keys).size).toBe(20);
  });
});
