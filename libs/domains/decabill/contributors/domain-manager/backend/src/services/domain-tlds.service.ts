import {
  getProvisioningCredentials,
  hasCompleteProviderCredentials,
  isStrictProviderDefaults,
  normalizeStoredProviderDefaults,
  RegistrarError,
  type RegistrarTld,
  PLANS,
  type PlansApi,
  resolvePlanAllowedProviders,
  serviceKindOf,
} from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { DOMAIN_TLD_MAX_AGE_MS, DOMAIN_TLD_MISSING_RETRY_MS } from '../constants/domain-manager.constants';
import { DOMAIN_SETTINGS } from '../constants/domain-manager.settings';
import type { DomainTldEntity } from '../entities/domain-tld.entity';
import { DomainRegistrarStatesRepository } from '../repositories/domain-registrar-states.repository';
import { DomainTldsRepository } from '../repositories/domain-tlds.repository';
import type { DomainPlan, DomainTldOffer } from '../types/domain-services.types';
import { isRegistrableName, planTlds, tldCandidates } from '../utils/domain-name.utils';
import { numberOrNull, priceOf, toNumeric } from '../utils/domain-prices.utils';

import { DomainRegistrarsService } from './domain-registrars.service';

/** Price lists of the registrars, in EUR. Read daily with the operator's credentials. */
@Injectable()
export class DomainTldsService {
  private readonly logger = new Logger(DomainTldsService.name);

  constructor(
    private readonly repository: DomainTldsRepository,
    private readonly registrars: DomainRegistrarsService,
    @Inject(PLANS) private readonly plans: PlansApi,
    private readonly states: DomainRegistrarStatesRepository,
    @Inject(DOMAIN_SETTINGS.token) private readonly settings: SettingsOf<typeof DOMAIN_SETTINGS>,
  ) {}

  /** Active domain plans of the tenant. */
  async domainPlans(): Promise<DomainPlan[]> {
    return (await this.plans.findAllActiveWithServiceType()).filter(
      (plan) => serviceKindOf(plan.serviceType) === 'domain',
    );
  }

  /** TLDs a plan offers, one entry per registrar. */
  async offersOfPlan(plan: DomainPlan, providerIds?: string[]): Promise<DomainTldOffer[]> {
    const allowed = planTlds(plan.providerConfigDefaults);
    const ids = providerIds ?? (plan.serviceType ? resolvePlanAllowedProviders(plan, plan.serviceType) : []);
    const rows = await this.repository.list(ids);

    return await this.toOffers(allowed.length > 0 ? rows.filter((row) => allowed.includes(row.tld)) : rows);
  }

  /**
   * What a registrar offers for a name; null when it (or the plan) does not offer the TLD. With an own account of the
   * customer the operator may have no credentials for the registrar: the account is asked then.
   */
  async offerFor(
    plan: Pick<DomainPlan, 'providerConfigDefaults'>,
    providerId: string,
    name: string,
    providerDefaults?: Record<string, string>,
  ): Promise<DomainTldOffer | null> {
    const allowed = planTlds(plan.providerConfigDefaults);
    const candidates = tldCandidates(name).filter((tld) => allowed.length === 0 || allowed.includes(tld));

    if (candidates.length === 0) return null;

    for (const tld of candidates) {
      const [row] = await this.repository.list([providerId], tld);

      if (row) return isRegistrableName(name, tld) ? ((await this.toOffers([row]))[0] ?? null) : null;
    }

    if (!isStrictProviderDefaults(providerDefaults) || (await this.repository.newest(providerId))) return null;

    const listed = await this.registrars
      .api(providerId)
      .listTlds(getProvisioningCredentials(providerId, providerDefaults), candidates);
    const match = candidates
      .map((tld) => listed.find((entry) => entry.tld === tld))
      .find((entry): entry is RegistrarTld => !!entry);

    return match && isRegistrableName(name, match.tld) ? await this.toOffer(providerId, match) : null;
  }

  /** Balance and access of the operator's accounts, for the to-dos of staff. */
  async checkAccounts(now = new Date()): Promise<void> {
    const sources = this.operatorAccounts(await this.domainPlans());

    for (const [providerId, defaults] of sources) await this.checkAccount(providerId, defaults, now);

    await this.states.removeOthers([...sources.keys()]);
  }

  /** Reads price lists older than a day and updates the "from" prices of plans that follow them. */
  async refreshDue(now = new Date()): Promise<void> {
    const plans = await this.domainPlans();

    for (const [providerId, defaults] of this.operatorAccounts(plans)) {
      const newest = await this.repository.newest(providerId);
      const wanted = new Set(plans.flatMap((plan) => planTlds(plan.providerConfigDefaults)));
      const known = new Set((await this.repository.list([providerId])).map((row) => row.tld));
      const missing = [...wanted].some((tld) => !known.has(tld));

      if (
        newest &&
        now.getTime() - newest.getTime() < (missing ? DOMAIN_TLD_MISSING_RETRY_MS : DOMAIN_TLD_MAX_AGE_MS)
      ) {
        continue;
      }

      try {
        await this.refresh(providerId, defaults, [...wanted], now);
      } catch (error) {
        this.logger.warn(`Reading the price list of ${providerId} failed: ${(error as Error).message}`);
      }
    }

    for (const plan of plans) await this.updatePlanPrice(plan);
  }

  /** Registrars of the plans with their credentials; customers' own accounts are not read here. */
  private operatorAccounts(plans: DomainPlan[]): Map<string, Record<string, string>> {
    const accounts = new Map<string, Record<string, string>>();

    for (const plan of plans) {
      const defaults = normalizeStoredProviderDefaults(plan.serviceType?.providerDefaults);

      for (const providerId of plan.serviceType ? resolvePlanAllowedProviders(plan, plan.serviceType) : []) {
        if (!accounts.has(providerId) && hasCompleteProviderCredentials(providerId, defaults)) {
          accounts.set(providerId, defaults);
        }
      }
    }

    return accounts;
  }

  private async checkAccount(providerId: string, defaults: Record<string, string>, now: Date): Promise<void> {
    const api = this.registrars.api(providerId);
    const credentials = getProvisioningCredentials(providerId, defaults);

    try {
      // Registrars without a balance: a small read shows whether the access still works.
      const balance = api.getBalance ? await api.getBalance(credentials) : null;

      if (!api.getBalance) await api.listDomains(credentials);

      const minimum = this.settings.minBalance;

      await this.states.save({
        providerId,
        balance: balance ? balance.amount.toFixed(2) : null,
        currency: balance?.currency ?? null,
        balanceLow: !!balance && minimum > 0 && balance.amount < minimum,
        errorCode: null,
        checkedAt: now,
      });
    } catch (error) {
      const code = error instanceof RegistrarError ? error.code : null;

      // Short outages of the registrar need nobody; a rejected access does.
      if (code !== 'credentials_rejected' && code !== 'ip_not_allowed') {
        this.logger.warn(`Checking the account at ${providerId} failed: ${(error as Error).message}`);

        return;
      }

      await this.states.save({
        providerId,
        balance: null,
        currency: null,
        balanceLow: false,
        errorCode: code,
        checkedAt: now,
      });
    }
  }

  private async refresh(
    providerId: string,
    defaults: Record<string, string>,
    wanted: string[],
    now: Date,
  ): Promise<void> {
    const listed = await this.registrars
      .api(providerId)
      .listTlds(getProvisioningCredentials(providerId, defaults), wanted.length > 0 ? wanted : undefined);

    // An empty answer is a problem of the registrar, not the end of all TLDs.
    if (listed.length === 0) return;

    await this.repository.replace(
      providerId,
      listed.map((entry) => ({
        providerId,
        tld: entry.tld,
        currency: entry.prices.currency.toUpperCase(),
        registerPrice: toNumeric(entry.prices.register),
        renewPrice: toNumeric(entry.prices.renew),
        transferPrice: toNumeric(entry.prices.transfer),
        capabilities: entry.capabilities,
        contactFields: [...entry.contactFields],
        updatedAt: now,
      })),
    );
  }

  /** Lists show the lowest prices of the plan ("from"); every domain is priced by its own TLD. */
  private async updatePlanPrice(plan: DomainPlan): Promise<void> {
    if (plan.autoRecalculatePriceDaily !== true) return;

    const offers = (await this.offersOfPlan(plan)).filter((offer) => offer.renew !== null);
    const lowest = offers.sort((a, b) => Number(a.renew) - Number(b.renew))[0];

    if (!lowest) return;

    const price = priceOf(lowest, 'register');
    const basePrice = String(lowest.renew);
    const first = price?.first ?? null;
    const firstBasePrice = first === null || first === lowest.renew ? null : String(first);

    if (
      Number(plan.basePrice) === Number(basePrice) &&
      numberOrNull(plan.firstBasePrice) === numberOrNull(firstBasePrice)
    ) {
      return;
    }

    await this.plans.update(plan.id, { basePrice, firstBasePrice });
  }

  private async toOffers(rows: DomainTldEntity[]): Promise<DomainTldOffer[]> {
    return await Promise.all(
      rows.map((row) =>
        this.toOffer(row.providerId, {
          tld: row.tld,
          prices: {
            currency: row.currency,
            register: numberOrNull(row.registerPrice),
            renew: numberOrNull(row.renewPrice),
            transfer: numberOrNull(row.transferPrice),
          },
          capabilities: row.capabilities,
          contactFields: row.contactFields,
        }),
      ),
    );
  }

  private async toOffer(providerId: string, entry: RegistrarTld): Promise<DomainTldOffer> {
    const rate = await this.registrars.ratePerEur(entry.prices.currency.toUpperCase());
    const eur = (value: number | null): number | null =>
      value === null || !rate ? null : Math.round((value / rate) * 100) / 100;

    return {
      providerId,
      tld: entry.tld,
      register: eur(entry.prices.register),
      renew: eur(entry.prices.renew),
      transfer: eur(entry.prices.transfer),
      capabilities: entry.capabilities,
      contactFields: entry.contactFields,
    };
  }
}
