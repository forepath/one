import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Not, Repository } from 'typeorm';

import type { AlertRuleState } from '../constants/alert-manager.constants';
import { AlertRuleEntity } from '../entities/alert-rule.entity';

/** Rules on the services of the current tenant. */
@Injectable()
export class AlertRulesRepository {
  constructor(
    @InjectRepository(AlertRuleEntity)
    private readonly repository: Repository<AlertRuleEntity>,
  ) {}

  async findByItem(subscriptionItemId: string): Promise<AlertRuleEntity[]> {
    return await this.repository.find({
      where: { subscriptionItemId, tenantId: getRequiredTenantId() },
      order: { createdAt: 'ASC', name: 'ASC' },
    });
  }

  async findByItems(ids: readonly string[]): Promise<AlertRuleEntity[]> {
    return ids.length === 0
      ? []
      : await this.repository.find({ where: { subscriptionItemId: In([...ids]), tenantId: getRequiredTenantId() } });
  }

  async findByUser(userId: string): Promise<AlertRuleEntity[]> {
    return await this.repository.find({ where: { userId, tenantId: getRequiredTenantId() } });
  }

  async findById(id: string): Promise<AlertRuleEntity | null> {
    return await this.repository.findOne({ where: { id, tenantId: getRequiredTenantId() } });
  }

  /** How long the metric rules of each service have been waiting: the oldest check or request, null without any. */
  async findLastChecks(): Promise<Map<string, Date | null>> {
    const rows = await this.repository
      .createQueryBuilder('rule')
      .select('rule.subscription_item_id', 'itemId')
      .addSelect(
        `NULLIF(MIN(COALESCE(GREATEST(rule.last_evaluated_at, rule.source_failed_at), 'epoch'::timestamptz)), 'epoch'::timestamptz)`,
        'at',
      )
      .where('rule.tenant_id = :tenantId', { tenantId: getRequiredTenantId() })
      .andWhere('rule.enabled')
      .andWhere(`rule.condition ->> 'type' = 'metric'`)
      .groupBy('rule.subscription_item_id')
      .getRawMany<{ itemId: string; at: Date | null }>();

    return new Map(rows.map((row) => [row.itemId, row.at]));
  }

  async countConfigurable(subscriptionItemId: string): Promise<number> {
    return await this.repository.count({
      where: { subscriptionItemId, tenantId: getRequiredTenantId(), origin: Not('predefined') },
    });
  }

  async create(data: Partial<AlertRuleEntity>): Promise<AlertRuleEntity> {
    return await this.repository.save(this.repository.create({ ...data, tenantId: getRequiredTenantId() }));
  }

  async update(id: string, data: Partial<AlertRuleEntity>): Promise<void> {
    await this.repository.update({ id, tenantId: getRequiredTenantId() }, data as never);
  }

  /**
   * Writes a new state only when the rule is still enabled and in the state it was read in: one check wins when two run
   * at the same time, and a rule changed meanwhile keeps its new state.
   */
  async transition(rule: AlertRuleEntity, data: Partial<AlertRuleEntity>): Promise<boolean> {
    const result = await this.repository.update(
      { id: rule.id, tenantId: getRequiredTenantId(), state: rule.state as AlertRuleState, enabled: true },
      data as never,
    );

    return (result.affected ?? 0) > 0;
  }

  async delete(id: string): Promise<void> {
    await this.repository.delete({ id, tenantId: getRequiredTenantId() });
  }
}
