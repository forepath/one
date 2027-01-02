import { Injectable } from '@nestjs/common';

import { AppStoreOperationsService } from '../services/servers/app-store-operations.service';
import { AppStoreSwarmOperationsService } from '../services/swarm-operations/app-store-swarm-operations.service';

/** Continues the changes that are still open, on servers and in swarms. */
@Injectable()
export class ApplicationStoreReconcileJob {
  constructor(
    private readonly servers: AppStoreOperationsService,
    private readonly swarms: AppStoreSwarmOperationsService,
  ) {}

  async run(): Promise<void> {
    await Promise.all([this.servers.reconcileTenant(), this.swarms.reconcileTenant()]);
  }
}
