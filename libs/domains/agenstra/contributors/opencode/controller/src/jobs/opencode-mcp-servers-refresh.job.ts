import { defineJob, type JobRunner } from '@forepath/shared/backend/util-queue';
import { Injectable } from '@nestjs/common';

import { opencodeMcpServersRefreshTarget } from '../constants/opencode-mcp-servers.constants';
import { OpencodeMcpServersCatalogService } from '../services/opencode-mcp-servers-catalog.service';

@Injectable()
export class OpencodeMcpServersRefreshRunner implements JobRunner<object> {
  constructor(private readonly service: OpencodeMcpServersCatalogService) {}

  async run(): Promise<void> {
    await this.service.refreshFromOfficialRegistry();
  }
}

/** Loads the list of MCP servers again. */
export const opencodeMcpServersRefreshJob = defineJob({
  ...opencodeMcpServersRefreshTarget,
  schedule: {
    every: '24h',
    setting: 'OPENCODE_MCP_SERVERS_REFRESH_INTERVAL_MS',
    zeroDisables: true,
    id: 'opencode-mcp-servers-refresh',
  },
  run: OpencodeMcpServersRefreshRunner,
  lock: () => 'opencode-mcp-servers-refresh',
  timeout: '30m',
});
