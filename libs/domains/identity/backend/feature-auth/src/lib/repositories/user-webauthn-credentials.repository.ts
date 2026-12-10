import { UserWebAuthnCredentialEntity } from '@forepath/identity/backend';
import { getTenantIdOrDefault } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';

/** WebAuthn credentials of users (login second factor). Every lookup is scoped to the owning user. */
@Injectable()
export class UserWebAuthnCredentialsRepository {
  constructor(
    @InjectRepository(UserWebAuthnCredentialEntity)
    private readonly repository: Repository<UserWebAuthnCredentialEntity>,
  ) {}

  async listForUser(userId: string): Promise<UserWebAuthnCredentialEntity[]> {
    return this.repository.find({ where: { userId }, order: { createdAt: 'ASC' } });
  }

  async countForUser(userId: string): Promise<number> {
    return this.repository.count({ where: { userId } });
  }

  /** Credential counts per user (users without credentials are absent). */
  async countByUserIds(userIds: string[]): Promise<Map<string, number>> {
    if (userIds.length === 0) {
      return new Map();
    }

    const rows: { userId: string; count: string }[] = await this.repository
      .createQueryBuilder('credential')
      .select('credential.userId', 'userId')
      .addSelect('COUNT(*)', 'count')
      .where({ userId: In(userIds) })
      .groupBy('credential.userId')
      .getRawMany();

    return new Map(rows.map((row) => [row.userId, Number(row.count)]));
  }

  async findForUser(userId: string, id: string): Promise<UserWebAuthnCredentialEntity | null> {
    return this.repository.findOne({ where: { id, userId } });
  }

  async findByCredentialIdForUser(userId: string, credentialId: string): Promise<UserWebAuthnCredentialEntity | null> {
    return this.repository.findOne({ where: { credentialId, userId } });
  }

  async existsByCredentialId(credentialId: string): Promise<boolean> {
    return this.repository.exists({ where: { credentialId } });
  }

  async create(
    data: Omit<Partial<UserWebAuthnCredentialEntity>, 'id' | 'tenantId'>,
  ): Promise<UserWebAuthnCredentialEntity> {
    const entity = this.repository.create({ ...data, tenantId: getTenantIdOrDefault() });

    return this.repository.save(entity);
  }

  async rename(userId: string, id: string, name: string): Promise<boolean> {
    const result = await this.repository.update({ id, userId }, { name });

    return (result.affected ?? 0) > 0;
  }

  /**
   * Records an accepted assertion: compare-and-set on the signature counter, so two concurrent uses of the same
   * counter value cannot both succeed.
   */
  async recordUse(id: string, expectedSignCount: string, newSignCount: number): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update(UserWebAuthnCredentialEntity)
      .set({ signCount: String(newSignCount), lastUsedAt: () => 'CURRENT_TIMESTAMP' })
      .where('id = :id AND sign_count = :expected', { id, expected: expectedSignCount })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  async removeForUser(userId: string, id: string): Promise<boolean> {
    const result = await this.repository.delete({ id, userId });

    return (result.affected ?? 0) > 0;
  }

  async removeAllForUser(userId: string): Promise<number> {
    const result = await this.repository.delete({ userId });

    return result.affected ?? 0;
  }
}
