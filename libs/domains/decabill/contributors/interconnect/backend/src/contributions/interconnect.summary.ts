import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { InterconnectLifecycleService } from '../services/interconnect-lifecycle.service';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** What the page of a service shows about its networks, from the last stored state. */
@Injectable()
export class InterconnectSummary {
  constructor(private readonly lifecycle: InterconnectLifecycleService) {}

  async getServiceSummary(ctx: SummaryContext): Promise<Record<string, unknown>> {
    return await this.lifecycle.summary(ctx.subscriptionItemId);
  }
}
