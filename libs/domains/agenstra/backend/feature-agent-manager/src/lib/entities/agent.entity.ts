import type { AgentEgressState } from '@forepath/agenstra/backend/util-contributor-host';
import type { EffectiveEgressPolicy, EffectiveMessageFilterRule } from '@forepath/agenstra/shared/util-opencode-config';
import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { ASSISTANT_COLUMNS, DEFAULT_ASSISTANT_TYPE } from '../constants/assistant-names.constants';
import type { IsolationLevel } from '../constants/container-isolation.constants';
import { GitRepositorySetupMode } from '../constants/git-repository-setup-mode';
import type { AgentIsolationSelectionDto } from '../dto/container-isolation.dto';

export type AgentEgressStatus = AgentEgressState['status'];

/**
 * Agent entity representing an agent in the system.
 * Each agent has a unique UUID identifier, name, description, and hashed password.
 */
@Entity('agents')
export class AgentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 255, name: 'name' })
  name!: string;

  @Column({ type: 'text', nullable: true, name: 'description' })
  description?: string;

  /**
   * What this agent is responsible for and can take over from other agents of the workspace (agent handoffs).
   * Maintained in the console and by the agent itself (`agenstra_handoff_profile_update`).
   */
  @Column({ type: 'text', nullable: true, name: 'handoff_profile' })
  handoffProfile?: string | null;

  @Column({ type: 'varchar', length: 255, name: 'hashed_password' })
  hashedPassword!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'container_id' })
  containerId?: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'volume_path' })
  volumePath?: string;

  @Column({ type: 'varchar', length: 50, default: DEFAULT_ASSISTANT_TYPE, name: 'agent_type' })
  agentType!: string;

  /**
   * Password for the server of the assistant in the container.
   */
  @Column({
    type: 'varchar',
    length: 1024,
    nullable: true,
    name: ASSISTANT_COLUMNS.serverPassword,
    transformer: createAes256GcmTransformer(),
  })
  assistantServerPassword?: string;

  /** Per-agent user config overlay of the assistant (non-secret). */
  @Column({ type: 'jsonb', nullable: true, name: ASSISTANT_COLUMNS.userConfig })
  assistantUserConfig?: Record<string, unknown> | null;

  /** Per-agent raw JSON overrides merged over {@link assistantUserConfig}. */
  @Column({ type: 'jsonb', nullable: true, name: ASSISTANT_COLUMNS.userOverrides })
  assistantUserOverrides?: Record<string, unknown> | null;

  /** Per-agent secrets of the assistant (JSON), AES-256-GCM encrypted. */
  @Column({
    type: 'text',
    nullable: true,
    name: ASSISTANT_COLUMNS.userSecrets,
    transformer: createAes256GcmTransformer(),
  })
  assistantUserSecrets?: string | null;

  /**
   * Values replaced by agent-level environment variables (JSON `{ [key]: string | null }`), restored when
   * a variable is removed. AES-256-GCM encrypted. `null` for agents created before this was tracked.
   * See `agent-environment-baseline.utils.ts`.
   */
  @Column({
    type: 'text',
    nullable: true,
    name: 'environment_variable_baseline',
    transformer: createAes256GcmTransformer(),
  })
  environmentVariableBaseline?: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'git_repository_url' })
  gitRepositoryUrl?: string;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'git_repository_setup_mode' })
  gitRepositorySetupMode?: GitRepositorySetupMode;

  /**
   * Session ids of the assistant keyed by resumeSessionSuffix (empty string = primary chat).
   */
  @Column({ type: 'jsonb', nullable: true, name: ASSISTANT_COLUMNS.sessions })
  assistantSessions?: Record<string, string> | null;

  /**
   * Container id that owned {@link assistantSessions}. Ignored when the agent container was replaced.
   */
  @Column({ type: 'varchar', length: 255, nullable: true, name: ASSISTANT_COLUMNS.sessionContainerId })
  assistantSessionContainerId?: string | null;

  /**
   * Egress guard sidecar owning this agent's network namespace (`NetworkMode: container:<id>`).
   * `null` when the agent never required egress filtering (legacy network topology).
   */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'egress_guard_container_id' })
  egressGuardContainerId?: string | null;

  /** Effective egress policy last received from the controller (layered agent configuration). */
  @Column({ type: 'jsonb', nullable: true, name: 'egress_policy' })
  egressPolicy?: EffectiveEgressPolicy | null;

  /** Revision of the guard policy bundle last applied successfully. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'egress_policy_revision' })
  egressPolicyRevision?: string | null;

  /** `inactive` (no enforcement) | `active` (guard applied) | `failed` (last apply failed; previous bundle kept). */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'egress_status' })
  egressStatus?: AgentEgressStatus | null;

  @Column({ type: 'text', nullable: true, name: 'egress_last_error' })
  egressLastError?: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'egress_applied_at' })
  egressAppliedAt?: Date | null;

  /** Docker log timestamp (RFC 3339 nano) up to which guard logs were collected. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'egress_log_cursor' })
  egressLogCursor?: string | null;

  /** Effective chat message filter rules (global → workspace → environment) last received from the controller. */
  @Column({ type: 'jsonb', nullable: true, name: 'message_filters' })
  messageFilters?: EffectiveMessageFilterRule[] | null;

  /**
   * Container isolation level of the worker container (`standard` = runc, `sandboxed` = gVisor,
   * `sandboxed-kvm` = gVisor on KVM, `microvm` = KVM microVM). Environments created before isolation levels existed
   * are `standard`.
   */
  @Column({ type: 'varchar', length: 16, default: 'standard', name: 'isolation_level' })
  isolationLevel?: IsolationLevel;

  /** Audit record of how the isolation level was selected (recommendation, override, revision). */
  @Column({ type: 'jsonb', nullable: true, name: 'isolation_selection' })
  isolationSelection?: AgentIsolationSelectionDto | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
