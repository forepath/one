import { parseDurationMs, toMs } from './duration.utils';

describe('durations', () => {
  it.each([
    ['250', 250],
    ['250ms', 250],
    ['30s', 30_000],
    ['1.5m', 90_000],
    [' 2H ', 7_200_000],
    ['14d', 1_209_600_000],
    ['0', 0],
  ])('reads %s', (raw, expected) => {
    expect(parseDurationMs(raw)).toBe(expected);
  });

  it.each(['', 'soon', '5 weeks', '-3'])('does not read %p', (raw) => {
    expect(parseDurationMs(raw)).toBeUndefined();
  });

  it('accepts milliseconds and reports typos in code', () => {
    expect(toMs(5)).toBe(5);
    expect(toMs('5m')).toBe(300_000);
    expect(() => toMs('5x' as never)).toThrow('Invalid duration "5x"');
    expect(() => toMs(-1)).toThrow('Invalid duration');
  });
});
