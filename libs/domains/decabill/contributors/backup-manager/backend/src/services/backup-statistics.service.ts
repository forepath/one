import type { MetricChart, MetricQuery } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import type { BackupRunEntity } from '../entities/backup-run.entity';
import { BackupPlansRepository } from '../repositories/backup-plans.repository';
import { BackupRunsRepository } from '../repositories/backup-runs.repository';
import { BackupTargetsRepository } from '../repositories/backup-targets.repository';

import { BackupPlansService } from './backup-plans.service';

/** Overview values and charts of a service, from the stored results. */
@Injectable()
export class BackupStatisticsService {
  constructor(
    private readonly planRows: BackupPlansRepository,
    private readonly runs: BackupRunsRepository,
    private readonly targets: BackupTargetsRepository,
    private readonly plans: BackupPlansService,
  ) {}

  async getSummary(itemId: string): Promise<Record<string, unknown>> {
    const plans = await this.planRows.listByItem(itemId);
    const userId = plans[0]?.userId;
    const dtos = plans.length > 0 ? await this.plans.toDtos(plans, await this.targets.listByUser(userId)) : [];
    const newest = (values: Array<string | null>): Array<string | null> =>
      values.filter((value) => value !== null).sort();

    return {
      planCount: plans.length,
      waitingForTarget: dtos.some((plan) => plan.state === 'waiting_target'),
      failing: dtos.filter((plan) => plan.state === 'failed' || plan.state === 'overdue').length,
      lastSuccessAt: newest(dtos.map((plan) => plan.lastSuccessAt)).at(-1) ?? null,
      nextRunAt: newest(dtos.map((plan) => plan.nextRunAt))[0] ?? null,
    };
  }

  /** Size and duration of the finished backups, one line per plan. */
  async getCharts(itemId: string, query: MetricQuery): Promise<MetricChart[]> {
    const runs = (await this.runs.listUsableByItemSince(itemId, query.from)).filter(
      (run) => run.finishedAt !== null && run.finishedAt <= query.to,
    );
    const plans = new Map(runs.map((run) => [run.planId ?? run.planName ?? '', run.planName ?? '']));
    const series = (value: (run: BackupRunEntity) => number | null): MetricChart['series'] =>
      [...plans].slice(0, 10).map(([key, label], index) => ({
        key: `plan_${index}`,
        label: label || 'Backup',
        points: runs
          .filter((run) => (run.planId ?? run.planName ?? '') === key)
          .flatMap((run): Array<[number, number]> => {
            const point = value(run);

            return point === null || !run.finishedAt ? [] : [[run.finishedAt.getTime(), point]];
          }),
      }));

    return [
      {
        key: 'backup_size',
        title: 'Backup size',
        unit: 'bytes',
        series: series((run) => (run.bytesTotal === null ? null : Number(run.bytesTotal))),
      },
      {
        key: 'backup_added',
        title: 'New data per backup',
        unit: 'bytes',
        series: series((run) => (run.bytesAdded === null ? null : Number(run.bytesAdded))),
      },
      {
        key: 'backup_duration',
        title: 'Backup duration',
        unit: 'seconds',
        series: series((run) =>
          run.startedAt && run.finishedAt
            ? Math.max(0, Math.round((run.finishedAt.getTime() - run.startedAt.getTime()) / 1000))
            : null,
        ),
      },
    ];
  }
}
