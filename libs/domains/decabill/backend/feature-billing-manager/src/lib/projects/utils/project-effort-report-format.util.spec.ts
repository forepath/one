import {
  formatProjectEffortReportDistance,
  formatProjectEffortReportDuration,
  formatProjectEffortReportPeriod,
  formatProjectEffortReportRange,
} from './project-effort-report-format.util';

describe('project-effort-report-format.util', () => {
  it('formats duration with hours', () => {
    expect(formatProjectEffortReportDuration(90)).toBe('1h 30m');
    expect(formatProjectEffortReportDuration(90, 'de')).toBe('1 Std. 30 Min.');
  });

  it('formats duration minutes only', () => {
    expect(formatProjectEffortReportDuration(45)).toBe('45m');
    expect(formatProjectEffortReportDuration(45, 'de')).toBe('45 Min.');
  });

  it('formats distances per language', () => {
    expect(formatProjectEffortReportDistance(1234.5)).toBe('1,234.5 km');
    expect(formatProjectEffortReportDistance(1234.5, 'de')).toBe('1.234,5 km');
    expect(formatProjectEffortReportDistance(12, 'de')).toBe('12 km');
  });

  it('formats same-day period with the date once', () => {
    const period = formatProjectEffortReportPeriod(
      new Date('2026-06-01T08:00:00.000Z'),
      new Date('2026-06-01T10:30:00.000Z'),
      'en',
      'Europe/Berlin',
    );

    expect(period).toBe('01 Jun 2026 10:00 – 12:30');
    expect(
      formatProjectEffortReportPeriod(
        new Date('2026-06-01T08:00:00.000Z'),
        new Date('2026-06-01T10:30:00.000Z'),
        'de',
        'Europe/Berlin',
      ),
    ).toBe('01.06.2026 10:00 – 12:30');
  });

  it('formats multi-day periods with date and time on both ends', () => {
    expect(
      formatProjectEffortReportPeriod(
        new Date('2026-06-01T20:00:00.000Z'),
        new Date('2026-06-02T08:00:00.000Z'),
        'de',
        'Europe/Berlin',
      ),
    ).toBe('01.06.2026, 22:00 – 02.06.2026, 10:00');
  });

  it('formats report range', () => {
    const range = formatProjectEffortReportRange(
      new Date('2026-06-01T08:00:00.000Z'),
      new Date('2026-06-15T18:00:00.000Z'),
      'en',
      'UTC',
    );

    expect(range).toBe('01 Jun 2026, 08:00 – 15 Jun 2026, 18:00');
  });
});
