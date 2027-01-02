import { CONTAINER_RUNTIME } from '@agenstra/containers-api';
import type { ContainerSummary, LabelledContainer } from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type Docker = require('dockerode');

import { WORKSPACE_CONTEXT_BIND_SOURCE, WORKSPACE_CONTEXT_BIND_TARGET } from '../constants/workspace-context.constants';

@Injectable()
export class ContainerStatusService {
  private readonly logger = new Logger(ContainerStatusService.name);

  constructor(@Inject(CONTAINER_RUNTIME) private readonly docker: Docker) {}

  /**
   * Get container run status (whether it is started or stopped).
   * @param containerId - The container ID
   * @returns Object with running boolean
   * @throws NotFoundException if container is not found
   */
  async getContainerStatus(containerId: string): Promise<{ running: boolean }> {
    try {
      const container = this.docker.getContainer(containerId);
      let inspectInfo: Docker.ContainerInspectInfo;

      try {
        inspectInfo = await container.inspect();
      } catch (error: unknown) {
        const dockerError = error as { statusCode?: number };

        if (dockerError.statusCode === 404) {
          throw new NotFoundException(`Container with ID '${containerId}' not found`);
        }

        throw error;
      }

      const running = inspectInfo.State?.Running ?? false;

      return { running };
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error getting container status: ${err.message}`, err.stack);
      throw error;
    }
  }

  /**
   * Get container statistics (CPU, memory, network, etc.).
   * Returns a single snapshot of current container stats.
   * @param containerId - The container ID
   * @returns Container stats object
   * @throws NotFoundException if container is not found
   */
  async getContainerStats(containerId: string): Promise<Docker.ContainerStats> {
    try {
      const container = this.docker.getContainer(containerId);

      // Check if container exists
      try {
        await container.inspect();
      } catch (error: unknown) {
        const dockerError = error as { statusCode?: number };

        if (dockerError.statusCode === 404) {
          throw new NotFoundException(`Container with ID '${containerId}' not found`);
        }

        throw error;
      }

      // Get stats (stream: false to get a single snapshot)
      // dockerode's stats() with stream: false uses callback pattern
      const stats = await new Promise<Docker.ContainerStats>((resolve, reject) => {
        container.stats({ stream: false }, (err: unknown, statsData?: Docker.ContainerStats) => {
          if (err) {
            reject(err);
          } else {
            resolve(statsData as Docker.ContainerStats);
          }
        });
      });

      return stats;
    } catch (error: unknown) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      const err = error as { message?: string; stack?: string };

      this.logger.error(`Error getting container stats: ${err.message}`, err.stack);
      throw error;
    }
  }

  /** Lightweight inspect (null when the container does not exist). */
  async inspectContainerSummary(containerId: string): Promise<ContainerSummary | null> {
    try {
      const info = await this.docker.getContainer(containerId).inspect();
      const startedAt = info.State?.StartedAt ? new Date(info.State.StartedAt) : null;

      return {
        id: info.Id,
        running: info.State?.Running === true,
        startedAt: startedAt && !Number.isNaN(startedAt.getTime()) && startedAt.getTime() > 0 ? startedAt : null,
        networkMode: info.HostConfig?.NetworkMode ?? null,
        labels: info.Config?.Labels ?? {},
      };
    } catch (error: unknown) {
      if ((error as { statusCode?: number }).statusCode === 404) {
        return null;
      }

      throw error;
    }
  }

  /** List containers (running or not) carrying a label. */
  async listContainersByLabel(label: string): Promise<LabelledContainer[]> {
    const containers = await this.docker.listContainers({ all: true, filters: { label: [label] } });

    return containers.map((summary) => ({
      id: summary.Id,
      labels: summary.Labels ?? {},
      createdAt: new Date((summary.Created ?? 0) * 1000),
    }));
  }

  /** True when the container has the read-only `/opt/agents` → `/opt/workspace` bind (all environments of the host). */
  async hasWorkspaceContextMount(containerId: string): Promise<boolean> {
    try {
      const info = await this.docker.getContainer(containerId).inspect();

      return (info.Mounts ?? []).some(
        (mount) =>
          mount.Source === WORKSPACE_CONTEXT_BIND_SOURCE &&
          typeof mount.Destination === 'string' &&
          mount.Destination.endsWith(WORKSPACE_CONTEXT_BIND_TARGET),
      );
    } catch (error: unknown) {
      if ((error as { statusCode?: number }).statusCode === 404) {
        return false;
      }

      throw error;
    }
  }
}
