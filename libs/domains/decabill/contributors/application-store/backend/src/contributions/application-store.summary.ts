import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AppStoreLifecycleService } from '../services/app-store-lifecycle.service';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** What the page of a service shows about its applications, from the last stored state. */
@Injectable()
export class ApplicationStoreSummary {
  constructor(private readonly lifecycle: AppStoreLifecycleService) {}

  async getServiceSummary(ctx: SummaryContext): Promise<Record<string, unknown>> {
    return await this.lifecycle.summary(ctx.subscriptionItemId);
  }
}
