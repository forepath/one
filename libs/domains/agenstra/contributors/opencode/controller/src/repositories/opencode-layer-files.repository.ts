import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type FindOptionsWhere, IsNull, Like, Repository } from 'typeorm';

import { OpencodeLayerFileEntity } from '../entities/opencode-layer-file.entity';
import type { OpencodeLayerOwner, OpencodeLayerPath } from '../types/opencode-layer-files.types';

@Injectable()
export class OpencodeLayerFilesRepository {
  constructor(
    @InjectRepository(OpencodeLayerFileEntity)
    private readonly repository: Repository<OpencodeLayerFileEntity>,
  ) {}

  async findByPath(target: OpencodeLayerPath): Promise<OpencodeLayerFileEntity | null> {
    return await this.repository.findOne({ where: this.within(target, target.path) });
  }

  /** Everything in one layer whose path starts with `prefix`. */
  async listByPathPrefix({ scope, clientId }: OpencodeLayerOwner, prefix: string): Promise<OpencodeLayerFileEntity[]> {
    return await this.repository.find({ where: this.within({ scope, clientId }, Like(`${prefix}%`)) });
  }

  async hasEntriesBelow(target: OpencodeLayerPath): Promise<boolean> {
    const rows = await this.repository.find({ where: this.within(target, Like(`${target.path}/%`)), take: 1 });

    return rows.length > 0;
  }

  /** The path itself and everything below it, in the layers of all workspaces. */
  async listAtOrBelowInAllLayers(path: string): Promise<OpencodeLayerFileEntity[]> {
    const exact = await this.repository.find({ where: { path } });
    const descendants = await this.repository.find({ where: { path: Like(`${path}/%`) } });

    return [...exact, ...descendants];
  }

  /** What the environments of a workspace get: the files for all workspaces and its own. */
  async listForClient(clientId: string): Promise<OpencodeLayerFileEntity[]> {
    return await this.repository.find({
      where: [
        { scope: 'global', clientId: IsNull() },
        { scope: 'workspace', clientId },
      ],
    });
  }

  create(file: Partial<OpencodeLayerFileEntity>): OpencodeLayerFileEntity {
    return this.repository.create(file);
  }

  async save(file: OpencodeLayerFileEntity): Promise<OpencodeLayerFileEntity> {
    return await this.repository.save(file);
  }

  async remove(files: OpencodeLayerFileEntity | OpencodeLayerFileEntity[]): Promise<void> {
    await this.repository.remove(files as OpencodeLayerFileEntity[]);
  }

  private within(
    { scope, clientId }: OpencodeLayerOwner,
    path: FindOptionsWhere<OpencodeLayerFileEntity>['path'],
  ): FindOptionsWhere<OpencodeLayerFileEntity> {
    return { scope, clientId: clientId ?? IsNull(), path };
  }
}
