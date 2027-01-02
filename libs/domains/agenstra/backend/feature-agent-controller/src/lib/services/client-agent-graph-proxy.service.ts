import {
  AGENT_GRAPH_LIMITS,
  isAgentGraphQueryLayer,
  type AgentGraphComposeRequest,
  type AgentGraphDocument,
  type AgentGraphEnvironmentDigest,
  type AgentGraphFileResponse,
  type AgentGraphNodeDetail,
  type AgentGraphOverview,
  type AgentGraphPathResponse,
  type AgentGraphReferencesResponse,
  type AgentGraphRefreshResponse,
  type AgentGraphSearchResponse,
  type AgentGraphStatus,
} from '@forepath/agenstra/shared/util-opencode-config';
import { Injectable, Logger } from '@nestjs/common';

import { AgentManagerClient } from '../clients/agent-manager.client';
import type { AgentManagerCall } from '../types/agent-manager-call.types';
import {
  clampGraphInt,
  parseGraphId,
  parseGraphLayer,
  parseGraphNodeTypes,
  parseGraphQuery,
  parseOptionalGraphId,
} from '../utils/workspace-graph.utils';

/** Raw (untrusted) query values as received by the controller. */
export type AgentGraphQueryInput = Record<string, unknown>;

/** Default number of prompts listed by the references route. */
const DEFAULT_REFERENCE_PROMPTS = 50;

/**
 * Service for proxying environment graph requests to client endpoints (agent-manager `agents/:agentId/graph/*` and
 * `graphs/compose`). Query parameters are whitelisted and bounded before they leave the controller.
 */
@Injectable()
export class ClientAgentGraphProxyService {
  private readonly logger = new Logger(ClientAgentGraphProxyService.name);

  constructor(private readonly manager: AgentManagerClient) {}

  private async makeRequest<T>(clientId: string, path: string, call: Omit<AgentManagerCall, 'path'>): Promise<T> {
    return await this.manager.request<T>(
      clientId,
      { ...call, path },
      { logger: this.logger, announce: { subject: 'graph request' } },
    );
  }

  private async agentRequest<T>(
    clientId: string,
    agentId: string,
    suffix: string,
    config: Omit<AgentManagerCall, 'path'> = { method: 'GET' },
  ): Promise<T> {
    return await this.makeRequest<T>(clientId, `/agents/${encodeURIComponent(agentId)}/graph${suffix}`, config);
  }

  /** Drop `undefined` entries so axios does not serialize them. */
  private compact(params: Record<string, string | number | undefined>): Record<string, string | number> {
    return Object.fromEntries(Object.entries(params).filter(([, value]) => value !== undefined)) as Record<
      string,
      string | number
    >;
  }

  async getStatus(clientId: string, agentId: string): Promise<AgentGraphStatus> {
    return await this.agentRequest<AgentGraphStatus>(clientId, agentId, '/status');
  }

  async getOverview(clientId: string, agentId: string): Promise<AgentGraphOverview> {
    return await this.agentRequest<AgentGraphOverview>(clientId, agentId, '/overview');
  }

  async getDigest(clientId: string, agentId: string): Promise<AgentGraphEnvironmentDigest> {
    return await this.agentRequest<AgentGraphEnvironmentDigest>(clientId, agentId, '/digest');
  }

  /** Graph document of one layer (`layer`, `limit`, `types`). */
  async getDocument(clientId: string, agentId: string, query: AgentGraphQueryInput = {}): Promise<AgentGraphDocument> {
    return await this.agentRequest<AgentGraphDocument>(clientId, agentId, '', {
      method: 'GET',
      params: this.compact({
        layer: parseGraphLayer(query['layer']),
        limit: clampGraphInt(query['limit'], 1, AGENT_GRAPH_LIMITS.maxDocumentNodes),
        types: parseGraphNodeTypes(query['types']),
        offset: clampGraphInt(query['offset'], 0, Number.MAX_SAFE_INTEGER),
      }),
    });
  }

  async search(clientId: string, agentId: string, query: AgentGraphQueryInput): Promise<AgentGraphSearchResponse> {
    return await this.agentRequest<AgentGraphSearchResponse>(clientId, agentId, '/search', {
      method: 'GET',
      params: this.compact({
        query: parseGraphQuery(query['query']),
        layer: parseGraphLayer(query['layer']),
        types: parseGraphNodeTypes(query['types']),
        limit: clampGraphInt(query['limit'], 1, AGENT_GRAPH_LIMITS.maxSearchResults),
      }),
    });
  }

  async getNode(clientId: string, agentId: string, query: AgentGraphQueryInput): Promise<AgentGraphNodeDetail> {
    return await this.agentRequest<AgentGraphNodeDetail>(clientId, agentId, '/nodes', {
      method: 'GET',
      params: this.compact({
        id: parseGraphId(query['id'], 'id'),
        layer: parseGraphLayer(query['layer']),
      }),
    });
  }

  async getNeighbors(clientId: string, agentId: string, query: AgentGraphQueryInput): Promise<AgentGraphDocument> {
    return await this.agentRequest<AgentGraphDocument>(clientId, agentId, '/neighbors', {
      method: 'GET',
      params: this.compact({
        id: parseGraphId(query['id'], 'id'),
        layer: parseGraphLayer(query['layer']),
        depth: clampGraphInt(query['depth'], 1, AGENT_GRAPH_LIMITS.maxNeighborDepth),
        limit: clampGraphInt(query['limit'], 1, AGENT_GRAPH_LIMITS.maxNeighborNodes),
      }),
    });
  }

  async getPath(clientId: string, agentId: string, query: AgentGraphQueryInput): Promise<AgentGraphPathResponse> {
    return await this.agentRequest<AgentGraphPathResponse>(clientId, agentId, '/path', {
      method: 'GET',
      params: this.compact({
        from: parseGraphId(query['from'], 'from'),
        to: parseGraphId(query['to'], 'to'),
        layer: parseGraphLayer(query['layer']),
      }),
    });
  }

  async getFile(clientId: string, agentId: string, query: AgentGraphQueryInput): Promise<AgentGraphFileResponse> {
    return await this.agentRequest<AgentGraphFileResponse>(clientId, agentId, '/file', {
      method: 'GET',
      params: { path: parseGraphId(query['path'], 'path') },
    });
  }

  async getReferences(
    clientId: string,
    agentId: string,
    query: AgentGraphQueryInput = {},
  ): Promise<AgentGraphReferencesResponse> {
    return await this.agentRequest<AgentGraphReferencesResponse>(clientId, agentId, '/references', {
      method: 'GET',
      params: this.compact({
        promptId: parseOptionalGraphId(query['promptId'], 'promptId'),
        limit:
          clampGraphInt(query['limit'], 1, AGENT_GRAPH_LIMITS.maxPromptRecords) ??
          Math.min(DEFAULT_REFERENCE_PROMPTS, AGENT_GRAPH_LIMITS.maxPromptRecords),
      }),
    });
  }

  async refresh(clientId: string, agentId: string): Promise<AgentGraphRefreshResponse> {
    return await this.agentRequest<AgentGraphRefreshResponse>(clientId, agentId, '/refresh', { method: 'POST' });
  }

  /**
   * Compose a workspace graph on the manager. `environmentIds` must be controller-verified members of the workspace.
   */
  async compose(clientId: string, request: AgentGraphComposeRequest): Promise<AgentGraphDocument> {
    const layer = isAgentGraphQueryLayer(request.layer) ? request.layer : 'code';
    const body: AgentGraphComposeRequest = {
      environmentIds: [...new Set(request.environmentIds)],
      layer,
      ...(request.limit !== undefined
        ? { limit: clampGraphInt(request.limit, 1, AGENT_GRAPH_LIMITS.maxDocumentNodes) }
        : {}),
      ...(request.names ? { names: request.names } : {}),
    };

    return await this.makeRequest<AgentGraphDocument>(clientId, '/graphs/compose', { method: 'POST', data: body });
  }
}
