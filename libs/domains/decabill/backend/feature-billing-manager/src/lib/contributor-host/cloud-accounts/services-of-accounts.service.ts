import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';

import type { CustomerCloudAccountServiceDto } from '../../cloud-accounts/dto/customer-cloud-account.dto';
import type { AccountServicesApi, AccountSubscription } from '../../cloud-accounts/types/account-services.types';
import { ServicePlanEntity } from '../../entities/service-plan.entity';
import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';
import { SubscriptionEntity, SubscriptionStatus } from '../../entities/subscription.entity';

const ENDED_SUBSCRIPTION_STATUSES = [SubscriptionStatus.CANCELED];
const MAX_CHECKED_SERVERS = 50;

/** Tells the area cloud-accounts which services run in an account. Goes with the area subscriptions. */
@Injectable()
export class ServicesOfAccountsService implements AccountServicesApi {
  constructor(private readonly dataSource: DataSource) {}

  async list(accountId: string, userId: string): Promise<CustomerCloudAccountServiceDto[]> {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT item.id AS item_id, item.display_name, item.hostname, item.provisioning_status,
              item.left_in_customer_cloud_at, sub.id AS subscription_id, sub.number, sub.status, plan.name AS plan_name
         FROM billing_subscription_items item
         JOIN billing_subscriptions sub ON sub.id = item.subscription_id
         JOIN billing_service_plans plan ON plan.id = sub.plan_id
        WHERE item.customer_cloud_account_id = $1 AND sub.user_id = $2
        ORDER BY item.created_at DESC
        LIMIT 500`,
      [accountId, userId],
    );

    return rows.map((row) => ({
      subscriptionId: String(row['subscription_id']),
      subscriptionNumber: (row['number'] as string | null) ?? null,
      itemId: String(row['item_id']),
      planName: String(row['plan_name'] ?? ''),
      displayName: (row['display_name'] as string | null) ?? null,
      hostname: (row['hostname'] as string | null) ?? null,
      subscriptionStatus: String(row['status']),
      provisioningStatus: String(row['provisioning_status']),
      leftInCustomerCloudAt: row['left_in_customer_cloud_at']
        ? new Date(row['left_in_customer_cloud_at'] as string).toISOString()
        : null,
    }));
  }

  async countLive(accountIds: readonly string[]): Promise<Map<string, number>> {
    const rows: Array<{ account_id: string; count: string }> = await this.dataSource.query(
      `SELECT item.customer_cloud_account_id AS account_id, COUNT(*)::text AS count
         FROM billing_subscription_items item
         JOIN billing_subscriptions sub ON sub.id = item.subscription_id
        WHERE item.customer_cloud_account_id = ANY($1::uuid[]) AND sub.status::text <> ALL($2::text[])
        GROUP BY item.customer_cloud_account_id`,
      [[...accountIds], ENDED_SUBSCRIPTION_STATUSES],
    );

    return new Map(rows.map((row) => [row.account_id, Number(row.count)]));
  }

  async listLiveServiceTypeIds(accountId: string): Promise<string[]> {
    const rows: Array<{ service_type_id: string | null }> = await this.dataSource.query(
      `SELECT DISTINCT item.service_type_id FROM billing_subscription_items item
         JOIN billing_subscriptions sub ON sub.id = item.subscription_id
        WHERE item.customer_cloud_account_id = $1 AND sub.status::text <> ALL($2::text[])`,
      [accountId, ENDED_SUBSCRIPTION_STATUSES],
    );

    return rows.flatMap((row) => row.service_type_id ?? []);
  }

  async listLiveServerReferences(accountId: string): Promise<string[]> {
    const items = await this.dataSource
      .getRepository(SubscriptionItemEntity)
      .createQueryBuilder('item')
      .innerJoin('item.subscription', 'sub')
      .where('item.customer_cloud_account_id = :accountId', { accountId })
      .andWhere('item.provider_reference IS NOT NULL')
      .andWhere('sub.status NOT IN (:...ended)', { ended: ENDED_SUBSCRIPTION_STATUSES })
      .take(MAX_CHECKED_SERVERS)
      .getMany();

    return items.map((item) => item.providerReference as string);
  }

  async release(accountId: string, manager: EntityManager): Promise<void> {
    await manager.query(
      `UPDATE billing_subscription_items SET customer_cloud_account_id = NULL WHERE customer_cloud_account_id = $1`,
      [accountId],
    );
  }

  async findSubscription(subscriptionId: string): Promise<AccountSubscription | null> {
    const subscription = await this.dataSource
      .getRepository(SubscriptionEntity)
      .findOne({ where: { id: subscriptionId } });

    if (!subscription) return null;

    const plan = await this.dataSource.getRepository(ServicePlanEntity).findOne({ where: { id: subscription.planId } });

    return { userId: subscription.userId, number: subscription.number, planName: plan?.name ?? '' };
  }
}
