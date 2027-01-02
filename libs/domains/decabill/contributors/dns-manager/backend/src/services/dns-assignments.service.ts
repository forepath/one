import {
  CUSTOMER_DNS_ACCOUNTS,
  type CustomerDnsAccountsApi,
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  type DnsGrantAccess,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneRecord,
  SERVICES,
  type ServicesApi,
  SUSPENDED_SERVICE_MESSAGE,
} from '@forepath/decabill/backend/util-contributor-host';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Inject,
  Injectable,
} from '@nestjs/common';

import {
  DNS_CUSTOMER_GRANT_ORIGINS,
  DNS_DOMAIN_ERROR_CODES,
  MAX_DNS_CUSTOMER_ZONES_PER_SERVICE,
} from '../constants/dns-manager.constants';
import { DnsOwnedRecordsRepository } from '../repositories/dns-owned-records.repository';
import type { DnsAccessContext, DnsGrantView, DnsManagerActor } from '../types/dns-manager.types';
import { readOnlyDomain } from '../utils/dns-errors.utils';
import { toGrantView } from '../utils/dns-grant-view.utils';
import { assertHostingAllowed } from '../utils/dns-hosting.utils';
import { resolveDnsManagerLimits } from '../utils/dns-manager-limits.utils';

import { DnsAccessService } from './dns-access.service';
import { DnsEventsService } from './dns-events.service';
import { DnsOwnDomainsService } from './dns-own-domains.service';
import { DnsRecordsService } from './dns-records.service';

/** Whole domains of customers on their services. Taking one off a service never changes the domain or its records. */
@Injectable()
export class DnsAssignmentsService {
  constructor(
    private readonly access: DnsAccessService,
    @Inject(SERVICES) private readonly services: ServicesApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    @Inject(CUSTOMER_DNS_ACCOUNTS) private readonly accounts: CustomerDnsAccountsApi,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly records: DnsRecordsService,
    private readonly ownedRecords: DnsOwnedRecordsRepository,
    private readonly events: DnsEventsService,
  ) {}

  /** Adds a customer zone (self-service): created at the provider, active after nameserver delegation. */
  async addCustomerZone(
    subscriptionId: string,
    itemId: string,
    input: { name: string; dnsAccountId?: string | null },
    actor: DnsManagerActor,
  ): Promise<DnsGrantView> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, actor);
    const mode = await this.accounts.modeOfPlan(ctx.subscription.planId);

    assertHostingAllowed({ customerDnsAccountId: input.dnsAccountId ?? null }, mode);

    if (!ctx.asAdmin && !input.dnsAccountId && !ctx.limits.allowCustomerZones) {
      throw new ForbiddenException('Own domains are not available for this service');
    }

    await this.assertZoneSlot(subscriptionId, ctx);

    const account = input.dnsAccountId
      ? await this.accounts.requireUsable(ctx.subscription.userId, input.dnsAccountId)
      : undefined;
    const zone = await this.ownDomains.create(ctx.subscription.userId, input.name, { asAdmin: ctx.asAdmin, account });
    const grant = await this.grants.create({
      subscriptionId,
      zoneId: zone.id,
      scope: 'zone',
      label: '@',
      access: ctx.limits.defaultAccess,
      origin: ctx.asAdmin ? 'admin' : 'customer',
    });

    this.events.publishGrant('dns_zone.grant.created', grant);

    return toGrantView({ ...grant, zone }, this.hosting, ctx.asAdmin);
  }

  /** Assigns a whole domain to a service of the same customer (the domain itself was checked by the caller). */
  async assignDomain(
    ctx: DnsAccessContext,
    zone: DnsZoneRecord,
    input: { access: DnsGrantAccess; origin: 'admin' | 'customer' },
  ): Promise<DnsZoneGrantRecord> {
    const subscriptionId = ctx.subscription.id;
    const others = await this.grants.findByZoneIdWithSubscription(zone.id);

    if (
      (zone.ownerUserId && zone.ownerUserId !== ctx.subscription.userId) ||
      others.some((entry) => entry.scope === 'zone' && entry.subscription?.userId !== ctx.subscription.userId)
    ) {
      throw new ConflictException('This domain belongs to another customer');
    }

    assertHostingAllowed(zone, await this.accounts.modeOfPlan(ctx.subscription.planId));

    if (await this.grants.existsByZoneAndSubscription(zone.id, subscriptionId)) {
      throw new ConflictException('This zone is already granted to the service');
    }

    await this.assertZoneSlot(subscriptionId, ctx);
    let grant: DnsZoneGrantRecord;

    try {
      grant = await this.grants.create({
        subscriptionId,
        zoneId: zone.id,
        scope: 'zone',
        label: '@',
        access: input.access,
        origin: input.origin,
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new ConflictException('This zone is already granted to the service');
      }

      throw error;
    }

    this.events.publishGrant('dns_zone.grant.created', grant);

    return { ...grant, zone };
  }

  /**
   * Takes a whole domain off a service; the domain and its records stay. Customers: only assignments they made
   * themselves, not while the service is suspended or an admin made the domain read-only. Refused while another
   * add-on (Application Store) manages records of the service in the domain.
   */
  async unassignDomain(grant: DnsZoneGrantRecord, actor: DnsManagerActor): Promise<void> {
    if (actor.asAdmin !== true) {
      if (!DNS_CUSTOMER_GRANT_ORIGINS.includes(grant.origin)) {
        throw new ForbiddenException('This zone was assigned by an administrator');
      }

      if (await this.services.hasSuspendedItem(grant.subscriptionId)) {
        throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
      }

      const moduleRow = await this.access.findModuleRow(grant.subscriptionId);

      // Otherwise the domain would become writable again just by taking it off the service.
      if (
        grant.access === 'read' &&
        resolveDnsManagerLimits(moduleRow?.addon?.configDefaultValues).defaultAccess === 'write'
      ) {
        throw readOnlyDomain();
      }
    }

    const [first] = await this.ownedRecords.listByGrant(grant.id);

    if (first) {
      const owner = this.records.ownerOf(first.ownerModule);

      throw new ConflictException({
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        code: DNS_DOMAIN_ERROR_CODES.usedByAddon,
        message: `${owner.label} still uses this domain on the service (${first.name})`,
        owner,
        name: first.name,
      });
    }

    await this.grants.delete(grant.id);
    this.events.publishGrant('dns_zone.grant.deleted', grant);
  }

  private async assertZoneSlot(subscriptionId: string, ctx: DnsAccessContext): Promise<void> {
    if (
      !ctx.asAdmin &&
      (await this.grants.countBySubscriptionAndScope(subscriptionId, 'zone')) >= MAX_DNS_CUSTOMER_ZONES_PER_SERVICE
    ) {
      throw new BadRequestException('The maximum number of own domains for this service is reached');
    }
  }
}
