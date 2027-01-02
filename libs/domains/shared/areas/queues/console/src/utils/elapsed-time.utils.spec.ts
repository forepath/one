import { formatAge, formatElapsedTime } from './elapsed-time.utils';

describe('time spans', () => {
  it('uses the largest unit that fits', () => {
    expect(formatElapsedTime(350, 'en')).toBe('350 ms');
    expect(formatElapsedTime(2_500, 'en')).toBe('2.5 sec');
    expect(formatElapsedTime(300_000, 'en')).toBe('5 min');
    expect(formatElapsedTime(5_400_000, 'en')).toBe('1.5 hr');
    expect(formatElapsedTime(172_800_000, 'de')).toBe('2 Tg.');
  });

  it('shows nothing without a value', () => {
    expect(formatElapsedTime(null, 'en')).toBe('');
    expect(formatElapsedTime(-1, 'en')).toBe('');
    expect(formatAge(null, 'en')).toBe('');
  });

  it('measures how long ago something was, and not the future', () => {
    const now = Date.parse('2027-01-01T10:05:00.000Z');

    expect(formatAge('2027-01-01T10:00:00.000Z', 'en', now)).toBe('5 min');
    expect(formatAge('2027-01-01T10:06:00.000Z', 'en', now)).toBe('0 ms');
  });
});
