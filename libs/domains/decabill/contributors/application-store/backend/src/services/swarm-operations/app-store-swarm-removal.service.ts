import { CONTAINER_MANAGER_API, type ContainerManagerApi } from '@decabill/container-manager-api';
import { inParallel, withinTime } from '@forepath/decabill/backend/util-addon-scripts';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { DELETE_LIMIT_MS, ROUND_MS, SYSTEM_ACTOR } from '../../constants/app-store-swarm-operations.constants';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreSwarmChangesRepository } from '../../repositories/app-store-swarm-changes.repository';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type { SwarmOperationOutcome, SwarmOperationWork } from '../../types/app-store-swarm-operation.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { isOutOfReach, sentence } from '../../utils/swarms/app-store-swarm-state.utils';
import { SwarmOperationError } from '../../utils/swarms/swarm-operation-error.utils';
import { AppStoreEventsService } from '../app-store-events.service';
import { AppStoreReportsService } from '../app-store-reports.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';
import { AppStoreWebCleanupsService } from '../web-entry/app-store-web-cleanups.service';
import { AppStoreWebEntryService } from '../web-entry/app-store-web-entry.service';

import { AppStoreSwarmProgressService } from './app-store-swarm-progress.service';
import { AppStoreSwarmStacksService } from './app-store-swarm-stacks.service';
import { AppStoreSwarmStatusService } from './app-store-swarm-status.service';

/** Removes applications from a swarm, and those of swarms that do not exist any more. */
@Injectable()
export class AppStoreSwarmRemovalService {
  private readonly logger = new Logger(AppStoreSwarmRemovalService.name);

  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly planner: AppStorePlannerService,
    private readonly webEntry: AppStoreWebEntryService,
    private readonly webCleanups: AppStoreWebCleanupsService,
    private readonly events: AppStoreEventsService,
    private readonly reports: AppStoreReportsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly status: AppStoreSwarmStatusService,
    private readonly stacks: AppStoreSwarmStacksService,
    private readonly progress: AppStoreSwarmProgressService,
  ) {}

  async uninstall(work: SwarmOperationWork): Promise<SwarmOperationOutcome> {
    const { operation, installation, context, log } = work;
    const owner = this.planner.owner(installation.id);

    if (operation.progress.phase !== 'cleaning') {
      if (operation.progress.phase !== 'removing') {
        // Asked before the stack goes: afterwards nothing tells whose data it was.
        const volumeIds = await this.containers.swarms.listOwnedVolumes(
          installation.swarmId,
          owner,
          installation.project,
          SYSTEM_ACTOR,
        );

        await this.progress.enter(
          operation,
          'removing',
          { volumeIds: [...new Set([...(operation.progress.volumeIds ?? []), ...volumeIds])] },
          { status: 'removing' },
        );
        log.push(`Removing ${installation.project}${operation.params.deleteData ? ' with its data' : ''}`);
      }

      // Visitors first. Whatever does not work is repeated after the application is gone.
      if (!operation.progress.unrouted && installation.webServer) {
        if (!(await this.webEntry.sync(installation.swarmId))) return 'again';

        await this.progress.save(operation, { unrouted: true });
      }

      // Every time: nothing tells whether the process that entered the phase came this far.
      await this.containers.swarms.removeOwned(installation.swarmId, owner, installation.project, {
        ...SYSTEM_ACTOR,
        ...(operation.actorUserId ? { actorUserId: operation.actorUserId } : {}),
      });

      const stack = await this.stacks.ownStack(installation);

      if (stack) {
        // It is repeated by the swarm until nothing is in the way any more.
        if (stack.state === 'removing' && stack.error)
          return await this.progress.wait(work, null, sentence(stack.error));

        return isOutOfReach(context.swarm) ? await this.progress.wait(work, 'waiting_swarm') : 'again';
      }

      await this.progress.enter(operation, 'cleaning');
    }

    if (operation.params.deleteData && !(await this.deleteData(work))) return 'again';

    await this.forget(installation);
    await this.webEntry
      .sync(installation.swarmId)
      .catch((error: unknown) =>
        this.logger.warn(`Web entry of swarm ${installation.swarmId} not checked: ${errorMessage(error)}`),
      );
    await this.reports.audit(installation, operation, 'info');

    return 'done';
  }

  /** The applications of a swarm that does not exist any more went with it. */
  async forgetDissolved(): Promise<void> {
    const rows = await this.installations.listInSwarms();
    const known = new Set(
      (await this.containers.swarms.listByIds(rows.map(({ swarmId }) => swarmId))).map(({ id }) => id),
    );
    const dissolved = rows.filter(({ swarmId }) => !known.has(swarmId));

    for (const row of dissolved) {
      this.status.forgetState(row.swarmId);
      await this.forget(row);
    }

    // Whatever does not work is written down and repeated by the job.
    await withinTime(
      inParallel(
        [...new Set(dissolved.map((row) => row.swarmId))],
        (swarmId) => swarmId,
        async (swarmId) => void (await this.webEntry.sync(swarmId)),
      ),
      ROUND_MS,
    );
  }

  /** False: not yet, the swarm is still busy with the removal. */
  private async deleteData({ operation, installation, log }: SwarmOperationWork, now = Date.now()): Promise<boolean> {
    for (const volumeId of operation.progress.volumeIds ?? []) {
      try {
        await this.containers.swarms.deleteReleasedVolume(installation.swarmId, volumeId, SYSTEM_ACTOR);
      } catch (error) {
        if (now - Date.parse(operation.progress.since ?? '') < DELETE_LIMIT_MS) return false;

        throw new SwarmOperationError(
          'data_not_deleted',
          `The application was removed, but not all of its data could be deleted. Remove it again to repeat that. Reason: ${errorMessage(error)}`,
        );
      }
    }

    log.push('Data deleted');

    return true;
  }

  /** The row goes; what is left outside of the swarm is written down with it and taken away by the web entry. */
  private async forget(installation: AppStoreSwarmInstallation): Promise<void> {
    await this.changes.forget(installation.id, await this.webCleanups.leftovers(installation));
    this.events.installation('app_installation.uninstalled', installation, { operation: 'uninstall' });
  }
}
