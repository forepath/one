import { MAX_PAGE_LIMIT } from './constants/page-limit.constants';
import { boundedPageLimit, boundedPageOffset } from './page-limit.utils';

describe('pagination utils', () => {
  it('falls back to the default limit for missing values', () => {
    expect(boundedPageLimit(undefined, 10)).toBe(10);
  });

  it('clamps oversized and non-positive limits', () => {
    expect(boundedPageLimit(1_000_000, 10)).toBe(MAX_PAGE_LIMIT);
    expect(boundedPageLimit(0, 10)).toBe(1);
    expect(boundedPageLimit(-5, 10)).toBe(1);
  });

  it('respects a lower custom maximum', () => {
    expect(boundedPageLimit(300, 50, 100)).toBe(100);
  });

  it('clamps negative or invalid offsets to zero', () => {
    expect(boundedPageOffset(-1)).toBe(0);
    expect(boundedPageOffset(undefined)).toBe(0);
    expect(boundedPageOffset(25)).toBe(25);
  });
});
