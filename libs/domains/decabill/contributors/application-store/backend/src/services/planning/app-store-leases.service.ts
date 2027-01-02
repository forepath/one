import {
  HOSTNAME_LEASES,
  HOSTNAME_RECORDS,
  type HostnameLeasesApi,
  type HostnameRecordsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Optional } from '@nestjs/common';

import { APP_STORE_MODULE_KEY } from '../../constants/application-store.constants';
import type { AppStoreServiceContext } from '../../types/app-store-access.types';
import { AppStoreAccessService } from '../app-store-access.service';

/** Random web addresses: labels leased in the hostname zone of the platform, with a record for the server. */
@Injectable()
export class AppStoreLeasesService {
  constructor(
    private readonly access: AppStoreAccessService,
    @Optional() @Inject(HOSTNAME_LEASES) private readonly hostnames?: HostnameLeasesApi,
    @Optional() @Inject(HOSTNAME_RECORDS) private readonly leasedDns?: HostnameRecordsApi,
  ) {}

  /** Random web addresses can be leased: a usable hostname zone and a public IPv4 address of the server. */
  async randomHostnamesAvailable(service: AppStoreServiceContext): Promise<boolean> {
    return (
      !!this.hostnames && !!this.access.publicIpv4(service.item) && (await this.leasedDns?.fqdnOf('probe')) != null
    );
  }

  /** A new random web address for an installation. */
  async lease(itemId: string, installationId: string): Promise<string> {
    const label = await this.hostnames!.leaseLabel(itemId, { module: APP_STORE_MODULE_KEY, ref: installationId });

    return (await this.leasedDns!.fqdnOf(label)) ?? label;
  }

  /**
   * Releases random addresses an installation leased but no longer uses (its record removed first). `keep` are the
   * FQDNs still in use (empty: release all, e.g. after a refused request or on removal).
   */
  async releaseLeases(itemId: string, installationId: string, keep: readonly string[] = []): Promise<string[]> {
    if (!this.hostnames) return [];

    const released: string[] = [];

    for (const lease of await this.hostnames.listLeases(itemId, {
      module: APP_STORE_MODULE_KEY,
      ref: installationId,
    })) {
      const fqdn = (await this.leasedDns?.fqdnOf(lease.hostname)) ?? lease.hostname;

      if (keep.some((entry) => entry === fqdn || entry.startsWith(`${lease.hostname}.`))) continue;

      if (lease.dnsRecordRef || lease.dnsZoneId) await this.leasedDns?.unpublish(lease);

      await this.hostnames.releaseLease(lease.id);
      released.push(fqdn);
    }

    return released;
  }

  /** The random addresses lead nowhere until they are published again; they stay leased. */
  async unpublishLeases(itemId: string, installationId: string): Promise<void> {
    for (const lease of (await this.hostnames?.listLeases(itemId, {
      module: APP_STORE_MODULE_KEY,
      ref: installationId,
    })) ?? []) {
      if (!lease.dnsRecordRef && !lease.dnsZoneId) continue;

      await this.leasedDns?.unpublish(lease);
      await this.hostnames?.recordLeaseDns(lease.id, null, null);
    }
  }

  /** The random addresses belong to another server of the customer; their records follow with {@link publishLeases}. */
  async moveLeases(fromItemId: string, toItemId: string, installationId: string): Promise<void> {
    for (const lease of (await this.hostnames?.listLeases(fromItemId, {
      module: APP_STORE_MODULE_KEY,
      ref: installationId,
    })) ?? []) {
      await this.hostnames?.moveLease(lease.id, toItemId);
    }
  }

  /** Publishes the records of an installation's random addresses (`<label>.<zone>` A `ip`; idempotent). */
  async publishLeases(itemId: string, installationId: string, fqdns: readonly string[], ip: string): Promise<void> {
    if (!this.hostnames || !this.leasedDns || fqdns.length === 0) return;

    for (const lease of await this.hostnames.listLeases(itemId, {
      module: APP_STORE_MODULE_KEY,
      ref: installationId,
    })) {
      if (!fqdns.some((fqdn) => fqdn.startsWith(`${lease.hostname}.`))) continue;

      const published = await this.leasedDns.publish(lease.hostname, ip);

      if (published.dnsRecordRef !== lease.dnsRecordRef || published.dnsZoneId !== lease.dnsZoneId) {
        await this.hostnames.recordLeaseDns(lease.id, published.dnsZoneId, published.dnsRecordRef);
      }
    }
  }
}
