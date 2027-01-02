import { alertValueText } from './alert-values.utils';

describe('alertValueText', () => {
  it('formats values in their unit', () => {
    expect(alertValueText(97, 'percent')).toBe('97%');
    expect(alertValueText(1024 ** 3, 'bytes')).toBe('1.0 GB');
    expect(alertValueText(12, 'requests')).toBe('12 requests');
    expect(alertValueText(12, null)).toBe('12');
    expect(alertValueText(null, 'percent')).toBe('');
  });

  it.each([
    [7.25, 'percent', '7.3%'],
    [512, 'bytes', '512 B'],
    [1536, 'bytes_per_second', '1.5 KB/s'],
    [1500, 'ops_per_second', '1.5k/s'],
    [2_500_000, 'packets_per_second', '2.5M/s'],
    [1.234, 'load', '1.23'],
    [30, 'seconds', '30 s'],
    [90, 'seconds', '1.5 min'],
    [7200, 'seconds', '2.0 h'],
    [0.5, 'count', '0.50'],
    [Number.NaN, 'percent', '-'],
  ])('writes %s %s as %s, like the charts of the console', (value, unit, text) => {
    expect(alertValueText(value, unit)).toBe(text);
  });
});
