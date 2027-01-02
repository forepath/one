import type {
  CustomerOverviewCounts,
  EmployeeOverviewCounts,
  ProfileContribution,
  SupplierOverviewCounts,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { queryOf, toNumber } from './profile-counts.utils';

/** Things that somebody has borrowed, and articles of a supplier. */
@Injectable()
export class InventoryOfProfilesService implements ProfileContribution {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countForCustomer({ userId }: { userId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    return { openLendings: await this.countOpenLendings(userId) };
  }

  async countForSupplier(supplierId: string): Promise<Partial<SupplierOverviewCounts<Date>>> {
    const [row] = await queryOf(
      this.dataSource,
      supplierId,
      'SELECT COUNT(*) AS total FROM billing_inventory_articles WHERE supplier_id = $1 AND tenant_id = $2',
    );

    return { articles: toNumber(row?.['total']) };
  }

  async countForEmployee({ userId }: { userId: string }): Promise<Partial<EmployeeOverviewCounts>> {
    return { openLendings: await this.countOpenLendings(userId) };
  }

  private async countOpenLendings(userId: string): Promise<number> {
    const [row] = await queryOf(
      this.dataSource,
      userId,
      `SELECT COUNT(*) AS open FROM billing_inventory_lendings
        WHERE borrower_user_id = $1 AND tenant_id = $2 AND status = 'open'`,
    );

    return toNumber(row?.['open']);
  }
}
