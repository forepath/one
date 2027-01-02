import {
  type CustomerCurrenciesApi,
  type CustomerCurrencyBlocker,
  PROFILE_DEFAULTS,
  type ProfileDefaultsApi,
} from '@decabill/profiles-api';
import { DEFAULT_CURRENCY, isKnownCurrency, normalizeCurrency } from '@forepath/shared/shared/util-currency';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { CustomerCurrencyChangeBlockedException } from '../utils/customer-currency-change-blocked-exception.utils';

import { ProfileContributionsService } from './profile-contributions.service';
import { ProfileEventsService } from './profile-events.service';

/**
 * Currency in which a customer is billed. Every profile stores its own, and new ones take the default of the tenant,
 * so that a later default moves nobody. It only changes while nothing is open.
 */
@Injectable()
export class CustomerCurrencyService implements CustomerCurrenciesApi<EntityManager> {
  constructor(
    private readonly customerProfiles: CustomerProfilesRepository,
    private readonly contributions: ProfileContributionsService,
    private readonly events: ProfileEventsService,
    @Inject(PROFILE_DEFAULTS) private readonly defaults: ProfileDefaultsApi,
  ) {}

  /** EUR when the setting is missing or no known currency. */
  tenantDefaultCurrency(): string {
    const code = normalizeCurrency(this.defaults.findCurrency());

    return isKnownCurrency(code) ? code : DEFAULT_CURRENCY;
  }

  /** Effective billing currency of a customer (profile value ?? tenant default ?? EUR). */
  async resolve(userId: string, manager?: EntityManager): Promise<string> {
    return (await this.resolveMany([userId], manager)).get(userId) ?? this.tenantDefaultCurrency();
  }

  /** Effective billing currencies of several customers (one query; every given user id is in the map). */
  async resolveMany(userIds: string[], manager?: EntityManager): Promise<Map<string, string>> {
    const fallback = this.tenantDefaultCurrency();
    const out = new Map<string, string>(userIds.map((id) => [id, fallback]));

    if (userIds.length === 0) {
      return out;
    }

    const rows = await this.customerProfiles.listBillingCurrencies([...new Set(userIds)], manager);

    for (const { userId, currency } of rows) {
      out.set(userId, normalizeCurrency(currency, fallback));
    }

    return out;
  }

  async openItems(userId: string, manager?: EntityManager): Promise<CustomerCurrencyBlocker[]> {
    return await this.contributions.listCurrencyBlockers(userId, manager);
  }

  /** @throws CustomerCurrencyChangeBlockedException (409) while anything is open. */
  async assertChangeable(userId: string, manager?: EntityManager): Promise<void> {
    const blockers = await this.openItems(userId, manager);

    if (blockers.length > 0) {
      throw new CustomerCurrencyChangeBlockedException(blockers);
    }
  }

  /**
   * Sets the billing currency on the customer's profile (current tenant); `null` stores the current tenant default
   * code (profiles always keep an explicit code, so a later tenant default change does not move them). No-op when the
   * stored code stays the same. Returns the effective currency afterwards.
   *
   * @throws BadRequestException for an unknown currency code.
   * @throws NotFoundException when the customer has no billing profile in the current tenant.
   * @throws CustomerCurrencyChangeBlockedException (409) while anything is open.
   */
  async change(userId: string, currency: string | null): Promise<string> {
    let next: string | null = null;

    if (currency !== null && currency !== undefined && String(currency).trim() !== '') {
      next = normalizeCurrency(currency);

      if (!isKnownCurrency(next)) {
        throw new BadRequestException(`Unknown currency ${next}`);
      }
    }

    const profile = await this.customerProfiles.findByUserId(userId);

    if (!profile) {
      throw new NotFoundException('Billing profile not found');
    }

    const fallback = this.tenantDefaultCurrency();
    const current = normalizeCurrency(profile.billingCurrency, fallback);
    const effective = next ?? fallback;

    if ((profile.billingCurrency ?? null) === effective) {
      return current;
    }

    if (effective !== current) {
      await this.assertChangeable(userId);
    }

    await this.customerProfiles.update(profile.id, { billingCurrency: effective });
    this.events.publishCustomer('updated', profile, ['currency']);

    return effective;
  }
}
