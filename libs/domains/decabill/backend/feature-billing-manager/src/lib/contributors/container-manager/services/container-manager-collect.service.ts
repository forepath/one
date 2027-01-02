import type { ContributorJobContext } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';
import { NodeExecutionService } from '../../../services/node-execution.service';
import { DOCKER_CONTAINER_ID_PATTERN } from '../constants/container-manager.constants';
import type { ContainerManagerContainersResponseDto } from '../dto/container-manager.dto';
import { ContainerServicesRepository } from '../repositories/container-services.repository';
import { ContainerStatsSamplesRepository } from '../repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from '../repositories/container-stats-summaries.repository';
import { inBackground, inParallel, JobRuns, ServerNotAskedError } from '../utils/background-work.utils';

import { ContainerManagerService } from './container-manager.service';

const DEFAULT_SSH_CONCURRENCY = 3;
const MAX_SSH_CONCURRENCY = 16;

@Injectable()
export class ContainerManagerCollectService {
  private readonly jobs = new JobRuns();

  constructor(
    private readonly servicesRepository: ContainerServicesRepository,
    private readonly nodeExecution: NodeExecutionService,
    private readonly samplesRepository: ContainerStatsSamplesRepository,
    private readonly summariesRepository: ContainerStatsSummariesRepository,
    private readonly containerManagerService: ContainerManagerService,
  ) {}

  async collectTenant({ tenantId }: ContributorJobContext): Promise<void> {
    await this.jobs.run(tenantId, async () => await inBackground(async () => await this.collect()));
  }

  private async collect(): Promise<void> {
    const eligible: SubscriptionItemEntity[] = [];

    for (const item of await this.servicesRepository.findCollectable()) {
      if (await this.nodeExecution.canExecute(item)) eligible.push(item);
    }

    const collectItem = async (item: SubscriptionItemEntity) => {
      try {
        const snapshot = await this.containerManagerService.collectLiveContainersForItem(item);

        await this.persistSnapshot(item, snapshot);
      } catch (error: unknown) {
        // Reported when it was asked.
        if (error instanceof ServerNotAskedError) return;

        await this.containerManagerService.notifyCollectionFailed(item.subscriptionId, item.id, error);
      }
    };

    await inParallel(eligible, ({ id }) => id, collectItem, parseSshConcurrency());
  }

  private async persistSnapshot(
    item: SubscriptionItemEntity,
    snapshot: ContainerManagerContainersResponseDto,
  ): Promise<void> {
    const collectedAt = new Date(snapshot.collectedAt);
    const healthyCount = snapshot.containers.filter(
      (container) => /running/i.test(container.state) || /up /i.test(container.status),
    ).length;

    for (const container of snapshot.containers) {
      if (!DOCKER_CONTAINER_ID_PATTERN.test(container.id) || !container.stats) {
        continue;
      }

      await this.samplesRepository.insertSample({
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
    await this.samplesRepository.deleteOlderThan(
      item.id,
      new Date(collectedAt.getTime() - containerStatsRetentionMs()),
    );

    await this.summariesRepository.upsertSummary({
      itemId: item.id,
      subscriptionId: item.subscriptionId,
      containerCount: snapshot.containers.length,
      healthyCount,
      lastCollectedAt: collectedAt,
    });
  }
}

function parseSshConcurrency(): number {
  const raw = process.env.BILLING_CONTAINER_MANAGER_COLLECT_CONCURRENCY?.trim();
  const parsed = raw ? Number.parseInt(raw, 10) : DEFAULT_SSH_CONCURRENCY;

  if (!Number.isFinite(parsed) || parsed < 1) {
    return DEFAULT_SSH_CONCURRENCY;
  }

  return Math.min(Math.trunc(parsed), MAX_SSH_CONCURRENCY);
}

const DEFAULT_STATS_RETENTION_DAYS = 30;

/** Container stats retention (days, 1–365, default 30). */
export function containerStatsRetentionMs(): number {
  const parsed = Number.parseInt(process.env.BILLING_CONTAINER_MANAGER_STATS_RETENTION_DAYS ?? '', 10);
  const days = Number.isFinite(parsed) && parsed >= 1 ? Math.min(parsed, 365) : DEFAULT_STATS_RETENTION_DAYS;

  return days * 86_400_000;
}
