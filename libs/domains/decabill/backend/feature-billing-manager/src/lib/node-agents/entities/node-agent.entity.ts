import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { SubscriptionItemEntity } from '../../entities/subscription-item.entity';

export type NodeAgentStatus = 'awaiting_enrollment' | 'enrolled' | 'revoked';

/**
 * Node agent of one subscription item (its id is the agent's node id). Created with a one-time enrollment token when
 * a server is provisioned in agent mode (or the agent is installed later over SSH); the agent then registers its own
 * Ed25519 identity key. Only public keys and the token hash are stored here.
 */
@Entity('billing_node_agents')
@Index('uq_billing_node_agents_item', ['subscriptionItemId'], { unique: true })
@Index('idx_billing_node_agents_tenant_status', ['tenantId', 'status'])
export class NodeAgentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @ManyToOne(() => SubscriptionItemEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_item_id' })
  subscriptionItem?: SubscriptionItemEntity;

  @Column({ type: 'varchar', length: 32, name: 'status', default: 'awaiting_enrollment' })
  status!: NodeAgentStatus;

  /** sha256 (hex) of the one-time enrollment token; null once redeemed. */
  @Column({ type: 'varchar', length: 64, name: 'enrollment_token_hash', nullable: true })
  enrollmentTokenHash?: string | null;

  @Column({ type: 'timestamptz', name: 'enrollment_expires_at', nullable: true })
  enrollmentExpiresAt?: Date | null;

  /** Raw Ed25519 public key (base64url) the agent authenticates with. */
  @Column({ type: 'varchar', length: 64, name: 'identity_public_key', nullable: true })
  identityPublicKey?: string | null;

  /** Key before the last rotation; accepted until the agent authenticated once with the new key. */
  @Column({ type: 'varchar', length: 64, name: 'previous_identity_public_key', nullable: true })
  previousIdentityPublicKey?: string | null;

  @Column({ type: 'timestamptz', name: 'identity_rotated_at', nullable: true })
  identityRotatedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'enrolled_at', nullable: true })
  enrolledAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'revoked_at', nullable: true })
  revokedAt?: Date | null;

  @Column({ type: 'varchar', length: 64, name: 'agent_version', nullable: true })
  agentVersion?: string | null;

  @Column({ type: 'int', name: 'protocol_version', nullable: true })
  protocolVersion?: number | null;

  /** Hostname, OS, kernel, arch, CPU count and Node.js version reported in the agent's hello. */
  @Column({ type: 'jsonb', name: 'host_facts', nullable: true })
  hostFacts?: Record<string, unknown> | null;

  @Column({ type: 'int', name: 'listener_port', nullable: true })
  listenerPort?: number | null;

  /** `sha256:<hex>` of the listener certificate, registered over the authenticated session (pinned for probes). */
  @Column({ type: 'varchar', length: 80, name: 'listener_fingerprint', nullable: true })
  listenerFingerprint?: string | null;

  /** The listener's self-signed certificate (PEM), the only trust anchor of listener probes. Public data. */
  @Column({ type: 'text', name: 'listener_certificate', nullable: true })
  listenerCertificate?: string | null;

  @Column({ type: 'boolean', name: 'connected', default: false })
  connected!: boolean;

  @Column({ type: 'timestamptz', name: 'last_seen_at', nullable: true })
  lastSeenAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'last_connected_at', nullable: true })
  lastConnectedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'last_disconnected_at', nullable: true })
  lastDisconnectedAt?: Date | null;

  /** Set when the offline webhook was sent; cleared (with an online webhook) on the next connection. */
  @Column({ type: 'timestamptz', name: 'offline_since', nullable: true })
  offlineSince?: Date | null;

  @Column({ type: 'timestamptz', name: 'last_probe_at', nullable: true })
  lastProbeAt?: Date | null;

  @Column({ type: 'boolean', name: 'last_probe_ok', nullable: true })
  lastProbeOk?: boolean | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
