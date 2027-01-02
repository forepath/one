import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { Inject, Injectable, Optional } from '@nestjs/common';

import type { AppStoreWebCleanupEntity } from '../../entities/app-store-web-cleanup.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import type { AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';
import { AppStoreExposureService } from '../servers/app-store-exposure.service';

/** DNS records and random addresses of applications in swarms: they lead to the entry server. */
@Injectable()
export class AppStoreWebNamesService {
  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly planner: AppStorePlannerService,
    private readonly leases: AppStoreLeasesService,
    private readonly exposure: AppStoreExposureService,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
  ) {}

  /** DNS records and random addresses of an installation go to its entry server. */
  async applyNames(
    installation: AppStoreSwarmInstallation,
    service: AppStoreServiceContext,
    /** Who asked: staff may write where the customer may not. */
    actor: { asAdmin: boolean },
    log: string[] = [],
  ): Promise<void> {
    const server = { subscriptionId: service.subscription.id, itemId: service.item.id };
    const former = installation.webServer;

    if (former && former.itemId !== server.itemId) {
      await this.removeOwnedRecords(former.subscriptionId, installation.id);
      await this.leases.moveLeases(former.itemId, server.itemId, installation.id);
    }

    await this.exposure.applyDns(service, installation, actor, log);

    if (former?.itemId !== server.itemId) {
      installation.webServer = server;
      await this.installations.updateStatus(installation.id, { webServer: server });
    }
  }

  /** Records of the customer's own domains, and those of random addresses; the addresses stay. */
  async removeRecords({ subscriptionId, itemId, installationId }: AppStoreWebCleanupEntity): Promise<boolean> {
    await this.removeOwnedRecords(subscriptionId as string, installationId);
    await this.leases.unpublishLeases(itemId as string, installationId);

    return true;
  }

  /** The DNS add-on goes on after an error of a provider and only tells how many records it removed. */
  private async removeOwnedRecords(subscriptionId: string, installationId: string): Promise<void> {
    const owner = this.planner.owner(installationId);

    await this.dnsApi?.removeOwnedRecords(subscriptionId, owner);

    const left = (await this.dnsApi?.listOwnedRecords(subscriptionId, owner.module)) ?? [];

    if (left.some(({ ownerRef }) => ownerRef === owner.ref))
      throw new Error('The DNS provider did not remove all records');
  }
}
