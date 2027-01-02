import {
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONES,
  type DnsGrantAccess,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZonesApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { ForbiddenException, Inject, Injectable } from '@nestjs/common';

import { DNS_CUSTOMER_GRANT_ORIGINS } from '../constants/dns-manager.constants';
import { DnsOwnedRecordsRepository } from '../repositories/dns-owned-records.repository';
import type { DnsGrantView, DnsManagerActor } from '../types/dns-manager.types';
import { rootOfGrant, toGrantView } from '../utils/dns-grant-view.utils';
import { parseDnsAccess } from '../utils/dns-manager-limits.utils';

import { DnsAccessService } from './dns-access.service';
import { DnsAssignmentsService } from './dns-assignments.service';
import { DnsEventsService } from './dns-events.service';
import { DnsRecordCleanupService } from './dns-record-cleanup.service';
import { DnsSubdomainsService } from './dns-subdomains.service';

/** Grants of a service: what admins change, and the end of a grant. */
@Injectable()
export class DnsGrantsService {
  constructor(
    private readonly access: DnsAccessService,
    @Inject(DNS_ZONES) private readonly zones: DnsZonesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    private readonly subdomains: DnsSubdomainsService,
    private readonly assignments: DnsAssignmentsService,
    private readonly ownedRecords: DnsOwnedRecordsRepository,
    private readonly cleanup: DnsRecordCleanupService,
    private readonly events: DnsEventsService,
  ) {}

  /** Admin: grants a zone (customer zones) or a subdomain (platform zones) to the service. */
  async createGrantAsAdmin(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string; label?: string | null; access?: DnsGrantAccess },
  ): Promise<DnsGrantView> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, { asAdmin: true });
    const zone = await this.zones.findByIdOrThrow(input.zoneId);
    const access = parseDnsAccess(input.access, ctx.limits.defaultAccess);

    if (zone.kind === 'customer') {
      const grant = await this.assignments.assignDomain(ctx, zone, { access, origin: 'admin' });

      return toGrantView(grant, this.hosting, true);
    }

    return await this.subdomains.grantSubdomain(ctx, zone, {
      label: input.label?.trim() ? input.label : null,
      access,
      origin: input.label?.trim() ? 'admin' : 'generated',
    });
  }

  async updateGrantAccess(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    access: DnsGrantAccess,
  ): Promise<DnsGrantView> {
    await this.access.assertAccess(subscriptionId, itemId, { asAdmin: true });
    const grant = await this.grants.findByIdAndSubscriptionIdOrThrow(grantId, subscriptionId);
    const saved = await this.grants.save({ ...grant, access: parseDnsAccess(access, grant.access) });

    this.events.publishGrant('dns_zone.grant.updated', saved);

    return toGrantView({ ...saved, zone: grant.zone }, this.hosting, true);
  }

  /**
   * Removes a grant. Subdomain grants: all records under the subdomain are deleted first (a later owner never
   * inherits them). Whole domains are only taken off the service, the domain and its records stay (deleting it is
   * a separate step on the Domains page). Customers may only remove grants they created themselves.
   */
  async removeGrant(subscriptionId: string, itemId: string, grantId: string, actor: DnsManagerActor): Promise<void> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, actor);
    const grant = await this.grants.findByIdAndSubscriptionIdOrThrow(grantId, subscriptionId);

    if (!ctx.asAdmin && !DNS_CUSTOMER_GRANT_ORIGINS.includes(grant.origin)) {
      throw new ForbiddenException('This zone was assigned by an administrator');
    }

    if (grant.scope === 'zone') {
      await this.assignments.unassignDomain(grant, actor);
    } else {
      await this.releaseGrant(grant);
    }
  }

  /** Add-on deactivation: subdomain grants are released (records purged); customer zones are detached. */
  async teardownForSubscription(subscriptionId: string): Promise<void> {
    for (const grant of await this.grants.findBySubscriptionId(subscriptionId)) {
      await this.releaseGrant(grant);
    }
  }

  /**
   * Releases a grant whatever uses it (add-on or service ends). A subdomain is emptied; a customer's domain stays with
   * the customer, without the records other add-ons created for the service (they would point to a server that is gone).
   */
  private async releaseGrant(grant: DnsZoneGrantRecord): Promise<void> {
    const zone = grant.zone ?? (await this.zones.findById(grant.zoneId));

    if (zone && grant.scope === 'subdomain') {
      await this.cleanup.purgeSubdomainRecords(zone, rootOfGrant(grant, zone));
    } else {
      await this.cleanup.purgeOwnedRecords(await this.ownedRecords.listByGrant(grant.id));
    }

    await this.grants.delete(grant.id);
    this.events.publishGrant('dns_zone.grant.deleted', grant);
  }
}
