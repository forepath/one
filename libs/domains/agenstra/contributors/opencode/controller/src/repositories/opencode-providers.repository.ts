import { buildSearchTermCondition } from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

import { OpencodeProviderEntity } from '../entities/opencode-provider.entity';
import type { OpencodeCatalogListParams, OpencodeCatalogPage } from '../types/opencode-catalog.types';

const SEARCHED_COLUMNS = ['p.name', 'p.id', 'p.npm', 'p.api'];

@Injectable()
export class OpencodeProvidersRepository {
  constructor(
    @InjectRepository(OpencodeProviderEntity)
    private readonly repository: Repository<OpencodeProviderEntity>,
  ) {}

  async count(): Promise<number> {
    return await this.repository.count();
  }

  async countWithModels(): Promise<number> {
    return await this.repository
      .createQueryBuilder('p')
      .where(`jsonb_typeof(p.models) = 'array'`)
      .andWhere(`jsonb_array_length(p.models) > 0`)
      .getCount();
  }

  /** Whether there are models, and whether one of them has a status. */
  async readModelStatus(): Promise<{ hasModels: boolean; hasStatus: boolean }> {
    const [row] = (await this.repository.query(
      `SELECT
         EXISTS (SELECT 1 FROM opencode_providers p, jsonb_array_elements(p.models) m) AS "hasModels",
         EXISTS (
           SELECT 1 FROM opencode_providers p, jsonb_array_elements(p.models) m WHERE m ? 'status'
         ) AS "hasStatus"`,
    )) as Array<{ hasModels: boolean; hasStatus: boolean }>;

    return { hasModels: !!row?.hasModels, hasStatus: !!row?.hasStatus };
  }

  async listPage({
    search,
    limit,
    offset,
  }: OpencodeCatalogListParams): Promise<OpencodeCatalogPage<OpencodeProviderEntity>> {
    const condition = buildSearchTermCondition(SEARCHED_COLUMNS, search);
    const [items, total] = condition
      ? await this.repository
          .createQueryBuilder('p')
          .orderBy('p.name', 'ASC')
          .addOrderBy('p.id', 'ASC')
          .andWhere(condition.condition, condition.parameters)
          .skip(offset)
          .take(limit)
          .getManyAndCount()
      : await this.repository.findAndCount({ order: { name: 'ASC', id: 'ASC' }, take: limit, skip: offset });

    return { items, total };
  }

  /** In the order of their ids, for the search index. */
  async listForIndex(offset: number, limit: number): Promise<OpencodeProviderEntity[]> {
    return await this.repository.find({ order: { id: 'ASC' }, skip: offset, take: limit });
  }

  async listByIds(ids: string[]): Promise<OpencodeProviderEntity[]> {
    return await this.repository.find({ where: { id: In(ids) } });
  }

  async findById(id: string): Promise<OpencodeProviderEntity | null> {
    return await this.repository.findOne({ where: { id } });
  }

  create(provider: Partial<OpencodeProviderEntity>): OpencodeProviderEntity {
    return this.repository.create(provider);
  }

  async upsert(providers: OpencodeProviderEntity[]): Promise<void> {
    await this.repository.upsert(providers, { conflictPaths: ['id'], skipUpdateIfNoValuesChanged: false });
  }

  /** Deletes all others. Returns the ids that were found, and how many rows the database deleted. */
  async deleteExcept(keepIds: string[]): Promise<{ ids: string[]; removed: number }> {
    const stale = await this.repository
      .createQueryBuilder('p')
      .select(['p.id'])
      .where('p.id NOT IN (:...keepIds)', { keepIds })
      .getMany();
    const { affected } = await this.repository
      .createQueryBuilder()
      .delete()
      .where('id NOT IN (:...keepIds)', { keepIds })
      .execute();

    return { ids: stale.map((row) => row.id), removed: affected ?? 0 };
  }
}
