import { applyUserTenantFilter, getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { ReservedHostnameEntity } from '../entities/reserved-hostname.entity';

@Injectable()
export class ReservedHostnamesRepository {
  constructor(
    @InjectRepository(ReservedHostnameEntity)
    private readonly repository: Repository<ReservedHostnameEntity>,
  ) {}

  async existsByHostname(hostname: string): Promise<boolean> {
    const qb = this.repository
      .createQueryBuilder('host')
      .innerJoin('host.subscriptionItem', 'item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('host.hostname = :hostname', { hostname });

    applyUserTenantFilter(qb, 'user');

    const count = await qb.getCount();

    return count > 0;
  }

  async create(
    hostname: string,
    subscriptionItemId: string,
    owner?: { module: string; ref: string },
  ): Promise<ReservedHostnameEntity> {
    const entity = this.repository.create({
      hostname,
      subscriptionItemId,
      ownerModule: owner?.module ?? null,
      ownerRef: owner?.ref ?? null,
      dnsZoneId: null,
      dnsRecordRef: null,
    });

    return await this.repository.save(entity);
  }

  /** Labels leased by modules for an item (optionally of one owner module / reference). */
  async findOwnedByItem(
    subscriptionItemId: string,
    owner?: { module: string; ref?: string },
  ): Promise<ReservedHostnameEntity[]> {
    const qb = this.repository
      .createQueryBuilder('host')
      .innerJoin('host.subscriptionItem', 'item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('host.subscription_item_id = :subscriptionItemId', { subscriptionItemId })
      .andWhere('host.owner_module IS NOT NULL')
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (owner) qb.andWhere('host.owner_module = :module', { module: owner.module });

    if (owner?.ref) qb.andWhere('host.owner_ref = :ref', { ref: owner.ref });

    return await qb.getMany();
  }

  async updateDnsRecord(id: string, dnsZoneId: string | null, dnsRecordRef: string | null): Promise<void> {
    await this.repository.update(id, { dnsZoneId, dnsRecordRef });
  }

  /** The label belongs to another service from now on. */
  async updateItem(id: string, subscriptionItemId: string): Promise<void> {
    await this.repository.update(id, { subscriptionItemId });
  }

  async deleteById(id: string): Promise<void> {
    await this.repository.delete(id);
  }

  async deleteBySubscriptionItemId(subscriptionItemId: string): Promise<void> {
    const row = await this.findBySubscriptionItemId(subscriptionItemId);

    if (row) {
      await this.repository.delete(row.id);
    }
  }

  async findBySubscriptionItemId(subscriptionItemId: string): Promise<ReservedHostnameEntity | null> {
    const qb = this.repository
      .createQueryBuilder('host')
      .innerJoin('host.subscriptionItem', 'item')
      .innerJoin('item.subscription', 'sub')
      .innerJoin('users', 'user', 'user.id = sub.user_id')
      .where('host.subscription_item_id = :subscriptionItemId', { subscriptionItemId })
      // The service's own hostname (labels leased by modules have an owner).
      .andWhere('host.owner_module IS NULL')
      .andWhere('user.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    return await qb.getOne();
  }
}
