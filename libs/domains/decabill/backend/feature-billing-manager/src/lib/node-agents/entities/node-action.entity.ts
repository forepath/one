import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { NodeAgentEntity } from './node-agent.entity';

export type NodeActionStatus =
  | 'queued'
  | 'dispatched'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'timed_out'
  | 'expired'
  | 'canceled';

/** `durable`: kept and redelivered until done (scripts). `interactive`: a caller waits for it (diagnostics). */
export type NodeActionMode = 'durable' | 'interactive';

export const NODE_ACTION_FINAL_STATUSES: readonly NodeActionStatus[] = [
  'succeeded',
  'failed',
  'timed_out',
  'expired',
  'canceled',
];

/**
 * One operation for a node agent. Payload (the script) and output are encrypted at rest; interactive actions are
 * deleted shortly after they finished, durable ones are kept (without payload) as the node's action history.
 */
@Entity('billing_node_actions')
@Index('idx_billing_node_actions_agent_status', ['nodeAgentId', 'status'])
@Index('idx_billing_node_actions_status_created', ['status', 'createdAt'])
export class NodeActionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'node_agent_id' })
  nodeAgentId!: string;

  @ManyToOne(() => NodeAgentEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'node_agent_id' })
  nodeAgent?: NodeAgentEntity;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  /** Protocol action kind (`exec`, `agent.update`). */
  @Column({ type: 'varchar', length: 32, name: 'kind' })
  kind!: string;

  @Column({ type: 'varchar', length: 16, name: 'mode' })
  mode!: NodeActionMode;

  /** What the action is for (shown in the history), e.g. `provisioning-script`, `addon-provision`, `container-manager`. */
  @Column({ type: 'varchar', length: 64, name: 'purpose' })
  purpose!: string;

  /** JSON payload sent to the agent; null once the action finished. */
  @Column({ type: 'text', name: 'payload', nullable: true, transformer: createAes256GcmTransformer() })
  payload?: string | null;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'queued' })
  status!: NodeActionStatus;

  @Column({ type: 'int', name: 'timeout_ms' })
  timeoutMs!: number;

  /** A queued action that was not dispatched until then expires. */
  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', name: 'dispatched_at', nullable: true })
  dispatchedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt?: Date | null;

  @Column({ type: 'int', name: 'exit_code', nullable: true })
  exitCode?: number | null;

  /** JSON `{ stdout, stderr, truncated }` (capped), encrypted at rest. */
  @Column({ type: 'text', name: 'output', nullable: true, transformer: createAes256GcmTransformer() })
  output?: string | null;

  @Column({ type: 'varchar', length: 500, name: 'error', nullable: true })
  error?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
