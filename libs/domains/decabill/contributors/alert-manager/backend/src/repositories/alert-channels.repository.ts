import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { isUniqueConstraintViolation } from '@forepath/shared/backend/util-database';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Not, Repository } from 'typeorm';

import { AlertChannelEntity } from '../entities/alert-channel.entity';

const LOGIN_CHANNEL_NAME = 'Login email';

/** Alert channels of the current tenant. */
@Injectable()
export class AlertChannelsRepository {
  constructor(
    @InjectRepository(AlertChannelEntity)
    private readonly repository: Repository<AlertChannelEntity>,
  ) {}

  async listByUser(userId: string): Promise<AlertChannelEntity[]> {
    return await this.repository.find({
      where: { userId, tenantId: getRequiredTenantId() },
      order: { isDefault: 'DESC', name: 'ASC' },
    });
  }

  async listAll(): Promise<AlertChannelEntity[]> {
    return await this.repository.find({
      where: { tenantId: getRequiredTenantId() },
      order: { userId: 'ASC', isDefault: 'DESC', name: 'ASC' },
    });
  }

  async findById(id: string): Promise<AlertChannelEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  async listOfUser(userId: string, ids: readonly string[]): Promise<AlertChannelEntity[]> {
    return ids.length === 0
      ? []
      : await this.repository.find({ where: { id: In([...ids]), userId, tenantId: getRequiredTenantId() } });
  }

  /** The login email is a channel of every customer from the start and the default until another one is chosen. */
  async ensureLogin(userId: string): Promise<void> {
    const existing = await this.listByUser(userId);

    if (existing.some((channel) => channel.kind === 'login_email')) return;

    try {
      await this.create({
        userId,
        kind: 'login_email',
        name: LOGIN_CHANNEL_NAME,
        target: {},
        isDefault: !existing.some((channel) => channel.isDefault),
        confirmedAt: new Date(),
      });
    } catch (error) {
      // Created at the same time.
      if (!isUniqueConstraintViolation(error)) throw error;
    }
  }

  async create(data: Partial<AlertChannelEntity>): Promise<AlertChannelEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, data: Partial<AlertChannelEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data as never);
  }

  /**
   * Writes only while the confirmation is the one that was read. Every new address or code changes the time the code was
   * sent, so a code never confirms another address and two requests at once send one code.
   */
  async updateConfirmation(read: AlertChannelEntity, data: Partial<AlertChannelEntity>): Promise<boolean> {
    const result = await this.repository.update(
      {
        id: read.id,
        tenantId: getRequiredTenantId(),
        confirmedAt: read.confirmedAt ? Not(IsNull()) : IsNull(),
        confirmationSentAt: read.confirmationSentAt ?? IsNull(),
      },
      data as never,
    );

    return (result.affected ?? 0) > 0;
  }

  /** Counts a failed message and pauses the channel from the given number on (one statement: messages at once count too). */
  async countFailure(id: string, pauseAfter: number, pausedUntil: Date): Promise<void> {
    await this.repository
      .createQueryBuilder()
      .update()
      .set({
        failureCount: () => 'failure_count + 1',
        pausedUntil: () =>
          'CASE WHEN failure_count + 1 >= :pauseAfter THEN CAST(:pausedUntil AS timestamptz) ELSE paused_until END',
      })
      .where('id = :id AND tenant_id = :tenantId', { id, tenantId: getRequiredTenantId(), pauseAfter, pausedUntil })
      .execute();
  }

  /** Counts an entered code; false when the attempts are used up (one statement: parallel guesses count too). */
  async takeConfirmationAttempt(id: string, max: number): Promise<boolean> {
    const result = await this.repository
      .createQueryBuilder()
      .update()
      .set({ confirmationAttempts: () => 'confirmation_attempts + 1' })
      .where('id = :id AND tenant_id = :tenantId AND confirmation_attempts < :max', {
        id,
        tenantId: getRequiredTenantId(),
        max,
      })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /** Makes one channel the only default of the customer. */
  async setDefault(userId: string, id: string): Promise<void> {
    const tenantId = getRequiredTenantId();

    await this.repository.manager.transaction(async (manager) => {
      await manager.update(AlertChannelEntity, { userId, tenantId, isDefault: true }, { isDefault: false });
      await manager.update(AlertChannelEntity, { id, userId, tenantId }, { isDefault: true });
    });
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
