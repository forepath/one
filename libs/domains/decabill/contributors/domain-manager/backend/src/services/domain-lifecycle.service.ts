import {
  RegistrarError,
  SERVICE_LIFECYCLE,
  type ServiceLifecycleApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { DAY_MS, MINUTE_MS } from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainsRepository } from '../repositories/domains.repository';
import { later } from '../utils/domain-dates.utils';
import { isAccessProblem } from '../utils/domain-errors.utils';

import { DomainEventsService } from './domain-events.service';
import { DomainOrdersService } from './domain-orders.service';
import { DomainRegistrarsService } from './domain-registrars.service';
import { DomainWatchService } from './domain-watch.service';

/** Takes one step after the other for each domain: orders it, waits for the registry, watches it. One run at a time (row lock). */
@Injectable()
export class DomainLifecycleService {
  private readonly logger = new Logger(DomainLifecycleService.name);

  constructor(
    private readonly domains: DomainsRepository,
    private readonly registrars: DomainRegistrarsService,
    private readonly orders: DomainOrdersService,
    private readonly running: DomainWatchService,
    private readonly events: DomainEventsService,
    @Inject(SERVICE_LIFECYCLE) private readonly core: ServiceLifecycleApi,
  ) {}

  /** Job: all domains whose next check is due, and reports the core could not handle at once. */
  async runDue(): Promise<void> {
    for (const domain of await this.domains.listDue()) await this.run(domain);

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

    if (domain.activatedAt && domain.customerCloudAccountId) this.events.publish('domain.ended', domain);
  }

  /** One step for one domain; problems are recorded and repeated later. */
  async run(target: DomainEntity): Promise<void> {
    if (!(await this.domains.lock(target))) return;

    const domain = await this.domains.getById(target.id);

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

    if (domain.status === 'ordered') return await this.orders.order(domain, access);

    if (domain.status === 'pending') return await this.orders.awaitOrder(domain, access);

    if (domain.status === 'failed') {
      await this.domains.update(domain, { nextCheckAt: later(7 * DAY_MS) });

      return;
    }

    if (domain.status !== 'ended') await this.running.watch(domain, access);
  }
}
