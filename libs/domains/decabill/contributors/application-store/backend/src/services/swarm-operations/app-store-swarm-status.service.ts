import { CONTAINER_MANAGER_API, type ContainerManagerApi, type SwarmInfo } from '@decabill/container-manager-api';
import { inParallel, JobRuns } from '@forepath/decabill/backend/util-addon-scripts';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  SECOND_LOOK_MS,
  RETURN_MS,
  STALE_MS,
  CHANGING_STATUSES,
  PASSING_STATUS_CODES,
} from '../../constants/app-store-swarm-operations.constants';
import { APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreWebEntriesRepository } from '../../repositories/app-store-web-entries.repository';
import type { AppInstallationFailure } from '../../types/app-store-events.types';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type { SwarmAppStatus, SwarmFacts } from '../../types/app-store-swarm-operation.types';
import type { AppInstallationStatusCode } from '../../types/application-store.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { isCollected, isOutOfReach, stateOf } from '../../utils/swarms/app-store-swarm-state.utils';
import { AppStoreEventsService } from '../app-store-events.service';
import { AppStoreReportsService } from '../app-store-reports.service';

/** Which applications of the swarms run, and what their owners have to know about it. */
@Injectable()
export class AppStoreSwarmStatusService {
  private readonly logger = new Logger(AppStoreSwarmStatusService.name);
  private readonly jobs = new JobRuns();
  /** State of the swarms at the last look, and until when their applications are looked at again after it got better. */
  private readonly returning = new Map<string, { state: SwarmInfo['state']; until: number }>();
  /** Specs do not wait. */
  secondLookMs = SECOND_LOOK_MS;

  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly entries: AppStoreWebEntriesRepository,
    private readonly events: AppStoreEventsService,
    private readonly reports: AppStoreReportsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
  ) {}

  /** Swarms that can be managed again or just became active, with applications that did not run before and may do now. */
  async returned(now = Date.now()): Promise<string[]> {
    const rows = (await this.installations.listInSwarms()).filter(isCollected);
    const codes = new Map<string, Set<AppInstallationStatusCode>>();
    const found: string[] = [];

    for (const { swarmId, statusCode } of rows) {
      const known = codes.get(swarmId) ?? new Set();

      if (statusCode && PASSING_STATUS_CODES.includes(statusCode)) known.add(statusCode);

      codes.set(swarmId, known);
    }

    for (const { id, state } of await this.containers.swarms.listByIds([...codes.keys()])) {
      const last = this.returning.get(id);

      if (isOutOfReach({ state })) {
        this.returning.set(id, { state, until: 0 });
        continue;
      }

      const better = last
        ? isOutOfReach(last) || (state === 'active' && last.state !== 'active')
        : // This process started in the meantime.
          !!codes.get(id)?.has('waiting_swarm');
      const until = better ? now + RETURN_MS : (last?.until ?? 0);

      this.returning.set(id, { state, until });

      if (now <= until && codes.get(id)?.size) found.push(id);
    }

    return found;
  }

  /** Job: what runs of every application that is not being changed. */
  async collectTenant(): Promise<void> {
    const all = await this.installations.listInSwarms();

    for (const row of all) await this.repairStatus(row);

    const rows = all.filter(isCollected);

    await this.jobs.run(
      `collect:${getRequiredTenantId()}`,
      async () => await this.collectSwarms(rows.map(({ swarmId }) => swarmId)),
    );
  }

  async collectSwarms(swarmIds: readonly string[], options: { onlyRecovered?: boolean } = {}): Promise<void> {
    await this.containers.hosts.inBackground(
      async () =>
        await inParallel(
          [...new Set(swarmIds)],
          (swarmId) => swarmId,
          async (swarmId) => await this.collectSwarm(swarmId, options),
        ),
    );
  }

  /** Nothing is known about the swarm any more. */
  forgetState(swarmId: string): void {
    this.returning.delete(swarmId);
  }

  /** Saves what runs. */
  async refresh(
    installation: AppStoreSwarmInstallation,
    options: {
      /** Known already; null: no manager answers. */
      facts?: SwarmFacts | null;
      /** After a change: its containers run steadily, or why nobody waits for that any longer. */
      settled?: boolean;
      failure?: string;
    } = {},
  ): Promise<SwarmAppStatus> {
    const facts = options.facts === undefined ? await this.facts(installation.swarmId) : options.facts;

    if (!facts) {
      const unknown: SwarmAppStatus = {
        status: 'degraded',
        statusCode: 'waiting_swarm',
        statusMessage: 'The swarm does not answer, so the state of the application is not known.',
      };

      await this.installations.updateStatus(installation.id, unknown);

      return unknown;
    }

    const { health, status } = stateOf(installation, facts, options);

    await this.installations.updateStatus(installation.id, {
      ...status,
      runningCount: health.running,
      containerCount: health.wanted,
      lastCheckedAt: new Date(),
    });

    return status;
  }

  /** `onlyRecovered`: everything else is left to the regular look, it may still be on its way. */
  private async collectSwarm(swarmId: string, { onlyRecovered }: { onlyRecovered?: boolean }): Promise<void> {
    const look = async (): Promise<SwarmFacts | null> =>
      await this.facts(swarmId).catch((error: unknown) => {
        this.logger.debug(`Applications of swarm ${swarmId} not collected: ${errorMessage(error)}`);

        return null;
      });
    const load = async (): Promise<AppStoreSwarmInstallation[]> =>
      (await this.installations.listBySwarm(swarmId)).filter(
        (row) => isCollected(row) && !(onlyRecovered && row.status === 'running'),
      ) as AppStoreSwarmInstallation[];
    let rows = await load();

    if (rows.length === 0) return;

    let facts = await look();

    if (facts && rows.some((row) => row.status === 'running' && !this.keepsRunning(row, facts as SwarmFacts))) {
      if (this.secondLookMs) await new Promise((resolve) => setTimeout(resolve, this.secondLookMs));

      [rows, facts] = [await load(), await look()];
    }

    const [swarm] = await this.containers.swarms.listByIds([swarmId]);

    // One look without an answer says nothing; the Containers add-on knows when it is over.
    if (!facts && !(swarm && isOutOfReach(swarm))) return;

    const failed: Array<{ row: AppStoreSwarmInstallation; failure: AppInstallationFailure }> = [];

    try {
      for (const row of rows) {
        if (onlyRecovered && !(facts && stateOf(row, facts).status.status === 'running')) continue;

        // A change may have started meanwhile.
        if (await this.operations.findOpenByInstallation(row.id)) continue;

        const { status, statusCode } = row;
        const unknown = statusCode === 'waiting_swarm';

        // Docker may not have heard of the servers yet.
        if (status === 'running' && facts && this.keepsRunning(row, facts, false)) continue;

        // Its containers may still be on their way after the swarm could not be managed.
        if (unknown && facts && this.isReturning(swarmId) && stateOf(row, facts).status.status !== 'running') continue;

        const before = unknown ? 'running' : status;
        const next = await this.refresh(row, { facts });

        if (next.status === 'running') {
          if (status !== 'running' && statusCode && PASSING_STATUS_CODES.includes(statusCode))
            await this.events.recovered(row);
        } else if (next.statusCode !== 'waiting_swarm' && next.status !== before) {
          // That nobody knows its state is no problem of the application: the Containers add-on reports the swarm.
          const failure = { operation: 'status', errorMessage: next.statusMessage };

          if (before === 'running') failed.push({ row, failure });
          else this.events.installation('app_installation.failed', row, failure);
        }
      }
    } finally {
      await this.reportFailed(failed, swarm?.name);
    }
  }

  /** A server that is lost often concerns several of them: one email, with the first one. */
  private async reportFailed(
    failed: ReadonlyArray<{ row: AppStoreSwarmInstallation; failure: AppInstallationFailure }>,
    swarmName?: string,
  ): Promise<void> {
    const [first, ...others] = failed;

    if (!first) return;

    await this.reports.failed(first.row, first.failure, { swarmName, others: others.map(({ row }) => row) });

    for (const { row, failure } of others) this.events.installation('app_installation.failed', row, failure);
  }

  /**
   * It runs, or nobody knows better: after a change of its leader, Docker has to hear of every server first, and after a
   * loss of the majority it takes healthy ones for down in the meantime. `orRuns`: false for only the latter.
   */
  private keepsRunning(row: AppStoreSwarmInstallation, facts: SwarmFacts, orRuns = true): boolean {
    if (stateOf(row, facts).status.status === 'running') return orRuns;

    const returning = this.isReturning(row.swarmId);
    const runtime = new Map(
      [...facts.runtime].map(([stack, services]) => [
        stack,
        services.map((service) => ({
          ...service,
          running: service.running + service.lost.unknown + (returning ? service.lost.down : 0),
        })),
      ]),
    );

    return stateOf(row, { ...facts, runtime }).status.status === 'running';
  }

  private isReturning(swarmId: string, now = Date.now()): boolean {
    return now <= (this.returning.get(swarmId)?.until ?? 0);
  }

  /** An application that says it is being changed although nothing is going on could not be changed for ever. */
  private async repairStatus(row: AppStoreSwarmInstallation, now = Date.now()): Promise<void> {
    if (!CHANGING_STATUSES.includes(row.status) || now - (row.updatedAt?.getTime() ?? 0) < STALE_MS) return;

    if (await this.operations.findOpenByInstallation(row.id)) return;

    const current = await this.installations.findById(row.id);

    if (!current || !CHANGING_STATUSES.includes(current.status)) return;

    row.status = row.lastDeployedAt ? 'degraded' : 'failed';
    await this.installations.updateStatus(row.id, {
      status: row.status,
      statusCode: 'failed',
      statusMessage: 'The last change was interrupted. Repeat it or remove the application.',
    });
  }

  private async facts(swarmId: string): Promise<SwarmFacts | null> {
    const [runtime, stacks, entry] = await Promise.all([
      this.containers.swarms.findRuntime(swarmId),
      this.containers.swarms.listOwnedStacks([swarmId], APP_STORE_MODULE_KEY),
      this.entries.find(swarmId),
    ]);

    return runtime ? { runtime, stacks, entry } : null;
  }
}
