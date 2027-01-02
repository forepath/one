import type { AdminOfferProfileCounts, CustomerOfferCounts, OfferCountsApi } from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

import { OfferProfileSummaryService } from '../../offers/services/offer-profile-summary.service';

@Injectable()
export class OfferCountsService implements OfferCountsApi {
  constructor(private readonly moduleRef: ModuleRef) {}

  async getCustomerCounts(userId: string): Promise<CustomerOfferCounts> {
    return await this.summary().getCustomerCounts(userId);
  }

  async getAdminCountsByStatus(userId: string): Promise<AdminOfferProfileCounts> {
    return await this.summary().getAdminCountsByStatus(userId);
  }

  private summary(): OfferProfileSummaryService {
    return this.moduleRef.get(OfferProfileSummaryService, { strict: false });
  }
}
