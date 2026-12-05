import { IdentityRefreshSessionEntity, type IdentityRefreshSessionRevokedReason } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThan, Repository } from 'typeorm';

@Injectable()
export class RefreshSessionsRepository {
  constructor(
    @InjectRepository(IdentityRefreshSessionEntity)
    private readonly repository: Repository<IdentityRefreshSessionEntity>,
  ) {}

  async create(data: Partial<IdentityRefreshSessionEntity>): Promise<IdentityRefreshSessionEntity> {
    return this.repository.save(this.repository.create(data));
  }

  async findById(id: string): Promise<IdentityRefreshSessionEntity | null> {
    return this.repository.findOne({ where: { id } });
  }

  async findByTokenHash(tokenHash: string): Promise<IdentityRefreshSessionEntity | null> {
    return this.repository.findOne({ where: { tokenHash } });
  }

  async findByPreviousTokenHash(previousTokenHash: string): Promise<IdentityRefreshSessionEntity | null> {
    return this.repository.findOne({ where: { previousTokenHash } });
  }

  /**
   * Atomic compare-and-set rotation: only succeeds while `expectedHash` is still the current token of a live session
   * (`UPDATE … WHERE id = $id AND token_hash = $expected AND revoked_at IS NULL`). False when a parallel request
   * rotated first or the session was revoked meanwhile.
   */
  async rotate(id: string, expectedHash: string, nextHash: string, at: Date, idleExpiresAt: Date): Promise<boolean> {
    const result = await this.repository.update(
      { id, tokenHash: expectedHash, revokedAt: IsNull() },
      { tokenHash: nextHash, previousTokenHash: expectedHash, rotatedAt: at, lastUsedAt: at, idleExpiresAt },
    );

    return (result.affected ?? 0) > 0;
  }

  async touch(id: string, at: Date, idleExpiresAt: Date): Promise<void> {
    await this.repository.update({ id, revokedAt: IsNull() }, { lastUsedAt: at, idleExpiresAt });
  }

  /** Revokes one live session; false when it was already revoked (or does not exist). */
  async revoke(id: string, reason: IdentityRefreshSessionRevokedReason, at: Date = new Date()): Promise<boolean> {
    const result = await this.repository.update({ id, revokedAt: IsNull() }, { revokedAt: at, revokedReason: reason });

    return (result.affected ?? 0) > 0;
  }

  /** Revokes every live session of the user; returns how many were revoked. */
  async revokeAllForUser(
    userId: string,
    reason: IdentityRefreshSessionRevokedReason,
    at: Date = new Date(),
  ): Promise<number> {
    const result = await this.repository.update(
      { userId, revokedAt: IsNull() },
      { revokedAt: at, revokedReason: reason },
    );

    return result.affected ?? 0;
  }

  /** Housekeeping: deletes sessions whose absolute lifetime ended before `before`. */
  async deleteExpired(before: Date): Promise<void> {
    await this.repository.delete({ absoluteExpiresAt: LessThan(before) });
  }
}
