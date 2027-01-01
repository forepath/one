import { Injectable, Logger } from '@nestjs/common';

import { SubscriptionStatus } from '../../../entities/subscription.entity';
import { ServiceLifecycleEventsService } from '../../../lifecycle/services/service-lifecycle-events.service';
import { ServicePlansRepository } from '../../../repositories/service-plans.repository';
import { SubscriptionItemsRepository } from '../../../repositories/subscription-items.repository';
import { SubscriptionsRepository } from '../../../repositories/subscriptions.repository';
import { isLiveAccessibleSubscriptionStatus } from '../../../utils/subscription-live-access.utils';
import { RegistrarError, type RegistrarDomain } from '../../shared/domain-registrar.types';
import { DOMAIN_MODULE_KEY, type DomainOperationKind, type DomainStatus } from '../constants/domain-manager.constants';
import { domainRenewalLeadDays } from '../constants/domain-manager.settings';
import type { DomainOperationEntity } from '../entities/domain-operation.entity';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainOperationsRepository } from '../repositories/domain-operations.repository';
import { DomainsRepository } from '../repositories/domains.repository';
import { DAY_MS, HOUR_MS, isContractedAfter, isRenewal, type DomainContract } from '../utils/domain-dates.utils';
import { isAccessProblem, isAccountProblem } from '../utils/domain-errors.utils';

import { DomainContactsService } from './domain-contacts.service';
import { DomainEventsService } from './domain-events.service';
import { DomainRegistrarsService, type DomainRegistrarAccess } from './domain-registrars.service';
import { DomainTldsService } from './domain-tlds.service';
import { DomainZonesService } from './domain-zones.service';

const MINUTE_MS = 60_000;
/** An order whose answer got lost and that the registrar does not show after this time was not executed. */
const UNCLEAR_AFTER_MS = HOUR_MS;
/** A domain is only given up when it is missing for longer than a disturbance of the registrar lasts. */
const MISSING_AFTER_MS = 6 * HOUR_MS;
/** Longest time a registry takes for a transfer or registration. */
const WAITING_LIMIT_MS = 30 * DAY_MS;
const EXPIRY_NOTICE_MS = 30 * DAY_MS;
/** The registrar account holds the domain. */
const HELD_STATUSES: ReadonlyArray<RegistrarDomain['status']> = [
  'active',
  'pending_transfer_out',
  'expired',
  'redemption',
];
const RUNNING_STATUS: Partial<Record<RegistrarDomain['status'], DomainStatus>> = {
  active: 'active',
  pending_transfer_out: 'transferring_out',
  expired: 'expired',
  redemption: 'redemption',
};

/**
 * Orders, renews and watches domains. Every paid call is booked before it is sent; when its answer is lost, the domain
 * is looked up and the call is never repeated blindly. Runs for one domain at a time (row lock).
 */
@Injectable()
export class DomainLifecycleService {
  private readonly logger = new Logger(DomainLifecycleService.name);

  constructor(
    private readonly domains: DomainsRepository,
    private readonly operations: DomainOperationsRepository,
    private readonly registrars: DomainRegistrarsService,
    private readonly contacts: DomainContactsService,
    private readonly zones: DomainZonesService,
    private readonly tlds: DomainTldsService,
    private readonly events: DomainEventsService,
    private readonly core: ServiceLifecycleEventsService,
    private readonly subscriptions: SubscriptionsRepository,
    private readonly items: SubscriptionItemsRepository,
    private readonly plans: ServicePlansRepository,
  ) {}

  /** Job: all domains whose next check is due, and reports the core could not handle at once. */
  async runDue(): Promise<void> {
    for (const domain of await this.domains.findDue()) await this.run(domain);

    await this.core.processDue();
  }

  /** The service was ordered: starts right away; the job goes on with it. */
  async provision(subscriptionId: string): Promise<void> {
    const domain = await this.domains.findBySubscription(subscriptionId);

    if (domain) await this.run(domain);
  }

  /** The subscription ended: nothing is renewed or changed anymore; the domain itself is never deleted. */
  async endContract(subscriptionId: string): Promise<void> {
    const domain = await this.domains.findBySubscription(subscriptionId);

    if (!domain || domain.status === 'ended') return;

    const over = !domain.activatedAt && domain.status !== 'pending';

    await this.domains.update(domain, {
      contractEndedAt: domain.contractEndedAt ?? new Date(),
      nextCheckAt: new Date(),
      authCode: null,
      // Never sent, or in the customer's own account: nothing is left to watch.
      ...(over || domain.customerCloudAccountId ? { status: 'ended' as const, endedAt: new Date() } : {}),
    });

    if (domain.activatedAt && domain.customerCloudAccountId) await this.events.publish('domain.ended', domain);
  }

  /** One step for one domain; problems are recorded and repeated later. */
  async run(target: DomainEntity): Promise<void> {
    if (!(await this.domains.lock(target))) return;

    const domain = await this.domains.findByIdOrThrow(target.id);

    try {
      await this.step(domain);
    } catch (error) {
      const code = error instanceof RegistrarError ? error.code : 'unreachable';

      this.logger.warn(`Domain ${domain.name}: ${(error as Error).message}`);
      await this.domains.update(domain, {
        nextCheckAt: later(15 * MINUTE_MS),
        // A short disturbance is no problem worth showing.
        ...(isAccessProblem(code) ? { errorCode: code } : {}),
      });
    } finally {
      await this.domains.unlock(domain);
    }
  }

  private async step(domain: DomainEntity): Promise<void> {
    const access = await this.registrars.access(domain);

    if (domain.status === 'ordered') return await this.order(domain, access);

    if (domain.status === 'pending') return await this.awaitOrder(domain, access);

    if (domain.status === 'failed') {
      await this.domains.update(domain, { nextCheckAt: later(7 * DAY_MS) });

      return;
    }

    if (domain.status !== 'ended') await this.watch(domain, access);
  }

  // Ordering

  private async order(domain: DomainEntity, access: DomainRegistrarAccess): Promise<void> {
    const { running, unconfirmed } = await this.contractOf(domain);

    if (unconfirmed) {
      await this.domains.update(domain, { nextCheckAt: later(HOUR_MS) });

      return;
    }

    if (!running) {
      await this.domains.update(domain, { status: 'ended', endedAt: new Date(), authCode: null });

      return;
    }

    if (domain.action === 'connect') {
      const remote = await access.api.getDomain(domain.name, access.credentials);

      return remote
        ? await this.activate(domain, remote, access)
        : await this.refuse(domain, null, new RegistrarError('Not in the account', 'refused', 'not_found'));
    }

    const kind: DomainOperationKind = domain.action === 'transfer' ? 'transfer' : 'register';
    const contacts = await this.contacts.forRegistrar(domain);

    if (!contacts) {
      return await this.refuse(domain, null, new RegistrarError('No owner', 'refused', 'invalid_contact'));
    }

    // Registrars that only work with their own nameservers take a transfer once the zone there is in use.
    if (kind === 'transfer' && !access.api.setNameservers && !(await this.isZoneInUse(domain))) {
      await this.domains.update(domain, { errorCode: 'nameservers_required', nextCheckAt: later(15 * MINUTE_MS) });

      return;
    }

    if (kind === 'register') {
      const availability = await access.api.checkAvailability(domain.name, access.credentials);

      if (['taken', 'premium', 'invalid'].includes(availability) && !(await this.operations.hasOpen(domain.id))) {
        return await this.refuse(domain, null, new RegistrarError(availability, 'refused', 'unavailable'));
      }
    }

    // A name that is in the account before anything was sent is not the customer's: a lost answer to the order would
    // otherwise find it there and hand it over.
    if (!(await this.operations.hasOpen(domain.id))) {
      const present = await access.api.getDomain(domain.name, access.credentials);

      if (present && HELD_STATUSES.includes(present.status)) {
        return await this.refuse(domain, null, new RegistrarError('Already in the account', 'refused', 'unavailable'));
      }
    }

    const operation = await this.operations.begin(domain, kind, kind, null);

    // Sent before (a crash in between): look instead of ordering again.
    if (!operation) {
      await this.domains.update(domain, { status: 'pending', nextCheckAt: new Date() });

      return await this.awaitOrder(domain, access);
    }

    try {
      const remote =
        kind === 'register'
          ? await required(access.api.register).call(
              access.api,
              {
                name: domain.name,
                years: 1,
                contacts,
                ...(domain.nameserverMode === 'external' ? { nameservers: domain.nameservers } : {}),
                privacy: domain.privacy === true,
              },
              access.credentials,
            )
          : await required(access.api.transferIn).call(
              access.api,
              { name: domain.name, authCode: domain.authCode ?? undefined, contacts },
              access.credentials,
            );

      await this.operations.finish(operation.id, 'waiting');
      await this.domains.update(domain, { status: 'pending', authCode: null, errorCode: null });
      await this.applyOrder(domain, { ...operation, status: 'waiting' }, remote, access);
    } catch (error) {
      await this.orderFailed(domain, operation, error);
    }
  }

  private async orderFailed(domain: DomainEntity, operation: DomainOperationEntity, error: unknown): Promise<void> {
    const failure =
      error instanceof RegistrarError ? error : new RegistrarError(String(error), 'unknown', 'unreachable');

    if (failure.outcome === 'unknown') {
      await this.operations.finish(operation.id, 'unclear', failure.code);
      await this.domains.update(domain, { status: 'pending', nextCheckAt: later(5 * MINUTE_MS) });

      return;
    }

    // The operator has to fix its account; the order goes on afterwards. In an own account the customer has to.
    if (failure.outcome === 'not_sent' || (isAccountProblem(failure.code) && !domain.customerCloudAccountId)) {
      await this.operations.finish(operation.id, 'failed', failure.code);
      await this.domains.update(domain, {
        errorCode: failure.outcome === 'not_sent' ? domain.errorCode : failure.code,
        nextCheckAt: later(15 * MINUTE_MS),
      });

      return;
    }

    await this.refuse(domain, operation, failure);
  }

  /** The registrar said no: the customer can correct the order and try again, or withdraw it. */
  private async refuse(
    domain: DomainEntity,
    operation: DomainOperationEntity | null,
    failure: RegistrarError,
  ): Promise<void> {
    this.logger.warn(`Order of ${domain.name} was refused: ${failure.message}`);
    await this.core.report({
      moduleKey: DOMAIN_MODULE_KEY,
      subscriptionId: domain.subscriptionId,
      subscriptionItemId: domain.subscriptionItemId,
      type: 'failed',
      key: `${operation?.id ?? 'order'}:${operation?.attempts ?? Date.now()}`,
      payload: { message: `The registrar refused the order (${failure.code})` },
    });

    if (operation) await this.operations.finish(operation.id, 'failed', failure.code);

    await this.domains.update(domain, {
      status: 'failed',
      errorCode: failure.code,
      authCode: null,
      nextCheckAt: later(7 * DAY_MS),
    });
    await this.events.publish('domain.failed', domain);
  }

  private async awaitOrder(domain: DomainEntity, access: DomainRegistrarAccess): Promise<void> {
    const [operation] = await this.operations.findOpen(domain.id);
    const remote = await access.api.getDomain(domain.name, access.credentials);

    await this.applyOrder(domain, operation ?? null, remote, access);
  }

  private async applyOrder(
    domain: DomainEntity,
    operation: DomainOperationEntity | null,
    remote: RegistrarDomain | null,
    access: DomainRegistrarAccess,
  ): Promise<void> {
    if (remote && ['active', 'pending_transfer_out'].includes(remote.status)) {
      if (operation) await this.operations.finish(operation.id, 'succeeded');

      return await this.activate(domain, remote, access);
    }

    if (remote?.status === 'failed') {
      return await this.refuse(domain, operation, new RegistrarError('Refused later', 'refused', 'rejected'));
    }

    const since = Date.now() - new Date(operation?.updatedAt ?? domain.updatedAt).getTime();
    const lost = !remote && operation?.status !== 'waiting' && since > UNCLEAR_AFTER_MS;

    if (lost || since > WAITING_LIMIT_MS) {
      return await this.refuse(domain, operation, new RegistrarError('No result', 'refused', 'unreachable'));
    }

    await this.domains.update(domain, { nextCheckAt: later(since < HOUR_MS ? 2 * MINUTE_MS : 30 * MINUTE_MS) });
  }

  private async activate(domain: DomainEntity, remote: RegistrarDomain, access: DomainRegistrarAccess): Promise<void> {
    await this.domains.update(domain, {
      ...stateOf(domain, remote),
      status: 'active',
      activatedAt: new Date(),
      lastSyncedAt: new Date(),
      errorCode: null,
      authCode: null,
      nextCheckAt: later(HOUR_MS),
    });
    await this.core.report({
      moduleKey: DOMAIN_MODULE_KEY,
      subscriptionId: domain.subscriptionId,
      subscriptionItemId: domain.subscriptionItemId,
      type: 'ready',
      key: 'ready',
      payload: { reference: domain.name },
    });
    await this.events.publish('domain.activated', domain);

    if (domain.ownerVerificationPending) await this.events.publish('domain.verification_required', domain);

    await this.steerAutoRenew(domain, access, await this.contractOf(domain), remote);
    await this.zones.ensure(domain, access);
  }

  private async isZoneInUse(domain: DomainEntity): Promise<boolean> {
    return (await this.zones.createZone(domain)).status === 'active';
  }

  // Running domains

  private async watch(domain: DomainEntity, access: DomainRegistrarAccess): Promise<void> {
    const remote = await access.api.getDomain(domain.name, access.credentials);

    if (!remote || remote.status === 'transferred_away') return await this.missing(domain, remote);

    const before = {
      status: domain.status,
      expiresAt: domain.expiresAt,
      verification: domain.ownerVerificationPending,
    };
    const status = RUNNING_STATUS[remote.status] ?? domain.status;

    await this.domains.update(domain, {
      ...stateOf(domain, remote),
      status,
      missingSince: null,
      // The registrar answered, so the access works again.
      ...(domain.errorCode && isAccessProblem(domain.errorCode) ? { errorCode: null } : {}),
      lastSyncedAt: new Date(),
      nextCheckAt: later(status === 'active' ? 12 * HOUR_MS : 3 * HOUR_MS),
    });

    if (status !== before.status && status === 'transferring_out')
      await this.events.publish('domain.transfer_out', domain);

    if (status !== before.status && status === 'expired') await this.events.publish('domain.expired', domain);

    if (domain.ownerVerificationPending && !before.verification) {
      await this.events.publish('domain.verification_required', domain);
    }

    if (isRenewal(before.expiresAt, domain.expiresAt)) await this.renewed(domain, domain.expiresAt);

    const contract = await this.contractOf(domain);

    // Also after the contract: what renews by itself would be paid by us.
    await this.steerAutoRenew(domain, access, contract, remote);

    if (domain.contractEndedAt) return;

    await this.renewWhenDue(domain, access, contract, remote);
    await this.zones.ensure(domain, access);

    if (domain.zoneState === 'pending') await this.domains.update(domain, { nextCheckAt: later(30 * MINUTE_MS) });
  }

  private async missing(domain: DomainEntity, remote: RegistrarDomain | null): Promise<void> {
    const since = domain.missingSince ?? new Date();

    if (!remote && Date.now() - since.getTime() < MISSING_AFTER_MS) {
      await this.domains.update(domain, { missingSince: since, nextCheckAt: later(2 * HOUR_MS) });

      return;
    }

    if (!domain.contractEndedAt) {
      await this.core.report({
        moduleKey: DOMAIN_MODULE_KEY,
        subscriptionId: domain.subscriptionId,
        subscriptionItemId: domain.subscriptionItemId,
        type: 'ended_elsewhere',
        key: 'ended',
      });
    }

    await this.domains.update(domain, {
      status: 'ended',
      endedAt: new Date(),
      contractEndedAt: domain.contractEndedAt ?? new Date(),
    });
    await this.events.publish('domain.ended', domain);
  }

  /** The registrar never renews by itself what is not under contract; some only renew by themselves. */
  private async steerAutoRenew(
    domain: DomainEntity,
    access: DomainRegistrarAccess,
    contract: DomainContract & { suspended: boolean },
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

  private async renewWhenDue(
    domain: DomainEntity,
    access: DomainRegistrarAccess,
    contract: DomainContract & { suspended: boolean },
    remote: RegistrarDomain,
  ): Promise<void> {
    const { expiresAt } = domain;

    if (!expiresAt) return;

    const remaining = expiresAt.getTime() - Date.now();

    if (!isContractedAfter(contract, expiresAt) || contract.suspended) {
      if (remaining < EXPIRY_NOTICE_MS && domain.expiryNotifiedFor?.getTime() !== expiresAt.getTime()) {
        await this.domains.update(domain, { expiryNotifiedFor: expiresAt });
        await this.events.publish('domain.expiring', domain);
      }

      return;
    }

    const dueIn = remaining - domainRenewalLeadDays() * DAY_MS;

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
      const open = (await this.operations.findOpen(domain.id)).find((entry) => entry.kind === 'renew');

      if (open && Date.now() - new Date(open.updatedAt).getTime() > UNCLEAR_AFTER_MS) {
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

  private async renewalFailed(domain: DomainEntity, code: string): Promise<void> {
    const known = domain.errorCode === code;

    await this.domains.update(domain, { errorCode: code, nextCheckAt: later(6 * HOUR_MS) });

    if (!known) await this.events.publish('domain.renewal_failed', domain);
  }

  private async renewed(domain: DomainEntity, until: Date): Promise<void> {
    for (const operation of await this.operations.findOpen(domain.id)) {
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

    await this.events.publish('domain.renewed', domain);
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

  async contractOf(domain: DomainEntity): Promise<DomainContract & { suspended: boolean; unconfirmed: boolean }> {
    const [subscription, item] = await Promise.all([
      this.subscriptions.findById(domain.subscriptionId),
      this.items.findByIdWithRelations(domain.subscriptionItemId),
    ]);
    const running =
      !!subscription &&
      !domain.contractEndedAt &&
      isLiveAccessibleSubscriptionStatus(subscription.status) &&
      ![SubscriptionStatus.PENDING_WITHDRAWAL, SubscriptionStatus.PENDING_INSTANT_CANCEL].includes(subscription.status);

    return {
      running,
      endsAt: subscription?.cancelEffectiveAt ?? null,
      suspended: !!item?.suspendedAt,
      // Staff has to confirm the order first.
      unconfirmed: subscription?.status === SubscriptionStatus.PENDING_CONFIRMATION,
    };
  }
}

/** The registrar (or the setting of the account there) renews without an order. */
function renewsItself(access: DomainRegistrarAccess, remote: RegistrarDomain): boolean {
  return !access.api.renew || remote.renewal === 'automatic';
}

/** What the registrar reports; fields it does not report keep their value. */
function stateOf(domain: DomainEntity, remote: RegistrarDomain): Partial<DomainEntity> {
  return {
    expiresAt: remote.expiresAt ?? domain.expiresAt,
    ...(remote.nameservers && remote.nameservers.length > 0 ? { nameservers: remote.nameservers } : {}),
    autoRenew: remote.autoRenew ?? domain.autoRenew,
    transferLock: remote.locked ?? domain.transferLock,
    privacy: remote.privacy ?? domain.privacy,
    dsRecords: remote.dsRecords ?? domain.dsRecords,
    ownerVerificationPending: remote.ownerVerificationPending ?? domain.ownerVerificationPending,
  };
}

function later(ms: number): Date {
  return new Date(Date.now() + ms);
}

function required<T>(method: T | undefined): T {
  if (!method) throw new RegistrarError('Not supported by the registrar', 'refused', 'not_supported');

  return method;
}
