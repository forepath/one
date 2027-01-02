import {
  CUSTOMER_TRUST_SCORE_FACTOR_CONFIG as CONFIG,
  type CustomerCurrencyBlocker,
  type CustomerOverviewCounts,
  type CustomerReferenceValue,
  type ProfileContribution,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { SubscriptionStatus } from '../../entities/subscription.entity';
import { SubscriptionsRepository } from '../../repositories/subscriptions.repository';

import { ACCOUNT_IN_TENANT, countOf, listUsedReferencesOf, queryOf, toNumber } from './profile-counts.utils';

const source = TrustFactorSource.CUSTOMER;

/** What the subscriptions say about a customer. */
@Injectable()
export class SubscriptionsOfProfilesService implements ProfileContribution<EntityManager> {
  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly subscriptions: SubscriptionsRepository,
  ) {}

  async countForCustomer({ userId }: { userId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    const [row] = await queryOf(
      this.dataSource,
      userId,
      `SELECT COUNT(*) FILTER (WHERE status <> 'canceled') AS active, COUNT(*) AS total
         FROM billing_subscriptions WHERE user_id = $1 AND ${ACCOUNT_IN_TENANT}`,
    );

    return { activeSubscriptions: toNumber(row?.['active']), totalSubscriptions: toNumber(row?.['total']) };
  }

  async listCurrencyBlockers(userId: string, manager?: EntityManager): Promise<CustomerCurrencyBlocker[]> {
    const count = await countOf(
      manager ?? this.dataSource,
      `SELECT COUNT(*) AS count FROM billing_subscriptions WHERE user_id = $1 AND status <> 'canceled'`,
      userId,
    );

    return [{ reason: 'subscriptions', count }];
  }

  async findDeletionBlocker({ kind, userId }: TrustScoreSubject): Promise<string | null> {
    if (kind !== 'customer' || !userId) return null;

    const subscriptions = await this.subscriptions.findAllByUser(userId, 1, 0);

    return subscriptions.length > 0 ? 'Cannot delete profile for user with subscriptions' : null;
  }

  async listUsedReferences(
    userId: string,
    references: readonly CustomerReferenceValue[],
  ): Promise<CustomerReferenceValue[]> {
    return await listUsedReferencesOf(
      this.dataSource,
      { table: 'billing_subscriptions', condition: 'TRUE' },
      userId,
      references,
    );
  }

  async listTrustFactors({ kind, userId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    if (kind !== 'customer' || !userId) return [];

    const subscriptions = await this.subscriptions.findAllForUserInTenant(userId);

    if (subscriptions.length === 0) return [];

    const hasWithdrawal = subscriptions.some(
      ({ status, withdrawnAt, instantRemoval, instantCanceledAt }) =>
        status === SubscriptionStatus.PENDING_WITHDRAWAL ||
        status === SubscriptionStatus.PENDING_INSTANT_CANCEL ||
        withdrawnAt != null ||
        instantRemoval === true ||
        instantCanceledAt != null,
    );

    return [
      {
        ...CONFIG.activeOrPastSubscription,
        label: 'Subscription history',
        description: 'The customer has at least one active or past subscription in Decabill.',
        source,
        metadata: { subscriptionCount: subscriptions.length },
      },
      hasWithdrawal
        ? {
            ...CONFIG.productWithdrawal,
            label: 'Withdrawal recorded',
            description: 'A statutory withdrawal was initiated or completed for at least one subscription.',
            source,
          }
        : {
            ...CONFIG.noWithdrawal,
            label: 'No withdrawals recorded',
            description: 'The customer has subscription history without a recorded withdrawal.',
            source,
          },
    ];
  }
}
