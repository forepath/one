import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { OpencodeConfigSyncTargetEntity } from '../entities/opencode-config-sync-target.entity';

@Injectable()
export class OpencodeConfigSyncTargetsRepository {
  constructor(
    @InjectRepository(OpencodeConfigSyncTargetEntity)
    private readonly repository: Repository<OpencodeConfigSyncTargetEntity>,
  ) {}

  async findById(id: string): Promise<OpencodeConfigSyncTargetEntity | null> {
    return await this.repository.findOne({ where: { id } });
  }

  async findByAgentId(agentId: string): Promise<OpencodeConfigSyncTargetEntity | null> {
    return await this.repository.findOne({ where: { agentId } });
  }

  /** Waiting and failed targets, the oldest first. With `clientId` only those of one workspace. */
  async listPendingIds(max: number, clientId?: string): Promise<string[]> {
    const rows = await this.repository.find({
      where: { ...(clientId ? { clientId } : {}), syncStatus: In(['pending', 'failed']) },
      order: { updatedAt: 'ASC' },
      take: max,
      select: { id: true },
    });

    return rows.map((row) => row.id);
  }

  async listSynced(max: number): Promise<OpencodeConfigSyncTargetEntity[]> {
    return await this.repository.find({ where: { syncStatus: 'synced' }, order: { updatedAt: 'ASC' }, take: max });
  }

  create(target: Partial<OpencodeConfigSyncTargetEntity>): OpencodeConfigSyncTargetEntity {
    return this.repository.create(target);
  }

  async save(target: OpencodeConfigSyncTargetEntity): Promise<OpencodeConfigSyncTargetEntity> {
    return await this.repository.save(target);
  }

  async delete(criteria: { id: string } | { clientId: string; agentId: string }): Promise<void> {
    await this.repository.delete(criteria);
  }
}
