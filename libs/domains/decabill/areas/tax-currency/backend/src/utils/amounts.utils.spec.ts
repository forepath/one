import { roundCents } from './amounts.utils';

describe('roundCents', () => {
  it.each([
    [1.005, 1],
    [1.006, 1.01],
    [-2.346, -2.35],
    [0, 0],
  ])('rounds %s to %s', (value, expected) => expect(roundCents(value)).toBe(expected));
});
