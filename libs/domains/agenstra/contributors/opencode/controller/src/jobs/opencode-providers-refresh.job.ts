import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { opencodeProvidersRefreshTarget } from '../constants/opencode-providers.constants';
import { OpencodeProvidersCatalogService } from '../services/opencode-providers-catalog.service';

@Injectable()
export class OpencodeProvidersRefreshRunner implements JobRunner<object> {
  constructor(private readonly service: OpencodeProvidersCatalogService) {}

  async run(): Promise<void> {
    await this.service.refreshFromModelsDev();
  }
}

/** Loads the list of model providers again. */
export const opencodeProvidersRefreshJob = defineJob({
  ...opencodeProvidersRefreshTarget,
  schedule: {
    every: '24h',
    setting: 'OPENCODE_PROVIDERS_REFRESH_INTERVAL_MS',
    zeroDisables: true,
    id: 'opencode-providers-refresh',
  },
  run: OpencodeProvidersRefreshRunner,
  lock: () => 'opencode-providers-refresh',
  timeout: '15m',
});
