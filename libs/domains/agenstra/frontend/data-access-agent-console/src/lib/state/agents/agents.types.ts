import type { AgentIsolationDto, AgentIsolationSelectionDto } from '@agenstra/containers-api';

import type { AgentChatSessionSummaryDto } from '../chat-sessions/chat-sessions.types';
import type { IsolationLevel } from '../clients/clients.types';

export type { AgentIsolationDto, AgentIsolationSelectionDto };

// Types based on OpenAPI spec
export interface AgentTypeCapabilities {
  transport?: 'opencode-http' | 'http';
  supportsChat: boolean;
  supportsStreaming: boolean;
  supportsToolEvents: boolean;
  supportsQuestions: boolean;
}

export interface AgentResponseDto {
  id: string;
  name: string;
  description?: string;
  /** What the environment is responsible for and can take over from other agents (agent handoffs). */
  handoffProfile?: string;
  agentType: string;
  capabilities?: AgentTypeCapabilities;
  git?: {
    repositoryUrl?: string;
    setupMode: 'clone' | 'empty';
  };
  /** User-visible chat sessions for this agent (primary + user; never hidden/background). */
  chats: AgentChatSessionSummaryDto[];
  /** Id of the primary chat session for this agent. */
  primaryChatId: string;
  /** Container isolation level of this environment (runtime and selection record). */
  isolation?: AgentIsolationDto;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAgentDto {
  name: string;
  description?: string;
  agentType?: string;
  gitRepositorySetupMode?: 'clone' | 'empty';
  gitRepositoryUrl?: string;
  /** Container isolation level; omitted = the host's recommended level. */
  isolationLevel?: IsolationLevel;
  /** Isolation capability revision the selection was made against (`ClientIsolationSummaryDto.revision`). */
  capabilityRevision?: string;
}

export interface UpdateAgentDto {
  name?: string;
  description?: string;
  /** Empty string clears the profile. */
  handoffProfile?: string;
}

export interface CreateAgentResponseDto extends AgentResponseDto {
  password: string;
}

export interface ListClientAgentsParams {
  limit?: number;
  offset?: number;
  search?: string;
}

/** One server page of a workspace's environments rail (replace-page paging, never accumulated). */
export interface ClientAgentsRailPageQuery {
  limit: number;
  offset: number;
  search?: string;
}

/** Model id → display name, as returned by GET .../agents/:agentId/models (proxied agent-manager). */
export type AgentModelsMap = Record<string, string>;

/** Command that the chat suggests (`/name` and what it does). */
export interface AgentSlashCommand {
  name: string;
  description?: string;
  /** Where it comes from, if the assistant says so. */
  source?: 'command' | 'mcp' | 'skill';
}
