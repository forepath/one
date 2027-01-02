import type { AgentIsolationSelectionDto, IsolationLevel } from '@agenstra/containers-api';
import type { EffectiveEgressPolicy, EffectiveMessageFilterRule } from '@forepath/agenstra/shared/util-opencode-config';

import type { GitRepositorySetupMode } from '../constants/agents.constants';

import type { AgentEgressStatus } from './agent-response.types';

/**
 * An environment as it is stored. Some columns belong to other areas, which fill them in hooks or with `AGENTS.update`:
 * the `egress` ones, the message filters and the Git ones.
 */
export interface StoredAgent {
  id: string;

  name: string;

  description?: string;

  /**
   * What this agent is responsible for and can take over from other agents of the workspace (agent handoffs).
   * Maintained in the console and by the agent itself (`agenstra_handoff_profile_update`).
   */
  handoffProfile?: string | null;

  hashedPassword: string;

  containerId?: string;

  volumePath?: string;

  agentType: string;

  /**
   * Password for the server of the assistant in the container.
   */
  assistantServerPassword?: string;

  /** Per-agent user config overlay of the assistant (non-secret). */
  assistantUserConfig?: Record<string, unknown> | null;

  /** Per-agent raw JSON overrides merged over {@link assistantUserConfig}. */
  assistantUserOverrides?: Record<string, unknown> | null;

  /** Per-agent secrets of the assistant (JSON), AES-256-GCM encrypted. */
  assistantUserSecrets?: string | null;

  /**
   * Values replaced by agent-level environment variables (JSON `{ [key]: string | null }`), restored when
   * a variable is removed. AES-256-GCM encrypted. `null` for agents created before this was tracked.
   */
  environmentVariableBaseline?: string | null;

  gitRepositoryUrl?: string;

  gitRepositorySetupMode?: GitRepositorySetupMode;

  /**
   * Session ids of the assistant keyed by resumeSessionSuffix (empty string = primary chat).
   */
  assistantSessions?: Record<string, string> | null;

  /**
   * Container id that owned {@link assistantSessions}. Ignored when the agent container was replaced.
   */
  assistantSessionContainerId?: string | null;

  /**
   * Egress guard sidecar owning this agent's network namespace (`NetworkMode: container:<id>`).
   * `null` when the agent never required egress filtering (legacy network topology).
   */
  egressGuardContainerId?: string | null;

  /** Effective egress policy last received from the controller (layered agent configuration). */
  egressPolicy?: EffectiveEgressPolicy | null;

  /** Revision of the guard policy bundle last applied successfully. */
  egressPolicyRevision?: string | null;

  /** `inactive` (no enforcement) | `active` (guard applied) | `failed` (last apply failed; previous bundle kept). */
  egressStatus?: AgentEgressStatus | null;

  egressLastError?: string | null;

  egressAppliedAt?: Date | null;

  /** Docker log timestamp (RFC 3339 nano) up to which guard logs were collected. */
  egressLogCursor?: string | null;

  /** Effective chat message filter rules (global → workspace → environment) last received from the controller. */
  messageFilters?: EffectiveMessageFilterRule[] | null;

  /**
   * Container isolation level of the worker container (`standard` = runc, `sandboxed` = gVisor,
   * `sandboxed-kvm` = gVisor on KVM, `microvm` = KVM microVM). Environments created before isolation levels existed
   * are `standard`.
   */
  isolationLevel?: IsolationLevel;

  /** Audit record of how the isolation level was selected (recommendation, override, revision). */
  isolationSelection?: AgentIsolationSelectionDto | null;

  createdAt: Date;

  updatedAt: Date;
}
