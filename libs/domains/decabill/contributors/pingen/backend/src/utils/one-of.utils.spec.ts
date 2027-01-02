import { oneOf } from './one-of.utils';

describe('oneOf', () => {
  it('accepts any case and falls back otherwise', () => {
    expect(oneOf(' Duplex ', ['simplex', 'duplex'], 'simplex')).toBe('duplex');
    expect(oneOf('triplex', ['simplex', 'duplex'], 'simplex')).toBe('simplex');
    expect(oneOf(undefined, ['simplex', 'duplex'], 'simplex')).toBe('simplex');
  });
});
