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

/** Documents that are linked to a profile. */
@Injectable()
export class DocumentsOfProfilesService implements ProfileContribution {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  async countForCustomer({ profileId }: { profileId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    return { documents: await this.countLinks(profileId, 'customer_profile') };
  }

  async countForSupplier(supplierId: string): Promise<Partial<SupplierOverviewCounts<Date>>> {
    return { documents: await this.countLinks(supplierId, 'supplier_profile') };
  }

  async countForEmployee({ profileId }: { profileId: string }): Promise<Partial<EmployeeOverviewCounts>> {
    return { documents: await this.countLinks(profileId, 'employee_profile') };
  }

  private async countLinks(profileId: string, linkType: string): Promise<number> {
    const [row] = await queryOf(
      this.dataSource,
      profileId,
      `SELECT COUNT(DISTINCT document_id) AS total FROM billing_document_links
        WHERE target_id = $1 AND tenant_id = $2 AND link_type = $3`,
      linkType,
    );

    return toNumber(row?.['total']);
  }
}
