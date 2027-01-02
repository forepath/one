import { Injectable, NotFoundException } from '@nestjs/common';

import type { DomainListQueryDto } from '../dto/domain-manager.dto';
import type { DomainEntity } from '../entities/domain.entity';
import { DomainContactsRepository } from '../repositories/domain-contacts.repository';
import { DomainOperationsRepository } from '../repositories/domain-operations.repository';
import { DomainsRepository } from '../repositories/domains.repository';
import type { DomainActor } from '../types/domain-services.types';
import type { DomainListView, DomainOperationView, DomainView } from '../types/domain-views.types';
import { userOf, visibleErrorCode } from '../utils/domain-actors.utils';

import { DomainLifecycleService } from './domain-lifecycle.service';
import { DomainTldsService } from './domain-tlds.service';
import { DomainViewsService } from './domain-views.service';

/** The domains of a customer, or those of all customers for staff. */
@Injectable()
export class DomainsService {
  constructor(
    private readonly domains: DomainsRepository,
    private readonly operations: DomainOperationsRepository,
    private readonly contacts: DomainContactsRepository,
    private readonly tlds: DomainTldsService,
    private readonly views: DomainViewsService,
    private readonly lifecycle: DomainLifecycleService,
  ) {}

  /** The page is there while domains can be ordered or the customer has some (or contacts). */
  async isVisible(userId?: string): Promise<boolean> {
    return (
      (await this.domains.count(userId)) > 0 ||
      (await this.contacts.count(userId)) > 0 ||
      (await this.tlds.domainPlans()).length > 0
    );
  }

  async list(actor: DomainActor, query: DomainListQueryDto): Promise<DomainListView> {
    const { items, total } = await this.domains.list({ ...query, userId: actor.asAdmin ? undefined : userOf(actor) });
    const views = await Promise.all(items.map((domain) => this.views.toView(domain, actor)));

    return { items: actor.asAdmin ? await this.views.withOwnerEmails(views) : views, total };
  }

  async get(actor: DomainActor, id: string): Promise<DomainView> {
    const view = await this.views.toView(await this.getEntity(actor, id), actor);

    return actor.asAdmin ? (await this.views.withOwnerEmails([view]))[0] : view;
  }

  async getOfSubscription(actor: DomainActor, subscriptionId: string): Promise<DomainView> {
    const domain = await this.domains.findBySubscription(subscriptionId);

    if (!domain || (!actor.asAdmin && domain.userId !== userOf(actor))) {
      throw new NotFoundException('Domain not found');
    }

    return await this.views.toView(domain, actor);
  }

  async listOperations(actor: DomainActor, id: string): Promise<DomainOperationView[]> {
    const domain = await this.getEntity(actor, id);

    return (await this.operations.listByDomain(domain.id)).map((operation) => ({
      id: operation.id,
      kind: operation.kind,
      status: operation.status,
      errorCode: visibleErrorCode(domain, operation.errorCode, actor),
      attempts: operation.attempts,
      createdAt: operation.createdAt.toISOString(),
      updatedAt: operation.updatedAt.toISOString(),
    }));
  }

  /** Reads the domain from the registrar now and repeats what is open. */
  async refresh(actor: DomainActor, id: string): Promise<DomainView> {
    const domain = await this.getEntity(actor, id);

    if (domain.status !== 'ended') await this.lifecycle.run(domain);

    return await this.get(actor, id);
  }

  /** Throws when the domain belongs to somebody else. */
  async getEntity(actor: DomainActor, id: string): Promise<DomainEntity> {
    return actor.asAdmin ? await this.domains.getById(id) : await this.domains.getOwned(id, userOf(actor));
  }
}
