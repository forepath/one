import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';

import { opencodeProvidersRefreshTarget } from '../constants/opencode-providers.constants';

import { OpencodeProvidersCatalogService } from './opencode-providers-catalog.service';

/**
 * Enqueues an initial catalog refresh when the DB has never been filled.
 */
@Injectable()
export class OpencodeProvidersBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(OpencodeProvidersBootstrapService.name);

  constructor(
    private readonly catalog: OpencodeProvidersCatalogService,
    @Optional() private readonly jobs?: JobEnqueuer,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.jobs) {
      return;
    }

    try {
      const empty = await this.catalog.isEmpty();
      const emptyModels = !empty && (await this.catalog.hasOnlyEmptyModels());
      // Catalog stored before model statuses were kept: refresh once so deprecated models are flagged right away
      // instead of after the next scheduled refresh (up to a day).
      const missingStatus = !empty && !emptyModels && (await this.catalog.hasNoModelStatus());

      if (!empty && !emptyModels && !missingStatus) {
        return;
      }

      const reason = empty ? 'bootstrap' : emptyModels ? 'bootstrap-empty-models' : 'bootstrap-model-status';
      const id = empty
        ? 'opencode-providers-refresh-bootstrap'
        : emptyModels
          ? 'opencode-providers-refresh-empty-models'
          : 'opencode-providers-refresh-model-status';

      await this.jobs.enqueue(opencodeProvidersRefreshTarget, { reason }, { id: ['coordinator', id] });
      this.logger.log(`Enqueued ${opencodeProvidersRefreshTarget.name} (${reason})`);
    } catch (error) {
      const err = error as { message?: string };

      this.logger.warn(`Failed to enqueue OpenCode providers bootstrap refresh: ${err.message ?? 'unknown'}`);
    }
  }
}
