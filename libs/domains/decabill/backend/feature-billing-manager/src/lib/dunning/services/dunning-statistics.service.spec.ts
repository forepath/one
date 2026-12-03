import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { DunningStatisticsService } from './dunning-statistics.service';

describe('DunningStatisticsService', () => {
  const query = jest.fn();
  const levels = { getLevels: jest.fn().mockResolvedValue([{ level: 1 }, { level: 2 }, { level: 3 }]) };
  const fx = { functionalCurrency: jest.fn(() => 'EUR') };
  const service = new DunningStatisticsService({ query } as never, levels as never, fx as never);

  beforeEach(() => query.mockReset());

  it('fills the period series, sums the totals and orders the level buckets', async () => {
    query
      .mockResolvedValueOnce([
        {
          period: new Date('2026-12-02T00:00:00Z'),
          interest: '3.09',
          charges: '41.5',
          recovered: '200',
          written_off: '395',
        },
      ])
      .mockResolvedValueOnce([{ currency: 'USD', amount: '12.5' }])
      .mockResolvedValueOnce([
        { bucket: 'paused', level: null, count: '1', amount: '50' },
        { bucket: 'level', level: 2, count: '2', amount: '700' },
        { bucket: 'overdue', level: null, count: '4', amount: '100' },
        { bucket: 'level', level: 1, count: '1', amount: '20' },
      ])
      .mockResolvedValueOnce([
        { currency: 'USD', amount: '100' },
        { currency: 'CHF', amount: '40' },
      ]);

    const result = await runWithTenantId('decabill', () =>
      service.getStatistics({
        from: new Date('2026-12-01T00:00:00Z'),
        to: new Date('2026-12-03T23:59:59Z'),
        groupBy: 'day',
        userId: '5e2b32a6-9141-47d4-9ced-187a12a05bed',
      }),
    );

    expect(result.series.map((p) => p.period)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect(result.series[1]).toMatchObject({ interestCollected: 3.09, chargesCollected: 41.5 });
    expect(result.totals).toEqual({
      interestCollected: 3.09,
      chargesCollected: 41.5,
      collectionRecovered: 200,
      collectionWrittenOff: 395,
    });
    expect(result.byLevel.map((b) => [b.key, b.level])).toEqual([
      ['overdue', null],
      ['level', 1],
      ['level', 2],
      ['paused', null],
    ]);
    expect(result.levelCount).toBe(3);
    expect(result.currency).toBe('EUR');
    expect(result.unconverted).toEqual([
      { currency: 'CHF', amount: 40 },
      { currency: 'USD', amount: 112.5 },
    ]);

    // Tenant first; the customer filter is a bind value, never interpolated.
    expect(query.mock.calls[0][1]).toEqual([
      'decabill',
      expect.any(Date),
      expect.any(Date),
      'EUR',
      '5e2b32a6-9141-47d4-9ced-187a12a05bed',
    ]);
    expect(query.mock.calls[0][0]).toContain('i.user_id = $5');
    expect(query.mock.calls[0][0]).toContain('billing_fx_convert(s.amount');
    expect(query.mock.calls[1][0]).toContain('IS NULL');
    expect(query.mock.calls[2][1]).toEqual(['decabill', 'EUR', '5e2b32a6-9141-47d4-9ced-187a12a05bed']);
    expect(query.mock.calls[2][0]).toContain('billing_fx_convert(i.balance_due');
  });

  it('only truncates by whitelisted units', async () => {
    query.mockResolvedValue([]);

    await runWithTenantId('decabill', () =>
      service.getStatistics({ from: new Date('2026-01-01'), to: new Date('2026-03-31'), groupBy: 'month' }),
    );

    expect(query.mock.calls[0][0]).toContain("DATE_TRUNC('month'");
    expect(query.mock.calls[0][1]).toHaveLength(4);
  });
});
