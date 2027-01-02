import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { OpencodeLayerFileSyncTargetEntity } from '../entities/opencode-layer-file-sync-target.entity';

@Injectable()
export class OpencodeLayerFileSyncTargetsRepository {
  constructor(
    @InjectRepository(OpencodeLayerFileSyncTargetEntity)
    private readonly repository: Repository<OpencodeLayerFileSyncTargetEntity>,
  ) {}

  async findByFileAndAgent(fileId: string, agentId: string): Promise<OpencodeLayerFileSyncTargetEntity | null> {
    return await this.repository.findOne({ where: { fileId, agentId } });
  }

  async findWithFile(id: string): Promise<OpencodeLayerFileSyncTargetEntity | null> {
    return await this.repository.findOne({ where: { id }, relations: { file: true } });
  }

  /** Waiting and failed targets, the oldest first. */
  async listPendingIds(max: number): Promise<string[]> {
    const rows = await this.repository.find({
      where: { syncStatus: In(['pending', 'failed']) },
      order: { updatedAt: 'ASC' },
      take: max,
      select: { id: true },
    });

    return rows.map((row) => row.id);
  }

  async resetFailed(agentId: string): Promise<void> {
    await this.repository.update({ agentId, syncStatus: 'failed' }, { syncStatus: 'pending', lastError: null });
  }

  create(target: Partial<OpencodeLayerFileSyncTargetEntity>): OpencodeLayerFileSyncTargetEntity {
    return this.repository.create(target);
  }

  async save(target: OpencodeLayerFileSyncTargetEntity): Promise<OpencodeLayerFileSyncTargetEntity> {
    return await this.repository.save(target);
  }
}
