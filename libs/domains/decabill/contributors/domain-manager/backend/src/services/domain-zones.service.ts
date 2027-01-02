import { DNS_MANAGER_API, type DnsDomainZone, type DnsManagerApi } from '@decabill/dns-manager-api';
import { HttpException, HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';

import type { DomainEntity } from '../entities/domain.entity';
import { DomainsRepository } from '../repositories/domains.repository';
import type { DomainRegistrarAccess } from '../types/domain-services.types';
import { sameNameservers } from '../utils/domain-name.utils';

/** The DNS zone of a domain and its nameservers at the registrar. */
@Injectable()
export class DomainZonesService {
  private readonly logger = new Logger(DomainZonesService.name);

  constructor(
    @Inject(DNS_MANAGER_API) private readonly dns: DnsManagerApi,
    private readonly domains: DomainsRepository,
  ) {}

  /**
   * Creates and assigns the zone. New domains use its nameservers right away; transferred and connected ones keep
   * theirs until the customer switches, so nothing goes offline. Never throws: what fails is repeated by the job, and
   * a zone of somebody else is left to staff (`blocked`).
   */
  async ensure(domain: DomainEntity, access: DomainRegistrarAccess): Promise<void> {
    if (
      domain.nameserverMode !== 'zone' ||
      domain.contractEndedAt ||
      !['pending', 'blocked'].includes(domain.zoneState)
    ) {
      return;
    }

    try {
      const zone = await this.createZone(domain);

      if (sameNameservers(zone.nameservers, domain.nameservers)) {
        await this.domains.update(domain, { zoneState: 'ready' });
      } else if (domain.action === 'register' && access.api.setNameservers && zone.nameservers.length > 0) {
        await access.api.setNameservers(domain.name, zone.nameservers, access.credentials);
        await this.domains.update(domain, { zoneState: 'ready', nameservers: zone.nameservers });
      } else {
        await this.domains.update(domain, { zoneState: 'kept' });
      }
    } catch (error) {
      const blocked = error instanceof HttpException && error.getStatus() === HttpStatus.CONFLICT;

      this.logger.warn(`Zone of ${domain.name} is not ready: ${(error as Error).message}`);
      await this.domains.update(domain, { zoneState: blocked ? 'blocked' : 'pending' });
    }
  }

  /** The zone of the domain, created when it does not exist yet. */
  async createZone(domain: DomainEntity): Promise<DnsDomainZone> {
    const zone = await this.dns.ensureDomainZone({
      userId: domain.userId,
      subscriptionId: domain.subscriptionId,
      itemId: domain.subscriptionItemId,
      name: domain.name,
      dnsAccountId: domain.customerDnsAccountId,
      // A name registered a moment ago cannot have had a zone of somebody else that still matters.
      adoptExisting: domain.action === 'register' && domain.activatedAt !== null,
    });

    if (domain.dnsZoneId !== zone.id) await this.domains.update(domain, { dnsZoneId: zone.id });

    return zone;
  }

  async find(domain: DomainEntity): Promise<DnsDomainZone | null> {
    return domain.dnsZoneId ? await this.dns.findOwnZone(domain.userId, domain.dnsZoneId) : null;
  }
}
