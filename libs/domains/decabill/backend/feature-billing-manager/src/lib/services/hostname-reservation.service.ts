import { generateHostnameCandidate } from '@forepath/shared/backend/util-hostnames';
import { Injectable, Logger, Optional } from '@nestjs/common';

import { DnsZoneGrantsRepository } from '../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../dns/repositories/dns-zones.repository';
import type { ReservedHostnameEntity } from '../entities/reserved-hostname.entity';
import { ReservedHostnamesRepository } from '../repositories/reserved-hostnames.repository';
import { SubscriptionItemsRepository } from '../repositories/subscription-items.repository';

const MAX_ATTEMPTS = 50;

/**
 * Reserves a unique hostname for a subscription item (e.g. for DNS and SSL).
 * Iterates until a free hostname is found, then registers it in the database.
 * Release on deprovision to allow reuse.
 */
@Injectable()
export class HostnameReservationService {
  private readonly logger = new Logger(HostnameReservationService.name);

  constructor(
    private readonly reservedHostnamesRepository: ReservedHostnamesRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    @Optional() private readonly dnsZonesRepository?: DnsZonesRepository,
    @Optional() private readonly dnsZoneGrantsRepository?: DnsZoneGrantsRepository,
  ) {}

  /**
   * Reserves a unique hostname for the given subscription item.
   * Generates candidates (DigitalOcean-style) until one is not already taken, then persists it.
   * Also updates the subscription item's hostname column.
   * @returns The reserved hostname (single-level subdomain, no dots)
   * @throws If no free hostname found within MAX_ATTEMPTS
   */
  async reserveHostname(subscriptionItemId: string): Promise<string> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const candidate = generateHostnameCandidate();
      const exists =
        (await this.reservedHostnamesRepository.existsByHostname(candidate)) ||
        (await this.isGrantedSubdomain(candidate));

      if (exists) {
        continue;
      }

      try {
        await this.reservedHostnamesRepository.create(candidate, subscriptionItemId);
        await this.subscriptionItemsRepository.updateHostname(subscriptionItemId, candidate);
        this.logger.log(`Reserved hostname ${candidate} for subscription item ${subscriptionItemId}`);

        return candidate;
      } catch (error) {
        if (await this.reservedHostnamesRepository.existsByHostname(candidate)) {
          continue;
        }

        throw error;
      }
    }

    throw new Error(`Could not reserve a unique hostname after ${MAX_ATTEMPTS} attempts`);
  }

  /**
   * Leases a free label of the hostname zone for a module (e.g. a random web address of an installation), with the
   * same uniqueness as service host names: no reserved host name, leased label or granted subdomain is reused. The
   * item's own hostname is untouched; the caller publishes the record ({@link ServiceHostnameDnsService}).
   */
  async leaseLabel(subscriptionItemId: string, owner: { module: string; ref: string }): Promise<string> {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const candidate = generateHostnameCandidate();

      if (
        (await this.reservedHostnamesRepository.existsByHostname(candidate)) ||
        (await this.isGrantedSubdomain(candidate))
      ) {
        continue;
      }

      try {
        await this.reservedHostnamesRepository.create(candidate, subscriptionItemId, owner);
        this.logger.log(`Leased label ${candidate} for ${owner.module} (${owner.ref}) on item ${subscriptionItemId}`);

        return candidate;
      } catch (error) {
        if (await this.reservedHostnamesRepository.existsByHostname(candidate)) continue;

        throw error;
      }
    }

    throw new Error(`Could not lease a unique label after ${MAX_ATTEMPTS} attempts`);
  }

  /** Labels modules leased for an item (all modules, or one module and optionally one reference). */
  async listLeases(
    subscriptionItemId: string,
    owner?: { module: string; ref?: string },
  ): Promise<ReservedHostnameEntity[]> {
    return await this.reservedHostnamesRepository.findOwnedByItem(subscriptionItemId, owner);
  }

  async recordLeaseDns(leaseId: string, dnsZoneId: string | null, dnsRecordRef: string | null): Promise<void> {
    await this.reservedHostnamesRepository.updateDnsRecord(leaseId, dnsZoneId, dnsRecordRef);
  }

  /** Hands a lease over to another service of the same customer; the caller publishes its address again. */
  async moveLease(leaseId: string, subscriptionItemId: string): Promise<void> {
    await this.reservedHostnamesRepository.updateItem(leaseId, subscriptionItemId);
  }

  /** Releases one lease (the caller removed its record first). */
  async releaseLease(leaseId: string): Promise<void> {
    await this.reservedHostnamesRepository.deleteById(leaseId);
  }

  /** Labels granted as customer subdomains of the hostname zone are never reused as service host names. */
  private async isGrantedSubdomain(label: string): Promise<boolean> {
    if (!this.dnsZonesRepository || !this.dnsZoneGrantsRepository) {
      return false;
    }

    const zone = await this.dnsZonesRepository.findServiceHostnameZone();

    return zone ? await this.dnsZoneGrantsRepository.existsByZoneAndLabel(zone.id, label) : false;
  }

  /**
   * Releases the hostname for the given subscription item (e.g. on deprovision).
   * Removes the row from reserved_hostnames and clears the item's hostname.
   */
  async releaseHostname(subscriptionItemId: string): Promise<void> {
    const reserved = await this.reservedHostnamesRepository.findBySubscriptionItemId(subscriptionItemId);

    if (reserved) {
      await this.reservedHostnamesRepository.deleteBySubscriptionItemId(subscriptionItemId);
      await this.subscriptionItemsRepository.updateHostname(subscriptionItemId, null);
      this.logger.log(`Released hostname ${reserved.hostname} for subscription item ${subscriptionItemId}`);
    }
  }
}
