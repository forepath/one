import { Injectable } from '@nestjs/common';

import { DomainLifecycleService } from '../services/domain-lifecycle.service';

/** Orders, renews and watches domains whose next check is due. */
@Injectable()
export class DomainReconcileJob {
  constructor(private readonly lifecycle: DomainLifecycleService) {}

  async run(): Promise<void> {
    await this.lifecycle.runDue();
  }
}
