import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { NETWORK_MANAGER_API, type NetworkManagerApi } from '@decabill/network-manager-api';
import { portRange } from '@forepath/decabill/shared/util-app-store';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import type { AppStoreInstallationEntity } from '../../entities/app-store-installation.entity';
import type { AppStoreOperationEntity } from '../../entities/app-store-operation.entity';
import type { AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppStoreServerInstallation } from '../../types/app-store-installation.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { OperationError } from '../../utils/operation-error.utils';
import { AppStoreAccessService } from '../app-store-access.service';
import { AppStoreLeasesService } from '../planning/app-store-leases.service';
import { AppStorePlannerService } from '../planning/app-store-planner.service';

/**
 * Makes applications reachable: DNS records through DNS, firewall openings through Network, when those are active.
 */
@Injectable()
export class AppStoreExposureService {
  constructor(
    private readonly access: AppStoreAccessService,
    private readonly planner: AppStorePlannerService,
    private readonly leases: AppStoreLeasesService,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
    @Optional() @Inject(NETWORK_MANAGER_API) private readonly networkApi?: NetworkManagerApi,
  ) {}

  /** DNS Manager records of `dns` hostnames (owned by the installation); stale ones are removed first. */
  async applyDns(
    service: AppStoreServiceContext,
    installation: AppStoreInstallationEntity,
    operation: Pick<AppStoreOperationEntity, 'asAdmin'>,
    log: string[],
  ): Promise<void> {
    const wanted = Object.values(installation.bindings.http).filter((entry) => entry.enabled && entry.kind === 'dns');
    const random = Object.values(installation.bindings.http).filter(
      (entry) => entry.enabled && entry.kind === 'random' && entry.fqdn,
    );
    // Random addresses: records in the hostname zone for the leased labels; leases no longer used go back.
    const released = await this.leases.releaseLeases(
      service.item.id,
      installation.id,
      random.map((entry) => entry.fqdn),
    );

    if (released.length > 0) log.push(`Released ${released.join(', ')}`);

    if (random.length > 0) {
      const ip = this.access.publicIpv4(service.item);

      if (!ip) throw new OperationError('The server has no public IPv4 address for DNS records');

      await this.leases.publishLeases(
        service.item.id,
        installation.id,
        random.map((entry) => entry.fqdn),
        ip,
      );
      log.push(`DNS records ${random.map((entry) => entry.fqdn).join(', ')} → ${ip}`);
    }

    if (!this.dnsApi || !service.modules.dnsManager) {
      if (wanted.length > 0) throw new OperationError('DNS names need the DNS add-on on this service');

      return;
    }

    const owner = this.planner.owner(installation.id);
    const existing = await this.dnsApi.listOwnedRecords(service.subscription.id, APP_STORE_MODULE_KEY);
    const mine = existing.filter((row) => row.ownerRef === installation.id);
    const desiredNames = new Set(wanted.map((entry) => entry.fqdn));

    if (mine.some((row) => !desiredNames.has(row.name))) {
      await this.dnsApi.removeOwnedRecords(service.subscription.id, owner);
    }

    const ipv4 = this.access.publicIpv4(service.item);

    if (wanted.length > 0 && !ipv4) throw new OperationError('The server has no public IPv4 address for DNS records');

    for (const entry of wanted) {
      if (!entry.grantId || !entry.recordName) continue;

      log.push(`DNS record ${entry.fqdn} → ${ipv4}`);
      await this.dnsApi.ensureOwnedRecord(
        service.subscription.id,
        service.item.id,
        owner,
        { grantId: entry.grantId, type: 'A', name: entry.recordName === '@' ? '@' : entry.recordName, content: ipv4 },
        operation.asAdmin ? { asAdmin: true } : { userId: service.ownerUserId },
      );
    }
  }

  /** Network Manager openings of public ports (owned rules; replaced on every deployment). */
  async applyFirewall(
    service: AppStoreServiceContext,
    installation: AppStoreServerInstallation,
    log: string[],
  ): Promise<void> {
    if (!this.networkApi || !service.modules.networkManager) return;

    const target = { subscriptionId: service.subscription.id, itemId: service.item.id };

    if ((await this.networkApi.peekReadiness(target)) !== 'ready') {
      log.push('Network add-on not ready: firewall openings skipped');

      return;
    }

    const owner = this.planner.owner(installation.id);
    const openings = new Map<string, { protocol: 'tcp' | 'udp'; port: string }>();
    const open = (protocol: 'tcp' | 'udp', port: string): Map<string, { protocol: 'tcp' | 'udp'; port: string }> =>
      openings.set(`${port}/${protocol}`, { protocol, port });

    for (const binding of Object.values(installation.bindings.ports)) {
      if (binding.mode === 'public' && binding.hostPort !== null) {
        open(binding.protocol ?? 'tcp', portRange(binding.hostPort, binding.count));
      }
    }

    if (installation.role === 'ingress') ['80', '443'].forEach((port) => open('tcp', port));

    try {
      await this.networkApi.applyOwnedChange(target, owner, {
        kind: 'application-store.ports',
        removeRuleRefs: [installation.id],
        addRules: [...openings.values()].map(({ protocol, port }) => ({
          ref: installation.id,
          action: 'allow',
          protocol,
          port,
          family: 'both',
          comment: `Application Store ${installation.name}`.slice(0, 60),
        })),
      });
      log.push(openings.size > 0 ? `Firewall openings: ${[...openings.keys()].join(', ')}` : 'No firewall openings');
    } catch (error) {
      // Docker publishes ports itself; a refused opening is reported, not fatal.
      log.push(`Firewall openings not applied: ${errorMessage(error)}`);
    }
  }
}
