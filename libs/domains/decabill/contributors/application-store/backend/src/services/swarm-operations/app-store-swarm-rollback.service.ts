import { Injectable } from '@nestjs/common';

import type { SwarmOperationOutcome, SwarmOperationWork } from '../../types/app-store-swarm-operation.types';
import type { AppInstallationStatusCode } from '../../types/application-store.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { LostLeaseError } from '../../utils/lost-lease-error.utils';
import { rollbackFailed } from '../../utils/swarms/app-store-swarm-state.utils';
import { SwarmOperationError } from '../../utils/swarms/swarm-operation-error.utils';
import { AppStoreSwarmAccessService } from '../swarms/app-store-swarm-access.service';
import { AppStoreWebNamesService } from '../web-entry/app-store-web-names.service';

import { AppStoreSwarmProgressService } from './app-store-swarm-progress.service';
import { AppStoreSwarmStacksService } from './app-store-swarm-stacks.service';

/** Brings the previous version of an application back when its update does not get running. */
@Injectable()
export class AppStoreSwarmRollbackService {
  constructor(
    private readonly access: AppStoreSwarmAccessService,
    private readonly webNames: AppStoreWebNamesService,
    private readonly stacks: AppStoreSwarmStacksService,
    private readonly progress: AppStoreSwarmProgressService,
  ) {}

  /** An update goes back to the version before; everything else stays as it is. */
  async giveUp(
    work: SwarmOperationWork,
    code: AppInstallationStatusCode,
    reason: string,
  ): Promise<SwarmOperationOutcome> {
    const { operation, installation, log } = work;

    if (operation.kind !== 'update' || !installation.composeYaml || installation.envFile === null) {
      throw new SwarmOperationError(code, reason);
    }

    log.push(`The update failed, restoring ${installation.version}: ${reason}`);
    await this.progress.enter(operation, 'rolling_back', {
      failure: reason,
      revision: undefined,
      base: (await this.stacks.ownStack(installation))?.revision ?? 0,
    });

    return await this.rollingBack(work);
  }

  async rollingBack(work: SwarmOperationWork): Promise<SwarmOperationOutcome> {
    const { operation, installation, context, log } = work;
    const { version, webServer, composeYaml, envFile } = installation;
    const reason = operation.progress.failure ?? '';

    if (operation.progress.revision === undefined) {
      try {
        const service = await this.access.entryService(context);

        if (service && webServer) await this.webNames.applyNames(installation, service, operation, log);

        const revision = await this.stacks.deployOnce(work, { composeYaml: composeYaml ?? '', envFile: envFile ?? '' });

        await this.progress.save(operation, { revision });
      } catch (error) {
        if (error instanceof LostLeaseError) throw error;

        throw new SwarmOperationError('rollback_failed', rollbackFailed(version, reason, errorMessage(error)));
      }
    }

    const state = await this.stacks.stackState(work);

    if (state.at === 'waiting') return await this.progress.wait(work, state.code, state.message);

    if (state.at === 'failed') {
      throw new SwarmOperationError('rollback_failed', rollbackFailed(version, reason, state.message));
    }

    if (state.at === 'on_its_way') return 'again';

    throw new SwarmOperationError(
      'rolled_back',
      `The update failed and version ${version} was restored. Reason: ${reason}`,
    );
  }
}
