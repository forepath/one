import {
  getProvisioningCredentials,
  hasCompleteProviderCredentials,
  isStrictProviderDefaults,
  normalizeStoredProviderDefaults,
  PROVIDER_CREDENTIALS,
  type ProviderCredentialsApi,
  resolvePlanAllowedProviders,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, NotFoundException } from '@nestjs/common';

import type { DomainCheckDto } from '../dto/domain-manager.dto';
import { DomainsRepository } from '../repositories/domains.repository';
import type { DomainPlan, DomainTldOffer } from '../types/domain-services.types';
import type {
  ConnectableDomainView,
  DomainCheckView,
  DomainPlanView,
  DomainTldView,
} from '../types/domain-views.types';
import { toDomainHttpException } from '../utils/domain-errors.utils';
import { displayDomainName, normalizeDomainName } from '../utils/domain-name.utils';

import { DomainRegistrarsService } from './domain-registrars.service';
import { DomainTldsService } from './domain-tlds.service';

/** What can be ordered: endings of the plans, free names and domains of own registrar accounts. */
@Injectable()
export class DomainSearchService {
  constructor(
    private readonly domains: DomainsRepository,
    private readonly registrars: DomainRegistrarsService,
    private readonly tlds: DomainTldsService,
    @Inject(PROVIDER_CREDENTIALS) private readonly cloudCredentials: ProviderCredentialsApi,
  ) {}

  async listPlans(): Promise<DomainPlanView[]> {
    return (await this.tlds.domainPlans()).map(({ id, name }) => ({ id, name }));
  }

  /** TLDs of a plan; with an own account the ones of its registrar. */
  async listTlds(planId: string): Promise<DomainTldView[]> {
    const grouped = new Map<string, DomainTldView>();

    for (const offer of await this.tlds.offersOfPlan(await this.requirePlan(planId))) {
      const view = grouped.get(offer.tld) ?? { tld: offer.tld, registrars: [] };

      view.registrars.push({
        id: offer.providerId,
        name: this.registrars.displayName(offer.providerId),
        capabilities: offer.capabilities,
        contactFields: offer.contactFields,
      });
      grouped.set(offer.tld, view);
    }

    return [...grouped.values()].sort((a, b) => a.tld.localeCompare(b.tld));
  }

  async check(userId: string, dto: DomainCheckDto): Promise<DomainCheckView[]> {
    const plan = await this.requirePlan(dto.planId);
    const account = dto.customerCloudAccountId ? await this.ownAccount(userId, dto.customerCloudAccountId) : null;
    const results: DomainCheckView[] = [];

    for (const raw of dto.names) results.push(await this.checkName(plan, raw, account));

    return results;
  }

  /** Domains of an own registrar account that can still be connected. */
  async listConnectable(userId: string, accountId: string): Promise<ConnectableDomainView[]> {
    const { providerId, defaults } = await this.ownAccount(userId, accountId);
    const remote = await this.guard(() =>
      this.registrars.api(providerId).listDomains(getProvisioningCredentials(providerId, defaults)),
    );
    const free: ConnectableDomainView[] = [];

    for (const domain of remote) {
      if (domain.status === 'active' && !(await this.domains.findLiveByName(domain.name))) {
        free.push({ name: domain.name, expiresAt: domain.expiresAt?.toISOString() ?? null });
      }
    }

    return free;
  }

  private async checkName(
    plan: DomainPlan,
    raw: string,
    account: { providerId: string; defaults: Record<string, string> } | null,
  ): Promise<DomainCheckView> {
    const name = normalizeDomainName(raw);

    if (!name) {
      return { name: raw.slice(0, 253), displayName: raw.slice(0, 253), availability: 'invalid', registrar: null };
    }

    const view = { name, displayName: displayDomainName(name) };
    const serviceTypeDefaults = normalizeStoredProviderDefaults(plan.serviceType?.providerDefaults);
    const allowed = plan.serviceType ? resolvePlanAllowedProviders(plan, plan.serviceType) : [];
    const sources = (account ? allowed.filter((id) => id === account.providerId) : allowed).map((providerId) => ({
      providerId,
      defaults: account?.defaults ?? serviceTypeDefaults,
    }));
    const offers: Array<{ offer: DomainTldOffer; defaults: Record<string, string> }> = [];

    for (const { providerId, defaults } of sources) {
      if (!isStrictProviderDefaults(defaults) && !hasCompleteProviderCredentials(providerId, defaults)) continue;

      const offer = await this.guard(() => this.tlds.offerFor(plan, providerId, name, defaults));

      if (offer) offers.push({ offer, defaults });
    }

    const best = offers.sort((a, b) => (a.offer.renew ?? Infinity) - (b.offer.renew ?? Infinity))[0];

    if (!best) return { ...view, availability: 'unsupported', registrar: null };

    const { providerId } = best.offer;

    return {
      ...view,
      registrar: { id: providerId, name: this.registrars.displayName(providerId) },
      availability: await this.registrars
        .api(providerId)
        .checkAvailability(name, getProvisioningCredentials(providerId, best.defaults))
        .catch(() => 'unknown' as const),
    };
  }

  private async requirePlan(planId: string): Promise<DomainPlan> {
    const plan = (await this.tlds.domainPlans()).find((entry) => entry.id === planId);

    if (!plan) throw new NotFoundException(`Service plan ${planId} not found`);

    return plan;
  }

  private async ownAccount(
    userId: string,
    accountId: string,
  ): Promise<{ providerId: string; defaults: Record<string, string> }> {
    const account = await this.cloudCredentials.accountOf({ customerCloudAccountId: accountId }).catch(() => null);

    if (
      !account ||
      account.userId !== userId ||
      !account.isActive ||
      !this.registrars.ids().includes(account.providerId)
    ) {
      throw new NotFoundException('Registrar account not found');
    }

    return {
      providerId: account.providerId,
      defaults: await this.cloudCredentials.providerDefaultsFor({ customerCloudAccountId: accountId }),
    };
  }

  private async guard<T>(run: () => Promise<T>): Promise<T> {
    try {
      return await run();
    } catch (error) {
      throw toDomainHttpException(error);
    }
  }
}
