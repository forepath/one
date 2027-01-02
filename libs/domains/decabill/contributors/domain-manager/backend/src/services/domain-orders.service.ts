import {
  type RegistrarDomain,
  RegistrarError,
  SERVICE_LIFECYCLE,
  type ServiceLifecycleApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import {
  DAY_MS,
  DOMAIN_MODULE_KEY,
  DOMAIN_UNCLEAR_AFTER_MS,
  DOMAIN_WAITING_LIMIT_MS,
  HOUR_MS,
  MINUTE_MS,
} from '../constants/domain-manager.constants';
import type { DomainOperationEntity } from '../entities/domain-operation.entity';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainOperationsRepository } from '../repositories/domain-operations.repository';
import { DomainsRepository } from '../repositories/domains.repository';
import type { DomainOperationKind } from '../types/domain-manager.types';
import type { DomainRegistrarAccess } from '../types/domain-services.types';
import { later } from '../utils/domain-dates.utils';
import { isAccountProblem } from '../utils/domain-errors.utils';
import { required, stateOf } from '../utils/domain-state.utils';

import { DomainContactsService } from './domain-contacts.service';
import { DomainContractsService } from './domain-contracts.service';
import { DomainEventsService } from './domain-events.service';
import { DomainRenewalsService } from './domain-renewals.service';
import { DomainZonesService } from './domain-zones.service';

/** The registrar account holds the domain. */
const HELD_STATUSES: ReadonlyArray<RegistrarDomain['status']> = [
  'active',
  'pending_transfer_out',
  'expired',
  'redemption',
];

/**
 * Sends orders to the registrar and waits for their result. Every paid call is booked before it is sent; when its answer
 * is lost, the domain is looked up and the call is never repeated blindly.
 */
@Injectable()
export class DomainOrdersService {
  private readonly logger = new Logger(DomainOrdersService.name);

  constructor(
    private readonly domains: DomainsRepository,
    private readonly operations: DomainOperationsRepository,
    private readonly contacts: DomainContactsService,
    private readonly zones: DomainZonesService,
    private readonly contracts: DomainContractsService,
    private readonly renewals: DomainRenewalsService,
    private readonly events: DomainEventsService,
    @Inject(SERVICE_LIFECYCLE) private readonly core: ServiceLifecycleApi,
  ) {}

  async order(domain: DomainEntity, access: DomainRegistrarAccess): Promise<void> {
    const { running, unconfirmed } = await this.contracts.contractOf(domain);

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

  async awaitOrder(domain: DomainEntity, access: DomainRegistrarAccess): Promise<void> {
    const [operation] = await this.operations.listOpen(domain.id);
    const remote = await access.api.getDomain(domain.name, access.credentials);

    await this.applyOrder(domain, operation ?? null, remote, access);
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
    this.events.publish('domain.failed', domain);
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
    const lost = !remote && operation?.status !== 'waiting' && since > DOMAIN_UNCLEAR_AFTER_MS;

    if (lost || since > DOMAIN_WAITING_LIMIT_MS) {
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
    this.events.publish('domain.activated', domain);

    if (domain.ownerVerificationPending) this.events.publish('domain.verification_required', domain);

    await this.renewals.steerAutoRenew(domain, access, await this.contracts.contractOf(domain), remote);
    await this.zones.ensure(domain, access);
  }

  private async isZoneInUse(domain: DomainEntity): Promise<boolean> {
    return (await this.zones.createZone(domain)).status === 'active';
  }
}
