import {
  AGENT_MANAGER,
  type AgentManagerApi,
  type AgentManagerRequest,
} from '@forepath/agenstra/backend/util-contributor-host';
import type { EffectivePlatformSecurityPolicy } from '@forepath/agenstra/shared/util-opencode-config';
import { Inject, Injectable } from '@nestjs/common';

import {
  OpencodeAgentsListResponseDto,
  OpencodeCommandsListResponseDto,
  OpencodeConfigResponseDto,
  OpencodeMcpAuthStartResponseDto,
  OpencodeMcpServerStatusDto,
  OpencodeMcpStatusListResponseDto,
  UpsertOpencodeConfigDto,
} from '../dto/opencode-config.dto';
import type { OpencodeManagerSyncResult } from '../types/opencode-sync.types';

/** Talks to the OpenCode part of the agent manager. */
@Injectable()
export class OpencodeManagerClientService {
  constructor(@Inject(AGENT_MANAGER) private readonly agentManager: AgentManagerApi) {}

  async get(clientId: string, agentId: string): Promise<OpencodeConfigResponseDto> {
    return await this.request(clientId, agentId, { method: 'GET', path: 'opencode/config' });
  }

  async put(clientId: string, agentId: string, dto: UpsertOpencodeConfigDto): Promise<OpencodeConfigResponseDto> {
    return await this.request(clientId, agentId, { method: 'PUT', path: 'opencode/config', data: dto });
  }

  async syncEffective(
    clientId: string,
    agentId: string,
    effective: Record<string, unknown>,
    secrets?: Record<string, string>,
    platformPolicy?: EffectivePlatformSecurityPolicy,
  ): Promise<OpencodeManagerSyncResult> {
    const result = await this.request<OpencodeManagerSyncResult>(clientId, agentId, {
      method: 'POST',
      path: 'opencode/config/sync',
      data: { config: effective, secrets: secrets ?? {}, ...(platformPolicy ? { platformPolicy } : {}) },
    });

    if (!result || typeof result.ok !== 'boolean') {
      return { ok: false, error: 'Invalid sync response from agent manager' };
    }

    // Older managers do not report it; keep only string refs from newer ones.
    const unavailableModels = Array.isArray(result.unavailableModels)
      ? result.unavailableModels.filter((ref): ref is string => typeof ref === 'string' && ref.trim().length > 0)
      : undefined;

    return { ...result, unavailableModels };
  }

  async listAgents(clientId: string, agentId: string): Promise<OpencodeAgentsListResponseDto> {
    return await this.request(clientId, agentId, { method: 'GET', path: 'opencode/config/agents' });
  }

  async listCommands(clientId: string, agentId: string): Promise<OpencodeCommandsListResponseDto> {
    return await this.request(clientId, agentId, { method: 'GET', path: 'opencode/config/commands' });
  }

  async listMcpStatuses(clientId: string, agentId: string): Promise<OpencodeMcpStatusListResponseDto> {
    return await this.request(clientId, agentId, { method: 'GET', path: 'opencode/mcp' });
  }

  async startMcpAuth(
    clientId: string,
    agentId: string,
    name: string,
    redirectUri?: string,
  ): Promise<OpencodeMcpAuthStartResponseDto> {
    return await this.request(clientId, agentId, {
      method: 'POST',
      path: `opencode/mcp/${encodeURIComponent(name)}/auth`,
      data: redirectUri ? { redirectUri } : {},
    });
  }

  async completeMcpAuth(
    clientId: string,
    agentId: string,
    name: string,
    code: string,
  ): Promise<OpencodeMcpServerStatusDto> {
    return await this.request(clientId, agentId, {
      method: 'POST',
      path: `opencode/mcp/${encodeURIComponent(name)}/auth/callback`,
      data: { code },
    });
  }

  async removeMcpAuth(clientId: string, agentId: string, name: string): Promise<{ success: true }> {
    return await this.request(clientId, agentId, {
      method: 'DELETE',
      path: `opencode/mcp/${encodeURIComponent(name)}/auth`,
    });
  }

  private async request<T>(clientId: string, agentId: string, request: Omit<AgentManagerRequest, 'label'>): Promise<T> {
    return await this.agentManager.requestForAgent<T>(clientId, agentId, {
      ...request,
      label: 'OpenCode config proxy',
    });
  }
}
