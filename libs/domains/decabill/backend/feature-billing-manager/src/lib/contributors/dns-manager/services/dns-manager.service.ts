import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';

import {
  DNS_GRANT_ACCESS_MODES,
  DNS_RECORD_TTL_AUTO,
  DNS_SUBDOMAIN_FORBIDDEN_RECORD_TYPES,
  type DnsGrantAccess,
  type DnsLabelMode,
  type DnsRecordType,
} from '../../../dns/constants/dns.constants';
import type { DnsZoneGrantEntity } from '../../../dns/entities/dns-zone-grant.entity';
import type { DnsZoneEntity } from '../../../dns/entities/dns-zone.entity';
import type { DnsProvider, DnsProviderRecord } from '../../../dns/providers/dns-provider.interface';
import { DnsZoneGrantsRepository } from '../../../dns/repositories/dns-zone-grants.repository';
import { DnsZonesRepository } from '../../../dns/repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from '../../../dns/repositories/service-plan-dns-zones.repository';
import { DnsZonesService } from '../../../dns/services/dns-zones.service';
import { toDnsHttpException } from '../../../dns/utils/dns-errors.utils';
import {
  isDnsRecordType,
  isValidDnsTtl,
  isWithinRoot,
  normalizeDnsRecordContent,
  normalizeZoneName,
  resolveRecordName,
  toRelativeRecordName,
  validateCustomSubdomainLabel,
} from '../../../dns/utils/dns-name.utils';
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
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import {
  DEFAULT_DNS_GRANT_ACCESS,
  DEFAULT_DNS_RECORD_QUOTA,
  DEFAULT_DNS_SUBDOMAIN_LIMIT,
  DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES,
  DNS_MANAGER_CONFIG_DEFAULT_ACCESS,
  DNS_MANAGER_CONFIG_RECORD_QUOTA,
  DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT,
  DNS_MANAGER_MODULE_KEY,
  MAX_DNS_CUSTOMER_ZONES_PER_SERVICE,
  MAX_DNS_RECORD_QUOTA,
  MAX_DNS_SUBDOMAIN_LIMIT,
} from '../constants/dns-manager.constants';
import type { DnsOwnedRecordEntity } from '../entities/dns-owned-record.entity';
import { DnsLabelHoldsRepository } from '../repositories/dns-label-holds.repository';
import { DnsOwnedRecordsRepository } from '../repositories/dns-owned-records.repository';

/** API error code of a refused change to a record another add-on manages. */
export const DNS_RECORD_OWNED_BY_MODULE_CODE = 'DNS_RECORD_OWNED_BY_MODULE';
const OWNER_MODULE_PATTERN = /^[a-z][a-z0-9-]{0,63}$/;
const OWNER_REF_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;

/** Owner of a record deployed through the module API. */
export interface DnsRecordOwner {
  module: string;
  ref: string;
}

const MAX_LABEL_ATTEMPTS = 50;

/** How long a generated label stays reserved for the service that generated it (until "Add subdomain"). */
export const DNS_LABEL_HOLD_MS = 15 * 60_000;

/** Who calls: the owning customer (`userId`) or an admin (always write access). */
export interface DnsManagerActor {
  userId?: string;
  asAdmin?: boolean;
}

export interface DnsManagerLimits {
  defaultAccess: DnsGrantAccess;
  recordQuota: number;
  subdomainLimit: number;
  allowCustomerZones: boolean;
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
  capabilities: { recordTypes: string[]; proxied: boolean };
  isAdminView: boolean;
}

export interface DnsRecordView {
  id: string;
  type: string;
  name: string;
  relativeName: string;
  content: string;
  ttl: number;
  priority: number | null;
  proxied: boolean | null;
  /** Managed by the platform (zone apex SOA / NS): never editable here. */
  protected: boolean;
  /** Set when another add-on manages the record (read-only here). */
  owner: { module: string; label: string } | null;
}

export interface DnsRecordInput {
  type: string;
  name?: string;
  content: string;
  ttl?: number;
  priority?: number | null;
  proxied?: boolean;
}

interface DnsAccessContext {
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
    @Optional() private readonly ownedRecordsRepository?: DnsOwnedRecordsRepository,
  ) {}

  // ---- Overview ----

  async getOverview(subscriptionId: string, itemId: string, actor: DnsManagerActor): Promise<DnsManagerOverview> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const grants = await this.grantsRepository.findBySubscriptionId(subscriptionId);
    const subdomainCount = grants.filter((grant) => grant.scope === 'subdomain').length;
    const customerZoneCount = grants.filter((grant) => grant.scope === 'zone').length;
    const offers = await this.planZonesRepository.findByPlanId(ctx.subscription.planId);
    const recordTypes = new Set<string>();
    let proxied = false;

    for (const grant of grants) {
      const provider = grant.zone ? this.zonesService.requireProviderOrNull(grant.zone.providerType) : null;

      provider?.getCapabilities().recordTypes.forEach((type) => recordTypes.add(type));
      proxied = proxied || provider?.getCapabilities().proxied === true;
    }

    return {
      grants: grants.filter((grant) => grant.zone).map((grant) => this.toGrantView(grant, ctx.asAdmin)),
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
    input: { name: string },
    actor: DnsManagerActor,
  ): Promise<DnsGrantView> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);

    if (!ctx.asAdmin && !ctx.limits.allowCustomerZones) {
      throw new ForbiddenException('Own domains are not available for this service');
    }

    const name = normalizeZoneName(input.name);

    if (!name) {
      throw new BadRequestException('Invalid domain name');
    }

    if (
      (await this.grantsRepository.countBySubscriptionAndScope(subscriptionId, 'zone')) >=
      MAX_DNS_CUSTOMER_ZONES_PER_SERVICE
    ) {
      throw new BadRequestException('The maximum number of own domains for this service is reached');
    }

    // Never overlap a zone the platform already manages (same name, parent or child).
    const overlapping = (await this.zonesRepository.findAll()).find(
      (zone) => isWithinRoot(name, zone.name) || isWithinRoot(zone.name, name),
    );

    if (overlapping) {
      throw new ConflictException('This domain is already managed');
    }

    const provider = this.zonesService.requireConfiguredProvider(this.zonesService.defaultProviderType());

    try {
      // Customers may never adopt a zone that already exists in the operator account.
      if (provider.findZoneByName && (await provider.findZoneByName(name))) {
        throw new ConflictException('This domain is already managed');
      }
    } catch (error) {
      throw toDnsHttpException(error);
    }

    const zone = await this.zonesService.create({
      name,
      kind: 'customer',
      providerType: provider.getType(),
      createAtProvider: true,
      ownerUserId: ctx.subscription.userId,
    });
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

  /** Admin: grants a zone (customer zones) or a subdomain (platform zones) to the service. */
  async createGrantAsAdmin(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string; label?: string | null; access?: DnsGrantAccess },
  ): Promise<DnsGrantView> {
    const ctx = await this.assertAccess(subscriptionId, itemId, { asAdmin: true });
    const zone = await this.zonesRepository.findByIdOrThrow(input.zoneId);
    const access = this.parseAccess(input.access, ctx.limits.defaultAccess);

    if (zone.kind === 'customer') {
      if (await this.grantsRepository.existsByZoneAndLabel(zone.id, '@')) {
        throw new ConflictException('This zone is already granted to a service');
      }

      const grant = await this.grantsRepository.create({
        subscriptionId,
        zoneId: zone.id,
        scope: 'zone',
        label: '@',
        access,
        origin: 'admin',
      });

      grant.zone = zone;
      this.notifications.publishDnsZoneGrant('dns_zone.grant.created', grant);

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

    grant.access = this.parseAccess(access, grant.access);
    const saved = await this.grantsRepository.save(grant);

    saved.zone = grant.zone;
    this.notifications.publishDnsZoneGrant('dns_zone.grant.updated', saved);

    return this.toGrantView(saved, true);
  }

  /**
   * Removes a grant. Subdomain grants: all records under the subdomain are deleted first (a later owner never
   * inherits them). Customers may only remove grants they created themselves; self-service customer zones are then
   * deleted at the provider as well.
   */
  async removeGrant(subscriptionId: string, itemId: string, grantId: string, actor: DnsManagerActor): Promise<void> {
    const ctx = await this.assertAccess(subscriptionId, itemId, actor);
    const grant = await this.grantsRepository.findByIdAndSubscriptionIdOrThrow(grantId, subscriptionId);

    if (!ctx.asAdmin && !['custom', 'generated', 'customer'].includes(grant.origin)) {
      throw new ForbiddenException('This zone was assigned by an administrator');
    }

    await this.releaseGrant(grant, { deleteSelfServiceZone: grant.origin === 'customer' });
  }

  // ---- Records ----

  async listRecords(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView[]> {
    const ctx = await this.resolveGrant(subscriptionId, itemId, grantId, actor, 'read');
    const owned = new Map(
      ((await this.ownedRecordsRepository?.findByZone(ctx.zone.id)) ?? []).map((row) => [row.recordId, row]),
    );

    return (await this.listGrantRecords(ctx)).map((record) => this.toRecordView(record, ctx, owned.get(record.id)));
  }

  async createRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    input: DnsRecordInput,
    actor: DnsManagerActor,
  ): Promise<DnsRecordView> {
    const ctx = await this.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');
    const normalized = this.normalizeRecordInput(ctx, input);

    if (!ctx.asAdmin) {
      const existing = await this.listGrantRecords(ctx);

      if (existing.filter((record) => !this.isProtected(record, ctx)).length >= ctx.limits.recordQuota) {
        throw new BadRequestException(`The record limit of ${ctx.limits.recordQuota} is reached`);
      }
    }

    let created: DnsProviderRecord;

    try {
      created = await ctx.provider.createRecord(ctx.zone.providerZoneRef, normalized);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    this.publishRecord('dns_zone.record.created', ctx, created);

    return this.toRecordView(created, ctx);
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

    await this.requireManageableRecord(ctx, recordId);
    const normalized = this.normalizeRecordInput(ctx, input);
    let updated: DnsProviderRecord;

    try {
      updated = await ctx.provider.updateRecord(ctx.zone.providerZoneRef, recordId, normalized);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    this.publishRecord('dns_zone.record.updated', ctx, updated);

    return this.toRecordView(updated, ctx);
  }

  async deleteRecord(
    subscriptionId: string,
    itemId: string,
    grantId: string,
    recordId: string,
    actor: DnsManagerActor,
  ): Promise<void> {
    const ctx = await this.resolveGrant(subscriptionId, itemId, grantId, actor, 'write');
    const record = await this.requireManageableRecord(ctx, recordId);

    try {
      await ctx.provider.deleteRecord(ctx.zone.providerZoneRef, record.id);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    this.publishRecord('dns_zone.record.deleted', ctx, record);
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
    const normalized = this.normalizeRecordInput(ctx, {
      type: input.type,
      name: input.name,
      content: input.content,
      ttl: input.ttl,
      proxied: false,
    });
    const existing = (await this.listGrantRecords(ctx)).filter(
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
          return this.toRecordView(record, ctx, row);
        }

        let updated: DnsProviderRecord;

        try {
          updated = await ctx.provider.updateRecord(ctx.zone.providerZoneRef, record.id, normalized);
        } catch (error) {
          throw toDnsHttpException(error);
        }

        this.publishRecord('dns_zone.record.updated', ctx, updated);

        return this.toRecordView(updated, ctx, row);
      }
    }

    if (!ctx.asAdmin) {
      const all = await this.listGrantRecords(ctx);

      if (all.filter((record) => !this.isProtected(record, ctx)).length >= ctx.limits.recordQuota) {
        throw new BadRequestException(`The record limit of ${ctx.limits.recordQuota} is reached`);
      }
    }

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

    this.publishRecord('dns_zone.record.created', ctx, created);

    return this.toRecordView(created, ctx, row);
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
          const provider = this.zonesService.requireConfiguredProvider(grant.zone.providerType);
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

  /** Database only (subscription teardown). */
  async deleteOwnedRows(itemId: string, ownerModule: string): Promise<void> {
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

    const limits = this.resolveLimits(moduleRow);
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
      await this.releaseGrant(grant, { deleteSelfServiceZone: false });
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

  private async releaseGrant(grant: DnsZoneGrantEntity, options: { deleteSelfServiceZone: boolean }): Promise<void> {
    const zone = grant.zone ?? (await this.zonesRepository.findById(grant.zoneId));

    if (zone && grant.scope === 'subdomain') {
      await this.purgeSubdomainRecords(zone, `${grant.label}.${zone.name}`);
    }

    await this.grantsRepository.delete(grant.id);
    this.notifications.publishDnsZoneGrant('dns_zone.grant.deleted', grant);

    if (zone && options.deleteSelfServiceZone && zone.kind === 'customer' && zone.createdAtProvider) {
      const remaining = await this.grantsRepository.findByZoneId(zone.id);

      if (remaining.length === 0) {
        try {
          await this.zonesService.deleteAtProvider(zone);
        } catch (error) {
          this.logger.warn(`Deleting customer zone ${zone.name} at the provider failed: ${(error as Error).message}`);
        }

        await this.zonesRepository.delete(zone.id);
        this.notifications.publishDnsZone('dns_zone.deleted', zone);
      }
    }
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

  private async assertSubdomainSlot(subscriptionId: string, ctx: DnsAccessContext): Promise<void> {
    if (ctx.asAdmin) {
      return;
    }

    const count = await this.grantsRepository.countBySubscriptionAndScope(subscriptionId, 'subdomain');

    if (count >= ctx.limits.subdomainLimit) {
      throw new BadRequestException(`The subdomain limit of ${ctx.limits.subdomainLimit} is reached`);
    }
  }

  private async assertAccess(
    subscriptionId: string,
    itemId: string,
    actor: DnsManagerActor,
  ): Promise<DnsAccessContext> {
    const asAdmin = actor.asAdmin === true;
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);

    if (!asAdmin && (!actor.userId || subscription.userId !== actor.userId)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!isLiveAccessibleSubscriptionStatus(subscription.status)) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    if (!this.addonModuleRegistry.has(DNS_MANAGER_MODULE_KEY)) {
      throw new BadRequestException('DNS Manager module is not registered');
    }

    const moduleRow = await this.findModuleRow(subscriptionId);

    if (!moduleRow) {
      throw new NotFoundException('DNS Manager is not enabled for this service');
    }

    const item = await this.subscriptionItemsRepository.findByIdAndSubscriptionId(itemId, subscriptionId);

    if (!item) {
      throw new NotFoundException(`Subscription item ${itemId} not found`);
    }

    // Suspended services are closed to customers; admins keep access.
    if (item.suspendedAt && !asAdmin) {
      throw new ForbiddenException(SUSPENDED_SERVICE_MESSAGE);
    }

    return { subscription, moduleRow, limits: this.resolveLimits(moduleRow), asAdmin };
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

    const provider = this.zonesService.requireConfiguredProvider(grant.zone.providerType);
    const root = grant.scope === 'zone' ? grant.zone.name : `${grant.label}.${grant.zone.name}`;

    return { ...ctx, grant, zone: grant.zone, root, provider };
  }

  private async listGrantRecords(ctx: GrantContext): Promise<DnsProviderRecord[]> {
    try {
      const records = await ctx.provider.listRecords(
        ctx.zone.providerZoneRef,
        ctx.grant.scope === 'zone' ? {} : { withinName: ctx.root },
      );

      return records
        .filter((record) => isWithinRoot(record.name, ctx.root))
        .sort((a, b) => a.name.localeCompare(b.name) || a.type.localeCompare(b.type));
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }

  /** Re-reads a record from the provider and checks it belongs to the grant and may be changed. */
  private async requireManageableRecord(ctx: GrantContext, recordId: string): Promise<DnsProviderRecord> {
    let record: DnsProviderRecord | null;

    try {
      record = await ctx.provider.getRecord(ctx.zone.providerZoneRef, recordId);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    if (!record || !isWithinRoot(record.name, ctx.root)) {
      throw new NotFoundException(`DNS record ${recordId} not found`);
    }

    if (this.isProtected(record, ctx) || !this.isTypeManageable(record.type, ctx)) {
      throw new ForbiddenException('This record is managed by the platform');
    }

    const owned = await this.ownedRecordsRepository?.findByZoneAndRecord(ctx.zone.id, record.id);

    if (owned) {
      const owner = this.ownerOf(owned.ownerModule);

      throw new ForbiddenException({
        statusCode: 403,
        error: 'Forbidden',
        code: DNS_RECORD_OWNED_BY_MODULE_CODE,
        message: `Managed by ${owner.label}`,
        owner,
      });
    }

    return record;
  }

  private ownerOf(module: string): { module: string; label: string } {
    return { module, label: this.addonModuleRegistry.get(module)?.displayName ?? module };
  }

  private isProtected(record: DnsProviderRecord, ctx: GrantContext): boolean {
    return record.name === ctx.zone.name && (record.type === 'NS' || record.type === 'SOA');
  }

  private isTypeManageable(type: string, ctx: GrantContext): boolean {
    if (!isDnsRecordType(type) || !ctx.provider.getCapabilities().recordTypes.includes(type)) {
      return false;
    }

    return !(ctx.grant.scope === 'subdomain' && DNS_SUBDOMAIN_FORBIDDEN_RECORD_TYPES.includes(type));
  }

  private normalizeRecordInput(
    ctx: GrantContext,
    input: DnsRecordInput,
  ): { type: DnsRecordType; name: string; content: string; ttl: number; priority?: number; proxied?: boolean } {
    const type = typeof input.type === 'string' ? input.type.trim().toUpperCase() : '';

    if (!isDnsRecordType(type) || !this.isTypeManageable(type, ctx)) {
      throw new BadRequestException(`Record type ${type || '(empty)'} is not allowed here`);
    }

    const name = resolveRecordName(input.name, ctx.root);

    if (!name) {
      throw new BadRequestException(`The record name must be within ${ctx.root}`);
    }

    if (type === 'NS' && name === ctx.zone.name) {
      throw new BadRequestException('The nameservers of the zone apex are managed by the platform');
    }

    const content = normalizeDnsRecordContent(type, input.content, input.priority);

    if ('error' in content) {
      throw new BadRequestException(content.error);
    }

    const ttl = input.ttl ?? DNS_RECORD_TTL_AUTO;

    if (!isValidDnsTtl(ttl)) {
      throw new BadRequestException('The TTL must be 1 (automatic) or between 60 and 86400 seconds');
    }

    const proxiable = type === 'A' || type === 'AAAA' || type === 'CNAME';
    const proxied = input.proxied === true && proxiable && ctx.provider.getCapabilities().proxied;

    return {
      type,
      name,
      content: content.content,
      ttl,
      ...(content.priority !== undefined ? { priority: content.priority } : {}),
      ...(proxiable ? { proxied } : {}),
    };
  }

  private resolveLimits(moduleRow: SubscriptionAddonEntity | null | undefined): DnsManagerLimits {
    // Admin defaults of the catalog add-on only: order-time values are never trusted for limits.
    const defaults = moduleRow?.addon?.configDefaultValues ?? {};
    const accessRaw = defaults[DNS_MANAGER_CONFIG_DEFAULT_ACCESS]?.trim().toLowerCase();

    return {
      defaultAccess: this.parseAccess(accessRaw, DEFAULT_DNS_GRANT_ACCESS),
      recordQuota: this.parseLimit(
        defaults[DNS_MANAGER_CONFIG_RECORD_QUOTA],
        DEFAULT_DNS_RECORD_QUOTA,
        MAX_DNS_RECORD_QUOTA,
      ),
      subdomainLimit: this.parseLimit(
        defaults[DNS_MANAGER_CONFIG_SUBDOMAIN_LIMIT],
        DEFAULT_DNS_SUBDOMAIN_LIMIT,
        MAX_DNS_SUBDOMAIN_LIMIT,
      ),
      allowCustomerZones: ['true', '1', 'yes'].includes(
        defaults[DNS_MANAGER_CONFIG_ALLOW_CUSTOMER_ZONES]?.trim().toLowerCase() ?? '',
      ),
    };
  }

  private parseLimit(raw: string | undefined, fallback: number, max: number): number {
    const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;

    return Number.isFinite(parsed) && parsed >= 0 ? Math.min(parsed, max) : fallback;
  }

  private parseAccess(raw: string | undefined | null, fallback: DnsGrantAccess): DnsGrantAccess {
    return (DNS_GRANT_ACCESS_MODES as readonly string[]).includes(raw ?? '') ? (raw as DnsGrantAccess) : fallback;
  }

  private toGrantView(grant: DnsZoneGrantEntity, asAdmin: boolean): DnsGrantView {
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
      writable: asAdmin || grant.access === 'write',
      origin: grant.origin,
      zone: {
        id: zone.id,
        name: zone.name,
        kind: zone.kind,
        status: zone.status,
        nameservers: zone.nameservers ?? [],
        providerType: zone.providerType,
      },
      createdAt: grant.createdAt,
    };
  }

  private toRecordView(record: DnsProviderRecord, ctx: GrantContext, owned?: DnsOwnedRecordEntity): DnsRecordView {
    return {
      id: record.id,
      type: record.type,
      name: record.name,
      relativeName: toRelativeRecordName(record.name, ctx.root),
      content: record.content,
      ttl: record.ttl,
      priority: record.priority ?? null,
      proxied: record.proxied ?? null,
      protected: this.isProtected(record, ctx) || !this.isTypeManageable(record.type, ctx),
      owner: owned ? this.ownerOf(owned.ownerModule) : null,
    };
  }

  private publishRecord(
    type: 'dns_zone.record.created' | 'dns_zone.record.updated' | 'dns_zone.record.deleted',
    ctx: GrantContext,
    record: DnsProviderRecord,
  ): void {
    this.notifications.publishDnsRecord(type, {
      subscriptionId: ctx.subscription.id,
      grantId: ctx.grant.id,
      zoneId: ctx.zone.id,
      recordId: record.id,
      recordType: record.type,
      name: record.name,
      actor: ctx.asAdmin ? 'admin' : 'customer',
    });
  }
}
