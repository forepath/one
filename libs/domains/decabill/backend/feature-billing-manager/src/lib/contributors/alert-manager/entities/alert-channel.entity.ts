import { createAes256GcmTransformer, createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import type { AlertChannelKind, AlertDeliveryError, AlertDeliveryStatus } from '../constants/alert-manager.constants';

/** Where a channel sends to. Chat webhook URLs contain their access token, so the whole address is a secret. */
export interface AlertChannelTarget {
  email?: string;
  url?: string;
  signingSecret?: string;
}

/** Receiver of alert messages of a customer. Every customer has one default channel. */
@Entity('billing_alert_channels')
@Index('ix_billing_alert_channels_user', ['tenantId', 'userId'])
export class AlertChannelEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: AlertChannelKind;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  /** Write-only, returned masked only. Encrypted at rest (AES-256-GCM). */
  @Column({ type: 'text', name: 'target', transformer: createJsonAes256GcmTransformer() })
  target!: AlertChannelTarget;

  @Column({ type: 'boolean', name: 'is_default', default: false })
  isDefault!: boolean;

  @Column({ type: 'boolean', name: 'enabled', default: true })
  enabled!: boolean;

  @Column({ type: 'boolean', name: 'send_resolved', default: true })
  sendResolved!: boolean;

  /** Email addresses receive messages only after their owner entered the emailed code. */
  @Column({ type: 'timestamptz', name: 'confirmed_at', nullable: true })
  confirmedAt!: Date | null;

  @Column({ type: 'text', name: 'confirmation_code', nullable: true, transformer: createAes256GcmTransformer() })
  confirmationCode!: string | null;

  @Column({ type: 'timestamptz', name: 'confirmation_sent_at', nullable: true })
  confirmationSentAt!: Date | null;

  @Column({ type: 'integer', name: 'confirmation_attempts', default: 0 })
  confirmationAttempts!: number;

  @Column({ type: 'varchar', length: 16, name: 'last_status', nullable: true })
  lastStatus!: AlertDeliveryStatus | null;

  @Column({ type: 'varchar', length: 32, name: 'last_error', nullable: true })
  lastError!: AlertDeliveryError | null;

  @Column({ type: 'timestamptz', name: 'last_sent_at', nullable: true })
  lastSentAt!: Date | null;

  /** Messages in a row that got no answer or an error of the receiver's server. */
  @Column({ type: 'integer', name: 'failure_count', default: 0 })
  failureCount!: number;

  /** No alerts are sent until then because several messages in a row failed. */
  @Column({ type: 'timestamptz', name: 'paused_until', nullable: true })
  pausedUntil!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}

/** Counter of a limit that outlives the records it counts. The key holds no address, only a keyed hash of it. */
@Entity('billing_alert_counters')
export class AlertCounterEntity {
  @PrimaryColumn({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @PrimaryColumn({ type: 'varchar', length: 128, name: 'key' })
  key!: string;

  @Column({ type: 'integer', name: 'count' })
  count!: number;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;
}
