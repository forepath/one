import { Injectable } from '@nestjs/common';

import { AppStoreSyncService } from '../services/catalog/app-store-sync.service';

/** Reads the template repositories whose own interval is over. */
@Injectable()
export class ApplicationStoreSyncJob {
  constructor(private readonly sync: AppStoreSyncService) {}

  async run(): Promise<void> {
    await this.sync.syncDue();
  }
}
