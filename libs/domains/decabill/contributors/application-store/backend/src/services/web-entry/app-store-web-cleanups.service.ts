import {
  CONTAINER_MANAGER_API,
  type ContainerHostTarget,
  type ContainerManagerApi,
} from '@decabill/container-manager-api';
import { swarmWebNetworkName, webGatewayProject } from '@forepath/decabill/shared/util-app-store';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { CLEANUP_ORDER, CLEANUP_NAMES } from '../../constants/app-store-web-entry.constants';
import type { AppStoreWebCleanupEntity } from '../../entities/app-store-web-cleanup.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreSwarmChangesRepository } from '../../repositories/app-store-swarm-changes.repository';
import { AppStoreWebCleanupsRepository } from '../../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../../repositories/app-store-web-entries.repository';
import type { AppStoreSwarmContext } from '../../types/app-store-access.types';
import type { AppStoreSwarmInstallation, WebEntryServer } from '../../types/app-store-installation.types';
import type { WebCleanup } from '../../types/app-store-swarm-changes.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { hasWebAddress, leftover } from '../../utils/swarms/app-store-web-cleanups.utils';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';
import { AppStoreSwarmAccessService } from '../swarms/app-store-swarm-access.service';

import { AppStoreWebNamesService } from './app-store-web-names.service';

/**
 * Takes away what applications leave outside of their swarm. It is written down first (see
 * {@link AppStoreWebCleanupEntity}) and repeated until it works; gateways that belong to no application any more are also
 * found by looking.
 */
@Injectable()
export class AppStoreWebCleanupsService {
  private readonly logger = new Logger(AppStoreWebCleanupsService.name);

  constructor(
    private readonly entries: AppStoreWebEntriesRepository,
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
    private readonly cleanups: AppStoreWebCleanupsRepository,
    private readonly access: AppStoreSwarmAccessService,
    private readonly planner: AppStorePlannerService,
    private readonly leases: AppStoreLeasesService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly webNames: AppStoreWebNamesService,
  ) {}

  /** What an installation may have outside of its stack, for the time after it is gone. */
  async leftovers(installation: AppStoreSwarmInstallation): Promise<WebCleanup[]> {
    const entry = await this.entries.find(installation.swarmId);
    const servers = new Map(
      [installation.webServer, ...(entry?.servers ?? [])].flatMap((server) =>
        server ? [[server.itemId, server] as const] : [],
      ),
    );

    // Random addresses are taken with the request, everything else comes with the first deployment.
    if (servers.size === 0) return hasWebAddress(installation) ? [leftover('network', installation)] : [];

    return [
      ...[...servers.values()].flatMap((server) => [
        leftover('gateway', installation, server),
        leftover('names', installation, server),
      ]),
      leftover('network', installation),
    ];
  }

  /**
   * An entry server is deleted: its address may soon belong to somebody else, so no name may lead there any more. The
   * names themselves stay with the applications until another server is chosen. False: something does not work yet and
   * is repeated.
   */
  async serverGoes(subscriptionId: string, itemId?: string): Promise<boolean> {
    const apps = (await this.installations.listInSwarms()).filter(
      ({ webServer }) => webServer?.subscriptionId === subscriptionId && (!itemId || webServer.itemId === itemId),
    );

    await this.cleanups.add(apps.map((app) => leftover('records', app, app.webServer as WebEntryServer)));

    const ids = new Set(apps.map(({ id }) => id));
    let done = true;

    for (const swarmId of new Set(apps.map((app) => app.swarmId))) {
      for (const cleanup of await this.cleanups.listBySwarm(swarmId)) {
        if (cleanup.kind !== 'records' || !ids.has(cleanup.installationId)) continue;

        done = (await this.attempt(cleanup, async () => await this.webNames.removeRecords(cleanup))) && done;
      }
    }

    return done;
  }

  /** Each by itself; what fails stays written down. Gateways first: they hold the networks. */
  async cleanUp(swarmId: string): Promise<void> {
    const cleanups = await this.cleanups.listBySwarm(swarmId);

    if (cleanups.length === 0) return;

    const context = await this.access.find(swarmId);

    for (const kind of CLEANUP_ORDER) {
      for (const cleanup of cleanups.filter((entry) => entry.kind === kind)) {
        await this.attempt(cleanup, async () => await this.takeAway(cleanup, context));
      }
    }
  }

  async removeGateway(target: ContainerHostTarget, installationId: string): Promise<void> {
    await this.containers.projects.removeOwned(
      target,
      this.planner.owner(installationId),
      webGatewayProject(installationId),
      {},
      { asAdmin: true },
    );
  }

  private async attempt(cleanup: AppStoreWebCleanupEntity, work: () => Promise<boolean>): Promise<boolean> {
    try {
      const done = await work();

      if (done) await this.cleanups.delete(cleanup.id);

      return done;
    } catch (error) {
      this.logger.warn(
        `${CLEANUP_NAMES[cleanup.kind]} of application ${cleanup.installationId} in swarm ${cleanup.swarmId} not removed yet: ${errorMessage(error)}`,
      );

      return false;
    }
  }

  /** True: it is gone, or needed again. */
  private async takeAway(cleanup: AppStoreWebCleanupEntity, context: AppStoreSwarmContext | null): Promise<boolean> {
    const { kind, swarmId, installationId } = cleanup;
    const installation = (await this.installations.findById(installationId)) as AppStoreSwarmInstallation | null;

    if (kind === 'network') return await this.removeNetwork(swarmId, installationId, installation, context);

    const server = { subscriptionId: cleanup.subscriptionId as string, itemId: cleanup.itemId as string };
    const wanted = !!installation && hasWebAddress(installation) && installation.status !== 'removing';
    const used = !!context?.entry?.servers.some(({ itemId }) => itemId === server.itemId);

    if (kind === 'gateway') {
      if (wanted && used) return true;

      if (!(await this.access.isGone(server))) {
        await this.removeGateway(
          await this.containers.hosts.getTarget(server.subscriptionId, server.itemId),
          installationId,
        );
      }

      await this.changes.releaseNames(swarmId, installationId, server.itemId);

      return true;
    }

    if (kind === 'names') {
      if (wanted) return true;

      await this.webNames.removeRecords(cleanup);
      await this.leases.releaseLeases(server.itemId, installationId);

      return true;
    }

    // It has another server now and took everything along, or this one is in use again.
    if (installation && installation.webServer?.itemId !== server.itemId) return true;

    if (wanted && used && installation.status !== 'failed' && !(await this.access.isGone(server))) return true;

    if (installation && (await this.operations.findOpenByInstallation(installationId))) return false;

    return await this.webNames.removeRecords(cleanup);
  }

  private async removeNetwork(
    swarmId: string,
    installationId: string,
    installation: AppStoreSwarmInstallation | null,
    context: AppStoreSwarmContext | null,
  ): Promise<boolean> {
    // It went with the swarm.
    if (!context) return true;

    if (installation) {
      if (hasWebAddress(installation) && installation.status !== 'failed') return true;

      if (await this.operations.findOpenByInstallation(installationId)) return false;
    }

    // Containers that stop keep it for a while. What a failed installation left running has it until it is removed.
    return (await this.containers.swarms.removeNetwork(swarmId, swarmWebNetworkName(installationId))) || !!installation;
  }
}
