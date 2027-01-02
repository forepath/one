import { CONTAINER_MANAGER_MODULE_KEY } from '@decabill/container-manager-api';
import { inParallel, JobRuns } from '@forepath/decabill/backend/util-addon-scripts';
import {
  type ContributorJobContext,
  NODE_EXECUTION,
  type NodeExecutionApi,
  type ServiceRecord,
  SERVICES,
  type ServicesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { DOCKER_CONTAINER_ID_PATTERN } from '../constants/container-manager.constants';
import { CONTAINER_MANAGER_SETTINGS } from '../constants/container-manager.settings';
import type { ContainerManagerContainersResponseDto } from '../dto/container-manager.dto';
import { ContainerStatsSamplesRepository } from '../repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from '../repositories/container-stats-summaries.repository';
import { ContainerFailuresService } from '../services/hosts/container-failures.service';
import { ContainersService } from '../services/hosts/containers.service';
import { inBackground } from '../utils/background-work.utils';
import { ServerNotAskedError } from '../utils/server-not-asked-error.utils';

@Injectable()
export class ContainerManagerCollectJob {
  private readonly jobs = new JobRuns();

  constructor(
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(NODE_EXECUTION) private readonly nodeExecution: NodeExecutionApi,
    private readonly samples: ContainerStatsSamplesRepository,
    private readonly summaries: ContainerStatsSummariesRepository,
    private readonly containers: ContainersService,
    private readonly failures: ContainerFailuresService,
  ) {}

  async run({ tenantId }: ContributorJobContext): Promise<void> {
    await this.jobs.run(tenantId, async () => await inBackground(async () => await this.collect()));
  }

  private async collect(): Promise<void> {
    const eligible: ServiceRecord[] = [];

    for (const item of await this.services.findAllRunningWithActiveModule(CONTAINER_MANAGER_MODULE_KEY)) {
      if (await this.nodeExecution.canExecute(item)) eligible.push(item);
    }

    const collectItem = async (item: ServiceRecord): Promise<void> => {
      try {
        const snapshot = await this.containers.collectLiveContainersForItem(item);

        await this.persistSnapshot(item, snapshot);
      } catch (error: unknown) {
        // Reported when it was asked.
        if (error instanceof ServerNotAskedError) return;

        await this.failures.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    };

    await inParallel(eligible, ({ id }) => id, collectItem, CONTAINER_MANAGER_SETTINGS.values.collectConcurrency);
  }

  private async persistSnapshot(item: ServiceRecord, snapshot: ContainerManagerContainersResponseDto): Promise<void> {
    const collectedAt = new Date(snapshot.collectedAt);
    const healthyCount = snapshot.containers.filter(
      (container) => /running/i.test(container.state) || /up /i.test(container.status),
    ).length;

    for (const container of snapshot.containers) {
      if (!DOCKER_CONTAINER_ID_PATTERN.test(container.id) || !container.stats) {
        continue;
      }

      await this.samples.insertSample({
        subscriptionId: item.subscriptionId,
        itemId: item.id,
        containerId: container.id,
        collectedAt,
        stats: {
          containerName: container.name,
          cpuPercent: container.stats.cpuPercent,
          memoryPercent: container.stats.memoryPercent,
          memoryUsageBytes: container.stats.memoryUsageBytes,
          memoryLimitBytes: container.stats.memoryLimitBytes,
          blockReadBytes: container.stats.blockReadBytes,
          blockWriteBytes: container.stats.blockWriteBytes,
          networkRxBytes: container.stats.networkRxBytes,
          networkTxBytes: container.stats.networkTxBytes,
        },
      });
    }

    // Time-based retention (graph ranges up to 30 days): `BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS`.
    await this.samples.deleteOlderThan(
      item.id,
      new Date(collectedAt.getTime() - CONTAINER_MANAGER_SETTINGS.values.statsRetentionDays * 86_400_000),
    );

    await this.summaries.upsertSummary({
      itemId: item.id,
      subscriptionId: item.subscriptionId,
      containerCount: snapshot.containers.length,
      healthyCount,
      lastCollectedAt: collectedAt,
    });
  }
}
