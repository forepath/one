import { buildSearchTermCondition } from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, type QueryDeepPartialEntity, Repository } from 'typeorm';

import {
  OPENCODE_MCP_SERVERS_DELETE_CHUNK_SIZE,
  OPENCODE_MCP_SERVERS_UPSERT_CHUNK_SIZE,
} from '../constants/opencode-mcp-servers.constants';
import { OpencodeMcpServerEntity } from '../entities/opencode-mcp-server.entity';
import type { OpencodeCatalogListParams, OpencodeCatalogPage } from '../types/opencode-catalog.types';

const SEARCHED_COLUMNS = ['s.name', 's.title', 's.description', 's.status', 's.name'];

@Injectable()
export class OpencodeMcpServersRepository {
  constructor(
    @InjectRepository(OpencodeMcpServerEntity)
    private readonly repository: Repository<OpencodeMcpServerEntity>,
  ) {}

  async count(): Promise<number> {
    return await this.repository.count();
  }

  async listPage({
    search,
    limit,
    offset,
  }: OpencodeCatalogListParams): Promise<OpencodeCatalogPage<OpencodeMcpServerEntity>> {
    const condition = buildSearchTermCondition(SEARCHED_COLUMNS, search);
    const [items, total] = condition
      ? await this.repository
          .createQueryBuilder('s')
          .orderBy('s.title', 'ASC')
          .addOrderBy('s.name', 'ASC')
          .andWhere(condition.condition, condition.parameters)
          .skip(offset)
          .take(limit)
          .getManyAndCount()
      : await this.repository.findAndCount({ order: { title: 'ASC', name: 'ASC' }, take: limit, skip: offset });

    return { items, total };
  }

  /** In the order of their names, for the search index. */
  async listForIndex(offset: number, limit: number): Promise<OpencodeMcpServerEntity[]> {
    return await this.repository.find({ order: { name: 'ASC' }, skip: offset, take: limit });
  }

  async listByNames(names: string[]): Promise<OpencodeMcpServerEntity[]> {
    return await this.repository.findBy({ name: In(names) });
  }

  async listNames(): Promise<string[]> {
    return (await this.repository.find({ select: { name: true } })).map((row) => row.name);
  }

  async findByName(name: string): Promise<OpencodeMcpServerEntity | null> {
    return await this.repository.findOne({ where: { name } });
  }

  create(server: Partial<OpencodeMcpServerEntity>): OpencodeMcpServerEntity {
    return this.repository.create(server);
  }

  /** In parts, because a single statement would have more parameters than Postgres allows. */
  async upsert(servers: OpencodeMcpServerEntity[]): Promise<void> {
    for (let offset = 0; offset < servers.length; offset += OPENCODE_MCP_SERVERS_UPSERT_CHUNK_SIZE) {
      const part = servers.slice(offset, offset + OPENCODE_MCP_SERVERS_UPSERT_CHUNK_SIZE);

      // TypeORM cannot express lists of unknown values.
      await this.repository.upsert(part as QueryDeepPartialEntity<OpencodeMcpServerEntity>[], {
        conflictPaths: ['name'],
        skipUpdateIfNoValuesChanged: false,
      });
    }
  }

  async deleteByNames(names: string[]): Promise<number> {
    let removed = 0;

    for (let offset = 0; offset < names.length; offset += OPENCODE_MCP_SERVERS_DELETE_CHUNK_SIZE) {
      const { affected } = await this.repository
        .createQueryBuilder()
        .delete()
        .where('name IN (:...names)', {
          names: names.slice(offset, offset + OPENCODE_MCP_SERVERS_DELETE_CHUNK_SIZE),
        })
        .execute();

      removed += affected ?? 0;
    }

    return removed;
  }
}
