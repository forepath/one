import { CONTAINER_MANAGER_API, type ContainerManagerApi } from '@decabill/container-manager-api';
import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import type { AppStoreOperationEntity } from '../../entities/app-store-operation.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import type { AppStoreServerInstallation } from '../../types/app-store-installation.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { AppStoreEventsService } from '../app-store-events.service';
import { AppStoreReportsService } from '../app-store-reports.service';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';

/** Removes applications from a server with everything the store created for them in other add-ons. */
@Injectable()
export class AppStoreRemovalService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly planner: AppStorePlannerService,
    private readonly leases: AppStoreLeasesService,
    private readonly events: AppStoreEventsService,
    private readonly reports: AppStoreReportsService,
    @Inject(CONTAINER_MANAGER_API) private readonly containers: ContainerManagerApi,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
    @Optional() @Inject(NETWORK_MANAGER_API) private readonly networkApi?: NetworkManagerApi,
  ) {}

  async uninstall(
    installation: AppStoreServerInstallation,
    operation: AppStoreOperationEntity,
    log: string[],
  ): Promise<void> {
    await this.installations.updateStatus(installation.id, { status: 'removing', statusMessage: null });

    const owner = this.planner.owner(installation.id);
    const target = await this.containers.hosts.getTarget(installation.subscriptionId, installation.subscriptionItemId);

    log.push(`Removing ${installation.project}${operation.params.deleteData ? ' with its data' : ''}`);
    await this.containers.projects.removeOwned(
      target,
      owner,
      installation.project,
      { volumes: operation.params.deleteData === true },
      { actorUserId: operation.actorUserId ?? undefined, asAdmin: operation.asAdmin },
    );

    if (this.dnsApi) {
      const removed = await this.dnsApi.removeOwnedRecords(installation.subscriptionId, owner).catch(() => 0);

      if (removed > 0) log.push(`${removed} DNS records removed`);
    }

    const releasedLeases = await this.leases
      .releaseLeases(installation.subscriptionItemId, installation.id)
      .catch((error: unknown) => {
        log.push(`Random addresses not released: ${errorMessage(error)}`);

        return [];
      });

    if (releasedLeases.length > 0) log.push(`Released ${releasedLeases.join(', ')}`);

    if (this.networkApi) {
      await this.networkApi
        .removeOwned(
          { subscriptionId: installation.subscriptionId, itemId: installation.subscriptionItemId },
          APP_STORE_MODULE_KEY,
          installation.id,
        )
        .catch((error: unknown) => log.push(`Firewall openings not removed: ${errorMessage(error)}`));
    }

    await this.reports.audit(installation, operation, 'info');
    this.events.installation('app_installation.uninstalled', installation, { operation: 'uninstall' });
    await this.installations.delete(installation.id);
  }
}
