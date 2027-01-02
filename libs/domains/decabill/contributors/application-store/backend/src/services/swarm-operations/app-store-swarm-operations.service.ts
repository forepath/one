import { randomUUID } from 'node:crypto';

import { inParallel, JobRuns, PARALLEL_LIMIT, withinTime } from '@forepath/decabill/backend/util-addon-scripts';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, Logger } from '@nestjs/common';

import {
  LEASE_SECONDS,
  HEARTBEAT_MS,
  POLL_MS,
  ROUND_MS,
  FOLLOW_MS,
} from '../../constants/app-store-swarm-operations.constants';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreWebCleanupsRepository } from '../../repositories/app-store-web-cleanups.repository';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type {
  AppStoreSwarmOperation,
  SwarmOperationOutcome,
  SwarmOperationFollower,
  SwarmOperationWork,
} from '../../types/app-store-swarm-operation.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { logTail } from '../../utils/app-store-host.utils';
import { LostLeaseError } from '../../utils/lost-lease-error.utils';
import { sentence } from '../../utils/swarms/app-store-swarm-state.utils';
import { hasWebAddress, leftover } from '../../utils/swarms/app-store-web-cleanups.utils';
import { SwarmOperationError } from '../../utils/swarms/swarm-operation-error.utils';
import { AppStoreReportsService } from '../app-store-reports.service';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStoreSwarmAccessService } from '../swarms/app-store-swarm-access.service';
import { AppStoreWebEntryService } from '../web-entry/app-store-web-entry.service';

import { AppStoreSwarmEntryFollowerService } from './app-store-swarm-entry-follower.service';
import { AppStoreSwarmProgressService } from './app-store-swarm-progress.service';
import { AppStoreSwarmRemovalService } from './app-store-swarm-removal.service';
import { AppStoreSwarmRolloutService } from './app-store-swarm-rollout.service';
import { AppStoreSwarmStatusService } from './app-store-swarm-status.service';

/**
 * Operations of installations in swarms. Docker works in the background there, so every operation is a row of short
 * steps, kept in the database: the process that took the request follows it, the reconcile job continues whatever is
 * left. The installation keeps the version that runs until the new one does, and an update that does not get running
 * goes back to it.
 *
 * A process can stop at any point, and another one begins the phase again. So every phase can be repeated: it first
 * writes down what it is about to do, then does it, and looks whether it is done already where doing it twice would not
 * be the same as once.
 */
@Injectable()
export class AppStoreSwarmOperationsService {
  private readonly logger = new Logger(AppStoreSwarmOperationsService.name);
  private readonly jobs = new JobRuns();
  private readonly followed = new Map<string, SwarmOperationFollower>();
  /** Swarms this process works on, with their tenants. */
  private readonly working = new Map<string, string>();

  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly cleanups: AppStoreWebCleanupsRepository,
    private readonly access: AppStoreSwarmAccessService,
    private readonly leases: AppStoreLeasesService,
    private readonly webEntry: AppStoreWebEntryService,
    private readonly reports: AppStoreReportsService,
    private readonly rollout: AppStoreSwarmRolloutService,
    private readonly removal: AppStoreSwarmRemovalService,
    private readonly follower: AppStoreSwarmEntryFollowerService,
    private readonly status: AppStoreSwarmStatusService,
    private readonly progress: AppStoreSwarmProgressService,
  ) {}

  /** Follows the open operations of the tenant in the background. */
  kick(): void {
    const tenantId = getRequiredTenantId();
    const running = this.followed.get(tenantId);
    const follower = running ?? { until: 0, kicked: true };

    Object.assign(follower, { until: Date.now() + FOLLOW_MS, kicked: true });

    if (running) return;

    this.followed.set(tenantId, follower);
    void this.follow(follower)
      .catch((error: unknown) => this.logger.warn(`Applications in swarms: ${errorMessage(error)}`))
      .finally(() => this.followed.delete(tenantId));
  }

  /** Job: continues what is open, repairs web entries, cleans up after dissolved swarms. */
  async reconcileTenant(): Promise<void> {
    await this.follower.followEntries();
    await this.advanceAll();
    await this.removal.forgetDissolved();
    await this.jobs.run(`entries:${getRequiredTenantId()}`, async () => {
      // Its applications do not have to wait for the next collection to say that nobody reaches them, or can again.
      await this.status.collectSwarms(await this.webEntry.reconcile());
    });

    const returned = await this.status.returned();

    if (returned.length > 0) {
      await this.jobs.run(
        `returned:${getRequiredTenantId()}`,
        async () => await this.status.collectSwarms(returned, { onlyRecovered: true }),
      );
    }
  }

  /**
   * One step of every open operation, swarms beside each other; true: some of them go on soon. A swarm that takes long
   * is not waited for: it goes on by itself, and the others with the next round.
   */
  async advanceAll(): Promise<boolean> {
    const tenantId = getRequiredTenantId();
    const busy = [...this.working.values()].filter((tenant) => tenant === tenantId).length;
    const open = await this.operations.listOpenInSwarms();
    const free = open.filter(({ swarmId }) => !this.working.has(swarmId));
    let again = free.length < open.length;
    const done = await withinTime(
      inParallel(
        [...new Set(free.map(({ swarmId }) => swarmId))],
        (swarmId) => swarmId,
        async (swarmId) => {
          // Another round was faster.
          if (this.working.has(swarmId)) return;

          this.working.set(swarmId, tenantId);

          try {
            for (const { id } of free.filter((entry) => entry.swarmId === swarmId)) {
              if ((await this.advance(id)) === 'again') again = true;
            }
          } finally {
            this.working.delete(swarmId);
          }
        },
        Math.max(1, PARALLEL_LIMIT - busy),
      ),
      ROUND_MS,
    );

    return again || !done;
  }

  private async follow(follower: SwarmOperationFollower): Promise<void> {
    for (;;) {
      follower.kicked = false;

      const followed = await this.follower.followEntries();
      const again = (await this.advanceAll()) || followed;

      if (follower.kicked) continue;

      if (!again || Date.now() > follower.until) return;

      await new Promise((resolve) => setTimeout(resolve, POLL_MS).unref());
    }
  }

  private async advance(id: string): Promise<SwarmOperationOutcome> {
    const token = randomUUID();
    const operation = await this.operations.lease(id, token, LEASE_SECONDS);

    // Another process has it for the moment.
    if (!operation) return 'again';

    const heartbeat = setInterval(
      () => void this.operations.beat(id, token, LEASE_SECONDS).catch(() => undefined),
      HEARTBEAT_MS,
    );

    try {
      return await this.step(operation);
    } catch (error) {
      if (!(error instanceof LostLeaseError)) throw error;

      this.logger.warn(`Application Store ${operation.kind} ${id}: ${error.message}`);

      return 'again';
    } finally {
      clearInterval(heartbeat);
    }
  }

  private async step(operation: AppStoreSwarmOperation): Promise<SwarmOperationOutcome> {
    const installation = (await this.installations.findById(
      operation.installationId,
    )) as AppStoreSwarmInstallation | null;

    if (!installation) return 'done';

    const log: string[] = operation.log ? [operation.log] : [];
    let work: SwarmOperationWork | null = null;
    let outcome: SwarmOperationOutcome;

    try {
      const context = await this.access.find(operation.swarmId);

      // Dissolved: see forgetDissolved.
      if (context) {
        work = { operation, installation, context, log };
        operation.startedAt ??= new Date();
        outcome = operation.kind === 'uninstall' ? await this.removal.uninstall(work) : await this.rollout.deploy(work);
      } else {
        outcome = 'wait';
      }
    } catch (error) {
      if (error instanceof LostLeaseError) throw error;

      await this.fail(operation, installation, log, error, work?.context.swarm.name);
      outcome = 'done';
    }

    await this.operations.release(operation, logTail(log.join('\n')));

    return outcome;
  }

  private async fail(
    operation: AppStoreSwarmOperation,
    installation: AppStoreSwarmInstallation,
    log: string[],
    error: unknown,
    swarmName?: string,
  ): Promise<void> {
    const code = error instanceof SwarmOperationError ? error.code : 'failed';
    const message = sentence(errorMessage(error));

    // Another operation may have taken its place: then everything belongs to that one.
    await this.progress.save(operation, {});

    const status = installation.lastDeployedAt && operation.kind !== 'install' ? 'degraded' : 'failed';

    this.logger.warn(`Application Store ${operation.kind} of ${installation.project} in a swarm failed: ${message}`);
    log.push(message);

    // Before the operation is closed: afterwards nobody comes back to it.
    await this.dropUnused(operation, installation, status === 'failed').catch((cleanupError: unknown) =>
      log.push(`Web addresses not tidied up: ${errorMessage(cleanupError)}`),
    );
    await this.progress.finish(
      operation,
      { code, message },
      {
        status,
        statusCode: code,
        statusMessage: message.slice(0, 500),
      },
    );
    await this.reports.failed(installation, { operation: operation.kind, errorMessage: message }, { swarmName });
    await this.reports.audit(installation, operation, 'warn', message);
  }

  /** What only the failed version would have used, and everything in front of an application that never ran. */
  private async dropUnused(
    operation: AppStoreSwarmOperation,
    installation: AppStoreSwarmInstallation,
    neverRan: boolean,
  ): Promise<void> {
    const { webServer } = installation;

    if (operation.kind === 'uninstall') return;

    if (operation.progress.bindings) {
      if (webServer) {
        await this.leases.releaseLeases(
          webServer.itemId,
          installation.id,
          Object.values(installation.bindings.http).map(({ fqdn }) => fqdn),
        );
        await this.progress.keepNames(installation);
      }

      if (!hasWebAddress(installation)) await this.cleanups.add([leftover('network', installation)]);
    }

    if (neverRan && hasWebAddress(installation)) {
      // The addresses stay its own: the installation can be repeated.
      await this.cleanups.add([
        ...(webServer ? [leftover('records', installation, webServer)] : []),
        leftover('network', installation),
      ]);
    }
  }
}
