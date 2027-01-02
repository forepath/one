import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';

import { DomainRegistrarStateEntity } from '../entities/domain-registrar-state.entity';

@Injectable()
export class DomainRegistrarStatesRepository {
  constructor(
    @InjectRepository(DomainRegistrarStateEntity)
    private readonly repository: Repository<DomainRegistrarStateEntity>,
  ) {}

  async save(state: Omit<DomainRegistrarStateEntity, 'id' | 'tenantId'>): Promise<void> {
    await this.repository.upsert({ ...state, tenantId: getRequiredTenantId() }, ['tenantId', 'providerId']);
  }

  /** Registrars that no plan uses any more. */
  async removeOthers(providerIds: string[]): Promise<void> {
    await this.repository.delete({
      tenantId: getRequiredTenantId(),
      ...(providerIds.length > 0 ? { providerId: Not(In(providerIds)) } : {}),
    });
  }
}
