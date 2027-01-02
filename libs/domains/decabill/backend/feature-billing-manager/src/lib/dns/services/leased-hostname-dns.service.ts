import { DEFAULT_DNS_PROVIDER, type DnsProvider } from '@forepath/decabill/backend/util-contributor-host';
import { isValidSubdomainHostname } from '@forepath/shared/backend/util-hostnames';
import { Injectable, Logger } from '@nestjs/common';

import type { DnsZoneEntity } from '../entities/dns-zone.entity';
import { DnsProviderFactory } from '../providers/dns-provider.factory';
import { DnsZonesRepository } from '../repositories/dns-zones.repository';

import { legacyServiceBaseDomain } from './service-hostname-dns.service';

/** A label leased in the hostname zone (`HostnameReservationService.leaseLabel`) and where its record lives. */
export interface LeasedLabelRecord {
  hostname: string;
  dnsZoneId: string | null;
  dnsRecordRef: string | null;
}

interface ResolvedZone {
  zone: DnsZoneEntity | null;
  provider: DnsProvider;
  zoneRef: string;
  baseDomain: string;
}

/**
 * A records of labels add-on modules lease in the hostname zone (e.g. random web addresses of applications), next to
 * the services' own host names ({@link ServiceHostnameDnsService}). Stateless: modules provide it locally.
 */
@Injectable()
export class LeasedHostnameDnsService {
  private readonly logger = new Logger(LeasedHostnameDnsService.name);

  constructor(
    private readonly zonesRepository: DnsZonesRepository,
    private readonly providerFactory: DnsProviderFactory,
  ) {}

  /** Domain of host names that belong to no zone (legacy configuration `DNS_BASE_DOMAIN`). */
  defaultBaseDomain(): string {
    return legacyServiceBaseDomain();
  }

  /** FQDN a label gets in the current hostname zone; null when no hostname zone is usable. */
  async fqdnOf(label: string): Promise<string | null> {
    const resolved = await this.resolve(null);

    return resolved ? `${label}.${resolved.baseDomain}` : null;
  }

  /** `<label>.<zone>` A `ip` (an A record of the same name with another address is replaced). Throws when unusable. */
  async publish(label: string, ip: string): Promise<{ fqdn: string; dnsZoneId: string | null; dnsRecordRef: string }> {
    if (!isValidSubdomainHostname(label)) throw new Error(`Invalid label ${label}`);

    const resolved = await this.resolve(null);

    if (!resolved) throw new Error('No DNS zone is configured for generated host names');

    const name = `${label}.${resolved.baseDomain}`;
    const existing = (await resolved.provider.listRecords(resolved.zoneRef, { name, type: 'A' })).filter(
      (record) => record.type === 'A' && record.name === name,
    );
    const current = existing.find((record) => record.content === ip);

    for (const record of existing.filter((entry) => entry !== current)) {
      await resolved.provider.deleteRecord(resolved.zoneRef, record.id);
    }

    const record =
      current ??
      (await resolved.provider.createRecord(resolved.zoneRef, {
        type: 'A',
        name,
        content: ip,
        ttl: 1,
        proxied: false,
      }));

    if (!current) this.logger.log(`Published ${name} -> ${ip}`);

    return { fqdn: name, dnsZoneId: resolved.zone?.id ?? null, dnsRecordRef: record.id };
  }

  /** Removes the A record of a leased label (stored record first, else by name). Throws on provider failures. */
  async unpublish(lease: LeasedLabelRecord): Promise<void> {
    if (!isValidSubdomainHostname(lease.hostname)) return;

    const zone = lease.dnsZoneId ? await this.zonesRepository.findById(lease.dnsZoneId) : null;

    // The zone was removed since: its records went with it.
    if (lease.dnsZoneId && !zone) return;

    const resolved = await this.resolve(zone);

    if (!resolved) return;

    const name = `${lease.hostname}.${resolved.baseDomain}`;
    const stored = lease.dnsRecordRef ? await resolved.provider.getRecord(resolved.zoneRef, lease.dnsRecordRef) : null;
    const records =
      stored && stored.type === 'A' && stored.name === name
        ? [stored]
        : (await resolved.provider.listRecords(resolved.zoneRef, { name, type: 'A' })).filter(
            (record) => record.type === 'A' && record.name === name,
          );

    for (const record of records) {
      await resolved.provider.deleteRecord(resolved.zoneRef, record.id);
      this.logger.log(`Removed ${record.name}`);
    }
  }

  /** The given zone, else the tenant's hostname zone, else the legacy configuration (`CLOUDFLARE_ZONE_ID`). */
  private async resolve(zone: DnsZoneEntity | null): Promise<ResolvedZone | null> {
    const target = zone ?? (await this.zonesRepository.findServiceHostnameZone());

    if (target) {
      const provider = this.providerFactory.findProvider(target.providerType);

      return provider?.isConfigured()
        ? { zone: target, provider, zoneRef: target.providerZoneRef, baseDomain: target.name }
        : null;
    }

    const zoneRef = process.env['CLOUDFLARE_ZONE_ID']?.trim();
    const provider = this.providerFactory.findProvider(DEFAULT_DNS_PROVIDER);

    if (!zoneRef || !provider?.isConfigured() || !provider.isValidZoneRef(zoneRef)) return null;

    return {
      zone: null,
      provider,
      zoneRef,
      baseDomain: legacyServiceBaseDomain(),
    };
  }
}
