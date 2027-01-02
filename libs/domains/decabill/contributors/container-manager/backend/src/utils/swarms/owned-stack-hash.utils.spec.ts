import { ownedStackHash } from './owned-stack-hash.utils';

describe('owned-stack-hash.utils', () => {
  it('changes with the file and with the variables', () => {
    const hash = ownedStackHash('services: {}', 'A=1');

    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(ownedStackHash('services: {}', 'A=1')).toBe(hash);
    expect(ownedStackHash('services: {}', 'A=2')).not.toBe(hash);
    expect(ownedStackHash('services: { }', 'A=1')).not.toBe(hash);
  });

  it('takes missing variables for empty ones', () => {
    expect(ownedStackHash('x', null)).toBe(ownedStackHash('x', ''));
    expect(ownedStackHash('x', undefined)).toBe(ownedStackHash('x', ''));
  });
});
