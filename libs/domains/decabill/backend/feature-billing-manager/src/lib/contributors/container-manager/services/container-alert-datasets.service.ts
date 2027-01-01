import { Injectable } from '@nestjs/common';

import type { AlertDatasetDescriptor, AlertDatasetProvider } from '../../../metrics/alert-rules.types';
import type { AddonMetricsContext } from '../../../services/addon-module-registry.service';
import { ContainerStatsSamplesRepository } from '../repositories/container-stats-samples.repository';
import { stableContainerName } from '../utils/container-swarm-state.utils';

/** Containers that ran in this time can be picked, also when they are stopped now. */
const PICKER_WINDOW_MS = 7 * 86_400_000;
const DATASETS = {
  cpu: { field: 'cpuPercent', label: 'CPU', unit: 'percent' },
  memory: { field: 'memoryPercent', label: 'Memory (share of the limit)', unit: 'percent' },
  'memory-bytes': { field: 'memoryUsageBytes', label: 'Memory', unit: 'bytes' },
} as const;

type DatasetKind = keyof typeof DATASETS;

/**
 * Usage of single containers for alert rules, from the samples of the usage history. Keyed by name: a container keeps
 * its rules when it is recreated, tasks of a swarm lose their random part.
 */
@Injectable()
export class ContainerAlertDatasetsService implements AlertDatasetProvider {
  constructor(private readonly samples: ContainerStatsSamplesRepository) {}

  async list(ctx: AddonMetricsContext): Promise<AlertDatasetDescriptor[]> {
    const names = await this.samples.findContainerNames(
      ctx.subscriptionItemId,
      new Date(Date.now() - PICKER_WINDOW_MS),
    );

    return [...new Set(names.map(stableContainerName))].sort().flatMap((name) =>
      Object.entries(DATASETS).map(([kind, { label, unit }]) => ({
        key: `${kind}:${name}`,
        label,
        group: name,
        unit,
      })),
    );
  }

  async read(
    ctx: AddonMetricsContext,
    key: string,
    window: { from: Date; to: Date },
  ): Promise<Array<[number, number]>> {
    const separator = key.indexOf(':');
    const kind = key.slice(0, separator);
    const name = key.slice(separator + 1);

    if (separator < 0 || !Object.hasOwn(DATASETS, kind)) return [];

    const names = await this.samples.findContainerNames(ctx.subscriptionItemId, window.from);

    return await this.samples.findNamedPoints(
      ctx.subscriptionItemId,
      names.filter((entry) => stableContainerName(entry) === name),
      DATASETS[kind as DatasetKind].field,
      window.from,
      window.to,
    );
  }
}
