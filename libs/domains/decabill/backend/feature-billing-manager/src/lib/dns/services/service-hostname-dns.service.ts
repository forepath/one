import { runWithTenantId } from '@forepath/shared/backend';
import { isValidSubdomainHostname } from '@forepath/shared/backend/util-hostnames';
import { Injectable, Logger, type OnApplicationBootstrap, Optional } from '@nestjs/common';

import type { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { BillingTenantService } from '../../services/billing-tenant.service';
import { DEFAULT_DNS_PROVIDER } from '../constants/dns.constants';
import type { DnsZoneEntity } from '../entities/dns-zone.entity';
import { DnsProviderFactory } from '../providers/dns-provider.factory';
import type { DnsProvider, DnsProviderRecord } from '../providers/dns-provider.interface';
import { DnsZonesRepository } from '../repositories/dns-zones.repository';
import { normalizeZoneName } from '../utils/dns-name.utils';

/** Fallback base domain when neither a hostname zone nor `DNS_BASE_DOMAIN` is configured (historic default). */
export const LEGACY_DEFAULT_BASE_DOMAIN = 'spirde.com';

/** Where the hostname record of a service lives. */
export interface ServiceHostnameTarget {
  /** Hostname zone (null: legacy deployment configuration `CLOUDFLARE_ZONE_ID` + `DNS_BASE_DOMAIN`). */
  zone: DnsZoneEntity | null;
  baseDomain: string;
}

interface ResolvedDnsTarget {
  provider: DnsProvider;
  zoneRef: string;
  baseDomain: string;
}

/** Domain of service hostnames without a DNS zone of their own. */
export function legacyServiceBaseDomain(): string {
  return normalizeZoneName(process.env.DNS_BASE_DOMAIN) ?? LEGACY_DEFAULT_BASE_DOMAIN;
}

/**
 * Service hostname DNS (`<hostname>.<zone>` → public IPv4 of the provisioned server) through the provider-based DNS
 * layer. The tenant's service hostname zone wins; without one, the legacy deployment configuration
 * (`CLOUDFLARE_ZONE_ID`, `DNS_BASE_DOMAIN`) keeps working. Items remember their zone and record, so teardown removes
 * the record from the zone it was created in.
 */
@Injectable()
export class ServiceHostnameDnsService implements OnApplicationBootstrap {
  private readonly logger = new Logger(ServiceHostnameDnsService.name);

  constructor(
    private readonly zonesRepository: DnsZonesRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly providerFactory: DnsProviderFactory,
    @Optional() private readonly tenants?: BillingTenantService,
  ) {}

  /** Adopts the legacy configuration as a platform hostname zone for tenants without zones (idempotent). */
  async onApplicationBootstrap(): Promise<void> {
    const tenantIds = this.tenants?.getConfiguredTenants() ?? [];

    for (const tenantId of tenantIds.length > 0 ? tenantIds : ['default']) {
      try {
        await runWithTenantId(tenantId, () => this.adoptLegacyZone());
      } catch (error) {
        this.logger.warn(`Legacy DNS zone adoption failed for tenant ${tenantId}: ${(error as Error).message}`);
      }
    }
  }

  async adoptLegacyZone(): Promise<DnsZoneEntity | null> {
    const zoneRef = process.env.CLOUDFLARE_ZONE_ID?.trim();
    const baseDomain = normalizeZoneName(process.env.DNS_BASE_DOMAIN);

    if (!zoneRef || !baseDomain || (await this.zonesRepository.countAll()) > 0) {
      return null;
    }

    const provider = this.providerFactory.findProvider(DEFAULT_DNS_PROVIDER);

    if (!provider?.isConfigured() || !provider.isValidZoneRef(zoneRef)) {
      return null;
    }

    // Never bind a name to a different zone: the provider must confirm that the reference is the base domain.
    const remote = await provider.getZone(zoneRef);

    if (!remote || remote.name !== baseDomain) {
      this.logger.warn(
        `Legacy DNS configuration not adopted: CLOUDFLARE_ZONE_ID ${remote ? `belongs to ${remote.name}` : 'was not found'}, DNS_BASE_DOMAIN is ${baseDomain}`,
      );

      return null;
    }

    const zone = await this.zonesRepository.create({
      name: baseDomain,
      kind: 'platform',
      providerType: DEFAULT_DNS_PROVIDER,
      providerZoneRef: zoneRef,
      status: remote.status,
      nameservers: remote.nameservers,
      isServiceHostnameZone: true,
      allowCustomerSubdomains: false,
      ownerUserId: null,
      createdAtProvider: false,
      description: 'Adopted from CLOUDFLARE_ZONE_ID / DNS_BASE_DOMAIN',
    });

    this.logger.log(`Adopted legacy DNS configuration as hostname zone ${baseDomain}`);

    return zone;
  }

  /** Zone + base domain for a new service hostname (call before building cloud-init). */
  async resolveTarget(): Promise<ServiceHostnameTarget> {
    const zone = await this.zonesRepository.findServiceHostnameZone();

    if (zone) {
      return { zone, baseDomain: zone.name };
    }

    return { zone: null, baseDomain: legacyServiceBaseDomain() };
  }

  /** Records the zone of a reserved hostname on the item (before provisioning, so teardown finds it). */
  async assignTarget(itemId: string, target: ServiceHostnameTarget): Promise<void> {
    await this.subscriptionItemsRepository.updateDnsTarget(itemId, target.zone?.id ?? null, null);
  }

  /**
   * Creates `<hostname>.<baseDomain>` A `ip`. Skips (with a warning) when no provider is configured; throws on
   * provider failures (callers log and continue: the server is provisioned).
   */
  async createHostnameRecord(
    itemId: string,
    hostname: string,
    ip: string,
    target: ServiceHostnameTarget,
  ): Promise<void> {
    if (!isValidSubdomainHostname(hostname)) {
      this.logger.warn(`Invalid subdomain hostname (no dots allowed): ${hostname}`);

      return;
    }

    const resolved = this.resolveDnsTarget(target.zone);

    if (!resolved) {
      this.logger.warn('No DNS zone configured for service host names, skipping A record creation');

      return;
    }

    const name = `${hostname}.${resolved.baseDomain}`;
    const record = await resolved.provider.createRecord(resolved.zoneRef, {
      type: 'A',
      name,
      content: ip,
      ttl: 1,
      proxied: false,
    });

    await this.subscriptionItemsRepository.updateDnsTarget(itemId, target.zone?.id ?? null, record.id);
    this.logger.log(`Created DNS A record ${name} -> ${ip}`);
  }

  /** Removes the hostname A record of an item (by stored record id, else by name). Throws on provider failures. */
  async deleteHostnameRecord(
    item: Pick<SubscriptionItemEntity, 'id' | 'hostname' | 'dnsZoneId' | 'dnsRecordRef'>,
  ): Promise<void> {
    const hostname = item.hostname;

    if (!hostname || !isValidSubdomainHostname(hostname)) {
      return;
    }

    const zone = item.dnsZoneId ? await this.zonesRepository.findById(item.dnsZoneId) : null;

    if (item.dnsZoneId && !zone) {
      this.logger.warn(`DNS zone ${item.dnsZoneId} of item ${item.id} no longer exists; skipping record removal`);

      return;
    }

    const resolved = this.resolveDnsTarget(zone);

    if (!resolved) {
      this.logger.warn('No DNS zone configured for service host names, skipping DNS record deletion');

      return;
    }

    const name = `${hostname}.${resolved.baseDomain}`;
    let records: DnsProviderRecord[] = [];

    if (item.dnsRecordRef) {
      const stored = await resolved.provider.getRecord(resolved.zoneRef, item.dnsRecordRef);

      // Only delete the stored record when it still is this host name's A record.
      records = stored && stored.type === 'A' && stored.name === name ? [stored] : [];
    }

    if (records.length === 0) {
      records = await resolved.provider.listRecords(resolved.zoneRef, { name, type: 'A' });
    }

    for (const record of records.filter((entry) => entry.type === 'A' && entry.name === name)) {
      await resolved.provider.deleteRecord(resolved.zoneRef, record.id);
      this.logger.log(`Deleted DNS A record ${record.name}`);
    }

    if (records.length === 0) {
      this.logger.debug(`No DNS A record found for ${name}`);
    }

    // The record is gone: the item no longer pins the zone (zone deletion guard).
    await this.subscriptionItemsRepository.updateDnsTarget(item.id, null, null);
  }

  /** FQDN of an item's hostname (zone of the item, else the current hostname zone / legacy base domain). */
  async getFqdn(item: Pick<SubscriptionItemEntity, 'hostname' | 'dnsZoneId'>): Promise<string | undefined> {
    if (!item.hostname) {
      return undefined;
    }

    if (item.dnsZoneId) {
      const zone = await this.zonesRepository.findById(item.dnsZoneId);

      if (zone) {
        return `${item.hostname}.${zone.name}`;
      }
    }

    return `${item.hostname}.${legacyServiceBaseDomain()}`;
  }

  private resolveDnsTarget(zone: DnsZoneEntity | null): ResolvedDnsTarget | null {
    if (zone) {
      const provider = this.providerFactory.findProvider(zone.providerType);

      if (!provider?.isConfigured()) {
        this.logger.warn(`DNS provider ${zone.providerType} of zone ${zone.name} is not configured`);

        return null;
      }

      return { provider, zoneRef: zone.providerZoneRef, baseDomain: zone.name };
    }

    const zoneRef = process.env.CLOUDFLARE_ZONE_ID?.trim();
    const provider = this.providerFactory.findProvider(DEFAULT_DNS_PROVIDER);

    if (!zoneRef || !provider?.isConfigured() || !provider.isValidZoneRef(zoneRef)) {
      return null;
    }

    return { provider, zoneRef, baseDomain: legacyServiceBaseDomain() };
  }
}
