import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { DomainContactEntity } from '../entities/domain-contact.entity';

/** Domain contacts of the current tenant. */
@Injectable()
export class DomainContactsRepository {
  constructor(
    @InjectRepository(DomainContactEntity)
    private readonly repository: Repository<DomainContactEntity>,
  ) {}

  async listByUser(userId: string): Promise<DomainContactEntity[]> {
    return await this.repository.find({ where: { tenantId: getRequiredTenantId(), userId }, order: { label: 'ASC' } });
  }

  async listAll(): Promise<DomainContactEntity[]> {
    return await this.repository.find({ where: { tenantId: getRequiredTenantId() }, order: { label: 'ASC' } });
  }

  async findOwned(id: string, userId: string): Promise<DomainContactEntity | null> {
    return await this.repository.findOne({ where: { id, userId, tenantId: getRequiredTenantId() } });
  }

  async listByIds(ids: string[]): Promise<DomainContactEntity[]> {
    return ids.length > 0
      ? await this.repository.find({ where: { id: In(ids), tenantId: getRequiredTenantId() } })
      : [];
  }

  async count(userId?: string): Promise<number> {
    return await this.repository.count({ where: { tenantId: getRequiredTenantId(), ...(userId ? { userId } : {}) } });
  }

  async create(data: Pick<DomainContactEntity, 'userId' | 'label' | 'data'>): Promise<DomainContactEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async save(contact: DomainContactEntity): Promise<DomainContactEntity> {
    return await this.repository.save(contact);
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
