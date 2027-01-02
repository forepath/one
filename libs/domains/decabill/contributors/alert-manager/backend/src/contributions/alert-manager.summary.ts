import type { BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { AlertIncidentsRepository } from '../repositories/alert-incidents.repository';

type SummaryContext = Parameters<NonNullable<BillingAddonModule['getServiceSummary']>>[0];

/** How many alerts are running on a service. */
@Injectable()
export class AlertManagerSummary {
  constructor(private readonly incidents: AlertIncidentsRepository) {}

  async getServiceSummary({ subscriptionItemId }: SummaryContext): Promise<Record<string, unknown>> {
    return { firing: (await this.incidents.listFiringByItem(subscriptionItemId)).length };
  }
}
