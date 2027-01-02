import {
  PLANS,
  type PlansApi,
  type RegistrarDomain,
  RegistrarError,
  SERVICE_LIFECYCLE,
  type ServiceLifecycleApi,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import type { SettingsOf } from '@forepath/shared/backend/util-settings-overrides';
import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  DAY_MS,
  DOMAIN_EXPIRY_NOTICE_MS,
  DOMAIN_MODULE_KEY,
  DOMAIN_UNCLEAR_AFTER_MS,
  HOUR_MS,
  MINUTE_MS,
} from '../constants/domain-manager.constants';
import { DOMAIN_SETTINGS } from '../constants/domain-manager.settings';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainOperationsRepository } from '../repositories/domain-operations.repository';
import { DomainsRepository } from '../repositories/domains.repository';
import type { DomainContractState, DomainRegistrarAccess } from '../types/domain-services.types';
import { isContractedAfter, isRenewal, later } from '../utils/domain-dates.utils';
import { renewsItself } from '../utils/domain-state.utils';

import { DomainEventsService } from './domain-events.service';
import { DomainTldsService } from './domain-tlds.service';

/** Renews domains as long as their subscription goes on. */
@Injectable()
export class DomainRenewalsService {
  private readonly logger = new Logger(DomainRenewalsService.name);

  constructor(
    private readonly domains: DomainsRepository,
    private readonly operations: DomainOperationsRepository,
    private readonly tlds: DomainTldsService,
    private readonly events: DomainEventsService,
    @Inject(SERVICE_LIFECYCLE) private readonly core: ServiceLifecycleApi,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(PLANS) private readonly plans: PlansApi,
    @Inject(DOMAIN_SETTINGS.token) private readonly settings: SettingsOf<typeof DOMAIN_SETTINGS>,
  ) {}

  /** The registrar never renews by itself what is not under contract; some only renew by themselves. */
  async steerAutoRenew(
    domain: DomainEntity,
    access: DomainRegistrarAccess,
    contract: DomainContractState,
    remote: RegistrarDomain,
  ): Promise<void> {
    if (!access.api.setAutoRenew || domain.autoRenew === null || !domain.expiresAt) return;

    const wanted = renewsItself(access, remote) && !contract.suspended && isContractedAfter(contract, domain.expiresAt);

    if (domain.autoRenew === wanted) return;

    try {
      await access.api.setAutoRenew(domain.name, wanted, access.credentials);
      await this.domains.update(domain, { autoRenew: wanted });
    } catch (error) {
      this.logger.warn(`Automatic renewal of ${domain.name} was not changed: ${(error as Error).message}`);
      await this.domains.update(domain, { nextCheckAt: later(HOUR_MS) });
    }
  }

  async renewWhenDue(
    domain: DomainEntity,
    access: DomainRegistrarAccess,
    contract: DomainContractState,
    remote: RegistrarDomain,
  ): Promise<void> {
    const { expiresAt } = domain;

    if (!expiresAt) return;

    const remaining = expiresAt.getTime() - Date.now();

    if (!isContractedAfter(contract, expiresAt) || contract.suspended) {
      if (remaining < DOMAIN_EXPIRY_NOTICE_MS && domain.expiryNotifiedFor?.getTime() !== expiresAt.getTime()) {
        await this.domains.update(domain, { expiryNotifiedFor: expiresAt });
        this.events.publish('domain.expiring', domain);
      }

      return;
    }

    const dueIn = remaining - this.settings.renewalLeadDays * DAY_MS;

    if (dueIn > 0) {
      if (dueIn < 12 * HOUR_MS) await this.domains.update(domain, { nextCheckAt: later(dueIn + MINUTE_MS) });

      return;
    }

    if (!renewsItself(access, remote)) {
      await this.renew(domain, access, null);

      return;
    }

    // Renewed by the registrar itself: late means that it could not.
    if (remaining < 3 * DAY_MS) await this.renewalFailed(domain, 'rejected');
  }

  /** Orders one more year. The key is the expiry date it extends, so a year is never bought twice. */
  async renew(domain: DomainEntity, access: DomainRegistrarAccess, actorUserId: string | null): Promise<boolean> {
    const expiresAt = domain.expiresAt;

    if (!expiresAt || !access.api.renew) return false;

    const operation = await this.operations.begin(
      domain,
      'renew',
      `renew:${expiresAt.toISOString().slice(0, 10)}`,
      actorUserId,
    );

    if (!operation) {
      // Sent already and not confirmed by the lookup before: after a while the registrar did not execute it.
      const open = (await this.operations.listOpen(domain.id)).find((entry) => entry.kind === 'renew');

      if (open && Date.now() - new Date(open.updatedAt).getTime() > DOMAIN_UNCLEAR_AFTER_MS) {
        await this.operations.finish(open.id, 'failed', 'unreachable');
      }

      await this.domains.update(domain, { nextCheckAt: later(15 * MINUTE_MS) });

      return false;
    }

    try {
      const remote = await access.api.renew(domain.name, expiresAt, access.credentials);

      if (isRenewal(expiresAt, remote.expiresAt)) {
        await this.domains.update(domain, { expiresAt: remote.expiresAt });
        await this.renewed(domain, remote.expiresAt);
      } else {
        await this.operations.finish(operation.id, 'waiting');
        await this.domains.update(domain, { nextCheckAt: later(15 * MINUTE_MS) });
      }

      return true;
    } catch (error) {
      const failure =
        error instanceof RegistrarError ? error : new RegistrarError(String(error), 'unknown', 'unreachable');

      if (failure.outcome === 'unknown' || failure.code === 'already_renewed') {
        await this.operations.finish(operation.id, 'unclear', failure.code);
        await this.domains.update(domain, { nextCheckAt: later(5 * MINUTE_MS) });

        return true;
      }

      await this.operations.finish(operation.id, 'failed', failure.code);

      // A short disturbance is worth a message only when there is little time left.
      const shortly = failure.outcome === 'not_sent' || failure.code === 'rate_limited';

      if (shortly && expiresAt.getTime() - Date.now() > 3 * DAY_MS) {
        await this.domains.update(domain, { nextCheckAt: later(HOUR_MS) });
      } else {
        await this.renewalFailed(domain, failure.code);
      }

      return false;
    }
  }

  async renewed(domain: DomainEntity, until: Date): Promise<void> {
    for (const operation of await this.operations.listOpen(domain.id)) {
      if (operation.kind === 'renew') await this.operations.finish(operation.id, 'succeeded');
    }

    await this.domains.update(domain, { renewedUntil: until, renewedAt: new Date(), errorCode: null });

    if (!domain.contractEndedAt) {
      await this.core.report({
        moduleKey: DOMAIN_MODULE_KEY,
        subscriptionId: domain.subscriptionId,
        subscriptionItemId: domain.subscriptionItemId,
        type: 'renewed',
        key: until.toISOString().slice(0, 10),
        payload: await this.renewalPrice(domain),
      });
    }

    this.events.publish('domain.renewed', domain);
  }

  private async renewalFailed(domain: DomainEntity, code: string): Promise<void> {
    const known = domain.errorCode === code;

    await this.domains.update(domain, { errorCode: code, nextCheckAt: later(6 * HOUR_MS) });

    if (!known) this.events.publish('domain.renewal_failed', domain);
  }

  /** Today's price of the registrar, for plans that follow it. In an own account the customer pays the registrar. */
  private async renewalPrice(domain: DomainEntity): Promise<{ regularPrice?: number }> {
    if (domain.customerCloudAccountId) return {};

    const subscription = await this.subscriptions.findByIdOrThrow(domain.subscriptionId);
    const plan = await this.plans.findByIdOrThrow(subscription.planId);

    if (plan.autoRecalculatePriceDaily !== true) return {};

    const offer = await this.tlds.offerFor({ providerConfigDefaults: {} }, domain.providerId, domain.name);

    return offer?.renew ? { regularPrice: offer.renew } : {};
  }
}
