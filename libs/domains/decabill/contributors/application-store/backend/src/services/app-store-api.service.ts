import type { ApplicationStoreApi, AppStoreProjectRef } from '@decabill/application-store-api';
import type { PortClaim } from '@forepath/decabill/backend/util-contributor-host';
import { webGatewayProject } from '@forepath/decabill/shared/util-app-store';
import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';

import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreWebCleanupsRepository } from '../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';

/**
 * What other add-ons may know about installed applications: Backups asks for the projects, Containers for their owners
 * and Network for their ports. Read-only and without values or secrets; the calling add-on authorizes its users.
 */
@Injectable()
export class AppStoreApiService implements ApplicationStoreApi {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly webEntries: AppStoreWebEntriesRepository,
    private readonly webCleanups: AppStoreWebCleanupsRepository,
  ) {}

  /**
   * Whether one of the installations a project on this server names still has it here. Installations of other servers
   * do not count: one never moves to another server, so a project with its reference on this one is only a copy.
   */
  async ownsProject(itemId: string, project: string, refs: readonly string[]): Promise<boolean> {
    const installed = new Set((await this.installations.listByItem(itemId)).map(({ id }) => id));

    if (refs.some((ref) => installed.has(ref))) return true;

    // Gateways belong to applications of swarms whose web addresses lead to this server.
    const gateways = refs.filter((ref) => isUUID(ref) && project === webGatewayProject(ref));

    if (gateways.length === 0) return false;

    const leaving = new Set(await this.webCleanups.gatewaysOn(itemId));

    if (gateways.some((ref) => leaving.has(ref))) return true;

    const entered = new Set((await this.webEntries.listByServer(itemId)).map(({ swarmId }) => swarmId));

    for (const ref of gateways) {
      const app = await this.installations.findById(ref);

      if (
        app?.swarmId &&
        (entered.has(app.swarmId) || app.webServer?.itemId === itemId || Object.hasOwn(app.gateways ?? {}, itemId))
      ) {
        return true;
      }
    }

    return false;
  }

  /** Installed applications of a service (without the shared ingress). */
  async listProjects(itemId: string): Promise<AppStoreProjectRef[]> {
    return (await this.installations.listByItem(itemId))
      .filter((installation) => installation.role === 'app')
      .map((installation) => ({
        installationId: installation.id,
        name: installation.name,
        project: installation.project,
      }));
  }

  /** Ports the applications (and the shared ingress) publish on the server. */
  async portClaims(itemId: string): Promise<PortClaim[]> {
    return (await this.installations.listByItem(itemId)).flatMap((installation) =>
      Object.values(installation.bindings?.ports ?? {}).flatMap((binding) =>
        binding.mode === 'private' || binding.hostPort === null
          ? []
          : [
              {
                ...(binding.protocol ? { protocol: binding.protocol } : {}),
                from: binding.hostPort,
                to: binding.hostPort + (binding.count ?? 1) - 1,
                label: installation.name,
              },
            ],
      ),
    );
  }
}
