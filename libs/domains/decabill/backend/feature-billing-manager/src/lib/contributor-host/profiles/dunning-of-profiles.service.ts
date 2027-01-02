import type { CustomerOverviewCounts, ProfileContribution } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { queryOf, toNumber } from './profile-counts.utils';

/** Reminders and claims that an agency collects. */
@Injectable()
export class DunningOfProfilesService implements ProfileContribution {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countForCustomer({ userId }: { userId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    const [[dunning], [collection]] = await Promise.all([
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS open, COALESCE(MAX(level), 0) AS level
           FROM billing_dunning_cases WHERE user_id = $1 AND tenant_id = $2 AND status IN ('active', 'paused')`,
      ),
      queryOf(
        this.dataSource,
        userId,
        `SELECT COUNT(*) AS open FROM billing_collection_cases
          WHERE user_id = $1 AND tenant_id = $2 AND status <> 'closed'`,
      ),
    ]);

    return {
      openDunningCases: toNumber(dunning?.['open']),
      highestDunningLevel: toNumber(dunning?.['level']),
      openCollectionCases: toNumber(collection?.['open']),
    };
  }
}
