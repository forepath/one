import { templateTargets } from '@forepath/decabill/shared/util-app-store';
import { Injectable } from '@nestjs/common';

import { APP_STORE_SETTINGS } from '../../constants/application-store.settings';
import type { AppInstallationDto, AppOperationDto } from '../../dto/app-installation.dto';
import type {
  AppStoreSwarmOverviewDto,
  AppStoreSwarmTargetDto,
  AppStoreWebEntryDto,
} from '../../dto/app-store-swarm.dto';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import type { AppStoreActor, AppStoreSwarmContext } from '../../types/app-store-access.types';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import { freeName } from '../../utils/app-store-names.utils';
import { toOperationDto } from '../../utils/app-store-operation-dto.utils';
import { AppStoreAccessService } from '../app-store-access.service';
import { AppStoreInstallationViewsService } from '../app-store-installation-views.service';
import { AppStoreCatalogService } from '../catalog/app-store-catalog.service';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStoreServiceQueriesService } from '../servers/app-store-service-queries.service';

import { AppStoreSwarmAccessService } from './app-store-swarm-access.service';
import { AppStoreSwarmRequestsService } from './app-store-swarm-requests.service';

/** What the pages of a swarm show about its applications and its entry server. */
@Injectable()
export class AppStoreSwarmQueriesService {
  constructor(
    private readonly access: AppStoreSwarmAccessService,
    private readonly services: AppStoreAccessService,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operationRows: AppStoreOperationsRepository,
    private readonly catalog: AppStoreCatalogService,
    private readonly leases: AppStoreLeasesService,
    private readonly queries: AppStoreServiceQueriesService,
    private readonly views: AppStoreInstallationViewsService,
    private readonly requests: AppStoreSwarmRequestsService,
  ) {}

  async targets(
    userId: string,
    template?: { repositoryId: string; app: string; version: string },
  ): Promise<AppStoreSwarmTargetDto[]> {
    const manifest = template
      ? (await this.catalog.requireVersion(template.repositoryId, template.app, template.version)).manifest
      : null;

    return (await this.access.listByUser(userId)).map(({ swarm, blocker, entry }) => ({
      swarmId: swarm.id,
      name: swarm.name,
      state: swarm.state,
      available: !blocker,
      blocker,
      compatible: !manifest || templateTargets(manifest).includes('swarm'),
      webEntry: !!entry?.servers.length,
    }));
  }

  async overview(swarmId: string, actor: AppStoreActor): Promise<AppStoreSwarmOverviewDto> {
    return await this.describe(await this.access.context(swarmId, actor), actor);
  }

  async get(
    swarmId: string,
    installationId: string,
    actor: AppStoreActor,
    options: { reveal?: boolean } = {},
  ): Promise<AppInstallationDto> {
    await this.access.context(swarmId, actor);

    return await this.requests.toDto(await this.requests.require(swarmId, installationId), options);
  }

  async operations(swarmId: string, installationId: string, actor: AppStoreActor): Promise<AppOperationDto[]> {
    await this.access.context(swarmId, actor);
    await this.requests.require(swarmId, installationId);

    return (await this.operationRows.listRecentByInstallation(installationId)).map((operation) =>
      toOperationDto(operation),
    );
  }

  private async describe(context: AppStoreSwarmContext, actor: AppStoreActor): Promise<AppStoreSwarmOverviewDto> {
    const { swarm, entry, blocker } = context;
    const rows = await this.installations.listBySwarm(swarm.id);
    const service = await this.access.entryService(context);
    const names = await this.services.serverNames([
      ...swarm.nodes.map(({ itemId }) => itemId),
      ...(entry?.servers ?? []).map(({ itemId }) => itemId),
    ]);
    const neighbours = service ? await this.installations.listByItem(service.item.id) : [];

    return {
      swarm: {
        id: swarm.id,
        name: swarm.name,
        state: swarm.state,
        started: swarm.started,
        sharedNetwork: swarm.sharedNetwork,
      },
      installations: await this.views.toDtos(rows),
      blocker,
      modules: this.access.modules(context),
      webEntry: this.webEntryDto(context, rows, names),
      entryOptions: swarm.nodes.map(({ subscriptionId, itemId, name }) => ({
        subscriptionId,
        itemId,
        name: name ?? names.get(itemId) ?? itemId,
        problem: this.access.entryProblem(context, { subscriptionId, itemId }),
      })),
      serviceFqdn: service ? await this.services.serviceFqdn(service.item) : null,
      serviceHostnameUsedBy:
        [...rows, ...neighbours].find((row) =>
          Object.values(row.bindings.http ?? {}).some(({ enabled, kind }) => enabled && kind === 'service'),
        )?.name ?? null,
      dnsGrants: service ? await this.queries.writableDomains(service, actor) : [],
      randomHostnames: !!service && (await this.leases.randomHostnamesAvailable(service)),
      suggestedName: freeName(rows),
      limits: { maxInstallations: APP_STORE_SETTINGS.values.maxInstallationsPerService },
    };
  }

  private webEntryDto(
    context: AppStoreSwarmContext,
    rows: readonly AppStoreSwarmInstallation[],
    names: ReadonlyMap<string, string>,
  ): AppStoreWebEntryDto {
    const { entry, servers } = context;

    return {
      mode: entry?.mode ?? 'single',
      servers: (entry?.servers ?? []).map((server) => {
        // What can be seen now, before the next check of the server.
        const problem = this.access.entryProblem(context, server) ?? (entry?.problem === 'failed' ? 'failed' : null);
        const item = servers.get(server.itemId)?.item;

        return {
          ...server,
          name: names.get(server.itemId) ?? server.itemId,
          publicIpv4: (item && this.services.publicIpv4(item)) || null,
          state: problem ? 'problem' : entry?.state === 'problem' ? 'pending' : (entry?.state ?? 'pending'),
          problem,
          error: problem === 'failed' ? (entry?.error ?? null) : null,
        };
      }),
      hostnames: rows.flatMap((row) =>
        Object.entries(row.bindings.http ?? {}).flatMap(([endpoint, { enabled, kind, fqdn }]) =>
          enabled ? [{ installationId: row.id, installationName: row.name, endpoint, kind, fqdn }] : [],
        ),
      ),
    };
  }
}
