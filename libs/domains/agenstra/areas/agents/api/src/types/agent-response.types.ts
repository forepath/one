import type { AgentIsolationDto } from '@agenstra/containers-api';
import type { EffectiveEgressPolicy } from '@forepath/agenstra/shared/util-opencode-config';

import type { GitRepositorySetupMode } from '../constants/agents.constants';

import type { AgentTypeCapabilities } from './agent-configuration.types';

/** A chat in the answer about its environment. */
export interface AgentChatSummary {
  id: string;
  title?: string;
  kind: 'primary' | 'user' | 'handoff';
  lastMessageAt?: Date;
  createdAt: Date;
}

export type AgentEgressStatus = 'inactive' | 'active' | 'failed';

/** What the answer about an environment says about its egress guard. */
export interface AgentEgressSummary {
  status: AgentEgressStatus;
  mode: EffectiveEgressPolicy['mode'];
  guardContainerId: string | null;
  policyRevision: string | null;
  appliedAt: Date | null;
  lastError: string | null;
}

/**
 * DTO for agent API responses.
 * Excludes sensitive information like password hash.
 */
export interface AgentResponseDto {
  id: string;
  name: string;
  description?: string;
  /** Responsibilities / what the environment can take over (agent handoffs). */
  handoffProfile?: string;
  agentType: string;
  /**
   * Capabilities of the agent's provider (mirrors config agentTypes capabilities).
   */
  capabilities?: AgentTypeCapabilities;
  git?: {
    repositoryUrl?: string;
    setupMode: GitRepositorySetupMode;
  };
  /**
   * User-visible chat sessions for this environment (excludes hidden session suffixes).
   */
  chats: AgentChatSummary[];
  /**
   * Id of the primary chat session for this environment.
   */
  primaryChatId: string;
  /**
   * Egress guard (web traffic filtering) status of this environment.
   */
  egress?: AgentEgressSummary;
  /**
   * Container isolation level of this environment (runtime and selection record).
   */
  isolation?: AgentIsolationDto;
  createdAt: Date;
  updatedAt: Date;
}

/** Only after the creation. The password is never shown again. */
export interface CreateAgentResponseDto extends AgentResponseDto {
  password: string;
}

/** Ids and names of the models that an environment can use. */
export type AgentModelsResponseDto = Record<string, string>;
