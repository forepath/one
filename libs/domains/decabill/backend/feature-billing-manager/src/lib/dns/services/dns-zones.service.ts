import { UsersRepository } from '@forepath/identity/backend';
import { BadRequestException, ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { BillingNotificationPublisher } from '../../notifications/billing-notification.publisher';
import { ServicePlansRepository } from '../../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../../repositories/subscription-items.repository';
import { DNS_LABEL_MODES, type DnsLabelMode, type DnsZoneKind } from '../constants/dns.constants';
import type { DnsZoneEntity } from '../entities/dns-zone.entity';
import { DnsProviderFactory } from '../providers/dns-provider.factory';
import type { DnsProvider } from '../providers/dns-provider.interface';
import { DnsZoneGrantsRepository } from '../repositories/dns-zone-grants.repository';
import { DnsZonesRepository, type DnsZoneListFilter } from '../repositories/dns-zones.repository';
import { ServicePlanDnsZonesRepository } from '../repositories/service-plan-dns-zones.repository';
import { toDnsHttpException } from '../utils/dns-errors.utils';
import { normalizeZoneName } from '../utils/dns-name.utils';

export interface CreateDnsZoneInput {
  name: string;
  kind: DnsZoneKind;
  providerType?: string;
  /** Existing zone at the provider; omitted: looked up by name, or created (`createAtProvider`). */
  providerZoneRef?: string;
  createAtProvider?: boolean;
  isServiceHostnameZone?: boolean;
  allowCustomerSubdomains?: boolean;
  ownerUserId?: string | null;
  description?: string | null;
}

export interface UpdateDnsZoneInput {
  providerZoneRef?: string;
  isServiceHostnameZone?: boolean;
  allowCustomerSubdomains?: boolean;
  ownerUserId?: string | null;
  description?: string | null;
}

export interface DnsZonePlanOfferInput {
  planId: string;
  labelMode: DnsLabelMode;
}

export interface DnsPlanZoneOfferInput {
  zoneId: string;
  labelMode: DnsLabelMode;
}

export interface DnsProviderSummary {
  type: string;
  displayName: string;
  configured: boolean;
  isDefault: boolean;
  capabilities: { recordTypes: string[]; zoneCreation: boolean; proxied: boolean };
}

/** Administration of DNS zones (platform and customer) and their plan offers. */
@Injectable()
export class DnsZonesService {
  private readonly logger = new Logger(DnsZonesService.name);

  constructor(
    private readonly zonesRepository: DnsZonesRepository,
    private readonly grantsRepository: DnsZoneGrantsRepository,
    private readonly planZonesRepository: ServicePlanDnsZonesRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly subscriptionItemsRepository: SubscriptionItemsRepository,
    private readonly usersRepository: UsersRepository,
    private readonly providerFactory: DnsProviderFactory,
    private readonly notifications: BillingNotificationPublisher,
  ) {}

  listProviders(): DnsProviderSummary[] {
    const defaultType = this.providerFactory.resolveDefaultType();

    return this.providerFactory.list().map((provider) => {
      const capabilities = provider.getCapabilities();

      return {
        type: provider.getType(),
        displayName: provider.getDisplayName(),
        configured: provider.isConfigured(),
        isDefault: provider.getType() === defaultType,
        capabilities: {
          recordTypes: [...capabilities.recordTypes],
          zoneCreation: capabilities.zoneCreation,
          proxied: capabilities.proxied,
        },
      };
    });
  }

  async list(filter: DnsZoneListFilter = {}): Promise<DnsZoneEntity[]> {
    return await this.zonesRepository.findAll(filter);
  }

  async get(id: string): Promise<DnsZoneEntity> {
    return await this.zonesRepository.findByIdOrThrow(id);
  }

  async create(input: CreateDnsZoneInput, options: { publish?: boolean } = {}): Promise<DnsZoneEntity> {
    const name = normalizeZoneName(input.name);

    if (!name) {
      throw new BadRequestException('Invalid zone name');
    }

    if (await this.zonesRepository.findByName(name)) {
      throw new ConflictException(`The zone ${name} already exists`);
    }

    const kind = input.kind;
    const providerType = input.providerType?.trim() || this.providerFactory.resolveDefaultType();
    const provider = this.requireConfiguredProvider(providerType);

    this.assertKindFlags(kind, input.isServiceHostnameZone, input.allowCustomerSubdomains);
    const ownerUserId = await this.resolveOwner(kind, input.ownerUserId);
    const remote = await this.resolveRemoteZone(provider, name, input.providerZoneRef, input.createAtProvider === true);

    if (input.isServiceHostnameZone) {
      await this.zonesRepository.clearServiceHostnameFlag();
    }

    const zone = await this.zonesRepository.create({
      name,
      kind,
      providerType,
      providerZoneRef: remote.ref,
      status: remote.status,
      nameservers: remote.nameservers,
      isServiceHostnameZone: input.isServiceHostnameZone === true,
      allowCustomerSubdomains: input.allowCustomerSubdomains === true,
      ownerUserId,
      createdAtProvider: remote.created,
      description: input.description?.trim() || null,
      lastVerifiedAt: new Date(),
    });

    if (options.publish !== false) {
      this.notifications.publishDnsZone('dns_zone.created', zone);
    }

    return zone;
  }

  async update(id: string, input: UpdateDnsZoneInput): Promise<DnsZoneEntity> {
    const zone = await this.zonesRepository.findByIdOrThrow(id);
    const isServiceHostnameZone = input.isServiceHostnameZone ?? zone.isServiceHostnameZone;
    const allowCustomerSubdomains = input.allowCustomerSubdomains ?? zone.allowCustomerSubdomains;

    this.assertKindFlags(zone.kind, isServiceHostnameZone, allowCustomerSubdomains);

    if (input.providerZoneRef !== undefined && input.providerZoneRef.trim() !== zone.providerZoneRef) {
      const provider = this.requireConfiguredProvider(zone.providerType);
      const remote = await this.resolveRemoteZone(provider, zone.name, input.providerZoneRef, false);

      zone.providerZoneRef = remote.ref;
      zone.status = remote.status;
      zone.nameservers = remote.nameservers;
      zone.createdAtProvider = false;
      zone.lastVerifiedAt = new Date();
    }

    if (input.ownerUserId !== undefined) {
      zone.ownerUserId = await this.resolveOwner(zone.kind, input.ownerUserId);
    }

    if (input.description !== undefined) {
      zone.description = input.description?.trim() || null;
    }

    if (allowCustomerSubdomains === false && zone.allowCustomerSubdomains) {
      // Offers of a zone that no longer allows subdomains are removed (existing grants stay).
      await this.planZonesRepository.deleteByZoneId(zone.id);
    }

    if (isServiceHostnameZone && !zone.isServiceHostnameZone) {
      await this.zonesRepository.clearServiceHostnameFlag(zone.id);
    }

    zone.isServiceHostnameZone = isServiceHostnameZone;
    zone.allowCustomerSubdomains = allowCustomerSubdomains;

    const saved = await this.zonesRepository.save(zone);

    this.notifications.publishDnsZone('dns_zone.updated', saved);

    return saved;
  }

  /** Refreshes status and nameservers from the provider. */
  async verify(id: string): Promise<DnsZoneEntity> {
    const zone = await this.zonesRepository.findByIdOrThrow(id);

    return await this.refreshFromProvider(zone);
  }

  async refreshFromProvider(zone: DnsZoneEntity): Promise<DnsZoneEntity> {
    const provider = this.requireConfiguredProvider(zone.providerType);
    let remote;

    try {
      remote = await provider.getZone(zone.providerZoneRef);
    } catch (error) {
      throw toDnsHttpException(error);
    }

    zone.status = remote ? remote.status : 'error';
    zone.nameservers = remote?.nameservers ?? zone.nameservers;
    zone.lastVerifiedAt = new Date();

    const saved = await this.zonesRepository.save(zone);

    this.notifications.publishDnsZone('dns_zone.verified', saved);

    return saved;
  }

  /**
   * Deletes a zone. Refused while services hold grants on it or service hostnames live in it. `deleteAtProvider`
   * also removes it at the provider (only zones Decabill created there).
   */
  async delete(id: string, options: { deleteAtProvider?: boolean } = {}): Promise<void> {
    const zone = await this.zonesRepository.findByIdOrThrow(id);
    const grants = await this.grantsRepository.findByZoneId(zone.id);

    if (grants.length > 0) {
      throw new ConflictException('The zone is still granted to services; remove the grants first');
    }

    if ((await this.subscriptionItemsRepository.countByDnsZoneId(zone.id)) > 0) {
      throw new ConflictException('Service host names still live in this zone');
    }

    if (options.deleteAtProvider) {
      if (!zone.createdAtProvider) {
        throw new BadRequestException('Only zones created by Decabill can be deleted at the provider');
      }

      await this.deleteAtProvider(zone);
    }

    await this.zonesRepository.delete(zone.id);
    this.notifications.publishDnsZone('dns_zone.deleted', zone);
  }

  async deleteAtProvider(zone: DnsZoneEntity): Promise<void> {
    const provider = this.requireConfiguredProvider(zone.providerType);

    if (!provider.deleteZone) {
      throw new BadRequestException(`${provider.getDisplayName()} cannot delete zones`);
    }

    try {
      await provider.deleteZone(zone.providerZoneRef);
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }

  async getPlanOffers(
    zoneId: string,
  ): Promise<Array<{ planId: string; planName: string | null; labelMode: DnsLabelMode }>> {
    await this.zonesRepository.findByIdOrThrow(zoneId);
    const rows = await this.planZonesRepository.findByZoneId(zoneId);

    return rows.map((row) => ({ planId: row.planId, planName: row.plan?.name ?? null, labelMode: row.labelMode }));
  }

  async setPlanOffers(
    zoneId: string,
    offers: DnsZonePlanOfferInput[],
  ): Promise<Array<{ planId: string; planName: string | null; labelMode: DnsLabelMode }>> {
    const zone = await this.zonesRepository.findByIdOrThrow(zoneId);

    if (offers.length > 0 && (zone.kind !== 'platform' || !zone.allowCustomerSubdomains)) {
      throw new BadRequestException('Only platform zones that allow customer subdomains can be offered in plans');
    }

    const seen = new Set<string>();

    for (const offer of offers) {
      if (!(DNS_LABEL_MODES as readonly string[]).includes(offer.labelMode)) {
        throw new BadRequestException(`Invalid label mode: ${offer.labelMode}`);
      }

      if (seen.has(offer.planId)) {
        throw new BadRequestException('A plan may only be listed once');
      }

      seen.add(offer.planId);
      // Tenant-filtered: plans of other tenants are "not found".
      await this.servicePlansRepository.findByIdOrThrow(offer.planId);
    }

    await this.planZonesRepository.replaceForZone(
      zoneId,
      offers.map((offer) => ({ planId: offer.planId, labelMode: offer.labelMode })),
    );
    this.notifications.publishDnsZone('dns_zone.updated', zone);

    return await this.getPlanOffers(zoneId);
  }

  /** The way back of {@link getPlanOffers}: the zones one plan offers. */
  async getPlanZoneOffers(
    planId: string,
  ): Promise<Array<{ zoneId: string; zoneName: string | null; labelMode: DnsLabelMode }>> {
    // Tenant-filtered: plans of other tenants are "not found".
    await this.servicePlansRepository.findByIdOrThrow(planId);
    const rows = await this.planZonesRepository.findByPlanId(planId);

    return rows.map((row) => ({ zoneId: row.zoneId, zoneName: row.zone?.name ?? null, labelMode: row.labelMode }));
  }

  /** Replaces the zones one plan offers; same eligibility as {@link setPlanOffers} (platform + subdomains allowed). */
  async setPlanZoneOffers(
    planId: string,
    offers: DnsPlanZoneOfferInput[],
  ): Promise<Array<{ zoneId: string; zoneName: string | null; labelMode: DnsLabelMode }>> {
    await this.servicePlansRepository.findByIdOrThrow(planId);
    const seen = new Set<string>();

    for (const offer of offers) {
      if (!(DNS_LABEL_MODES as readonly string[]).includes(offer.labelMode)) {
        throw new BadRequestException(`Invalid label mode: ${offer.labelMode}`);
      }

      if (seen.has(offer.zoneId)) {
        throw new BadRequestException('A zone may only be listed once');
      }

      seen.add(offer.zoneId);
    }

    // Tenant-filtered: zones of other tenants are "not found".
    const zones = new Map((await this.zonesRepository.findByIds([...seen])).map((zone) => [zone.id, zone]));

    for (const zoneId of seen) {
      const zone = zones.get(zoneId);

      if (!zone) {
        throw new NotFoundException(`DNS zone ${zoneId} not found`);
      }

      if (zone.kind !== 'platform' || !zone.allowCustomerSubdomains) {
        throw new BadRequestException('Only platform zones that allow customer subdomains can be offered in plans');
      }
    }

    const previousZoneIds = (await this.planZonesRepository.findByPlanId(planId)).map((row) => row.zoneId);

    await this.planZonesRepository.replaceForPlan(
      planId,
      offers.map((offer) => ({ zoneId: offer.zoneId, labelMode: offer.labelMode })),
    );

    // Same event as the zone-side edit, for every zone whose plan offers changed (added, kept or removed).
    const removed = await this.zonesRepository.findByIds(previousZoneIds.filter((id) => !seen.has(id)));

    for (const zone of [...zones.values(), ...removed]) {
      this.notifications.publishDnsZone('dns_zone.updated', zone);
    }

    return await this.getPlanZoneOffers(planId);
  }

  requireProviderOrNull(type: string): DnsProvider | null {
    return this.providerFactory.findProvider(type);
  }

  defaultProviderType(): string {
    return this.providerFactory.resolveDefaultType();
  }

  requireConfiguredProvider(type: string): DnsProvider {
    const provider = this.providerFactory.findProvider(type);

    if (!provider) {
      throw new BadRequestException(`Unknown DNS provider: ${type}`);
    }

    if (!provider.isConfigured()) {
      throw new BadRequestException(`The DNS provider ${provider.getDisplayName()} is not configured`);
    }

    return provider;
  }

  private assertKindFlags(kind: DnsZoneKind, hostnameZone?: boolean, subdomains?: boolean): void {
    if (kind !== 'platform' && kind !== 'customer') {
      throw new BadRequestException('Invalid zone kind');
    }

    if (kind === 'customer' && (hostnameZone || subdomains)) {
      throw new BadRequestException('Customer zones cannot host service host names or customer subdomains');
    }
  }

  private async resolveOwner(kind: DnsZoneKind, ownerUserId: string | null | undefined): Promise<string | null> {
    if (kind !== 'customer' || !ownerUserId) {
      return null;
    }

    const user = await this.usersRepository.findByIdForTenant(ownerUserId);

    if (!user) {
      throw new NotFoundException('Owner not found');
    }

    return user.id;
  }

  private async resolveRemoteZone(
    provider: DnsProvider,
    name: string,
    rawRef: string | undefined,
    createAtProvider: boolean,
  ): Promise<{ ref: string; status: DnsZoneEntity['status']; nameservers: string[]; created: boolean }> {
    const ref = rawRef?.trim();

    try {
      if (ref) {
        if (!provider.isValidZoneRef(ref)) {
          throw new BadRequestException(`Invalid ${provider.getDisplayName()} zone reference`);
        }

        const remote = await provider.getZone(ref);

        if (!remote) {
          throw new BadRequestException(`The zone reference was not found at ${provider.getDisplayName()}`);
        }

        // Never bind a name to a different zone of the provider account.
        if (remote.name !== name) {
          throw new BadRequestException(`The zone reference belongs to ${remote.name}, not ${name}`);
        }

        return { ref: remote.ref, status: remote.status, nameservers: remote.nameservers, created: false };
      }

      const existing = provider.findZoneByName ? await provider.findZoneByName(name) : null;

      if (existing) {
        return { ref: existing.ref, status: existing.status, nameservers: existing.nameservers, created: false };
      }

      if (!createAtProvider) {
        throw new BadRequestException(`The zone ${name} does not exist at ${provider.getDisplayName()}`);
      }

      if (!provider.getCapabilities().zoneCreation || !provider.createZone) {
        throw new BadRequestException(`${provider.getDisplayName()} cannot create zones`);
      }

      const created = await provider.createZone(name);

      this.logger.log(`Created DNS zone ${name} at ${provider.getDisplayName()}`);

      return { ref: created.ref, status: created.status, nameservers: created.nameservers, created: true };
    } catch (error) {
      throw toDnsHttpException(error);
    }
  }
}
