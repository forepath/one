import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, IsNull, LessThan, LessThanOrEqual, Not, Repository } from 'typeorm';

import type { DomainStatus } from '../constants/domain-manager.constants';
import { DomainEntity } from '../entities/domain.entity';

export interface DomainFilter {
  userId?: string;
  search?: string;
  status?: DomainStatus;
  limit?: number;
  offset?: number;
}

const MAX_LIMIT = 200;
/** A process that crashed while it held a domain gives it free after this time. */
const LOCK_MS = 5 * 60_000;

/** Domains of the current tenant. */
@Injectable()
export class DomainsRepository {
  constructor(
    @InjectRepository(DomainEntity)
    private readonly repository: Repository<DomainEntity>,
  ) {}

  async list(filter: DomainFilter): Promise<{ items: DomainEntity[]; total: number }> {
    const query = this.repository
      .createQueryBuilder('domain')
      .where('domain.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (filter.userId) query.andWhere('domain.user_id = :userId', { userId: filter.userId });

    if (filter.status) query.andWhere('domain.status = :status', { status: filter.status });

    const search = filter.search?.trim();

    if (search) {
      query.andWhere(
        new Brackets((where) =>
          where.where(`domain.name ILIKE :search ESCAPE '\\'`, {
            search: `%${search.slice(0, 100).replace(/[%_\\]/g, '\\$&')}%`,
          }),
        ),
      );
    }

    const [items, total] = await query
      .orderBy('domain.name', 'ASC')
      .addOrderBy('domain.id', 'ASC')
      .take(Math.min(Math.max(filter.limit ?? 50, 1), MAX_LIMIT))
      .skip(Math.max(filter.offset ?? 0, 0))
      .getManyAndCount();

    return { items, total };
  }

  async findById(id: string): Promise<DomainEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIdOrThrow(id: string): Promise<DomainEntity> {
    const domain = await this.findById(id);

    if (!domain) throw new NotFoundException(`Domain ${id} not found`);

    return domain;
  }

  async findOwned(id: string, userId: string): Promise<DomainEntity> {
    const domain = await this.repository.findOne({ where: { id, userId, tenantId: getRequiredTenantId() } });

    if (!domain) throw new NotFoundException(`Domain ${id} not found`);

    return domain;
  }

  async findBySubscription(subscriptionId: string): Promise<DomainEntity | null> {
    return await this.repository.findOne({ where: { subscriptionId, tenantId: getRequiredTenantId() } });
  }

  async findLiveByName(name: string): Promise<DomainEntity | null> {
    return await this.repository.findOne({
      where: { name, tenantId: getRequiredTenantId(), status: Not('ended' as const) },
    });
  }

  /** Domains with a problem staff should know about. */
  async findFailing(limit = 100): Promise<DomainEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), errorCode: Not(IsNull()), status: Not('ended' as const) },
      order: { updatedAt: 'ASC' },
      take: limit,
    });
  }

  async count(userId?: string): Promise<number> {
    return await this.repository.count({ where: { tenantId: getRequiredTenantId(), ...(userId ? { userId } : {}) } });
  }

  async countByContact(contactId: string): Promise<number> {
    const tenantId = getRequiredTenantId();
    const live = { tenantId, status: Not('ended' as const) };

    return await this.repository.count({
      where: [
        { ...live, ownerContactId: contactId },
        { ...live, adminContactId: contactId },
        { ...live, techContactId: contactId },
        { ...live, billingContactId: contactId },
      ],
    });
  }

  async findDue(limit = 50): Promise<DomainEntity[]> {
    return await this.repository.find({
      where: {
        tenantId: getRequiredTenantId(),
        status: Not('ended' as const),
        nextCheckAt: LessThanOrEqual(new Date()),
      },
      order: { nextCheckAt: 'ASC' },
      take: limit,
    });
  }

  async create(data: Partial<DomainEntity>): Promise<DomainEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  /** Writes only the given columns, so parallel changes of others are never overwritten. */
  async update(domain: DomainEntity, columns: Partial<DomainEntity>): Promise<DomainEntity> {
    await this.repository.update({ id: domain.id, tenantId: domain.tenantId }, columns);

    return Object.assign(domain, columns);
  }

  /** Puts a refused order back; false when it is not refused (any more), e.g. for the second of two requests. */
  async reopen(domain: DomainEntity, columns: Partial<DomainEntity>): Promise<boolean> {
    const target = { id: domain.id, tenantId: domain.tenantId, status: 'failed' as const };
    const reopened = { ...columns, status: 'ordered' as const };
    const result = await this.repository.update(target, reopened);

    if (result.affected) Object.assign(domain, reopened);

    return !!result.affected;
  }

  /** Reserves a domain for one process; false when another one works on it. */
  async lock(domain: DomainEntity): Promise<boolean> {
    const now = new Date();
    const lockedUntil = new Date(now.getTime() + LOCK_MS);
    const target = { id: domain.id, tenantId: domain.tenantId };
    const result = await this.repository.update(
      [
        { ...target, lockedUntil: IsNull() },
        { ...target, lockedUntil: LessThan(now) },
      ] as never,
      { lockedUntil },
    );

    return !!result.affected;
  }

  async unlock(domain: DomainEntity): Promise<void> {
    await this.repository.update({ id: domain.id, tenantId: domain.tenantId }, { lockedUntil: null });
  }

  async findBySubscriptions(subscriptionIds: string[]): Promise<DomainEntity[]> {
    return subscriptionIds.length > 0
      ? await this.repository.find({ where: { tenantId: getRequiredTenantId(), subscriptionId: In(subscriptionIds) } })
      : [];
  }
}
