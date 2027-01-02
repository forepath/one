import type { AgentHealthOptions, AgentServer } from '@forepath/agenstra/backend/util-contributor-host';
import { Injectable } from '@nestjs/common';

import { OpenCodeServerClient } from '../clients/opencode-server.client';
import { OPENCODE_SERVER_PORT } from '../constants/opencode.constants';
import { OPENCODE_SETTINGS } from '../constants/opencode.settings';

import { OpenCodeEventsService } from './opencode-events.service';

const TOOL_SERVER_CHECK_TIMEOUT_MS = 5_000;

/** `opencode serve` in the containers. */
@Injectable()
export class OpenCodeServerService implements AgentServer {
  readonly port = OPENCODE_SERVER_PORT;

  constructor(
    private readonly server: OpenCodeServerClient,
    private readonly events: OpenCodeEventsService,
  ) {}

  /** The start script of the worker images reads these names. */
  getServerEnvironmentVariables(password: string): Record<string, string> {
    return {
      OPENCODE_SERVER_PASSWORD: password,
      OPENCODE_SERVER_USERNAME: OPENCODE_SETTINGS.values.serverUsername,
      OPENCODE_SERVER_HOSTNAME: '0.0.0.0',
      OPENCODE_SERVER_PORT: String(OPENCODE_SERVER_PORT),
    };
  }

  async waitForHealthy(agentId: string, containerId: string, options?: AgentHealthOptions): Promise<void> {
    await this.server.waitForHealthy(agentId, containerId, options);
  }

  async getAuthorization(agentId: string, containerId: string): Promise<string> {
    return (await this.server.resolveConnection(agentId, containerId)).authorization;
  }

  invalidateConnections(agentId: string): void {
    this.server.invalidate(agentId);
    this.events.closeForAgent(agentId);
  }

  async isToolServerConnected(agentId: string, containerId: string, name: string): Promise<boolean> {
    // The short probe must not be what bootstraps the directory instance: cut short mid-bootstrap, OpenCode keeps
    // the instance broken (every prompt aborts). Wait for (or repair) the bootstrap first.
    await this.server.ensureInstanceReady(agentId, containerId);

    const { baseUrl, authorization } = await this.server.resolveConnection(agentId, containerId);
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/mcp`, {
      method: 'GET',
      headers: { Authorization: authorization, Accept: 'application/json' },
      signal: AbortSignal.timeout(TOOL_SERVER_CHECK_TIMEOUT_MS),
    });

    if (!response.ok) {
      return false;
    }

    const body = (await response.json()) as Record<string, { status?: unknown } | undefined>;

    return body?.[name]?.status === 'connected';
  }
}
