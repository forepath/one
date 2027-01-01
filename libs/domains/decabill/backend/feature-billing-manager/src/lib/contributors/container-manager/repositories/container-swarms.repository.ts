import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';

import { ContainerSwarmEntity } from '../entities/container-swarm.entity';

export type SwarmPatch = Partial<
  Pick<
    ContainerSwarmEntity,
    | 'name'
    | 'description'
    | 'state'
    | 'clusterId'
    | 'networksReady'
    | 'addressPool'
    | 'mtu'
    | 'rotateTokens'
    | 'dissolveForce'
    | 'publishedPorts'
    | 'error'
    | 'startedAt'
    | 'lastCheckedAt'
  >
>;

@Injectable()
export class ContainerSwarmsRepository {
  constructor(
    @InjectRepository(ContainerSwarmEntity)
    private readonly repository: Repository<ContainerSwarmEntity>,
  ) {}

  async findById(id: string): Promise<ContainerSwarmEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async findByIdAndUserId(id: string, userId: string): Promise<ContainerSwarmEntity | null> {
    return await this.repository.findOne({ where: { id, userId, tenantId: getRequiredTenantId() } });
  }

  async findByIds(ids: readonly string[]): Promise<ContainerSwarmEntity[]> {
    if (ids.length === 0) return [];

    return await this.repository.find({ where: { id: In([...ids]), tenantId: getRequiredTenantId() } });
  }

  async findByUserId(userId: string): Promise<ContainerSwarmEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { name: 'ASC' },
    });
  }

  async findByUserIdAndName(userId: string, name: string): Promise<ContainerSwarmEntity | null> {
    return await this.repository.findOne({ where: { userId, name, tenantId: getRequiredTenantId() } });
  }

  async findPage(params: {
    userId?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ rows: ContainerSwarmEntity[]; total: number }> {
    const qb = this.repository
      .createQueryBuilder('swarm')
      .where('swarm.tenant_id = :tenantId', { tenantId: getRequiredTenantId() });

    if (params.userId) qb.andWhere('swarm.user_id = :userId', { userId: params.userId });

    if (params.search?.trim()) {
      qb.andWhere('swarm.name ILIKE :search', {
        search: `%${params.search.trim().replace(/[\\%_]/g, (char) => `\\${char}`)}%`,
      });
    }

    const [rows, total] = await qb
      .orderBy('swarm.created_at', 'DESC')
      .take(params.limit)
      .skip(params.offset)
      .getManyAndCount();

    return { rows, total };
  }

  /** The longest unchecked first. */
  async findAllIds(): Promise<string[]> {
    const rows = await this.repository.find({
      select: { id: true },
      where: { tenantId: getRequiredTenantId() },
      order: { lastCheckedAt: { direction: 'ASC', nulls: 'FIRST' } },
    });

    return rows.map((row) => row.id);
  }

  async exists(userId?: string): Promise<boolean> {
    return (
      (await this.repository.count({ where: { tenantId: getRequiredTenantId(), ...(userId ? { userId } : {}) } })) > 0
    );
  }

  async create(
    params: Pick<ContainerSwarmEntity, 'userId' | 'name' | 'description' | 'networkId'>,
  ): Promise<ContainerSwarmEntity> {
    return await this.repository.save(
      this.repository.create({ ...params, tenantId: getRequiredTenantId(), state: 'planned', publishedPorts: [] }),
    );
  }

  /** Changes single columns. A swarm that is being dissolved keeps that state. */
  async patch(id: string, patch: SwarmPatch): Promise<void> {
    await this.repository.update(
      {
        id,
        tenantId: getRequiredTenantId(),
        ...(patch.state && patch.state !== 'dissolving' ? { state: Not('dissolving') } : {}),
      } as never,
      { ...patch, ...(patch.error ? { error: patch.error.slice(0, 300) } : {}) } as never,
    );
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }

  /** Takes (or extends) the right to work on a swarm; false while another process has it. */
  async lease(id: string, token: string, durationMs: number): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ leaseToken: token, leasedUntil: () => `now() + make_interval(secs => ${Math.ceil(durationMs / 1000)})` })
      .where('id = :id AND tenant_id = :tenantId', { id, tenantId: getRequiredTenantId() })
      .andWhere('(leased_until IS NULL OR leased_until < now() OR lease_token = :token)', { token })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async release(id: string, token: string): Promise<void> {
    await this.repository.update(
      { id, tenantId: getRequiredTenantId(), leaseToken: token },
      { leaseToken: null, leasedUntil: null },
    );
  }
}
