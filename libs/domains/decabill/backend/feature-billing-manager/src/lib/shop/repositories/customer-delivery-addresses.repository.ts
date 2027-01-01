import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { CustomerDeliveryAddressEntity } from '../entities/customer-delivery-address.entity';

@Injectable()
export class CustomerDeliveryAddressesRepository {
  constructor(
    @InjectRepository(CustomerDeliveryAddressEntity)
    private readonly repository: Repository<CustomerDeliveryAddressEntity>,
  ) {}

  async findAllByUser(userId: string): Promise<CustomerDeliveryAddressEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId(), userId },
      order: { isDefault: 'DESC', createdAt: 'ASC', id: 'ASC' },
    });
  }

  async countByUser(userId: string): Promise<number> {
    return await this.repository.count({ where: { tenantId: getRequiredTenantId(), userId } });
  }

  /** Ownership check included: another customer's address is reported as missing (no existence leak). */
  async findOwnedOrThrow(userId: string, id: string): Promise<CustomerDeliveryAddressEntity> {
    const row = await this.repository.findOne({ where: { id, userId, tenantId: getRequiredTenantId() } });

    if (!row) {
      throw new NotFoundException('Delivery address not found');
    }

    return row;
  }

  async findDefault(userId: string): Promise<CustomerDeliveryAddressEntity | null> {
    return await this.repository.findOne({ where: { tenantId: getRequiredTenantId(), userId, isDefault: true } });
  }

  async transaction<T>(run: (manager: EntityManager) => Promise<T>): Promise<T> {
    return await this.repository.manager.transaction(run);
  }

  /** Clears the default flag of the user's other addresses (one default per user, unique partial index). */
  async clearDefault(manager: EntityManager, userId: string, exceptId?: string): Promise<void> {
    const qb = manager
      .createQueryBuilder()
      .update(CustomerDeliveryAddressEntity)
      .set({ isDefault: false })
      .where('tenant_id = :tenantId AND user_id = :userId AND is_default = true', {
        tenantId: getRequiredTenantId(),
        userId,
      });

    if (exceptId) {
      qb.andWhere('id <> :exceptId', { exceptId });
    }

    await qb.execute();
  }

  async save(
    manager: EntityManager,
    row: Partial<CustomerDeliveryAddressEntity>,
  ): Promise<CustomerDeliveryAddressEntity> {
    return await manager.getRepository(CustomerDeliveryAddressEntity).save({ ...row, tenantId: getRequiredTenantId() });
  }

  async delete(manager: EntityManager, id: string): Promise<void> {
    await manager.getRepository(CustomerDeliveryAddressEntity).delete({ id, tenantId: getRequiredTenantId() });
  }

  /** Oldest remaining address of the user (becomes default when the default is deleted). */
  async findOldest(manager: EntityManager, userId: string): Promise<CustomerDeliveryAddressEntity | null> {
    return await manager.getRepository(CustomerDeliveryAddressEntity).findOne({
      where: { tenantId: getRequiredTenantId(), userId },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }
}
