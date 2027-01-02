import type {
  CustomerCurrencyBlocker,
  CustomerOverviewCounts,
  CustomerReferenceValue,
  ProfileContribution,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { ACCOUNT_IN_TENANT, countOf, listUsedReferencesOf, queryOf, toNumber } from './profile-counts.utils';

/** Offers of a customer. */
@Injectable()
export class OffersOfProfilesService implements ProfileContribution<EntityManager> {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countForCustomer({ userId }: { userId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    const [row] = await queryOf(
      this.dataSource,
      userId,
      `SELECT COUNT(*) AS pending FROM billing_offers
        WHERE user_id = $1 AND ${ACCOUNT_IN_TENANT} AND status = 'archived'`,
    );

    return { pendingOffers: toNumber(row?.['pending']) };
  }

  async listCurrencyBlockers(userId: string, manager?: EntityManager): Promise<CustomerCurrencyBlocker[]> {
    const count = await countOf(
      manager ?? this.dataSource,
      `SELECT COUNT(*) AS count FROM billing_offers o
        WHERE o.user_id = $1 AND (o.status = 'archived' OR (o.status = 'accepted' AND EXISTS (
          SELECT 1 FROM billing_offer_line_items li
           WHERE li.offer_id = o.id AND li.fulfillment_status <> 'completed')))`,
      userId,
    );

    return [{ reason: 'offers', count }];
  }

  async listUsedReferences(
    userId: string,
    references: readonly CustomerReferenceValue[],
  ): Promise<CustomerReferenceValue[]> {
    return await listUsedReferencesOf(
      this.dataSource,
      { table: 'billing_offers', condition: `status = 'accepted'` },
      userId,
      references,
    );
  }
}
