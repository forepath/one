import { formatBytes, formatPercent } from './usage-format.utils';

describe('usage format', () => {
  it('writes sizes in the largest unit that fits', () => {
    expect([0, 512, 1536, 5 * 1024 ** 3, 3000 * 1024 ** 4].map(formatBytes)).toEqual([
      '0 B',
      '512 B',
      '1.5 KB',
      '5.0 GB',
      '3000.0 TB',
    ]);
    expect([null, undefined, Number.NaN].map(formatBytes)).toEqual(['-', '-', '-']);
  });

  it('writes shares with one digit', () => {
    expect([0, 12.34, null].map(formatPercent)).toEqual(['0.0%', '12.3%', '-']);
  });
});
