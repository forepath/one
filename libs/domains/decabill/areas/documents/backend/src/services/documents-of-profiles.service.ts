import { DocumentLinkType } from '@decabill/documents-api';
import type {
  CustomerOverviewCounts,
  EmployeeOverviewCounts,
  ProfileContribution,
  SupplierOverviewCounts,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';

import { DocumentLinksRepository } from '../repositories/document-links.repository';

/** Documents that are linked to a profile. */
@Injectable()
export class DocumentsOfProfilesService implements ProfileContribution {
  constructor(private readonly links: DocumentLinksRepository) {}

  async countForCustomer({ profileId }: { profileId: string }): Promise<Partial<CustomerOverviewCounts<Date>>> {
    return { documents: await this.links.countDocumentsOf(DocumentLinkType.CUSTOMER_PROFILE, profileId) };
  }

  async countForSupplier(supplierId: string): Promise<Partial<SupplierOverviewCounts<Date>>> {
    return { documents: await this.links.countDocumentsOf(DocumentLinkType.SUPPLIER_PROFILE, supplierId) };
  }

  async countForEmployee({ profileId }: { profileId: string }): Promise<Partial<EmployeeOverviewCounts>> {
    return { documents: await this.links.countDocumentsOf(DocumentLinkType.EMPLOYEE_PROFILE, profileId) };
  }
}
