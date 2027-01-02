import {
  buildMetricQuery,
  type MetricRange,
  type ServiceRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, Injectable } from '@nestjs/common';

import { CONTAINER_MANAGER_HISTORY_MAX_POINTS } from '../../constants/container-manager.constants';
import type {
  ContainerManagerContainersResponseDto,
  ContainerManagerLogsResponseDto,
  ContainerManagerStatsHistoryResponseDto,
} from '../../dto/container-manager.dto';
import { ContainerStatsSamplesRepository } from '../../repositories/container-stats-samples.repository';
import { ContainerStatsSummariesRepository } from '../../repositories/container-stats-summaries.repository';
import { clipLogOutput, normalizeLogTail } from '../../utils/docker/container-logs.utils';
import { assertSafeDockerContainerId } from '../../utils/docker/docker-ids.utils';
import { parseNdjson } from '../../utils/docker/docker-output.utils';
import { mapStatsRow } from '../../utils/docker/docker-stats.utils';

import { ContainerAccessService } from './container-access.service';
import { ContainerFailuresService } from './container-failures.service';
import { ContainerHostService } from './container-host.service';

/** Length of the container ids `docker ps` prints (the stats samples are keyed by them). */
const SHORT_CONTAINER_ID_LENGTH = 12;

/** Containers of a server with their usage, history and logs. */
@Injectable()
export class ContainersService {
  constructor(
    private readonly access: ContainerAccessService,
    private readonly host: ContainerHostService,
    private readonly failures: ContainerFailuresService,
    private readonly samples: ContainerStatsSamplesRepository,
    private readonly summaries: ContainerStatsSummariesRepository,
  ) {}

  async getCachedSummary(itemId: string): Promise<{
    containerCount: number;
    healthyCount: number;
    lastCollectedAt: string | null;
  } | null> {
    return await this.summaries.findByItemId(itemId);
  }

  async listContainers(
    subscriptionId: string,
    itemId: string,
    options?: { userId?: string; asAdmin?: boolean },
  ): Promise<ContainerManagerContainersResponseDto> {
    const item = await this.access.assertContainerManagerAccess(subscriptionId, itemId, options);

    try {
      return await this.collectLiveContainersForItem(item);
    } catch (error: unknown) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      await this.failures.notifyCollectionFailed(subscriptionId, itemId, error);
      throw new BadRequestException('Unable to collect container information');
    }
  }

  /**
   * Live SSH docker ps + stats for a provisioned item. Does not persist graph history.
   * Callers must enforce eligibility/authz before invoking.
   */
  async collectLiveContainersForItem(item: ServiceRecord): Promise<ContainerManagerContainersResponseDto> {
    const listRaw = await this.host.execDockerJson(item, `docker ps -a --format '{{json .}}'`);
    const containersMeta = parseNdjson(listRaw);
    const statsRaw = await this.host.execDockerJson(item, `docker stats --no-stream --format '{{json .}}'`);
    const statsByName = new Map<string, Record<string, unknown>>();

    for (const row of parseNdjson(statsRaw)) {
      const name = typeof row['Name'] === 'string' ? row['Name'] : null;

      if (name) {
        statsByName.set(name.replace(/^\//, ''), row);
      }
    }

    const collectedAt = new Date().toISOString();
    const containers = containersMeta.map((row) => {
      const id = String(row['ID'] ?? row['Id'] ?? '');
      const name = String(row['Names'] ?? row['Name'] ?? '').replace(/^\//, '');
      const state = String(row['State'] ?? '');
      const status = String(row['Status'] ?? '');
      const statsRow = statsByName.get(name) ?? null;
      const stats = statsRow ? mapStatsRow(statsRow) : null;

      return {
        id,
        name,
        image: String(row['Image'] ?? ''),
        state,
        status,
        createdAt: typeof row['CreatedAt'] === 'string' ? row['CreatedAt'] : null,
        stats,
      };
    });

    return { containers, collectedAt };
  }

  async getStatsHistory(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    options?: { userId?: string; asAdmin?: boolean; range?: MetricRange },
  ): Promise<ContainerManagerStatsHistoryResponseDto> {
    await this.access.assertContainerManagerAccess(subscriptionId, itemId, options);
    const safeContainerId = assertSafeDockerContainerId(containerId);
    // Samples are stored under the short id `docker ps` prints; the resource listing uses full ids from `inspect`.
    const sampleId = safeContainerId.slice(0, SHORT_CONTAINER_ID_LENGTH);
    // With a range: the window, bucketed by the database; without: the latest points (unchanged API behaviour).
    const query = options?.range ? buildMetricQuery(options.range) : null;
    const points = query
      ? await this.samples.listBucketedPoints(itemId, sampleId, query.from, query.to, query.stepSeconds)
      : await this.samples.listLatestPoints(itemId, sampleId, CONTAINER_MANAGER_HISTORY_MAX_POINTS);

    return {
      containerId: safeContainerId,
      points,
    };
  }

  async getLogs(
    subscriptionId: string,
    itemId: string,
    containerId: string,
    options?: { userId?: string; asAdmin?: boolean; tail?: number },
  ): Promise<ContainerManagerLogsResponseDto> {
    const item = await this.access.assertContainerManagerAccess(subscriptionId, itemId, options);
    const safeContainerId = assertSafeDockerContainerId(containerId);
    const tail = normalizeLogTail(options?.tail);

    // Fail early (before the try) when the host cannot be reached at all.
    await this.host.assertReachable(item);

    try {
      // Merge stderr into stdout so container stderr lines are included in one stream.
      const raw = await this.host.execDockerJson(
        item,
        `docker logs --timestamps --tail ${tail} ${safeContainerId} 2>&1`,
      );
      const { lines, truncated } = clipLogOutput(raw);

      return {
        containerId: safeContainerId,
        lines,
        collectedAt: new Date().toISOString(),
        truncated,
        tail,
      };
    } catch (error: unknown) {
      if (error instanceof BadRequestException) {
        throw error;
      }

      await this.failures.publishCollectionFailed(subscriptionId, itemId, error);
      throw new BadRequestException('Unable to collect container logs');
    }
  }
}
