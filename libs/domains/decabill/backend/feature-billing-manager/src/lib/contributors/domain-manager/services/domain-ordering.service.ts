import { BadRequestException, Injectable } from '@nestjs/common';

import type { ServicePlanEntity } from '../../../entities/service-plan.entity';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import type {
  AddonCatalogOffer,
  AddonInfrastructurePrice,
  AddonOrderContext,
  AddonOrdering,
} from '../../../services/addon-module-registry.service';
import { isUniqueConstraintViolation } from '../../../utils/postgres-unique-violation.util';
import {
  getProvisioningCredentials,
  hasCompleteProviderCredentials,
  normalizeStoredProviderDefaults,
} from '../../../utils/provider-env-defaults.utils';
import { DnsManagerModuleApi } from '../../dns-manager/services/dns-manager-module-api.service';
import type { RegistrarAvailability } from '../../shared/domain-registrar.types';
import {
  DOMAIN_ACTIONS,
  DOMAIN_CONFIG,
  MAX_DOMAIN_NAMESERVERS,
  type DomainAction,
  type DomainNameserverMode,
} from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainsRepository } from '../repositories/domains.repository';
import { HOUR_MS, isPaidByNextPeriod } from '../utils/domain-dates.utils';
import { domainBadRequest, domainConflict, toDomainHttpException } from '../utils/domain-errors.utils';
import { displayDomainName, normalizeDomainName, normalizeNameservers } from '../utils/domain-name.utils';

import { DomainContactsService } from './domain-contacts.service';
import { DomainRegistrarsService } from './domain-registrars.service';
import { DomainTldsService, type DomainTldOffer } from './domain-tlds.service';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Checks domain orders and reserves the name (see {@link AddonOrdering}). */
@Injectable()
export class DomainOrderingService implements AddonOrdering {
  readonly secretConfigKeys = [DOMAIN_CONFIG.authCode];

  constructor(
    private readonly tlds: DomainTldsService,
    private readonly contacts: DomainContactsService,
    private readonly registrars: DomainRegistrarsService,
    private readonly domains: DomainsRepository,
    private readonly subscriptions: SubscriptionsRepository,
    private readonly dns: DnsManagerModuleApi,
  ) {}

  /** The cheapest registrar (by renewal) that can do what was ordered. */
  async chooseProvider(
    plan: ServicePlanEntity,
    providers: string[],
    config: Record<string, unknown>,
  ): Promise<string | null> {
    const name = normalizeDomainName(text(config, DOMAIN_CONFIG.domain));

    // With an own account the account decides; the first provider would only be a guess.
    if (!name || config['customerCloudAccountId']) return null;

    const action = actionOf(config);
    const defaults = normalizeStoredProviderDefaults(plan.serviceType?.providerDefaults);
    const offers: DomainTldOffer[] = [];

    for (const providerId of providers) {
      if (!hasCompleteProviderCredentials(providerId, defaults)) continue;

      const offer = await this.tlds.offerFor(plan, providerId, name, defaults);

      if (offer && supports(offer, action)) offers.push(offer);
    }

    offers.sort((a, b) => (a.renew ?? Infinity) - (b.renew ?? Infinity));

    return offers[0]?.providerId ?? null;
  }

  /** Endings of the plan, each at the registrar an order would go to (cheapest renewal). */
  async listOffers(plan: ServicePlanEntity, providers: string[]): Promise<AddonCatalogOffer[]> {
    const offers = (await this.tlds.offersOfPlan(plan, providers))
      .filter((offer) => offer.renew !== null)
      .sort((a, b) => Number(a.renew) - Number(b.renew));
    const endings = new Map<string, Record<string, AddonInfrastructurePrice>>();

    for (const offer of offers) {
      const prices = endings.get(offer.tld) ?? {};

      for (const action of ['register', 'transfer'] as const) {
        const price = supports(offer, action) ? this.tlds.priceOf(offer, action) : null;

        if (price) prices[action] ??= price;
      }

      endings.set(offer.tld, prices);
    }

    return [...endings].map(([name, prices]) => ({ name, prices }));
  }

  async price(ctx: AddonOrderContext): Promise<AddonInfrastructurePrice | null> {
    const name = normalizeDomainName(text(ctx.config, DOMAIN_CONFIG.domain));

    if (!name) return null;

    const offer = await this.tlds.offerFor(ctx.plan, ctx.provider, name, ctx.providerDefaults);

    return offer ? this.tlds.priceOf(offer, actionOf(ctx.config)) : null;
  }

  async prepare(ctx: AddonOrderContext) {
    const userId = ctx.userId ?? '';
    const ownAccount = ctx.customerCloudAccountId !== null;
    const name = normalizeDomainName(text(ctx.config, DOMAIN_CONFIG.domain));
    const action = actionOf(ctx.config);

    if (!name) throw domainBadRequest('invalidName', 'Enter a valid domain name');

    const offer = await this.tlds.offerFor(ctx.plan, ctx.provider, name, ctx.providerDefaults);

    if (!offer) throw domainBadRequest('tldNotOffered', 'This domain ending is not offered');

    if (!supports(offer, action)) throw domainBadRequest('notSupported', 'The registrar does not support this');

    const existing = await this.domains.findLiveByName(name);
    const continued = existing !== null && action === 'connect' && isContinuation(existing, { userId, ...ctx });

    if (existing && !continued) throw domainConflict('alreadyManaged', 'This domain is already managed');

    // Whoever could connect a name in the operator's account would get the domain of another customer.
    if (action === 'connect' && !ownAccount && !continued) {
      throw domainBadRequest('accountRequired', 'Existing domains can only be connected from an own registrar account');
    }

    const contactIds = [
      contactId(ctx.config, DOMAIN_CONFIG.ownerContactId),
      contactId(ctx.config, DOMAIN_CONFIG.adminContactId),
      contactId(ctx.config, DOMAIN_CONFIG.techContactId),
      contactId(ctx.config, DOMAIN_CONFIG.billingContactId),
    ];

    if (action !== 'connect' && !contactIds[0]) {
      throw domainBadRequest('contactRequired', 'Choose the owner of the domain');
    }

    await this.contacts.assertUsable(userId, contactIds, action === 'connect' ? [] : offer.contactFields);

    const authCode = text(ctx.config, DOMAIN_CONFIG.authCode);

    if (action === 'transfer' && !authCode) {
      throw domainBadRequest('authCodeRequired', 'The transfer code (auth code) is required');
    }

    const nameservers = this.nameserversOf(ctx.config, offer);
    const dnsAccountId = nameservers.length === 0 ? contactId(ctx.config, DOMAIN_CONFIG.dnsAccountId) : null;

    if (nameservers.length === 0) await this.dns.assertDnsAccount(userId, ctx.plan.id, dnsAccountId);

    await this.assertOrderable(ctx, name, action);

    const price = this.tlds.priceOf(offer, action);

    if (!ownAccount && ctx.plan.autoRecalculatePriceDaily === true && !price) {
      throw domainBadRequest('priceUnavailable', 'There is no price for this domain at the moment');
    }

    // Unknown keys of the request never reach the stored configuration under a domain name.
    const config: Record<string, unknown> = {
      ...Object.fromEntries(Object.values(DOMAIN_CONFIG).map((key) => [key, undefined])),
      [DOMAIN_CONFIG.domain]: name,
      [DOMAIN_CONFIG.action]: action,
      [DOMAIN_CONFIG.ownerContactId]: contactIds[0] ?? undefined,
      [DOMAIN_CONFIG.adminContactId]: contactIds[1] ?? undefined,
      [DOMAIN_CONFIG.techContactId]: contactIds[2] ?? undefined,
      [DOMAIN_CONFIG.billingContactId]: contactIds[3] ?? undefined,
      ...(action === 'transfer' ? { [DOMAIN_CONFIG.authCode]: authCode } : {}),
      ...(nameservers.length > 0 ? { [DOMAIN_CONFIG.nameservers]: nameservers } : {}),
      ...(dnsAccountId ? { [DOMAIN_CONFIG.dnsAccountId]: dnsAccountId } : {}),
      [DOMAIN_CONFIG.privacy]: offer.capabilities.privacy && isTrue(ctx.config[DOMAIN_CONFIG.privacy]),
    };

    return { config, price };
  }

  async reserve(ctx: {
    userId: string;
    subscriptionId: string;
    itemId: string;
    provider: string;
    customerCloudAccountId: string | null;
    config: Record<string, unknown>;
  }): Promise<{ displayName: string }> {
    const { config } = ctx;
    const name = text(config, DOMAIN_CONFIG.domain);
    const nameservers = normalizeNameservers(config[DOMAIN_CONFIG.nameservers]) ?? [];
    const nameserverMode: DomainNameserverMode = nameservers.length > 0 ? 'external' : 'zone';
    const existing = await this.domains.findLiveByName(name);

    // The new contract takes over a domain whose old one is over (checked again: only the customer's own).
    if (existing && actionOf(config) === 'connect' && isContinuation(existing, ctx)) {
      await this.domains.update(existing, { status: 'ended', endedAt: new Date() });
    }

    try {
      await this.domains.create({
        userId: ctx.userId,
        subscriptionId: ctx.subscriptionId,
        subscriptionItemId: ctx.itemId,
        name,
        tld: name.slice(name.indexOf('.') + 1),
        providerId: ctx.provider,
        customerCloudAccountId: ctx.customerCloudAccountId,
        action: actionOf(config),
        status: 'ordered',
        // Provisioning starts it, which may wait for a confirmation; the job only cleans up what never started.
        nextCheckAt: new Date(Date.now() + HOUR_MS),
        ownerContactId: contactId(config, DOMAIN_CONFIG.ownerContactId),
        adminContactId: contactId(config, DOMAIN_CONFIG.adminContactId),
        techContactId: contactId(config, DOMAIN_CONFIG.techContactId),
        billingContactId: contactId(config, DOMAIN_CONFIG.billingContactId),
        nameserverMode,
        nameservers,
        zoneState: nameserverMode === 'zone' ? 'pending' : 'none',
        customerDnsAccountId: contactId(config, DOMAIN_CONFIG.dnsAccountId),
        privacy: config[DOMAIN_CONFIG.privacy] === true,
        dsRecords: [],
        authCode: text(config, DOMAIN_CONFIG.authCode) || null,
      });
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw domainConflict('alreadyManaged', 'This domain is already managed');
      }

      throw error;
    }

    return { displayName: displayDomainName(name) };
  }

  async isNextPeriodCommitted(subscriptionId: string): Promise<boolean> {
    const domain = await this.domains.findBySubscription(subscriptionId);

    // In an own account the platform paid nothing.
    if (!domain?.renewedUntil || domain.customerCloudAccountId) return false;

    const subscription = await this.subscriptions.findByIdOrThrow(subscriptionId);

    return isPaidByNextPeriod(domain.renewedUntil, subscription.currentPeriodEnd);
  }

  /** Asks the registrar whether the order can work. */
  private async assertOrderable(ctx: AddonOrderContext, name: string, action: DomainAction): Promise<void> {
    const api = this.registrars.api(ctx.provider);
    const credentials = getProvisioningCredentials(ctx.provider, ctx.providerDefaults);
    let availability: RegistrarAvailability;

    try {
      if (action === 'connect') {
        if (!(await api.getDomain(name, credentials))) {
          throw domainBadRequest('notInAccount', 'The domain is not in this registrar account');
        }

        return;
      }

      availability = await api.checkAvailability(name, credentials);
    } catch (error) {
      throw toDomainHttpException(error, ctx.customerCloudAccountId === null);
    }

    if (action === 'transfer') {
      if (availability === 'available') {
        throw domainBadRequest('notAvailable', 'The domain is not registered yet and cannot be transferred');
      }

      return;
    }

    if (availability === 'premium') throw domainBadRequest('premium', 'Premium domains are not offered');

    if (availability !== 'available') {
      throw domainBadRequest('notAvailable', 'The domain is not available', { availability });
    }
  }

  private nameserversOf(config: Record<string, unknown>, offer: DomainTldOffer): string[] {
    const names = normalizeNameservers(config[DOMAIN_CONFIG.nameservers]);

    if (!names || names.length === 1 || names.length > MAX_DOMAIN_NAMESERVERS) {
      throw new BadRequestException(`Enter 2 to ${MAX_DOMAIN_NAMESERVERS} valid nameservers`);
    }

    if (names.length > 0 && !offer.capabilities.nameservers) {
      throw domainBadRequest('notSupported', 'The registrar only works with its own nameservers');
    }

    return names;
  }
}

/** The customer continues a domain that still runs although its contract ended. */
function isContinuation(
  domain: DomainEntity,
  order: { userId: string; provider: string; customerCloudAccountId: string | null },
): boolean {
  return (
    domain.contractEndedAt !== null &&
    domain.userId === order.userId &&
    domain.providerId === order.provider &&
    domain.customerCloudAccountId === order.customerCloudAccountId
  );
}

function supports(offer: DomainTldOffer, action: DomainAction): boolean {
  return action === 'connect' || (action === 'register' ? offer.capabilities.register : offer.capabilities.transferIn);
}

function text(config: Record<string, unknown>, key: string): string {
  const value = config[key];

  return typeof value === 'string' ? value.trim() : '';
}

function actionOf(config: Record<string, unknown>): DomainAction {
  const value = text(config, DOMAIN_CONFIG.action);

  return DOMAIN_ACTIONS.find((action) => action === value) ?? 'register';
}

function contactId(config: Record<string, unknown>, key: string): string | null {
  const value = text(config, key);

  if (value && !UUID_PATTERN.test(value)) throw new BadRequestException(`${key} must be a UUID`);

  return value || null;
}

function isTrue(value: unknown): boolean {
  return value === true || value === 'true';
}
