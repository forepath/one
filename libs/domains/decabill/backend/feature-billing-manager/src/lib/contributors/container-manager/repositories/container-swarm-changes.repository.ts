import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { LessThan, Repository } from 'typeorm';

import { ContainerSwarmChangeEntity } from '../entities/container-swarm-change.entity';

@Injectable()
export class ContainerSwarmChangesRepository {
  constructor(
    @InjectRepository(ContainerSwarmChangeEntity)
    private readonly repository: Repository<ContainerSwarmChangeEntity>,
  ) {}

  async create(
    params: Pick<
      ContainerSwarmChangeEntity,
      'swarmId' | 'kind' | 'status' | 'details' | 'error' | 'actorUserId' | 'asAdmin'
    >,
  ): Promise<void> {
    await this.repository.save(
      this.repository.create({
        ...params,
        error: params.error?.slice(0, 300) ?? null,
        tenantId: getRequiredTenantId(),
      }),
    );
  }

  async findRecent(swarmId: string, limit: number): Promise<ContainerSwarmChangeEntity[]> {
    return await this.repository.find({
      where: { swarmId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async deleteOlderThan(before: Date): Promise<void> {
    await this.repository.delete({ tenantId: getRequiredTenantId(), createdAt: LessThan(before) });
  }
}
