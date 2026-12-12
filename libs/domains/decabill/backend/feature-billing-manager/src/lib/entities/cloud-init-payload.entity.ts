import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { SubscriptionItemEntity } from './subscription-item.entity';

/**
 * Cloud-init user data delivered from the billing API instead of the provider's user data field: the provider
 * receives a small bootstrap stub that fetches this payload with a one-time bearer token, verifies its checksum and
 * runs it. Content and token hash are wiped once the stub acknowledges the payload or the row expires; the remaining
 * row keeps the delivery status for the admin service details.
 */
@Entity('billing_cloud_init_payloads')
@Index('idx_billing_cloud_init_payloads_item', ['subscriptionItemId'])
export class CloudInitPayloadEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @ManyToOne(() => SubscriptionItemEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_item_id' })
  subscriptionItem?: SubscriptionItemEntity;

  /** sha256 (hex) of the bootstrap token; null once the payload is wiped. The token itself is never stored. */
  @Column({ type: 'varchar', length: 64, name: 'token_hash', nullable: true })
  tokenHash?: string | null;

  /** Full plain-text user data (holds generated secrets); encrypted at rest, null once wiped. */
  @Column({ type: 'text', name: 'content', nullable: true, transformer: createAes256GcmTransformer() })
  content?: string | null;

  /** sha256 (hex) of the content, embedded in the stub to verify the download. */
  @Column({ type: 'varchar', length: 64, name: 'content_sha256' })
  contentSha256!: string;

  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;

  @Column({ type: 'int', name: 'fetch_count', default: 0 })
  fetchCount!: number;

  @Column({ type: 'timestamptz', name: 'fetched_at', nullable: true })
  fetchedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'acknowledged_at', nullable: true })
  acknowledgedAt?: Date | null;

  @Column({ type: 'timestamptz', name: 'wiped_at', nullable: true })
  wipedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
