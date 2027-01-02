import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { UpdateManagerSummariesRepository } from '../repositories/update-manager-summaries.repository';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** What the page of a service shows about its updates, from the last stored check. */
@Injectable()
export class UpdateManagerSummary {
  constructor(private readonly summaries: UpdateManagerSummariesRepository) {}

  async getServiceSummary(ctx: SummaryContext): Promise<Record<string, unknown> | null> {
    const summary = await this.summaries.findByItemId(ctx.subscriptionItemId);

    if (!summary) return null;

    return {
      pendingCount: summary.pendingCount,
      securityCount: summary.securityCount,
      rebootRequired: summary.rebootRequired,
      automaticUpdates: summary.automaticUpdates,
      lastCheckedAt: summary.lastCheckedAt.toISOString(),
    };
  }
}
