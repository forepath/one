import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, MoreThan, Repository } from 'typeorm';

import { PublicWithdrawalRequestEntity } from '../entities/public-withdrawal-request.entity';

@Injectable()
export class PublicWithdrawalRequestsRepository {
  constructor(
    @InjectRepository(PublicWithdrawalRequestEntity)
    private readonly repository: Repository<PublicWithdrawalRequestEntity>,
  ) {}

  async createRequest(
    subscriptionId: string,
    confirmationCode: string,
    expiresAt: Date,
  ): Promise<PublicWithdrawalRequestEntity> {
    const entity = this.repository.create({
      subscriptionId,
      confirmationCode,
      expiresAt,
    });

    return await this.repository.save(entity);
  }

  async createArticleOrderRequest(
    articleOrderId: string,
    confirmationCode: string,
    expiresAt: Date,
  ): Promise<PublicWithdrawalRequestEntity> {
    return await this.repository.save(this.repository.create({ articleOrderId, confirmationCode, expiresAt }));
  }

  async findActivePendingByArticleOrderId(
    articleOrderId: string,
    now: Date = new Date(),
  ): Promise<PublicWithdrawalRequestEntity | null> {
    return await this.repository.findOne({
      where: { articleOrderId, confirmedAt: IsNull(), expiresAt: MoreThan(now) },
      order: { createdAt: 'DESC' },
    });
  }

  async invalidateExpiredForArticleOrder(articleOrderId: string, now: Date = new Date()): Promise<void> {
    await this.repository.delete({ articleOrderId, confirmedAt: IsNull(), expiresAt: LessThanOrEqual(now) });
  }

  async findPendingById(id: string, now: Date = new Date()): Promise<PublicWithdrawalRequestEntity | null> {
    return await this.repository.findOne({
      where: {
        id,
        confirmedAt: IsNull(),
        expiresAt: MoreThan(now),
      },
    });
  }

  async findActivePendingBySubscriptionId(
    subscriptionId: string,
    now: Date = new Date(),
  ): Promise<PublicWithdrawalRequestEntity | null> {
    return await this.repository.findOne({
      where: {
        subscriptionId,
        confirmedAt: IsNull(),
        expiresAt: MoreThan(now),
      },
      order: { createdAt: 'DESC' },
    });
  }

  async invalidateExpiredOrConfirmedForSubscription(subscriptionId: string, now: Date = new Date()): Promise<void> {
    await this.repository.delete({
      subscriptionId,
      confirmedAt: IsNull(),
      expiresAt: LessThanOrEqual(now),
    });
  }

  /** Successful code check: marks the code verified and stores the hash of the (new) confirmation token. */
  async markCodeVerified(id: string, verifiedAt: Date, confirmationTokenHash: string): Promise<void> {
    await this.repository.update(id, { codeVerifiedAt: verifiedAt, confirmationTokenHash });
  }

  /**
   * Counts a wrong confirmation code atomically and returns the new count. At `maxAttempts` the request is expired
   * (code and token unusable; the customer has to start a new request).
   */
  async registerFailedCodeAttempt(id: string, now: Date, maxAttempts: number): Promise<number> {
    const result = await this.repository
      .createQueryBuilder()
      .update(PublicWithdrawalRequestEntity)
      .set({ failedCodeAttempts: () => 'failed_code_attempts + 1' })
      .where('id = :id', { id })
      .returning(['failedCodeAttempts'])
      .execute();
    const rows = Array.isArray(result.raw) ? (result.raw as Array<Record<string, unknown>>) : [];
    const attempts = Number(rows[0]?.['failed_code_attempts'] ?? rows[0]?.['failedCodeAttempts'] ?? maxAttempts);

    if (attempts >= maxAttempts) {
      await this.repository.update(id, { expiresAt: now, confirmationTokenHash: null });
    }

    return attempts;
  }

  async markConfirmed(id: string, confirmedAt: Date): Promise<void> {
    await this.repository.update(id, { confirmedAt });
  }
}
