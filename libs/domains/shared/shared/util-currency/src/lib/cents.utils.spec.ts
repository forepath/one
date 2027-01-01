import { allocateCents, fromCents, toCents } from './cents.utils';

describe('cents', () => {
  it('converts to integer cents without float drift', () => {
    expect(toCents(0.1 + 0.2)).toBe(30);
    expect(toCents('19.99')).toBe(1999);
    expect(fromCents(1999)).toBe(19.99);
  });

  it('allocates cents proportionally and exactly', () => {
    const parts = allocateCents(1000, [1, 1, 1]);

    expect(parts.reduce((a, b) => a + b, 0)).toBe(1000);
    expect(parts.sort()).toEqual([333, 333, 334]);
  });
});
