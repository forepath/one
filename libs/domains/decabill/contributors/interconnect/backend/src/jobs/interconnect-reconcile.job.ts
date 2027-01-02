import { Injectable } from '@nestjs/common';

import { InterconnectJoinService } from '../services/reconcile/interconnect-join.service';

/** Periodic job: brings every server of the tenant in line and goes on with joins that a restart interrupted. */
@Injectable()
export class InterconnectReconcileJob {
  constructor(private readonly joins: InterconnectJoinService) {}

  async run(): Promise<void> {
    await this.joins.reconcileTenant();
  }
}
