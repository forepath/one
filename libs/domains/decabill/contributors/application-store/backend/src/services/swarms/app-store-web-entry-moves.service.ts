import { randomBytes } from 'node:crypto';

import { Injectable } from '@nestjs/common';

import { ENTRY_NAME_REASONS } from '../../constants/app-store-web-entry.constants';
import { APP_STORE_ERROR_CODES } from '../../constants/application-store.constants';
import type { AppStoreSwarmOverviewDto, AppStoreWebEntryUpdateDto } from '../../dto/app-store-swarm.dto';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreSwarmChangesRepository } from '../../repositories/app-store-swarm-changes.repository';
import type { AppStoreActor, AppStoreSwarmContext } from '../../types/app-store-access.types';
import type {
  AppInstallationBindings,
  AppStoreSwarmInstallation,
  WebEntryServer,
} from '../../types/app-store-installation.types';
import type { SwarmEntryMove } from '../../types/app-store-swarm-changes.types';
import type { AppStoreSwarmOperation, SwarmOperationProgress } from '../../types/app-store-swarm-operation.types';
import type { StuckName } from '../../types/app-store-swarm-requests.types';
import { conflict, refusedChange } from '../../utils/app-store-conflicts.utils';
import { openAnswers } from '../../utils/swarms/app-store-swarm-operation.utils';
import { movedEndpoint, valuesWith, namesAt } from '../../utils/swarms/app-store-swarm-requests.utils';
import { hasWebAddress, leftover } from '../../utils/swarms/app-store-web-cleanups.utils';
import { AppStoreAccessService } from '../app-store-access.service';
import { AppStoreServiceQueriesService } from '../servers/app-store-service-queries.service';
import { AppStoreSwarmOperationsService } from '../swarm-operations/app-store-swarm-operations.service';

import { AppStoreSwarmAccessService } from './app-store-swarm-access.service';
import { AppStoreSwarmQueriesService } from './app-store-swarm-queries.service';
import { AppStoreSwarmRequestsService } from './app-store-swarm-requests.service';

/**
 * Chooses the server that receives the web addresses of a swarm, and moves the addresses of its applications there.
 */
@Injectable()
export class AppStoreWebEntryMovesService {
  constructor(
    private readonly access: AppStoreSwarmAccessService,
    private readonly services: AppStoreAccessService,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly runner: AppStoreSwarmOperationsService,
    private readonly queries: AppStoreServiceQueriesService,
    private readonly swarmQueries: AppStoreSwarmQueriesService,
    private readonly requests: AppStoreSwarmRequestsService,
  ) {}

  /** Chooses the server that receives the web addresses. Names move with it or the change is refused. */
  async setWebEntry(
    swarmId: string,
    dto: AppStoreWebEntryUpdateDto,
    actor: AppStoreActor,
  ): Promise<AppStoreSwarmOverviewDto> {
    const context = await this.access.context(swarmId, actor);

    this.access.assertChangeable(context);

    const former = this.access.entryServer(context);
    const server = this.chosenServer(context, dto.servers[0]);

    if (former?.itemId !== server?.itemId) {
      const all = await this.installations.listBySwarm(swarmId);
      const apps = all.filter((app) => hasWebAddress(app) && app.status !== 'removing');
      const waiting = new Map<string, AppStoreSwarmOperation>();

      for (const app of apps) {
        const open = await this.requests.openOperation(
          app,
          ['install', 'reconfigure', 'redeploy'],
          ['install', 'reconfigure', 'redeploy', 'update'],
        );

        if (open) waiting.set(app.id, open);
      }

      const service = await this.access.entryService(context, server);
      const bindings = await this.movedBindings(context, apps, server, actor);
      // An update has bindings of its own until it is finished.
      const updates = await this.movedBindings(
        context,
        apps.flatMap((app) => {
          const open = waiting.get(app.id);

          return open?.kind === 'update' ? [{ ...app, bindings: open.progress.bindings ?? app.bindings }] : [];
        }),
        server,
        actor,
      );
      const move: SwarmEntryMove = {
        swarmId,
        generation: context.entry?.generation ?? null,
        entry: {
          userId: context.swarm.userId,
          mode: dto.mode,
          servers: server ? [server] : [],
          asAdmin: actor.asAdmin === true,
          gatewayKey: context.entry?.gatewayKey ?? randomBytes(32).toString('hex'),
          follow: all.filter(({ status }) => status !== 'removing').map(({ id }) => id),
        },
        apps: apps.map((app) => {
          const next = bindings.get(app.id) ?? app.bindings;
          const open = waiting.get(app.id);
          const updated = updates.get(app.id);

          return {
            installationId: app.id,
            bindings: next,
            ...(open && updated ? { values: valuesWith(app, open) } : {}),
            names: namesAt(service, next, ...(updated ? [updated] : [])),
            // It may have prepared everything for the server before: it starts again with the new one.
            restart: open
              ? {
                  replaces: open.id,
                  kind: open.kind,
                  params: open.params,
                  // Without what is undefined: the database has no such value.
                  progress: JSON.parse(
                    JSON.stringify({
                      volumes: openAnswers(open),
                      ...(updated ? { bindings: updated, steps: open.progress.steps } : {}),
                    }),
                  ) as SwarmOperationProgress,
                  ...this.requests.requester(actor),
                }
              : null,
          };
        }),
        cleanups: former ? all.map((app) => leftover('gateway', app, former)) : [],
      };

      await this.changes.moveEntry(move).catch(refusedChange);
    }

    this.runner.kick();

    return await this.swarmQueries.overview(swarmId, actor);
  }

  private chosenServer(context: AppStoreSwarmContext, itemId: string | undefined): WebEntryServer | null {
    if (!itemId) return null;

    const node = context.swarm.nodes.find((entry) => entry.itemId === itemId);
    const server = { itemId, subscriptionId: node?.subscriptionId ?? '' };
    const problem = node ? this.access.entryProblem(context, server) : 'left_swarm';

    if (problem) {
      throw conflict(
        APP_STORE_ERROR_CODES.swarmEntryInvalid,
        'This server cannot receive the web addresses of the swarm',
        { problem },
      );
    }

    return server;
  }

  /** The same web addresses on another entry server, or 409 with those that cannot go there. */
  private async movedBindings(
    context: AppStoreSwarmContext,
    apps: readonly AppStoreSwarmInstallation[],
    server: WebEntryServer | null,
    actor: AppStoreActor,
  ): Promise<Map<string, AppInstallationBindings>> {
    const service = await this.access.entryService(context, server);
    const taken = new Set(
      (server ? await this.installations.listByItem(server.itemId) : []).flatMap((other) =>
        Object.values(other.bindings.http ?? {}).flatMap(({ enabled, fqdn }) => (enabled ? [fqdn] : [])),
      ),
    );
    const serviceFqdn = service ? await this.services.serviceFqdn(service.item) : null;
    const domains = service ? await this.queries.writableDomains(service, actor) : [];
    const moved = new Map<string, AppInstallationBindings>();
    const stuck: StuckName[] = [];

    for (const app of apps) {
      const http: AppInstallationBindings['http'] = {};

      for (const [name, endpoint] of Object.entries(app.bindings.http)) {
        http[name] = endpoint;

        if (!endpoint.enabled) continue;

        const next = service
          ? movedEndpoint(endpoint, { serviceFqdn, domains, address: !!this.services.publicIpv4(service.item) })
          : 'needs_entry';
        const reasonCode = typeof next === 'string' ? next : taken.has(next.fqdn) ? 'name_in_use' : null;

        if (reasonCode) {
          stuck.push({
            installationName: app.name,
            fqdn: endpoint.fqdn,
            reasonCode,
            reason: ENTRY_NAME_REASONS[reasonCode],
          });
        } else {
          http[name] = next as typeof endpoint;
        }
      }

      moved.set(app.id, { ...app.bindings, http });
    }

    if (stuck.length > 0) {
      throw conflict(
        APP_STORE_ERROR_CODES.swarmEntryNames,
        'Some web addresses cannot move to this server: change or remove them first',
        { hostnames: stuck },
      );
    }

    return moved;
  }
}
