import { webGatewayProject } from '@forepath/decabill/shared/util-app-store';
import { Injectable } from '@nestjs/common';
import { isUUID } from 'class-validator';

import type { HostPortClaim } from '../../network-manager/utils/network-manager-port-claims.utils';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreWebCleanupsRepository } from '../repositories/app-store-web-cleanups.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';

export interface AppStoreProjectRef {
  installationId: string;
  name: string;
  /** Compose project on the server. */
  project: string;
}

/**
 * Internal API for add-ons that work with installed applications (e.g. Backups), like the Container Manager's module
 * API. Read-only and without values or secrets; the calling add-on authorizes its users.
 */
@Injectable()
export class AppStoreModuleApi {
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
    const installed = new Set((await this.installations.findByItem(itemId)).map(({ id }) => id));

    if (refs.some((ref) => installed.has(ref))) return true;

    // Gateways belong to applications of swarms whose web addresses lead to this server.
    const gateways = refs.filter((ref) => isUUID(ref) && project === webGatewayProject(ref));

    if (gateways.length === 0) return false;

    const leaving = new Set(await this.webCleanups.gatewaysOn(itemId));

    if (gateways.some((ref) => leaving.has(ref))) return true;

    const entered = new Set((await this.webEntries.findByServer(itemId)).map(({ swarmId }) => swarmId));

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
    return (await this.installations.findByItem(itemId))
      .filter((installation) => installation.role === 'app')
      .map((installation) => ({
        installationId: installation.id,
        name: installation.name,
        project: installation.project,
      }));
  }

  /** Ports the applications (and the shared ingress) publish on the server. */
  async portClaims(itemId: string): Promise<HostPortClaim[]> {
    return (await this.installations.findByItem(itemId)).flatMap((installation) =>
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
