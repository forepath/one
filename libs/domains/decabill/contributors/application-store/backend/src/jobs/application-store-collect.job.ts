import { Injectable } from '@nestjs/common';

import { AppStoreLifecycleService } from '../services/app-store-lifecycle.service';
import { AppStoreSwarmStatusService } from '../services/swarm-operations/app-store-swarm-status.service';

/** Looks which applications run, on servers and in swarms. */
@Injectable()
export class ApplicationStoreCollectJob {
  constructor(
    private readonly lifecycle: AppStoreLifecycleService,
    private readonly status: AppStoreSwarmStatusService,
  ) {}

  async run(): Promise<void> {
    await Promise.all([this.lifecycle.collectTenant(), this.status.collectTenant()]);
  }
}
