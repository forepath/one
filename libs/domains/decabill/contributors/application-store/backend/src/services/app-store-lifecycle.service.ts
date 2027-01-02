import { CONTAINER_MANAGER_API, type ContainerManagerApi } from '@decabill/container-manager-api';
import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import { inParallel, JobRuns } from '@forepath/decabill/backend/util-addon-scripts';
import type { AddonGuardContext, AddonGuardResult } from '@forepath/decabill/backend/util-contributor-host';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';

import { APP_STORE_ERROR_CODES, APP_STORE_MODULE_KEY } from '../constants/application-store.constants';
import { AppStoreInstallationsRepository } from '../repositories/app-store-installations.repository';
import { AppStoreWebEntriesRepository } from '../repositories/app-store-web-entries.repository';

import { AppStoreSyncService } from './catalog/app-store-sync.service';
import { AppStoreLeasesService } from './planning/app-store-leases.service';
import { AppStoreHostChecksService } from './servers/app-store-host-checks.service';
import { AppStoreWebCleanupsService } from './web-entry/app-store-web-cleanups.service';

/**
 * Add-on lifecycle of the Application Store: activation starts a repository sync (nothing on the host: the Container
 * Manager brings Docker); removing the add-on is refused while applications are installed (the shared ingress alone
 * is removed with it); subscription teardown only drops database rows (the server goes away).
 */
@Injectable()
export class AppStoreLifecycleService {
  private readonly logger = new Logger(AppStoreLifecycleService.name);

  private readonly jobs = new JobRuns();

  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly sync: AppStoreSyncService,
    private readonly hostChecks: AppStoreHostChecksService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    private readonly leases: AppStoreLeasesService,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
    @Optional() @Inject(NETWORK_MANAGER_API) private readonly networkApi?: NetworkManagerApi,
    @Optional() private readonly webEntries?: AppStoreWebEntriesRepository,
    @Optional() private readonly webCleanups?: AppStoreWebCleanupsService,
  ) {}

  async provision(): Promise<void> {
    void this.sync
      .syncDue()
      .catch((error: unknown) =>
        this.logger.warn(`Repository sync after activation failed: ${(error as Error).message}`),
      );
  }

  async canDeactivate(ctx: AddonGuardContext): Promise<AddonGuardResult> {
    if (!ctx.subscriptionId) return { allowed: true };

    const apps = (await this.installations.listBySubscription(ctx.subscriptionId)).filter(
      (installation) =>
        installation.role === 'app' &&
        (!ctx.subscriptionItemId || installation.subscriptionItemId === ctx.subscriptionItemId),
    );

    if (apps.length === 0 && (await this.isWebEntry(ctx.subscriptionId, ctx.subscriptionItemId))) {
      return {
        allowed: false,
        code: APP_STORE_ERROR_CODES.dependencyInUse,
        message: 'This server receives the web addresses of a swarm: choose another server for them first',
      };
    }

    return apps.length === 0
      ? { allowed: true }
      : {
          allowed: false,
          code: APP_STORE_ERROR_CODES.dependencyInUse,
          message: `Remove the installed applications first (${apps
            .slice(0, 5)
            .map((installation) => installation.name)
            .join(', ')})`,
        };
  }

  async teardown(params: {
    subscriptionId: string;
    itemId?: string;
    reason?: 'deactivation' | 'subscription-teardown';
  }): Promise<void> {
    const rows = (await this.installations.listBySubscription(params.subscriptionId)).filter(
      (installation) => !params.itemId || installation.subscriptionItemId === params.itemId,
    );
    const itemIds = [...new Set(rows.map((row) => row.subscriptionItemId))];

    if (params.reason === 'deactivation') {
      // Only the shared ingress can be left (the guard refuses while apps exist): remove it from the host.
      for (const row of rows) {
        try {
          const target = await this.containers.hosts.getTarget(row.subscriptionId, row.subscriptionItemId);

          await this.containers.projects.removeOwned(
            target,
            { module: APP_STORE_MODULE_KEY, ref: row.id },
            row.project,
            {},
          );
          await this.networkApi
            ?.removeOwned(
              { subscriptionId: row.subscriptionId, itemId: row.subscriptionItemId },
              APP_STORE_MODULE_KEY,
              row.id,
            )
            .catch(() => undefined);
        } catch (error) {
          this.logger.warn(`Removing ${row.project} on deactivation failed: ${(error as Error).message}`);
        }
      }
    }

    // Random web addresses: their records live at the DNS provider, not on the server.
    for (const row of rows) {
      await this.leases
        .releaseLeases(row.subscriptionItemId, row.id)
        .catch((error: unknown) =>
          this.logger.warn(`Releasing the addresses of ${row.project} failed: ${(error as Error).message}`),
        );
    }

    const namesGone =
      params.reason !== 'subscription-teardown' ||
      ((await this.webCleanups?.serverGoes(params.subscriptionId, params.itemId).catch((error: unknown) => {
        this.logger.warn(`Web addresses of swarms not taken from the server: ${(error as Error).message}`);

        return false;
      })) ??
        true);

    for (const itemId of itemIds) {
      await this.containers.projects.deleteOwnedRows(itemId, APP_STORE_MODULE_KEY).catch(() => undefined);

      // Needed to repeat what did not work.
      if (namesGone) await this.dnsApi?.deleteOwnedRows(itemId, APP_STORE_MODULE_KEY).catch(() => undefined);

      if (params.reason === 'subscription-teardown') {
        await this.networkApi
          ?.deleteOwnedRows({ subscriptionId: params.subscriptionId, itemId }, APP_STORE_MODULE_KEY)
          .catch(() => undefined);
      }

      await this.installations.deleteByItem(itemId);
    }
  }

  async summary(itemId: string): Promise<Record<string, unknown>> {
    const rows = (await this.installations.listByItem(itemId)).filter((row) => row.role === 'app');

    return {
      installations: rows.length,
      running: rows.filter((row) => row.status === 'running').length,
      attention: rows.filter((row) => ['failed', 'degraded', 'stopped'].includes(row.status)).length,
      updatesPending: 0,
    };
  }

  /** Collect job: refreshes the container status of settled installations. */
  async collectTenant(): Promise<void> {
    await this.jobs.run(getRequiredTenantId(), async () => {
      await this.containers.hosts.inBackground(
        async () =>
          await inParallel(
            await this.installations.listByStatuses(['running', 'degraded', 'stopped']),
            ({ subscriptionItemId }) => subscriptionItemId,
            async (row) =>
              await this.hostChecks
                .refreshStatus(row)
                .catch((error: unknown) =>
                  this.logger.debug(`Status of ${row.project} not collected: ${(error as Error).message}`),
                ),
          ),
      );
    });
  }

  private async isWebEntry(subscriptionId: string, itemId?: string): Promise<boolean> {
    return ((await this.webEntries?.listAll()) ?? []).some(({ servers }) =>
      servers.some((server) => server.subscriptionId === subscriptionId && (!itemId || server.itemId === itemId)),
    );
  }
}
