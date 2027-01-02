import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { NetworkManagerSummariesRepository } from '../repositories/network-manager-summaries.repository';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** What the page of a service shows about its network, from the last stored state. */
@Injectable()
export class NetworkManagerSummary {
  constructor(private readonly summariesRepository: NetworkManagerSummariesRepository) {}

  async getServiceSummary(ctx: SummaryContext): Promise<Record<string, unknown>> {
    const summary = await this.summariesRepository.findByItemId(ctx.subscriptionItemId);

    return {
      toolingInstalled: summary?.toolingInstalled ?? false,
      firewallBackend: summary?.firewallBackend ?? null,
      ruleCount: summary?.ruleCount ?? 0,
      interfaceCount: summary?.interfaceCount ?? 0,
      lastCollectedAt: summary?.lastCollectedAt ?? null,
    };
  }
}
