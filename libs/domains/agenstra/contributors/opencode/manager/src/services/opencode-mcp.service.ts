import { AGENT_RECORDS, type AgentRecordsApi } from '@forepath/agenstra/backend/util-contributor-host';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';

import { OpenCodeConfigClient } from '../clients/opencode-config.client';
import { OPENCODE_GLOBAL_CONFIG_PATH } from '../constants/opencode.constants';
import type {
  OpencodeMcpAuthStartResponseDto,
  OpencodeMcpServerStatusDto,
  OpencodeMcpStatusListResponseDto,
} from '../dto/agent-opencode-config.dto';
import { mapMcpStatusRecord, mapSingleMcpStatus } from '../utils/mcp-status.utils';

import { OpenCodeOperationsService } from './opencode-operations.service';

/** MCP servers of a running environment: their state, and the sign-in of users to them. */
@Injectable()
export class OpenCodeMcpService {
  constructor(
    @Inject(AGENT_RECORDS) private readonly agents: AgentRecordsApi,
    private readonly config: OpenCodeConfigClient,
    private readonly operations: OpenCodeOperationsService,
  ) {}

  /**
   * Lists live MCP server statuses from the running OpenCode worker (`GET /mcp`).
   * Statuses include `needs_auth` / `needs_client_registration` for interactive OAuth.
   */
  async listMcpStatuses(agentId: string): Promise<OpencodeMcpStatusListResponseDto> {
    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      return { servers: [] };
    }

    const data = await this.config.fetchJson<Record<string, unknown>>(agentId, agent.containerId, '/mcp', {
      method: 'GET',
    });

    return { servers: mapMcpStatusRecord(data) };
  }

  /**
   * Starts MCP OAuth (`POST /mcp/{name}/auth`). Returns a browser authorization URL.
   * When `redirectUri` is provided, patches OpenCode MCP oauth.redirectUri first so the IdP
   * returns to the controller public callback (not 127.0.0.1:19876 inside Docker).
   * Waits for a running config sync of the agent (409 when that takes too long).
   */
  async startMcpAuth(agentId: string, name: string, redirectUri?: string): Promise<OpencodeMcpAuthStartResponseDto> {
    return await this.operations.runAgentOperation(agentId, async () => {
      const { containerId } = await this.requireRunningAgent(agentId);

      if (redirectUri?.trim()) {
        await this.patchMcpOAuthRedirectUri(agentId, containerId, name, redirectUri.trim());
      }

      const encoded = encodeURIComponent(name);
      const data = await this.config.fetchJson<{ authorizationUrl?: string; oauthState?: string }>(
        agentId,
        containerId,
        `/mcp/${encoded}/auth`,
        { method: 'POST' },
      );
      const authorizationUrl = typeof data.authorizationUrl === 'string' ? data.authorizationUrl.trim() : '';

      if (!authorizationUrl) {
        throw new BadRequestException('OpenCode did not return an MCP authorization URL');
      }

      return {
        authorizationUrl,
        oauthState: typeof data.oauthState === 'string' ? data.oauthState : undefined,
      };
    });
  }

  /**
   * Completes MCP OAuth with the authorization code (`POST /mcp/{name}/auth/callback`).
   */
  async completeMcpAuth(agentId: string, name: string, code: string): Promise<OpencodeMcpServerStatusDto> {
    return await this.operations.runAgentOperation(agentId, async () => {
      const { containerId } = await this.requireRunningAgent(agentId);
      const encoded = encodeURIComponent(name);
      const data = await this.config.fetchJson<Record<string, unknown>>(
        agentId,
        containerId,
        `/mcp/${encoded}/auth/callback`,
        {
          method: 'POST',
          body: JSON.stringify({ code }),
          headers: { 'Content-Type': 'application/json' },
        },
      );

      return mapSingleMcpStatus(name, data);
    });
  }

  /**
   * Removes stored MCP OAuth credentials (`DELETE /mcp/{name}/auth`).
   */
  async removeMcpAuth(agentId: string, name: string): Promise<{ success: true }> {
    return await this.operations.runAgentOperation(agentId, async () => {
      const { containerId } = await this.requireRunningAgent(agentId);
      const encoded = encodeURIComponent(name);

      await this.config.fetchJson<unknown>(agentId, containerId, `/mcp/${encoded}/auth`, {
        method: 'DELETE',
      });

      return { success: true as const };
    });
  }

  /**
   * Ensure OpenCode MCP remote oauth.redirectUri points at the Agenstra public callback
   * before auth.start (OpenCode embeds this in the authorization request).
   */
  private async patchMcpOAuthRedirectUri(
    agentId: string,
    containerId: string,
    name: string,
    redirectUri: string,
  ): Promise<void> {
    const current = await this.config.fetchJson<Record<string, unknown>>(
      agentId,
      containerId,
      OPENCODE_GLOBAL_CONFIG_PATH,
      {
        method: 'GET',
      },
    );
    const mcpRaw = current?.['mcp'];
    const mcp =
      mcpRaw && typeof mcpRaw === 'object' && !Array.isArray(mcpRaw) ? { ...(mcpRaw as Record<string, unknown>) } : {};
    // Own keys only: `name` comes from the URL, and inherited keys (`__proto__`, `constructor`) are no MCP servers.
    const existing = Object.hasOwn(mcp, name) ? mcp[name] : undefined;

    if (!existing || typeof existing !== 'object' || Array.isArray(existing)) {
      throw new BadRequestException(`MCP server '${name}' is not present in the OpenCode worker config`);
    }

    const entry = { ...(existing as Record<string, unknown>) };
    const oauthRaw = entry['oauth'];
    const oauth =
      oauthRaw && typeof oauthRaw === 'object' && !Array.isArray(oauthRaw)
        ? { ...(oauthRaw as Record<string, unknown>) }
        : {};

    oauth['redirectUri'] = redirectUri;
    entry['oauth'] = oauth;
    // `name` comes from the URL: rebuild the map from own entries instead of assigning a computed property.
    const nextMcp = Object.fromEntries([...Object.entries(mcp).filter(([key]) => key !== name), [name, entry]]);
    // Waits for OpenCode's instance reload: `POST /mcp/{name}/auth` must not reach the old instance, which still has
    // the default redirect URI (127.0.0.1:19876) and is being disposed.
    const patched = await this.config.patchGlobalConfig(agentId, containerId, { mcp: nextMcp }, current);

    if (!patched.ok) {
      throw new BadRequestException(
        `OpenCode MCP request failed (${patched.status}): ${patched.bodyText || patched.statusText}`,
      );
    }
  }

  private async requireRunningAgent(agentId: string): Promise<{ containerId: string }> {
    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      throw new BadRequestException(`Agent '${agentId}' is not running`);
    }

    return { containerId: agent.containerId };
  }
}
