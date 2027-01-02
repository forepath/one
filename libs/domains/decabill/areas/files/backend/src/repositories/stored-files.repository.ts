import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type FindOptionsWhere, In, IsNull, Like, Not, Repository } from 'typeorm';

import { StoredFileEntity } from '../entities/stored-file.entity';

const PENDING: FindOptionsWhere<StoredFileEntity>[] = [{ contentSha256: IsNull() }, { signature: IsNull() }];

/** The register of stored files. A storage key is unique across all tenants, so some lookups do not name a tenant. */
@Injectable()
export class StoredFilesRepository {
  constructor(@InjectRepository(StoredFileEntity) private readonly repository: Repository<StoredFileEntity>) {}

  async findByScopeKey(scope: string, storageKey: string): Promise<StoredFileEntity | null> {
    return await this.repository.findOne({ where: { scope, storageKey } });
  }

  async findById(
    id: string,
    { scopes, tenantId }: { scopes: readonly string[]; tenantId?: string },
  ): Promise<StoredFileEntity | null> {
    return await this.repository.findOne({ where: { id, scope: In([...scopes]), ...(tenantId ? { tenantId } : {}) } });
  }

  async listByContentSha256(contentSha256: string): Promise<StoredFileEntity[]> {
    return await this.repository.find({ where: { contentSha256 }, order: { createdAt: 'ASC' } });
  }

  async listByLongSha(longSha: string): Promise<StoredFileEntity[]> {
    return await this.repository.find({ where: { longSha }, order: { createdAt: 'ASC' } });
  }

  async listByShortSha(shortSha: string): Promise<StoredFileEntity[]> {
    return await this.repository.find({ where: { longSha: Like(`${shortSha}%`) }, order: { createdAt: 'ASC' } });
  }

  async listByKeys(scopes: readonly string[], storageKeys: readonly string[]): Promise<StoredFileEntity[]> {
    return await this.repository.find({ where: { scope: In([...scopes]), storageKey: In([...storageKeys]) } });
  }

  async listByScope(scope: string): Promise<StoredFileEntity[]> {
    return await this.repository.find({ where: { scope } });
  }

  /** Files of one tenant. Without `includeReserved`, only those whose content is known. */
  async listOfTenant(
    tenantId: string,
    scope: string,
    { includeReserved = false } = {},
  ): Promise<Pick<StoredFileEntity, 'storageKey' | 'createdAt'>[]> {
    return await this.repository.find({
      select: { id: true, storageKey: true, createdAt: true },
      where: { tenantId, scope, ...(includeReserved ? {} : { byteSize: Not(IsNull()) }) },
    });
  }

  /** Files without hashes or signature, oldest first. */
  async listPending(limit: number, offset: number): Promise<StoredFileEntity[]> {
    return await this.repository.find({ where: PENDING, order: { createdAt: 'ASC' }, take: limit, skip: offset });
  }

  async countPending(): Promise<number> {
    return await this.repository.count({ where: PENDING });
  }

  /** Stores a new entry. Its `longSha` follows from the id, so it stays empty until the next `save`. */
  async create(row: Pick<StoredFileEntity, 'tenantId' | 'scope' | 'storageKey'>): Promise<StoredFileEntity> {
    return await this.repository.save(this.repository.create({ ...row, longSha: '' }));
  }

  async save(row: StoredFileEntity): Promise<StoredFileEntity> {
    return await this.repository.save(row);
  }

  /** Only changes an entry that is still in the old scope. The answer is `false` when another process was faster. */
  async changeScope(id: string, from: string, update: Partial<StoredFileEntity>): Promise<boolean> {
    return Boolean((await this.repository.update({ id, scope: from }, update)).affected);
  }
}
