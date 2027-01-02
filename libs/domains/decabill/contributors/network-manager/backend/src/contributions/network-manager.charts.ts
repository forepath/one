import type { BillingAddonModule, MetricChart } from '@forepath/decabill/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { NetworkManagerIpsCollectService } from '../services/ips/network-manager-ips-collect.service';

type Arguments = Parameters<NonNullable<BillingAddonModule['getMetrics']>>;

/** Charts of IDS / IPS. */
@Injectable()
export class NetworkManagerCharts {
  constructor(private readonly ipsCollect: NetworkManagerIpsCollectService) {}

  async getMetrics(ctx: Arguments[0], query: Arguments[1]): Promise<MetricChart[]> {
    return await this.ipsCollect.getMetrics(ctx.subscriptionId, ctx.subscriptionItemId, query);
  }
}
