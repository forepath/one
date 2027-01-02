import { BackupStatisticsService } from './backup-statistics.service';

describe('BackupStatisticsService', () => {
  const run = (extra: object) => ({
    planId: 'plan-1',
    planName: 'Nightly',
    startedAt: new Date(1_000),
    finishedAt: new Date(11_000),
    bytesTotal: '100',
    bytesAdded: null,
    ...extra,
  });

  function build(runs: object[], dtos: object[]) {
    return new BackupStatisticsService(
      { listByItem: async () => dtos.map(() => ({ userId: 'user-1' })) } as never,
      { listUsableByItemSince: async () => runs } as never,
      { listByUser: async () => [] } as never,
      { toDtos: async () => dtos } as never,
    );
  }

  it('sums the plans up', async () => {
    const plan = { state: 'ok', lastSuccessAt: '2026-12-01', nextRunAt: '2026-12-03' };
    const plans = [
      plan,
      { ...plan, state: 'overdue', lastSuccessAt: null },
      { ...plan, state: 'waiting_target', lastSuccessAt: '2026-12-02', nextRunAt: null },
    ];

    await expect(build([], plans).getSummary('item-1')).resolves.toEqual({
      planCount: 3,
      waitingForTarget: true,
      failing: 1,
      lastSuccessAt: '2026-12-02',
      nextRunAt: '2026-12-03',
    });
    await expect(build([], []).getSummary('item-1')).resolves.toMatchObject({ planCount: 0, lastSuccessAt: null });
  });

  it('draws one line per plan, without backups after the period', async () => {
    const charts = await build([run({}), run({ finishedAt: new Date(99_000) })], []).getCharts('item-1', {
      from: new Date(0),
      to: new Date(50_000),
    } as never);

    expect(charts.map(({ key, unit, series }) => [key, unit, series])).toEqual([
      ['backup_size', 'bytes', [{ key: 'plan_0', label: 'Nightly', points: [[11_000, 100]] }]],
      ['backup_added', 'bytes', [{ key: 'plan_0', label: 'Nightly', points: [] }]],
      ['backup_duration', 'seconds', [{ key: 'plan_0', label: 'Nightly', points: [[11_000, 10]] }]],
    ]);
  });
});
