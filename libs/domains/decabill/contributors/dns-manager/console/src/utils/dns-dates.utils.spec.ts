import { formatDnsDate, formatDnsDateTime } from './dns-dates.utils';

describe('dates', () => {
  it('have a dash when there is none', () => {
    expect([formatDnsDate(null), formatDnsDateTime(null)]).toEqual(['-', '-']);
    expect(formatDnsDate('2026-12-15T12:00:00.000Z')).toBe('Dec 15, 2026');
    expect(formatDnsDateTime('2026-12-15T12:00:00.000Z')).toContain('Dec 15, 2026');
  });
});
