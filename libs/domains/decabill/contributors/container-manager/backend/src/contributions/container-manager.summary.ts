import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { ContainerStatsSummariesRepository } from '../repositories/container-stats-summaries.repository';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** What the page of a service shows about its containers, from the last collection. */
@Injectable()
export class ContainerManagerSummary {
  constructor(private readonly summaries: ContainerStatsSummariesRepository) {}

  async getServiceSummary(ctx: SummaryContext): Promise<Record<string, unknown>> {
    const cached = await this.summaries.findByItemId(ctx.subscriptionItemId);

    return {
      containerCount: cached?.containerCount ?? 0,
      healthyCount: cached?.healthyCount ?? 0,
      lastCollectedAt: cached?.lastCollectedAt ?? null,
    };
  }
}
