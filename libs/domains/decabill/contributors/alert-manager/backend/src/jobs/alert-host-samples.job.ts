import type { ContributorJobContext } from '@forepath/decabill/backend/util-contributor-host';
import type { ContributorJobHandler } from '@forepath/shared/backend/util-contributors';
import { Injectable } from '@nestjs/common';

import { AlertHostSamplesService } from '../services/alert-host-samples.service';

/** Collects the metrics of servers without a node agent. */
@Injectable()
export class AlertHostSamplesJob implements ContributorJobHandler<ContributorJobContext> {
  constructor(private readonly samples: AlertHostSamplesService) {}

  async run({ now }: ContributorJobContext): Promise<void> {
    await this.samples.collectTenant(now);
  }
}
