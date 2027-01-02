import { selectExpiredBackups } from './backup-retention.utils';

describe('backup retention', () => {
  const days = Array.from({ length: 120 }, (_, index) => ({
    id: String(index),
    finishedAt: new Date(Date.UTC(2026, 11, 28, 2) - index * 86_400_000),
  }));

  it('keeps the newest of the last days, weeks and months', () => {
    const expired = new Set(selectExpiredBackups(days, { daily: 7, weekly: 4, monthly: 3 }, 'UTC'));
    const kept = days.filter((day) => !expired.has(day.id)).map((day) => day.finishedAt.toISOString().slice(0, 10));

    expect(kept).toEqual([
      '2026-12-28',
      '2026-12-27',
      '2026-12-26',
      '2026-12-25',
      '2026-12-24',
      '2026-12-23',
      '2026-12-22',
      '2026-12-20',
      '2026-12-13',
      '2026-11-30',
      '2026-10-31',
    ]);
  });

  it('always keeps the newest backup', () => {
    expect(selectExpiredBackups(days.slice(0, 2), { daily: 0, weekly: 0, monthly: 0 }, 'UTC')).toEqual(['1']);
    expect(selectExpiredBackups([], { daily: 1, weekly: 0, monthly: 0 }, 'UTC')).toEqual([]);
  });

  it('keeps every backup of the last 24 hours', () => {
    const hours = [0, 4, 23, 25, 30].map((hour) => ({
      id: String(hour),
      finishedAt: new Date(Date.parse('2026-12-28T20:00:00Z') - hour * 3_600_000),
    }));

    expect(selectExpiredBackups(hours, { daily: 2, weekly: 0, monthly: 0 }, 'UTC')).toEqual(['25', '30']);
  });
});
