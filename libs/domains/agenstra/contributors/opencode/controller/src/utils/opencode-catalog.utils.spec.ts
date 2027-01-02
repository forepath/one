import { clampListLimit } from './opencode-catalog.utils';

describe('clampListLimit', () => {
  it.each([
    [undefined, 20],
    [Number.NaN, 20],
    [0, 1],
    [50, 50],
    [1000, 100],
  ])('turns %p into %p', (limit, expected) => {
    expect(clampListLimit(limit, 20, 100)).toBe(expected);
  });
});
