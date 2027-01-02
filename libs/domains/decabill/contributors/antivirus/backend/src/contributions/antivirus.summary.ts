import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AntivirusSummariesRepository } from '../repositories/antivirus-summaries.repository';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** What the page of a service shows about its protection, from the last stored check. */
@Injectable()
export class AntivirusSummary {
  constructor(private readonly summaries: AntivirusSummariesRepository) {}

  async getServiceSummary(ctx: SummaryContext): Promise<Record<string, unknown>> {
    const cached = await this.summaries.findByItemId(ctx.subscriptionItemId);

    return {
      installed: cached?.installed ?? false,
      signatureVersion: cached?.signatureVersion ?? null,
      signaturesUpdatedAt: cached?.signaturesUpdatedAt?.toISOString() ?? null,
      lastScanAt: cached?.lastScanAt?.toISOString() ?? null,
      lastInfectedCount: cached?.lastInfectedCount ?? 0,
      quarantineCount: cached?.quarantineCount ?? 0,
      lastCollectedAt: cached?.lastCollectedAt?.toISOString() ?? null,
    };
  }
}
