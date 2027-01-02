import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, EntityManager, In, Repository } from 'typeorm';

import { DocumentBuildingBlockVersionEntity } from '../entities/document-building-block-version.entity';
import { DocumentBuildingBlockEntity } from '../entities/document-building-block.entity';
import type { BuildingBlockListParams } from '../types/document-lists.types';

/** Building blocks (masters with draft content) and their immutable published versions, scoped to the tenant. */
@Injectable()
export class DocumentBuildingBlocksRepository {
  constructor(
    @InjectRepository(DocumentBuildingBlockEntity)
    private readonly blocks: Repository<DocumentBuildingBlockEntity>,
    @InjectRepository(DocumentBuildingBlockVersionEntity)
    private readonly versions: Repository<DocumentBuildingBlockVersionEntity>,
  ) {}

  async list(params: BuildingBlockListParams): Promise<{ items: DocumentBuildingBlockEntity[]; total: number }> {
    const qb = this.blocks
      .createQueryBuilder('block')
      .where('block.tenant_id = :tenantId', { tenantId: getTenantIdOrDefault() });

    if (!params.includeArchived) {
      qb.andWhere('block.archived_at IS NULL');
    }

    const search = params.search?.trim();

    if (search) {
      const pattern = `%${search.replace(/[\\%_]/g, (char) => `\\${char}`)}%`;

      qb.andWhere(
        new Brackets((where) => {
          where
            .where('block.name ILIKE :pattern', { pattern })
            .orWhere('block.number ILIKE :pattern', { pattern })
            .orWhere('block.category ILIKE :pattern', { pattern });
        }),
      );
    }

    const [items, total] = await qb
      .orderBy('block.updated_at', 'DESC')
      .addOrderBy('block.id', 'ASC')
      .take(params.limit)
      .skip(params.offset)
      .getManyAndCount();

    return { items, total };
  }

  async findById(id: string): Promise<DocumentBuildingBlockEntity | null> {
    return await this.blocks.findOne({ where: { id, tenantId: getTenantIdOrDefault() } });
  }

  async getById(id: string): Promise<DocumentBuildingBlockEntity> {
    const block = await this.findById(id);

    if (!block) {
      throw new NotFoundException(`Building block with ID ${id} not found`);
    }

    return block;
  }

  async listByIds(ids: string[]): Promise<DocumentBuildingBlockEntity[]> {
    if (!ids.length) return [];

    return await this.blocks.find({ where: { id: In([...new Set(ids)]), tenantId: getTenantIdOrDefault() } });
  }

  async create(
    data: Partial<DocumentBuildingBlockEntity>,
    manager?: EntityManager,
  ): Promise<DocumentBuildingBlockEntity> {
    const repository = manager ? manager.getRepository(DocumentBuildingBlockEntity) : this.blocks;

    return await repository.save(repository.create({ ...data, tenantId: getTenantIdOrDefault() }));
  }

  async save(block: DocumentBuildingBlockEntity, manager?: EntityManager): Promise<DocumentBuildingBlockEntity> {
    const repository = manager ? manager.getRepository(DocumentBuildingBlockEntity) : this.blocks;

    return await repository.save(block);
  }

  /** Runs `work` in a transaction holding a row lock on the block (publishing). */
  async withLockedBlock<T>(
    id: string,
    work: (block: DocumentBuildingBlockEntity, manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    return await this.blocks.manager.transaction(async (manager) => {
      const block = await manager.getRepository(DocumentBuildingBlockEntity).findOne({
        where: { id, tenantId: getTenantIdOrDefault() },
        lock: { mode: 'pessimistic_write' },
      });

      if (!block) {
        throw new NotFoundException(`Building block with ID ${id} not found`);
      }

      return await work(block, manager);
    });
  }

  async createVersion(
    data: Pick<DocumentBuildingBlockVersionEntity, 'blockId' | 'version' | 'content' | 'publishedByUserId'>,
    manager?: EntityManager,
  ): Promise<DocumentBuildingBlockVersionEntity> {
    const repository = manager ? manager.getRepository(DocumentBuildingBlockVersionEntity) : this.versions;

    return await repository.save(repository.create({ ...data, tenantId: getTenantIdOrDefault() }));
  }

  async listVersions(blockId: string): Promise<DocumentBuildingBlockVersionEntity[]> {
    return await this.versions.find({
      where: { blockId, tenantId: getTenantIdOrDefault() },
      order: { version: 'DESC' },
    });
  }

  async findVersion(versionId: string, blockId?: string): Promise<DocumentBuildingBlockVersionEntity | null> {
    return await this.versions.findOne({
      where: { id: versionId, tenantId: getTenantIdOrDefault(), ...(blockId ? { blockId } : {}) },
    });
  }

  async listVersionsByIds(ids: string[]): Promise<DocumentBuildingBlockVersionEntity[]> {
    if (!ids.length) return [];

    return await this.versions.find({ where: { id: In([...new Set(ids)]), tenantId: getTenantIdOrDefault() } });
  }

  /** Versions of several blocks, newest first. */
  async listVersionsOfBlocks(blockIds: readonly string[]): Promise<DocumentBuildingBlockVersionEntity[]> {
    return await this.versions.find({
      where: { blockId: In([...blockIds]), tenantId: getTenantIdOrDefault() },
      order: { version: 'DESC' },
    });
  }
}
