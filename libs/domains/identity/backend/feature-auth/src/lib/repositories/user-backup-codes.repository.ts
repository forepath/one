import { UserBackupCodeEntity } from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';

/** Batch facts of a user's current backup codes (null: never generated). */
export interface BackupCodeBatch {
  batchId: string;
  salt: string;
  createdAt: Date;
}

@Injectable()
export class UserBackupCodesRepository {
  constructor(
    @InjectRepository(UserBackupCodeEntity)
    private readonly repository: Repository<UserBackupCodeEntity>,
  ) {}

  async findBatch(userId: string): Promise<BackupCodeBatch | null> {
    const row = await this.repository.findOne({ where: { userId }, order: { createdAt: 'DESC' } });

    return row ? { batchId: row.batchId, salt: row.salt, createdAt: row.createdAt } : null;
  }

  async countRemaining(userId: string): Promise<number> {
    return this.repository.count({ where: { userId, usedAt: IsNull() } });
  }

  /** Replaces every code of the user with the new batch in one transaction. */
  async replaceForUser(userId: string, batch: { batchId: string; salt: string; codeHashes: string[] }): Promise<void> {
    const tenantId = getTenantIdOrDefault();

    await this.repository.manager.transaction(async (manager) => {
      await manager.delete(UserBackupCodeEntity, { userId });
      await manager.insert(
        UserBackupCodeEntity,
        batch.codeHashes.map((codeHash) => ({
          tenantId,
          userId,
          batchId: batch.batchId,
          salt: batch.salt,
          codeHash,
        })),
      );
    });
  }

  /** Marks the unused code with this hash as used; false when absent or already used (concurrent use included). */
  async consume(userId: string, codeHash: string): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(UserBackupCodeEntity)
      .set({ usedAt: () => 'CURRENT_TIMESTAMP' })
      .where('user_id = :userId AND code_hash = :codeHash AND used_at IS NULL', { userId, codeHash })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async removeAllForUser(userId: string): Promise<void> {
    await this.repository.delete({ userId });
  }
}
