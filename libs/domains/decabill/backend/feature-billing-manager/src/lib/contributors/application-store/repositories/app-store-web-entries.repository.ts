import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { AppStoreWebEntryEntity } from '../entities/app-store-web-entry.entity';

import { leaseEnd } from './app-store-operations.repository';

/** Web entries of the swarms of the current tenant. */
@Injectable()
export class AppStoreWebEntriesRepository {
  constructor(
    @InjectRepository(AppStoreWebEntryEntity)
    private readonly repository: Repository<AppStoreWebEntryEntity>,
  ) {}

  async find(swarmId: string): Promise<AppStoreWebEntryEntity | null> {
    return await this.repository.findOne({ where: { swarmId, tenantId: getRequiredTenantId() } });
  }

  async findBySwarmIds(swarmIds: readonly string[]): Promise<AppStoreWebEntryEntity[]> {
    return swarmIds.length === 0
      ? []
      : await this.repository.find({ where: { swarmId: In([...swarmIds]), tenantId: getRequiredTenantId() } });
  }

  async findAll(): Promise<AppStoreWebEntryEntity[]> {
    return await this.repository.find({ where: { tenantId: getRequiredTenantId() } });
  }

  /** Swarms whose web addresses lead to the server. */
  async findByServer(itemId: string): Promise<AppStoreWebEntryEntity[]> {
    return await this.repository
      .createQueryBuilder('entry')
      .where('entry.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('entry.servers @> CAST(:server AS jsonb)', { server: JSON.stringify([{ itemId }]) })
      .getMany();
  }

  /** False: the servers were changed meanwhile, so what was found out does not count. */
  async patch(
    { swarmId, generation }: Pick<AppStoreWebEntryEntity, 'swarmId' | 'generation'>,
    data: Partial<Pick<AppStoreWebEntryEntity, 'state' | 'problem' | 'error' | 'checkedAt' | 'follow'>>,
  ): Promise<boolean> {
    const result = await this.repository.update({ swarmId, generation, tenantId: getRequiredTenantId() }, data);

    return (result.affected ?? 0) > 0;
  }

  /** The servers of a swarm that does not exist any more are nobody's entry. */
  async dropServers(swarmId: string): Promise<void> {
    await this.repository.update(
      { swarmId, tenantId: getRequiredTenantId() },
      { servers: [], follow: [], generation: () => 'generation + 1' },
    );
  }

  /** Before every step on a server; false: another process has it, or the servers were changed. */
  async renew({ swarmId, generation }: AppStoreWebEntryEntity, token: string, seconds: number): Promise<boolean> {
    const result = await this.repository.update(
      { swarmId, generation, leaseToken: token, tenantId: getRequiredTenantId() },
      { leasedUntil: leaseEnd(seconds) },
    );

    return (result.affected ?? 0) > 0;
  }

  /** One process works on the servers of an entry at a time. */
  async lease(swarmId: string, token: string, seconds: number): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ leaseToken: token, leasedUntil: leaseEnd(seconds) })
      .where('swarm_id = :swarmId AND tenant_id = :tenantId', { swarmId, tenantId: getRequiredTenantId() })
      .andWhere('(leased_until IS NULL OR leased_until < now())')
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /** While the work goes on. */
  async beat(swarmId: string, token: string, seconds: number): Promise<void> {
    await this.repository.update(
      { swarmId, leaseToken: token, tenantId: getRequiredTenantId() },
      { leasedUntil: leaseEnd(seconds) },
    );
  }

  async release(swarmId: string, token: string): Promise<void> {
    await this.repository.update(
      { swarmId, tenantId: getRequiredTenantId(), leaseToken: token },
      { leaseToken: null, leasedUntil: null },
    );
  }

  async delete(swarmId: string): Promise<void> {
    await this.repository.delete({ swarmId, tenantId: getRequiredTenantId() });
  }
}
