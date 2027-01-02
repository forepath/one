import type { CustomerCurrencyBlocker, ProfileContribution } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { countOf } from './profile-counts.utils';

/** Promotions that a customer has redeemed. */
@Injectable()
export class PromotionsOfProfilesService implements ProfileContribution<EntityManager> {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async listCurrencyBlockers(userId: string, manager?: EntityManager): Promise<CustomerCurrencyBlocker[]> {
    const count = await countOf(
      manager ?? this.dataSource,
      `SELECT COUNT(*) AS count FROM billing_promotion_redemptions
        WHERE user_id = $1 AND status = 'active' AND COALESCE(remaining_amount_net, 0) > 0`,
      userId,
    );

    return [{ reason: 'promotions', count }];
  }
}
