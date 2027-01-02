import type { HostIsolationCapabilitiesDto } from '@agenstra/containers-api';
import type { WorkspaceHostConfiguration, WorkspaceIsolation } from '@agenstra/workspaces-api';
import { Injectable, Logger, NotFoundException } from '@nestjs/common';

import { ClientIsolationSnapshotsRepository } from '../repositories/client-isolation-snapshots.repository';
import { ClientsRepository } from '../repositories/clients.repository';
import { normalizeIsolationCapabilities, summarizeIsolation } from '../utils/isolation-capabilities.utils';

import { IsolationObservationsService } from './isolation-observations.service';
import { WorkspaceHostService } from './workspace-host.service';

/** Which isolation levels the computer of a workspace offers, also while its agent manager does not answer. */
@Injectable()
export class IsolationSummariesService {
  private readonly logger = new Logger(IsolationSummariesService.name);

  constructor(
    private readonly host: WorkspaceHostService,
    private readonly observations: IsolationObservationsService,
    private readonly clients: ClientsRepository,
    private readonly snapshots: ClientIsolationSnapshotsRepository,
  ) {}

  /** From a configuration that was already loaded. Without one, the last known state. */
  async summarize(
    clientId: string,
    config: Pick<WorkspaceHostConfiguration, 'isolation'> | undefined,
  ): Promise<WorkspaceIsolation | undefined> {
    if (!config) return await this.getStored(clientId);

    if (config.isolation) this.observeInBackground(clientId, config.isolation);

    return summarizeIsolation(config.isolation);
  }

  /** Asks the agent manager now. */
  async getSummary(clientId: string): Promise<WorkspaceIsolation> {
    const capabilities = await this.findCapabilities(clientId);

    if (!capabilities) return (await this.getStored(clientId)) ?? summarizeIsolation(null);

    await this.observations.observe(clientId, capabilities).catch(() => undefined);

    return summarizeIsolation(capabilities);
  }

  /** Lets the agent manager check its computer again. */
  async probe(clientId: string): Promise<WorkspaceIsolation> {
    let capabilities: HostIsolationCapabilitiesDto;

    try {
      capabilities = normalizeIsolationCapabilities(await this.host.probeIsolation(clientId));
    } catch (error) {
      if (error instanceof NotFoundException) return summarizeIsolation(null);

      throw error;
    }

    await this.observations.observe(clientId, capabilities).catch(() => undefined);

    return summarizeIsolation(capabilities);
  }

  async refresh(clientId: string): Promise<void> {
    const capabilities = await this.findCapabilities(clientId);

    // Also for agent managers that do not answer, so that it is the turn of the others next time
    await this.snapshots
      .recordCheck(clientId, new Date())
      .catch((error: Error) =>
        this.logger.warn(`Failed to record isolation check of client ${clientId}: ${error.message}`),
      );

    if (capabilities) await this.observations.observe(clientId, capabilities);
  }

  /** The workspaces whose last check is the longest ago. Those without any check come first. */
  async listIdsDue(max: number): Promise<string[]> {
    if (max <= 0) return [];

    const clientIds = await this.clients.listIds();

    if (clientIds.length <= max) return clientIds;

    const checks = new Map(
      (await this.snapshots.listCheckTimes()).map(({ clientId, checkedAt }) => [clientId, checkedAt?.getTime() ?? 0]),
    );

    return [...clientIds].sort((left, right) => (checks.get(left) ?? -1) - (checks.get(right) ?? -1)).slice(0, max);
  }

  /** `null` when the agent manager does not answer or knows no levels. */
  async findCapabilities(clientId: string): Promise<HostIsolationCapabilitiesDto | null> {
    try {
      const capabilities = await this.host.getIsolation(clientId);

      return capabilities?.levels ? normalizeIsolationCapabilities(capabilities) : null;
    } catch (error) {
      this.logger.debug(`Isolation capabilities of client ${clientId} unavailable: ${(error as Error).message}`);

      return null;
    }
  }

  private async getStored(clientId: string): Promise<WorkspaceIsolation | undefined> {
    const snapshot = await this.snapshots.findByClientId(clientId).catch(() => null);

    return snapshot?.capabilities ? summarizeIsolation(snapshot.capabilities, true) : undefined;
  }

  private observeInBackground(clientId: string, capabilities: HostIsolationCapabilitiesDto): void {
    this.observations
      .observe(clientId, capabilities)
      .catch((error: Error) =>
        this.logger.warn(`Failed to record isolation capabilities of client ${clientId}: ${error.message}`),
      );
  }
}
