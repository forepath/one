import {
  DNS_ZONE_GRANTS,
  DNS_ZONE_HOSTING,
  DNS_ZONE_OFFERS,
  type DnsGrantAccess,
  type DnsZoneGrantRecord,
  type DnsZoneGrantsApi,
  type DnsZoneHostingApi,
  type DnsZoneOfferRecord,
  type DnsZoneOffersApi,
  type DnsZoneRecord,
  SERVICE_HOSTNAMES,
  type ServiceHostnamesApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
  validateCustomSubdomainLabel,
} from '@forepath/decabill/backend/util-contributor-host';
import { generateHostnameCandidate } from '@forepath/shared/backend/util-hostnames';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { DNS_LABEL_HOLD_MS } from '../constants/dns-manager.constants';
import { DnsLabelHoldsRepository } from '../repositories/dns-label-holds.repository';
import type {
  DnsAccessContext,
  DnsGrantView,
  DnsManagerActor,
  DnsSubdomainSuggestion,
} from '../types/dns-manager.types';
import { toGrantView } from '../utils/dns-grant-view.utils';
import { resolveDnsManagerLimits } from '../utils/dns-manager-limits.utils';

import { DnsAccessService } from './dns-access.service';
import { DnsEventsService } from './dns-events.service';

const MAX_LABEL_ATTEMPTS = 50;

/** Subdomains of the zones that plans offer: chosen or generated, each label only once. */
@Injectable()
export class DnsSubdomainsService {
  constructor(
    private readonly access: DnsAccessService,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(DNS_ZONE_GRANTS) private readonly grants: DnsZoneGrantsApi,
    @Inject(DNS_ZONE_OFFERS) private readonly offers: DnsZoneOffersApi,
    @Inject(DNS_ZONE_HOSTING) private readonly hosting: DnsZoneHostingApi,
    @Inject(SERVICE_HOSTNAMES) private readonly serviceHostnames: ServiceHostnamesApi,
    private readonly labelHolds: DnsLabelHoldsRepository,
    private readonly events: DnsEventsService,
  ) {}

  /** Claims a subdomain of a plan-offered platform zone (customer: label mode of the offer applies). */
  async claimSubdomain(
    subscriptionId: string,
    itemId: string,
    input: { zoneId: string; label?: string | null; generate?: boolean },
    actor: DnsManagerActor,
  ): Promise<DnsGrantView> {
    const ctx = await this.access.assertAccess(subscriptionId, itemId, actor);
    const { zone, labelMode } = await this.requireOffer(ctx, input.zoneId);
    const requested = input.label?.trim().toLowerCase() || null;
    const wantsGenerated = input.generate === true || !requested;

    if (wantsGenerated && labelMode === 'custom') {
      throw new BadRequestException('Choose a subdomain for this zone');
    }

    // A label from "Generate" (held for this service) counts as generated, also in zones without custom labels.
    const hold = requested && !wantsGenerated ? await this.labelHolds.findActive(zone.id, requested) : null;
    const ownHold = hold?.subscriptionId === subscriptionId;

    if (!wantsGenerated && labelMode === 'generated' && !ownHold) {
      throw new BadRequestException('Subdomains of this zone are generated: generate one first');
    }

    await this.assertSubdomainSlot(subscriptionId, ctx);

    const grant = await this.grantSubdomain(ctx, zone, {
      label: wantsGenerated ? null : requested,
      access: ctx.limits.defaultAccess,
      origin: wantsGenerated || ownHold ? 'generated' : 'custom',
    });

    if (ownHold && requested) {
      await this.labelHolds.release(zone.id, requested, subscriptionId);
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
    const ctx = await this.access.assertAccess(subscriptionId, itemId, actor);
    const { zone, labelMode } = await this.requireOffer(ctx, input.zoneId);

    if (labelMode === 'custom') {
      throw new BadRequestException('Choose a subdomain for this zone');
    }

    await this.assertSubdomainSlot(subscriptionId, ctx);

    const label = await this.generateFreeLabel(zone, subscriptionId);
    let expiresAt: Date;

    try {
      ({ expiresAt } = await this.labelHolds.replace({
        zoneId: zone.id,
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

    return { zoneId: zone.id, label, name: `${label}.${zone.name}`, expiresAt: expiresAt.toISOString() };
  }

  /** Add-on activation: one generated subdomain per plan offer in `generated` mode (within the subdomain limit). */
  async provisionForSubscription(subscriptionId: string): Promise<void> {
    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);
    const moduleRow = await this.access.findModuleRow(subscriptionId, { includePending: true });

    if (!moduleRow) {
      return;
    }

    const limits = resolveDnsManagerLimits(moduleRow.addon?.configDefaultValues);
    const offers = await this.offers.findByPlanId(subscription.planId);
    const existing = await this.grants.findBySubscriptionId(subscriptionId);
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

      await this.grantSubdomain(ctx, offer.zone, {
        label: null,
        access: limits.defaultAccess,
        origin: 'generated',
      });
      subdomainCount++;
    }
  }

  /** The caller has checked the access and the limit. Without a label a free one is generated. */
  async grantSubdomain(
    ctx: DnsAccessContext,
    zone: DnsZoneRecord,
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

    let grant: DnsZoneGrantRecord;

    try {
      grant = await this.grants.create({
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

    this.events.publishGrant('dns_zone.grant.created', grant);

    return toGrantView({ ...grant, zone }, this.hosting, ctx.asAdmin);
  }

  private async requireOffer(
    ctx: DnsAccessContext,
    zoneId: string,
  ): Promise<DnsZoneOfferRecord & { readonly zone: DnsZoneRecord }> {
    const offer = await this.offers.findByPlanAndZone(ctx.subscription.planId, zoneId);

    if (!offer?.zone || offer.zone.kind !== 'platform' || !offer.zone.allowCustomerSubdomains) {
      throw new NotFoundException('This zone is not offered for this service');
    }

    return { planId: offer.planId, zoneId: offer.zoneId, labelMode: offer.labelMode, zone: offer.zone };
  }

  /** Free for `subscriptionId`: no grant, no service host name and no live hold of another service. */
  private async isLabelFree(zone: DnsZoneRecord, label: string, subscriptionId: string): Promise<boolean> {
    if (await this.grants.existsByZoneAndLabel(zone.id, label)) {
      return false;
    }

    const hold = await this.labelHolds.findActive(zone.id, label);

    if (hold && hold.subscriptionId !== subscriptionId) {
      return false;
    }

    // Generated service host names live as single labels in the hostname zone.
    if (zone.isServiceHostnameZone && (await this.serviceHostnames.existsByHostname(label))) {
      return false;
    }

    return true;
  }

  private async generateFreeLabel(zone: DnsZoneRecord, subscriptionId: string): Promise<string> {
    for (let attempt = 0; attempt < MAX_LABEL_ATTEMPTS; attempt++) {
      const candidate = generateHostnameCandidate();

      if (await this.isLabelFree(zone, candidate, subscriptionId)) {
        return candidate;
      }
    }

    throw new ConflictException('Could not generate a free subdomain, please retry');
  }

  private async assertSubdomainSlot(subscriptionId: string, ctx: DnsAccessContext): Promise<void> {
    if (ctx.asAdmin) {
      return;
    }

    const count = await this.grants.countBySubscriptionAndScope(subscriptionId, 'subdomain');

    if (count >= ctx.limits.subdomainLimit) {
      throw new BadRequestException(`The subdomain limit of ${ctx.limits.subdomainLimit} is reached`);
    }
  }
}
