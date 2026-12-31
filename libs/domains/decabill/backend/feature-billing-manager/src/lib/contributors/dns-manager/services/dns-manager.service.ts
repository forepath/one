import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import { CustomerCloudAccountMode } from '../../../cloud-accounts/constants/customer-cloud.constants';
import type { DnsGrantAccess, DnsLabelMode } from '../../../dns/constants/dns.constants';
import type { DnsZoneGrantEntity } from '../../../dns/entities/dns-zone-grant.entity';
import type { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import type { DnsProvider, DnsProviderRecord } from '../../../dns/providers/dns-provider.interface';
import { DnsZoneGrantsRepository } from '../../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../../dns/repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from '../../../dns/repositories/service-plan-dns-zones.repository';
import {
  CustomerDnsAccountsService,
  DNS_ACCOUNT_ERROR_CODES,
} from '../../../dns/services/customer-dns-accounts.service';
import { DnsZonesService } from '../../../dns/services/dns-zones.service';
import { toDnsHttpException } from '../../../dns/utils/dns-errors.utils';
import { isWithinRoot, validateCustomSubdomainLabel } from '../../../dns/utils/dns-name.utils';
import type { SubscriptionAddonEntity } from '../../../entities/subscription-addon.entity';
import type { SubscriptionEntity } from '../../../entities/subscription.entity';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { ReservedHostnamesRepository } from '../../../repositories/reserved-hostnames.repository';
import { SubscriptionAddonsRepository } from '../../../repositories/subscription-addons.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { AddonModuleRegistryService } from '../../../services/addon-module-registry.service';
import { SUSPENDED_SERVICE_MESSAGE } from '../../../services/service-suspension.service';
import { generateHostnameCandidate } from '../../../utils/hostname-generator.utils';
import { isUniqueConstraintViolation } from '../../../utils/postgres-unique-violation.util';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  DNS_DOMAIN_ERROR_CODES,
  DNS_MANAGER_MODULE_KEY,
  MAX_DNS_CUSTOMER_ZONES_PER_SERVICE,
} from '../constants/dns-manager.constants';
import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import { DnsLabelHoldsRepository } from '../repositories/dns-label-holds.repository';
import { DnsOwnedRecordsRepository } from '../repositories/dns-owned-records.repository';
import { DnsRecordCleanupsRepository } from '../repositories/dns-record-cleanups.repository';
import { parseDnsAccess, resolveDnsManagerLimits, type DnsManagerLimits } from '../utils/dns-manager-limits.utils';

import { DnsOwnDomainsService } from './dns-own-domains.service';
import { DnsRecordsService, type DnsRecordInput, type DnsRecordScope, type DnsRecordView } from './dns-records.service';

export { DNS_RECORD_OWNED_BY_MODULE_CODE, type DnsRecordInput, type DnsRecordView } from './dns-records.service';
export type { DnsManagerLimits } from '../utils/dns-manager-limits.utils';

const OWNER_MODULE_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const OWNER_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/** Owner of a record deployed through the module API. */
export interface DnsRecordOwner {
  module: string;
  ref: string;
}

const MAX_LABEL_ATTEMPTS = 50;
/** Grants customers may remove themselves (`admin`: assigned by the operator). */
const CUSTOMER_GRANT_ORIGINS = ['custom', 'generated', 'customer'];

/** How long a generated label stays reserved for the service that generated it (until "Add subdomain"). */
export const DNS_LABEL_HOLD_MS = 15 * 60_000;

/** Who calls: the owning customer (`userId`) or an admin (always write access). */
export interface DnsManagerActor {
  userId?: string;
  asAdmin?: boolean;
}

/** A generated label held for one service until it is claimed or `expiresAt` passes. */
export interface DnsSubdomainSuggestion {
  zoneId: string;
  label: string;
  /** Full name (`label.zone`). */
  name: string;
  expiresAt: string;
}

export interface DnsGrantView {
  id: string;
  scope: DnsZoneGrantEntity['scope'];
  label: string | null;
  /** Absolute name everything of the grant lives under. */
  root: string;
  /** Access stored on the grant. */
  access: DnsGrantAccess;
  /** Whether the caller may change records (admins always). */
  writable: boolean;
  origin: string;
  zone: {
    id: string;
    name: string;
    kind: DnsZoneEntity['kind'];
    status: DnsZoneEntity['status'];
    nameservers: string[];
    providerType: string;
    providerName: string;
    /** Kept in an own DNS account of the customer instead of at the operator's provider. */
    inCustomerAccount: boolean;
    lastVerifiedAt: string | null;
  };
  createdAt: Date;
}

export interface DnsZoneOfferView {
  zoneId: string;
  zoneName: string;
  labelMode: DnsLabelMode;
  /** The caller may claim a subdomain of this zone now. */
  canClaim: boolean;
}

export interface DnsManagerOverview {
  grants: DnsGrantView[];
  offers: DnsZoneOfferView[];
  limits: DnsManagerLimits & { subdomainCount: number; customerZoneCount: number };
  /** Whether own domains of this service may or must be in an own DNS account of the customer (plan). */
  dnsAccountMode: CustomerCloudAccountMode;
  /** Own domains of the service's customer that are not assigned to it yet. */
  availableDomains: Array<{ id: string; name: string }>;
  capabilities: { recordTypes: string[]; proxied: boolean };
  isAdminView: boolean;
}

export interface DnsAccessContext {
  subscription: SubscriptionEntity;
  moduleRow: SubscriptionAddonEntity;
  limits: DnsManagerLimits;
  asAdmin: boolean;
}

interface GrantContext extends DnsAccessContext {
  grant: DnsZoneGrantEntity;
  zone: DnsZoneEntity;
  root: string;
  provider: DnsProvider;
  records: DnsRecordScope;
}

/**
 * DNS Manager add-on: zone grants of a service and record management inside them. Every record operation is
 * confined to the grant root (names are normalized and checked; stored records are re-read from the provider and
 * checked before update / delete). Customers need the active add-on, a live and unsuspended service and a writable
 * grant; admins always have write access.
 */
@Injectable()
export class DnsManagerService {
  private readonly logger = new Logger(DnsManagerService.name);

  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly subscriptionAddonsRepository: SubscriptionAddonsRepository,
    private readonly addonModuleRegistry: AddonModuleRegistryService,
    private readonly zonesRepository: DnsZonesRepository,
    private readonly grantsRepository: DnsZoneGrantsRepository,
    private readonly planZonesRepository: ServicePlanDnsZonesRepository,
    private readonly reservedHostnamesRepository: ReservedHostnamesRepository,
    private readonly zonesService: DnsZonesService,
    private readonly notifications: BillingNotificationPublisher,
    private readonly labelHoldsRepository: DnsLabelHoldsRepository,
    private readonly records: DnsRecordsService,
    private readonly ownDomains: DnsOwnDomainsService,
    private readonly accounts: CustomerDnsAccountsService,
    private readonly recordCleanups: DnsRecordCleanupsRepository,
    @Optional() private readonly ownedRecordsRepository?: DnsOwnedRecordsRepository,
  ) {}

  // ---- Overview ----

  async getOverview(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsManagerOverview> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const grants = await this.grantsRepository.findBySubscriptionId(subscriptionId);
    const subdomainCount = grants.filter((grant) => grant.scope === 'subdomain').length;
    const customerZoneCount = grants.filter((grant) => grant.scope === 'zone').length;
    const offers = await this.planZonesRepository.findByPlanId(ctx.subscription.planId);
    const assigned = new Set(grants.filter((grant) => grant.scope === 'zone').map((grant) => grant.zoneId));
    const domains = await this.zonesRepository.findByOwner(ctx.subscription.userId);
    const dnsAccountMode = await this.accounts.modeOfPlan(ctx.subscription.planId);
    const recordTypes = new Set<string>();
    let proxied = false;

    for (const grant of grants) {
      const provider = grant.zone ? this.zonesService.requireProviderOrNull(grant.zone.providerType) : null;

      provider?.getCapabilities().recordTypes.forEach((type) => recordTypes.add(type));
      proxied = proxied || provider?.getCapabilities().proxied === true;
    }

    return {
      grants: await Promise.all(
        grants
          .filter((grant) => grant.zone)
          .map(async (grant) =>
            this.toGrantView(grant, ctx.asAdmin, !ctx.asAdmin && (await this.isLockedByOtherService(grant))),
          ),
      ),
      offers: offers.flatMap((offer) =>
        offer.zone && offer.zone.kind === 'platform' && offer.zone.allowCustomerSubdomains
          ? [
              {
                zoneId: offer.zoneId,
                zoneName: offer.zone.name,
                labelMode: offer.labelMode,
                canClaim: subdomainCount < ctx.limits.subdomainLimit || ctx.asAdmin,
              },
            ]
          : [],
      ),
      limits: { ...ctx.limits, subdomainCount, customerZoneCount },
      dnsAccountMode,
      availableDomains: domains
        .filter((zone) => !assigned.has(zone.id) && isHostingAllowed(zone, dnsAccountMode))
        .map((zone) => ({ id: zone.id, name: zone.name })),
      capabilities: { recordTypes: [...recordTypes], proxied },
      isAdminView: ctx.asAdmin,
    };
  }

  // ---- Grants ----

  /** Claims a subdomain of a plan-offered platform zone (customer: label mode of the offer applies). */
  async claimSubdomain(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string; label?: string | null; generate?: boolean },
    actor: DnsManagerActor,
  ): Promise<DnsGrantView> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const offer = await this.planZonesRepository.findByPlanAndZone(ctx.subscription.planId, input.zoneId);

    if (!offer?.zone || offer.zone.kind !== 'platform' || !offer.zone.allowCustomerSubdomains) {
      throw new NotFoundException('This zone is not offered for this service');
    }

    const requested = input.label?.trim().toLowerCase() || null;
    const wantsGenerated = input.generate === true || !requested;

    if (wantsGenerated && offer.labelMode === 'custom') {
      throw new BadRequestException('Choose a subdomain for this zone');
    }

    // A label from "Generate" (held for this service) counts as generated, also in zones without custom labels.
    const hold =
      requested && !wantsGenerated ? await this.labelHoldsRepository.findActive(offer.zone.id, requested) : null;
    const ownHold = hold?.subscriptionId === subscriptionId;

    if (!wantsGenerated && offer.labelMode === 'generated' && !ownHold) {
      throw new BadRequestException('Subdomains of this zone are generated: generate one first');
    }

    await this.assertSubdomainSlot(subscriptionId, ctx);

    const grant = await this.createSubdomainGrant(ctx, offer.zone, {
      label: wantsGenerated ? null : requested,
      access: ctx.limits.defaultAccess,
      origin: wantsGenerated || ownHold ? 'generated' : 'custom',
    });

    if (ownHold && requested) {
      await this.labelHoldsRepository.release(offer.zone.id, requested, subscriptionId);
    }

    return grant;
  }

  /**
   * "Generate": picks a free label of a plan-offered zone and holds it for this service for `DNS_LABEL_HOLD_MS`
   * (replacing an earlier hold in that zone). Nothing is created: the subdomain exists once it is claimed.
   */
  async suggestSubdomain(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string },
    actor: DnsManagerActor,
  ): Promise<DnsSubdomainSuggestion> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const offer = await this.planZonesRepository.findByPlanAndZone(ctx.subscription.planId, input.zoneId);

    if (!offer?.zone || offer.zone.kind !== 'platform' || !offer.zone.allowCustomerSubdomains) {
      throw new NotFoundException('This zone is not offered for this service');
    }

    if (offer.labelMode === 'custom') {
      throw new BadRequestException('Choose a subdomain for this zone');
    }

    await this.assertSubdomainSlot(subscriptionId, ctx);

    const label = await this.generateFreeLabel(offer.zone, subscriptionId);
    let expiresAt: Date;

    try {
      ({ expiresAt } = await this.labelHoldsRepository.replace({
        zoneId: offer.zone.id,
        label,
        subscriptionId,
        expiresAt: new Date(Date.now() + DNS_LABEL_HOLD_MS),
      }));
    } catch (error) {
      // Another service held the same label in the meantime.
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('Could not reserve a subdomain, please retry');
      }

      throw error;
    }

    return { zoneId: offer.zone.id, label, name: `${label}.${offer.zone.name}`, expiresAt: expiresAt.toISOString() };
  }

  /** Adds a customer zone (self-service): created at the provider, active after nameserver delegation. */
  async addCustomerZone(
    subscriptionId: string,
    itemId: string,
    input: { name: string; dnsAccountId?: string | null },
    actor: DnsManagerActor,
  ): Promise<DnsGrantView> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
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
    const grant = await this.grantsRepository.create({
      subscriptionId,
      zoneId: zone.id,
      scope: 'zone',
      label: '@',
      access: ctx.limits.defaultAccess,
      origin: ctx.asAdmin ? 'admin' : 'customer',
    });

    grant.zone = zone;
    this.notifications.publishDnsZoneGrant('dns_zone.grant.created', grant);

    return this.toGrantView(grant, ctx.asAdmin);
  }

  /** Assigns a whole domain to a service of the same customer (the domain itself was checked by the caller). */
  async assignDomain(
    ctx: DnsAccessContext,
    zone: DnsZoneEntity,
    input: { access: DnsGrantAccess; origin: 'admin' | 'customer' },
  ): Promise<DnsZoneGrantEntity> {
    const subscriptionId = ctx.subscription.id;
    const others = await this.grantsRepository.findByZoneIdWithSubscription(zone.id);

    if (
      (zone.ownerUserId && zone.ownerUserId !== ctx.subscription.userId) ||
      others.some((entry) => entry.scope === 'zone' && entry.subscription?.userId !== ctx.subscription.userId)
    ) {
      throw new ConflictException('This domain belongs to another customer');
    }

    assertHostingAllowed(zone, await this.accounts.modeOfPlan(ctx.subscription.planId));

    if (await this.grantsRepository.existsByZoneAndSubscription(zone.id, subscriptionId)) {
      throw new ConflictException('This zone is already granted to the service');
    }

    await this.assertZoneSlot(subscriptionId, ctx);
    let grant: DnsZoneGrantEntity;

    try {
      grant = await this.grantsRepository.create({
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

    grant.zone = zone;
    this.notifications.publishDnsZoneGrant('dns_zone.grant.created', grant);

    return grant;
  }

  /**
   * Takes a whole domain off a service; the domain and its records stay. Customers: only assignments they made
   * themselves, not while the service is suspended or an admin made the domain read-only. Refused while another
   * add-on (Application Store) manages records of the service in the domain.
   */
  async unassignDomain(grant: DnsZoneGrantEntity, actor: DnsManagerActor): Promise<void> {
    if (actor.asAdmin !== true) {
      if (!CUSTOMER_GRANT_ORIGINS.includes(grant.origin)) {
        throw new ForbiddenException('This zone was assigned by an administrator');
      }

      if (await this.subscriptionItemsRepository.hasSuspendedItem(grant.subscriptionId)) {
        throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
      }

      const moduleRow = await this.findModuleRow(grant.subscriptionId);

      // Otherwise the domain would become writable again just by taking it off the service.
      if (
        grant.access === 'read' &&
        resolveDnsManagerLimits(moduleRow?.addon?.configDefaultValues).defaultAccess === 'write'
      ) {
        throw readOnlyDomain();
      }
    }

    const owned = (await this.ownedRecordsRepository?.findByGrant(grant.id)) ?? [];
    const [first] = owned;

    if (first) {
      const owner = this.records.ownerOf(first.ownerModule);

      throw new ConflictException({
        statusCode: 409,
        error: 'Conflict',
        code: DNS_DOMAIN_ERROR_CODES.usedByAddon,
        message: `${owner.label} still uses this domain on the service (${first.name})`,
        owner,
        name: first.name,
      });
    }

    await this.grantsRepository.delete(grant.id);
    this.notifications.publishDnsZoneGrant('dns_zone.grant.deleted', grant);
  }

  /** Admin: grants a zone (customer zones) or a subdomain (platform zones) to the service. */
  async createGrantAsAdmin(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string; label?: string | null; access?: DnsGrantAccess },
  ): Promise<DnsGrantView> {
    const ctx = await this.assertAccess(subscriptionId, itemId, { asAdmin: true });
    const zone = await this.zonesRepository.findByIdOrThrow(input.zoneId);
    const access = parseDnsAccess(input.access, ctx.limits.defaultAccess);

    if (zone.kind === 'customer') {
      const grant = await this.assignDomain(ctx, zone, { access, origin: 'admin' });

      return this.toGrantView(grant, true);
    }

    return await this.createSubdomainGrant(ctx, zone, {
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
    await this.assertAccess(subscriptionId, itemId, { asAdmin: true });
    const grant = await this.grantsRepository.findByIdAndSubscriptionIdOrThrow(grantId, subscriptionId);

    grant.access = parseDnsAccess(access, grant.access);
    const saved = await this.grantsRepository.save(grant);

    saved.zone = grant.zone;
    this.notifications.publishDnsZoneGrant('dns_zone.grant.updated', saved);

    return this.toGrantView(saved, true);
  }

  /**
   * Removes a grant. Subdomain grants: all records under the subdomain are deleted first (a later owner never
   * inherits them). Whole domains are only taken off the service, the domain and its records stay (deleting it is
   * a separate step on the Domains page). Customers may only remove grants they created themselves.
   */
  async removeGrant(subscriptionId: string, itemId: string, grantId: string, actor: DnsManagerActor): Promise<void> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const grant = await this.grantsRepository.findByIdAndSubscriptionIdOrThrow(grantId, subscriptionId);

    if (!ctx.asAdmin && !CUSTOMER_GRANT_ORIGINS.includes(grant.origin)) {
      throw new ForbiddenException('This zone was assigned by an administrator');
    }

    if (grant.scope === 'zone') {
      await this.unassignDomain(grant, actor);
    } else {
      await this.releaseGrant(grant);
    }
  }

  // ---- Records ----

  async listRecords(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView[]> {
    const ctx = await this.resolveGrant(subscriptionId, itemId, grantId, actor, 'read');

    return await this.records.list(ctx.records);
  }

  async createRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    input: DnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    const ctx = await this.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');

    return await this.records.create(ctx.records, input);
  }

  async updateRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    recordId: string,
    input: DnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    const ctx = await this.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');

    return await this.records.update(ctx.records, recordId, input);
  }

  async deleteRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    recordId: string,
    actor: DnsManagerActor,
  ): Promise<void> {
    const ctx = await this.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');

    await this.records.delete(ctx.records, recordId);
  }

  // ---- Owned records (module API of another add-on) ----

  /** True when the DNS Manager is active on the subscription (optional integrations check this first). */
  async isEnabled(subscriptionId: string): Promise<boolean> {
    return this.addonModuleRegistry.has(DNS_MANAGER_MODULE_KEY) && !!(await this.findModuleRow(subscriptionId));
  }

  /**
   * Creates (or keeps) an A / AAAA / CNAME record another add-on manages in a grant of the service. The actor is the
   * customer (or an admin) the owner acts for: customers need a writable grant, like in the DNS Manager itself. An
   * existing record of the same name and type is reused only when it already belongs to the same owner; foreign
   * records are never taken over. Idempotent per (grant, name, type).
   */
  async ensureOwnedRecord(
    subscriptionId: string,
    itemId: string,
    owner: DnsRecordOwner,
    input: { grantId: string; type: 'A' | 'AAAA' | 'CNAME'; name: string; content: string; ttl?: number },
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    const repository = this.requireOwnedRepository();
    const checkedOwner = this.assertOwner(owner);
    const ctx = await this.resolveGrant(subscriptionId, itemId, input.grantId, actor, 'write');
    const normalized = this.records.normalize(ctx.records, {
      type: input.type,
      name: input.name,
      content: input.content,
      ttl: input.ttl,
      proxied: false,
    });
    const existing = (await this.records.readAll(ctx.records)).filter(
      (record) =>
        record.name === normalized.name &&
        (record.type === normalized.type || record.type === 'CNAME' || normalized.type === 'CNAME'),
    );
    const ownedRows = await repository.findByZone(ctx.zone.id);

    for (const record of existing) {
      const row = ownedRows.find((candidate) => candidate.recordId === record.id);

      if (!row || row.ownerModule !== checkedOwner.module || row.ownerRef !== checkedOwner.ref) {
        throw new ConflictException(`A ${record.type} record named ${record.name} already exists`);
      }

      if (record.type === normalized.type) {
        if (record.content === normalized.content) {
          return this.records.toView(record, ctx.records, row);
        }

        let updated: DnsProviderRecord;

        try {
          updated = await ctx.provider.updateRecord(ctx.zone.providerZoneRef, record.id, normalized);
        } catch (error) {
          throw toDnsHttpException(error);
        }

        this.records.publish('dns_zone.record.updated', ctx.records, updated);

        return this.records.toView(updated, ctx.records, row);
      }
    }

    await this.records.assertQuota(ctx.records);
    let created: DnsProviderRecord;

    try {
      created = await ctx.provider.createRecord(ctx.zone.providerZoneRef, normalized);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    const row = await repository.create({
      subscriptionId,
      itemId,
      grantId: ctx.grant.id,
      recordId: created.id,
      recordType: created.type,
      name: created.name,
      ownerModule: checkedOwner.module,
      ownerRef: checkedOwner.ref,
    });

    this.records.publish('dns_zone.record.created', ctx.records, created);

    return this.records.toView(created, ctx.records, row);
  }

  /**
   * Removes the records of one owner (all of its references, or one) at the provider and their rows. Best effort per
   * record: records already gone at the provider (or grants already released) only lose their rows.
   */
  async removeOwnedRecords(subscriptionId: string, owner: { module: string; ref?: string }): Promise<number> {
    const repository = this.requireOwnedRepository();
    const rows = await repository.findOwned(subscriptionId, owner.module, owner.ref);
    let removed = 0;

    for (const row of rows) {
      try {
        const grant = await this.grantsRepository.findByIdAndSubscriptionId(row.grantId, subscriptionId);

        if (grant?.zone) {
          const provider = await this.zonesService.providerForZone(grant.zone);
          const record = await provider.getRecord(grant.zone.providerZoneRef, row.recordId);

          if (record) {
            await provider.deleteRecord(grant.zone.providerZoneRef, record.id);
            this.notifications.publishDnsRecord('dns_zone.record.deleted', {
              subscriptionId,
              grantId: grant.id,
              zoneId: grant.zone.id,
              recordId: record.id,
              recordType: record.type,
              name: record.name,
              actor: 'admin',
            });
          }
        }

        await repository.delete(row.id);
        removed += 1;
      } catch (error) {
        this.logger.warn(`Removing owned DNS record ${row.name} failed: ${(error as Error).message}`);
      }
    }

    return removed;
  }

  /** Owned record rows of a subscription (one owner). */
  async listOwnedRecords(subscriptionId: string, ownerModule: string): Promise<DnsOwnedRecordEntity[]> {
    return await this.requireOwnedRepository().findOwned(subscriptionId, ownerModule);
  }

  /**
   * The owner's service ends: forgets its records. Subdomains are emptied with their grant; in domains of customers,
   * which stay, the records are deleted here so that nothing keeps pointing to the released server address.
   */
  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
    const rows = (await this.ownedRecordsRepository?.findOwnedByItem(itemId, ownerModule)) ?? [];

    await this.purgeOwnedRecords(rows.filter((row) => row.grant?.scope === 'zone'));
    await this.ownedRecordsRepository?.deleteOwnedByItem(itemId, ownerModule);
  }

  private requireOwnedRepository(): DnsOwnedRecordsRepository {
    if (!this.ownedRecordsRepository) {
      throw new BadRequestException('Owned DNS records are not available');
    }

    return this.ownedRecordsRepository;
  }

  private assertOwner(owner: DnsRecordOwner): DnsRecordOwner {
    if (
      !OWNER_MODULE_PATTERN.test(owner?.module ?? '') ||
      owner.module === DNS_MANAGER_MODULE_KEY ||
      !OWNER_REF_PATTERN.test(owner?.ref ?? '')
    ) {
      throw new BadRequestException('Invalid DNS record owner');
    }

    return owner;
  }

  // ---- Add-on lifecycle ----

  /** Add-on activation: one generated subdomain per plan offer in `generated` mode (within the subdomain limit). */
  async provisionForSubscription(subscriptionId: string): Promise<void> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const moduleRow = await this.findModuleRow(subscriptionId, { includePending: true });

    if (!moduleRow) {
      return;
    }

    const limits = resolveDnsManagerLimits(moduleRow.addon?.configDefaultValues);
    const offers = await this.planZonesRepository.findByPlanId(subscription.planId);
    const existing = await this.grantsRepository.findBySubscriptionId(subscriptionId);
    let subdomainCount = existing.filter((grant) => grant.scope === 'subdomain').length;
    const ctx: DnsAccessContext = { subscription, moduleRow, limits, asAdmin: true };

    for (const offer of offers) {
      if (offer.labelMode !== 'generated' || !offer.zone || !offer.zone.allowCustomerSubdomains) {
        continue;
      }

      if (existing.some((grant) => grant.zoneId === offer.zoneId && grant.origin === 'generated')) {
        continue;
      }

      if (subdomainCount >= limits.subdomainLimit) {
        break;
      }

      await this.createSubdomainGrant(ctx, offer.zone, {
        label: null,
        access: limits.defaultAccess,
        origin: 'generated',
      });
      subdomainCount++;
    }
  }

  /** Add-on deactivation: subdomain grants are released (records purged); customer zones are detached. */
  async teardownForSubscription(subscriptionId: string): Promise<void> {
    const grants = await this.grantsRepository.findBySubscriptionId(subscriptionId);

    for (const grant of grants) {
      await this.releaseGrant(grant);
    }
  }

  // ---- Internals ----

  private async createSubdomainGrant(
    ctx: DnsAccessContext,
    zone: DnsZoneEntity,
    input: { label: string | null; access: DnsGrantAccess; origin: string },
  ): Promise<DnsGrantView> {
    if (zone.kind !== 'platform') {
      throw new BadRequestException('Subdomains can only be granted in platform zones');
    }

    let label: string;

    if (input.label !== null) {
      const validated = validateCustomSubdomainLabel(input.label);

      if ('error' in validated) {
        throw new BadRequestException(validated.error);
      }

      label = validated.label;

      if (!(await this.isLabelFree(zone, label, ctx.subscription.id))) {
        throw new ConflictException('This subdomain is already taken');
      }
    } else {
      label = await this.generateFreeLabel(zone, ctx.subscription.id);
    }

    let grant: DnsZoneGrantEntity;

    try {
      grant = await this.grantsRepository.create({
        subscriptionId: ctx.subscription.id,
        zoneId: zone.id,
        scope: 'subdomain',
        label,
        access: input.access,
        origin: input.origin,
      });
    } catch (error) {
      // Unique (zone, label) race.
      if ((error as { code?: string }).code === '23505') {
        throw new ConflictException('This subdomain is already taken');
      }

      throw error;
    }

    grant.zone = zone;
    this.notifications.publishDnsZoneGrant('dns_zone.grant.created', grant);

    return this.toGrantView(grant, ctx.asAdmin);
  }

  /** Free for `subscriptionId`: no grant, no service host name and no live hold of another service. */
  private async isLabelFree(zone: DnsZoneEntity, label: string, subscriptionId: string): Promise<boolean> {
    if (await this.grantsRepository.existsByZoneAndLabel(zone.id, label)) {
      return false;
    }

    const hold = await this.labelHoldsRepository.findActive(zone.id, label);

    if (hold && hold.subscriptionId !== subscriptionId) {
      return false;
    }

    // Generated service host names live as single labels in the hostname zone.
    if (zone.isServiceHostnameZone && (await this.reservedHostnamesRepository.existsByHostname(label))) {
      return false;
    }

    return true;
  }

  private async generateFreeLabel(zone: DnsZoneEntity, subscriptionId: string): Promise<string> {
    for (let attempt = 0; attempt < MAX_LABEL_ATTEMPTS; attempt++) {
      const candidate = generateHostnameCandidate();

      if (await this.isLabelFree(zone, candidate, subscriptionId)) {
        return candidate;
      }
    }

    throw new ConflictException('Could not generate a free subdomain, please retry');
  }

  /**
   * Releases a grant whatever uses it (add-on or service ends). A subdomain is emptied; a customer's domain stays with
   * the customer, without the records other add-ons created for the service (they would point to a server that is gone).
   */
  private async releaseGrant(grant: DnsZoneGrantEntity): Promise<void> {
    const zone = grant.zone ?? (await this.zonesRepository.findById(grant.zoneId));

    if (zone && grant.scope === 'subdomain') {
      await this.purgeSubdomainRecords(zone, `${grant.label}.${zone.name}`);
    } else {
      await this.purgeOwnedRecords((await this.ownedRecordsRepository?.findByGrant(grant.id)) ?? []);
    }

    await this.grantsRepository.delete(grant.id);
    this.notifications.publishDnsZoneGrant('dns_zone.grant.deleted', grant);
  }

  private async purgeSubdomainRecords(zone: DnsZoneEntity, root: string): Promise<void> {
    const provider = this.zonesService.requireProviderOrNull(zone.providerType);

    if (!provider?.isConfigured()) {
      this.logger.warn(`Cannot purge records under ${root}: DNS provider ${zone.providerType} is not configured`);

      return;
    }

    try {
      const records = await provider.listRecords(zone.providerZoneRef, { withinName: root });

      for (const record of records.filter((entry) => isWithinRoot(entry.name, root))) {
        await provider.deleteRecord(zone.providerZoneRef, record.id);
      }
    } catch (error) {
      this.logger.warn(`Purging records under ${root} failed: ${(error as Error).message}`);
    }
  }

  /**
   * Records other add-ons created in a customer's domain (rows with their grant and zone). Never blocks the end of a
   * service: what cannot be removed now (e.g. rejected credentials) is tried again by the background check.
   */
  private async purgeOwnedRecords(rows: DnsOwnedRecordEntity[]): Promise<void> {
    for (const row of rows) {
      const zone = row.grant?.zone;

      if (!zone) continue;

      try {
        await this.deleteUnchangedRecord(zone, row);
      } catch (error) {
        this.logger.warn(`Deleting the record ${row.name} failed: ${(error as Error).message}`);
        await this.recordCleanups.add(zone.id, row);
      }
    }
  }

  /** Only the record that was created: never one that has been given another name or type meanwhile. */
  async deleteUnchangedRecord(
    zone: DnsZoneEntity,
    created: Pick<DnsOwnedRecordEntity, 'recordId' | 'recordType' | 'name'>,
  ): Promise<void> {
    const provider = await this.zonesService.providerForZone(zone);
    const record = await provider.getRecord(zone.providerZoneRef, created.recordId);

    if (record && record.name === created.name && record.type === created.recordType) {
      await provider.deleteRecord(zone.providerZoneRef, record.id);
    }
  }

  private async assertZoneSlot(subscriptionId: string, ctx: DnsAccessContext): Promise<void> {
    if (
      !ctx.asAdmin &&
      (await this.grantsRepository.countBySubscriptionAndScope(subscriptionId, 'zone')) >=
        MAX_DNS_CUSTOMER_ZONES_PER_SERVICE
    ) {
      throw new BadRequestException('The maximum number of own domains for this service is reached');
    }
  }

  private async assertSubdomainSlot(subscriptionId: string, ctx: DnsAccessContext): Promise<void> {
    if (ctx.asAdmin) {
      return;
    }

    const count = await this.grantsRepository.countBySubscriptionAndScope(subscriptionId, 'subdomain');

    if (count >= ctx.limits.subdomainLimit) {
      throw new BadRequestException(`The subdomain limit of ${ctx.limits.subdomainLimit} is reached`);
    }
  }

  /** The caller's service (admins: any) with the active add-on; customers are refused while it is suspended. */
  async assertAccess(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsAccessContext> {
    const asAdmin = actor.asAdmin === true;
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!asAdmin && (!actor.userId || subscription.userId !== actor.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(DNS_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('DNS module is not registered');
    }

    const moduleRow = await this.findModuleRow(subscriptionId);

    if (!moduleRow) {
      throw new NotFoundException('The DNS add-on is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    // Suspended services are closed to customers; admins keep access.
    if (item.suspendedAt && !asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return { subscription, moduleRow, limits: resolveDnsManagerLimits(moduleRow.addon?.configDefaultValues), asAdmin };
  }

  private async findModuleRow(
    subscriptionId: string,
    options: { includePending?: boolean } = {},
  ): Promise<SubscriptionAddonEntity | null> {
    const rows = await this.subscriptionAddonsRepository.findActiveBySubscriptionId(subscriptionId);

    return (
      rows.find(
        (row) =>
          (row.status === 'active' || (options.includePending === true && row.status === 'pending')) &&
          row.addon?.implementationType === 'module' &&
          row.addon.moduleKey === DNS_MANAGER_MODULE_KEY,
      ) ?? null
    );
  }

  private async resolveGrant(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    actor: DnsManagerActor,
    mode: 'read' | 'write',
  ): Promise<GrantContext> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const grant = await this.grantsRepository.findByIdAndSubscriptionId(grantId, subscriptionId);

    if (!grant?.zone) {
      throw new NotFoundException(`DNS zone grant ${grantId} not found`);
    }

    if (mode === 'write' && !ctx.asAdmin && grant.access !== 'write') {
      throw new ForbiddenException('This zone is read-only for this service');
    }

    if (mode === 'write' && !ctx.asAdmin && (await this.isLockedByOtherService(grant))) {
      throw readOnlyDomain();
    }

    const provider = await this.zonesService.providerForZone(grant.zone);
    const root = grant.scope === 'zone' ? grant.zone.name : `${grant.label}.${grant.zone.name}`;

    return {
      ...ctx,
      grant,
      zone: grant.zone,
      root,
      provider,
      records: {
        zone: grant.zone,
        scope: grant.scope,
        root,
        provider,
        recordQuota: ctx.limits.recordQuota,
        asAdmin: ctx.asAdmin,
        subscriptionId: ctx.subscription.id,
        grantId: grant.id,
      },
    };
  }

  /**
   * A domain is one zone for all its services: read-only or suspended on one of them, it cannot be changed through
   * another one either (same rule as on the Domains page).
   */
  private async isLockedByOtherService(grant: DnsZoneGrantEntity): Promise<boolean> {
    if (grant.scope !== 'zone') return false;

    for (const other of await this.grantsRepository.findByZoneId(grant.zoneId)) {
      if (other.id === grant.id || other.scope !== 'zone') continue;

      if (other.access !== 'write' || (await this.subscriptionItemsRepository.hasSuspendedItem(other.subscriptionId))) {
        return true;
      }
    }

    return false;
  }

  toGrantView(grant: DnsZoneGrantEntity, asAdmin: boolean, locked = false): DnsGrantView {
    const zone = grant.zone;

    if (!zone) {
      throw new Error(`DNS zone grant ${grant.id} has no zone loaded`);
    }

    return {
      id: grant.id,
      scope: grant.scope,
      label: grant.scope === 'subdomain' ? grant.label : null,
      root: grant.scope === 'zone' ? zone.name : `${grant.label}.${zone.name}`,
      access: grant.access,
      writable: asAdmin || (grant.access === 'write' && !locked),
      origin: grant.origin,
      zone: {
        id: zone.id,
        name: zone.name,
        kind: zone.kind,
        status: zone.status,
        nameservers: zone.nameservers ?? [],
        providerType: zone.providerType,
        providerName: this.zonesService.requireProviderOrNull(zone.providerType)?.getDisplayName() ?? zone.providerType,
        inCustomerAccount: !!zone.customerDnsAccountId,
        lastVerifiedAt: zone.lastVerifiedAt ? new Date(zone.lastVerifiedAt).toISOString() : null,
      },
      createdAt: grant.createdAt,
    };
  }
}

/** `prohibited`: only the operator's DNS; `required`: only accounts of the customer. Subdomains are not affected. */
export function isHostingAllowed(
  zone: Pick<DnsZoneEntity, 'customerDnsAccountId'>,
  mode: CustomerCloudAccountMode,
): boolean {
  return zone.customerDnsAccountId
    ? mode !== CustomerCloudAccountMode.PROHIBITED
    : mode !== CustomerCloudAccountMode.REQUIRED;
}

/** Applies to admins as well, like the cloud account of a server order. */
function assertHostingAllowed(zone: Pick<DnsZoneEntity, 'customerDnsAccountId'>, mode: CustomerCloudAccountMode): void {
  if (isHostingAllowed(zone, mode)) return;

  const inAccount = !!zone.customerDnsAccountId;

  throw new BadRequestException({
    statusCode: 400,
    error: 'Bad Request',
    code: inAccount ? DNS_ACCOUNT_ERROR_CODES.prohibited : DNS_ACCOUNT_ERROR_CODES.required,
    message: inAccount
      ? 'The plan of this service does not allow domains in own DNS accounts'
      : 'The plan of this service needs domains in an own DNS account',
  });
}

/** Refused change of a domain the operator set to read-only. */
export function readOnlyDomain(): ForbiddenException {
  return new ForbiddenException({
    statusCode: 403,
    error: 'Forbidden',
    code: DNS_DOMAIN_ERROR_CODES.readOnly,
    message: 'This domain is read-only',
  });
}
