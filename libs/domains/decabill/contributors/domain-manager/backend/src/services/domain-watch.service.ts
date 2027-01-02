import {
  type RegistrarDomain,
  SERVICE_LIFECYCLE,
  type ServiceLifecycleApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable } from '@nestjs/common';

import { DOMAIN_MISSING_AFTER_MS, DOMAIN_MODULE_KEY, HOUR_MS, MINUTE_MS } from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainsRepository } from '../repositories/domains.repository';
import type { DomainStatus } from '../types/domain-manager.types';
import type { DomainRegistrarAccess } from '../types/domain-services.types';
import { isRenewal, later } from '../utils/domain-dates.utils';
import { isAccessProblem } from '../utils/domain-errors.utils';
import { stateOf } from '../utils/domain-state.utils';

import { DomainContractsService } from './domain-contracts.service';
import { DomainEventsService } from './domain-events.service';
import { DomainRenewalsService } from './domain-renewals.service';
import { DomainZonesService } from './domain-zones.service';

const RUNNING_STATUS: Partial<Record<RegistrarDomain['status'], DomainStatus>> = {
  active: 'active',
  pending_transfer_out: 'transferring_out',
  expired: 'expired',
  redemption: 'redemption',
};

/** Compares running domains with the registrar and does what is due. */
@Injectable()
export class DomainWatchService {
  constructor(
    private readonly domains: DomainsRepository,
    private readonly contracts: DomainContractsService,
    private readonly renewals: DomainRenewalsService,
    private readonly zones: DomainZonesService,
    private readonly events: DomainEventsService,
    @Inject(SERVICE_LIFECYCLE) private readonly core: ServiceLifecycleApi,
  ) {}

  async watch(domain: DomainEntity, access: DomainRegistrarAccess): Promise<void> {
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

    if (status !== before.status && status === 'transferring_out') this.events.publish('domain.transfer_out', domain);

    if (status !== before.status && status === 'expired') this.events.publish('domain.expired', domain);

    if (domain.ownerVerificationPending && !before.verification) {
      this.events.publish('domain.verification_required', domain);
    }

    if (isRenewal(before.expiresAt, domain.expiresAt)) await this.renewals.renewed(domain, domain.expiresAt);

    const contract = await this.contracts.contractOf(domain);

    // Also after the contract: what renews by itself would be paid by us.
    await this.renewals.steerAutoRenew(domain, access, contract, remote);

    if (domain.contractEndedAt) return;

    await this.renewals.renewWhenDue(domain, access, contract, remote);
    await this.zones.ensure(domain, access);

    if (domain.zoneState === 'pending') await this.domains.update(domain, { nextCheckAt: later(30 * MINUTE_MS) });
  }

  private async missing(domain: DomainEntity, remote: RegistrarDomain | null): Promise<void> {
    const since = domain.missingSince ?? new Date();

    if (!remote && Date.now() - since.getTime() < DOMAIN_MISSING_AFTER_MS) {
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
    this.events.publish('domain.ended', domain);
  }
}
