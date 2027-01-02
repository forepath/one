import { addDays, addMonths, endOfMonth, localDay } from './iso-dates.utils';

describe('iso dates', () => {
  it('adds days over the end of the year, and takes them away again', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
  });

  it('stays within a shorter month', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  });

  it('knows leap years', () => {
    expect(endOfMonth('2028-02-10')).toBe('2028-02-29');
    expect(endOfMonth('2027-02-10')).toBe('2027-02-28');
  });

  it('ignores the time of a timestamp', () => {
    expect(addDays('2026-05-05T23:59:00Z', 1)).toBe('2026-05-06');
  });

  it('knows the day where the computer is', () => {
    expect(localDay(new Date(2027, 0, 2, 0, 5))).toBe('2027-01-02');
    expect(localDay(new Date(2027, 10, 30, 23, 55))).toBe('2027-11-30');
    expect(localDay()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
