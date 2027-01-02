import { formatDomainDate, formatDomainDateTime } from './domain-dates.utils';

describe('domain dates', () => {
  it('have one format, and a dash without a date', () => {
    expect(formatDomainDate('2027-12-30T12:00:00.000Z')).toBe('Dec 30, 2027');
    expect(formatDomainDateTime('2027-12-30T12:00:00.000Z')).toContain('Dec 30, 2027');
    expect([formatDomainDate(null), formatDomainDateTime(null)]).toEqual(['-', '-']);
  });
});
