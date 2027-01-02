import {
  AGENT_RECORDS,
  type AgentProviderModels,
  type AgentRecordsApi,
} from '@forepath/agenstra/backend/util-contributor-host';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';

import { OpenCodeConfigClient } from '../clients/opencode-config.client';
import { OpenCodeServerClient } from '../clients/opencode-server.client';
import { OPENCODE_HTTP_REQUEST_TIMEOUT_MS } from '../constants/opencode.constants';
import type {
  OpencodeAgentInfoDto,
  OpencodeAgentsListResponseDto,
  OpencodeCommandInfoDto,
  OpencodeCommandsListResponseDto,
} from '../dto/agent-opencode-config.dto';
import type { OpenCodeAgentInfo } from '../types/opencode-sdk.types';
import { unofferedWhitelistedModels, whitelistedModelRefs } from '../utils/offered-models.utils';
import { formatOpenCodeError } from '../utils/opencode-errors.utils';

/** What a running OpenCode offers: commands, agents and models. */
@Injectable()
export class OpenCodeCatalogService {
  private readonly logger = new Logger(OpenCodeCatalogService.name);

  constructor(
    @Inject(AGENT_RECORDS) private readonly agents: AgentRecordsApi,
    private readonly server: OpenCodeServerClient,
    private readonly config: OpenCodeConfigClient,
  ) {}

  /**
   * Lists slash-invokable commands from the running OpenCode worker (`GET /command`).
   * Includes config commands, built-ins (`init`, `review`), discovered skills, and MCP prompts.
   */
  async listCommands(agentId: string): Promise<OpencodeCommandsListResponseDto> {
    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      return { commands: [] };
    }

    const { baseUrl, authorization } = await this.server.resolveConnection(agentId, agent.containerId);
    const response = await fetch(`${baseUrl.replace(/\/$/, '')}/command`, {
      method: 'GET',
      signal: AbortSignal.timeout(OPENCODE_HTTP_REQUEST_TIMEOUT_MS),
      headers: { Authorization: authorization, Accept: 'application/json' },
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');

      throw new Error(`Failed to list OpenCode commands (${response.status}): ${body || response.statusText}`);
    }

    const data = (await response.json()) as unknown;
    const rows = Array.isArray(data) ? data : [];
    const commands: OpencodeCommandInfoDto[] = [];

    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        continue;
      }

      const entry = row as Record<string, unknown>;
      const name = typeof entry['name'] === 'string' ? entry['name'].trim() : '';

      if (!name) {
        continue;
      }

      const rawSource = entry['source'];
      const source = rawSource === 'command' || rawSource === 'mcp' || rawSource === 'skill' ? rawSource : undefined;

      commands.push({
        name,
        description: typeof entry['description'] === 'string' ? entry['description'] : undefined,
        agent: typeof entry['agent'] === 'string' ? entry['agent'] : undefined,
        model: typeof entry['model'] === 'string' ? entry['model'] : undefined,
        subtask: entry['subtask'] === true || entry['subagent'] === true,
        source,
      });
    }

    commands.sort((a, b) => a.name.localeCompare(b.name));

    return { commands };
  }

  /**
   * Lists effective OpenCode agents (primary + subagents) from the running worker.
   */
  async listAgents(agentId: string): Promise<OpencodeAgentsListResponseDto> {
    const agent = await this.agents.findById(agentId);

    if (!agent) {
      throw new NotFoundException(`Agent with ID '${agentId}' not found`);
    }

    if (!agent.containerId) {
      return { agents: [] };
    }

    const client = await this.server.getClient(agentId, agent.containerId);

    if (!client.app?.agents) {
      this.logger.debug(`OpenCode client for ${agentId} has no app.agents; returning empty list`);

      return { agents: [] };
    }

    const result = await client.app.agents();

    if (result.error) {
      const err = result.error as { message?: string };

      throw new Error(err.message ?? 'Failed to list OpenCode agents');
    }

    const agents = (result.data ?? []).map(
      (item: OpenCodeAgentInfo): OpencodeAgentInfoDto => ({
        name: item.name,
        description: item.description,
        mode: item.mode,
        builtIn: item.builtIn,
        prompt: item.prompt,
        model: item.model,
        temperature: item.temperature,
        color: item.color,
      }),
    );

    return { agents };
  }

  /**
   * Flatten OpenCode provider/model catalogs into `providerId/modelId` keys (CLI parity).
   */
  async listModels(agentId: string, containerId: string): Promise<AgentProviderModels> {
    const client = await this.server.getClient(agentId, containerId);
    const models: AgentProviderModels = {};
    const fromConfig = client.config?.providers ? await client.config.providers() : null;
    const configProviders = fromConfig?.data?.providers;

    if (configProviders?.length) {
      for (const provider of configProviders) {
        for (const [modelKey, model] of Object.entries(provider.models ?? {})) {
          const modelId = model.id || modelKey;
          const key = `${provider.id}/${modelId}`;

          models[key] = model.name?.trim() || key;
        }
      }

      if (Object.keys(models).length > 0) {
        return models;
      }
    }

    const fromProvider = client.provider?.list ? await client.provider.list() : null;
    const providerRows = fromProvider?.data?.connected?.length ? fromProvider.data.connected : fromProvider?.data?.all;

    if (providerRows?.length) {
      for (const provider of providerRows) {
        for (const [modelKey, model] of Object.entries(provider.models ?? {})) {
          const modelId = model.id || modelKey;
          const key = `${provider.id}/${modelId}`;

          models[key] = model.name?.trim() || key;
        }
      }
    }

    return models;
  }

  /**
   * Whitelisted models the reloaded OpenCode instance does not offer (deprecated / alpha in its models.dev catalog,
   * or a provider it cannot use). Best effort: a failed check reports nothing and never fails the sync.
   */
  async listUnofferedWhitelistedModels(agentId: string, containerId: string, wire: unknown): Promise<string[]> {
    if (whitelistedModelRefs(wire).length === 0) {
      return [];
    }

    try {
      const providers = await this.config.fetchJson<unknown>(agentId, containerId, '/config/providers', {
        method: 'GET',
      });
      const unavailable = unofferedWhitelistedModels(wire, providers);

      if (unavailable.length > 0) {
        this.logger.warn(`OpenCode of agent ${agentId} does not offer whitelisted models: ${unavailable.join(', ')}`);
      }

      return unavailable;
    } catch (error) {
      this.logger.debug(
        `Could not check the models OpenCode offers for agent ${agentId}: ${formatOpenCodeError(error)}`,
      );

      return [];
    }
  }
}
