import { JobEnqueuer } from '@forepath/shared/backend/util-queue';
import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';

import { opencodeMcpServersRefreshTarget } from '../constants/opencode-mcp-servers.constants';

import { OpencodeMcpServersCatalogService } from './opencode-mcp-servers-catalog.service';

/**
 * Enqueues an initial MCP registry catalog refresh when the DB has never been filled.
 */
@Injectable()
export class OpencodeMcpServersBootstrapService implements OnModuleInit {
  private readonly logger = new Logger(OpencodeMcpServersBootstrapService.name);

  constructor(
    private readonly catalog: OpencodeMcpServersCatalogService,
    @Optional() private readonly jobs?: JobEnqueuer,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.jobs) {
      return;
    }

    try {
      if (!(await this.catalog.isEmpty())) {
        return;
      }

      const id = 'opencode-mcp-servers-refresh-bootstrap';

      await this.jobs.enqueue(opencodeMcpServersRefreshTarget, { reason: 'bootstrap' }, { id: ['coordinator', id] });
      this.logger.log(`Enqueued ${opencodeMcpServersRefreshTarget.name} (bootstrap)`);
    } catch (error) {
      const err = error as { message?: string };

      this.logger.warn(`Failed to enqueue OpenCode MCP servers bootstrap refresh: ${err.message ?? 'unknown'}`);
    }
  }
}
