import type { CustomerOverviewCounts, CustomerReferenceValue, ProfileContribution } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { listUsedReferencesOf, queryOf, toNumber } from './profile-counts.utils';

const OPEN_ORDER_STATUSES = ['pending_confirmation', 'backordered', 'confirmed'];

/** Orders of articles and their shipments. */
@Injectable()
export class ShopOfProfilesService implements ProfileContribution {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countForCustomer({ userId }: { userId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    const [[orders], [shipments]] = await Promise.all([
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) FILTER (WHERE status::text = ANY($3::text[])) AS open, COUNT(*) AS total
           FROM billing_article_orders WHERE user_id = $1 AND tenant_id = $2`,
        OPEN_ORDER_STATUSES,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS open FROM billing_shipments WHERE user_id = $1 AND tenant_id = $2 AND status = 'open'`,
      ),
    ]);

    return {
      openOrders: toNumber(orders?.['open']),
      totalOrders: toNumber(orders?.['total']),
      openShipments: toNumber(shipments?.['open']),
    };
  }

  async listUsedReferences(
    userId: string,
    references: readonly CustomerReferenceValue[],
  ): Promise<CustomerReferenceValue[]> {
    return await listUsedReferencesOf(
      this.dataSource,
      { table: 'billing_article_orders', condition: 'TRUE' },
      userId,
      references,
    );
  }
}
