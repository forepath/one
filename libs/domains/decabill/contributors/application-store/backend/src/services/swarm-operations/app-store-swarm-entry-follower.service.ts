import { Injectable, Logger } from '@nestjs/common';

import type { AppStoreWebEntryEntity } from '../../entities/app-store-web-entry.entity';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreSwarmChangesRepository } from '../../repositories/app-store-swarm-changes.repository';
import { AppStoreWebEntriesRepository } from '../../repositories/app-store-web-entries.repository';
import type { AppStoreSwarmContext } from '../../types/app-store-access.types';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { SwarmChangeConflict } from '../../utils/swarms/swarm-change-conflict.utils';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';
import { AppStoreSwarmAccessService } from '../swarms/app-store-swarm-access.service';

/** Changes applications that know the address of the entry server after another one was chosen. */
@Injectable()
export class AppStoreSwarmEntryFollowerService {
  private readonly logger = new Logger(AppStoreSwarmEntryFollowerService.name);

  constructor(
    private readonly operations: AppStoreOperationsRepository,
    private readonly entries: AppStoreWebEntriesRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly access: AppStoreSwarmAccessService,
    private readonly catalog: AppStoreCatalogService,
    private readonly planner: AppStorePlannerService,
  ) {}

  /**
   * Applications that know the address of the entry server, or their own one that changed, get it. They are compared one
   * after the other and crossed off the list; one that is being changed is compared afterwards.
   */
  async followEntries(): Promise<boolean> {
    let started = false;

    for (const entry of await this.entries.listAll()) {
      if (entry.follow.length === 0) continue;

      const context = await this.access.find(entry.swarmId);

      if (!context) continue;

      for (const id of entry.follow) {
        if (await this.operations.findOpenByInstallation(id)) continue;

        try {
          if (await this.followEntry(id, context, entry)) started = true;
        } catch (error) {
          // Somebody else changes it right now.
          if (error instanceof SwarmChangeConflict) continue;

          this.logger.warn(`Application ${id} not compared with the entry server: ${errorMessage(error)}`);
        }

        entry.follow = entry.follow.filter((other) => other !== id);

        // Another server was chosen meanwhile, with a list of its own.
        if (!(await this.entries.patch(entry, { follow: entry.follow }))) break;
      }
    }

    return started;
  }

  private async followEntry(
    id: string,
    context: AppStoreSwarmContext,
    entry: AppStoreWebEntryEntity,
  ): Promise<boolean> {
    const scope = await this.access.scope(context);
    const app = scope.installations.find((row) => row.id === id) as AppStoreSwarmInstallation | undefined;

    if (!app?.lastDeployedAt || !app.repositoryId || app.status === 'removing') return false;

    const template = await this.catalog.requireVersion(app.repositoryId, app.app, app.version);
    const planned = await this.planner.plan({
      installation: app,
      manifest: template.manifest,
      composeYaml: template.composeSwarmYaml ?? template.composeYaml,
      bindings: app.bindings,
      userValues: app.userValues,
      previous: app.values,
      service: await this.access.entryService(context),
      swarm: scope,
      owner: this.planner.owner(app.id),
    });

    if (
      planned.env === app.envFile &&
      planned.composeYaml === app.composeYaml &&
      JSON.stringify(planned.routes) === JSON.stringify(app.routes)
    ) {
      return false;
    }

    await this.changes.begin({
      swarmId: app.swarmId,
      installationId: app.id,
      patch: { status: 'updating', statusCode: null, statusMessage: null },
      operation: { kind: 'reconfigure', params: {}, progress: {}, actorUserId: null, asAdmin: entry.asAdmin },
      entryGeneration: entry.generation,
    });

    return true;
  }
}
