import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Facts an add-on module reports about the service it delivers:
 *
 * - `ready`: delivered; `failed`: the provider refused it; `retrying`: a failed delivery was started again.
 * - `renewed`: paid at the provider for another period, with the cost of the next one.
 * - `ended_elsewhere`: the service left the provider account and cannot be delivered anymore.
 */
export type ServiceLifecycleEventType = 'ready' | 'failed' | 'retrying' | 'renewed' | 'ended_elsewhere';

/** Stored before it is handled, so nothing is lost when the core cannot handle it right away. */
@Entity('billing_service_lifecycle_events')
@Index('uq_billing_service_lifecycle_events_key', ['tenantId', 'dedupeKey'], { unique: true })
@Index('ix_billing_service_lifecycle_events_open', ['tenantId', 'nextAttemptAt'], { where: '"processed_at" IS NULL' })
export class ServiceLifecycleEventEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'varchar', length: 64, name: 'module_key' })
  moduleKey!: string;

  @Column({ type: 'varchar', length: 32, name: 'type' })
  type!: ServiceLifecycleEventType;

  /** Same key, same fact: reported again it changes nothing. */
  @Column({ type: 'varchar', length: 255, name: 'dedupe_key' })
  dedupeKey!: string;

  @Column({ type: 'jsonb', name: 'payload', default: () => "'{}'::jsonb" })
  payload!: ServiceLifecyclePayload;

  @Column({ type: 'integer', name: 'attempts', default: 0 })
  attempts!: number;

  @Column({ type: 'varchar', length: 500, name: 'last_error', nullable: true })
  lastError!: string | null;

  @Column({ type: 'timestamptz', name: 'next_attempt_at', default: () => 'now()' })
  nextAttemptAt!: Date;

  @Column({ type: 'timestamptz', name: 'processed_at', nullable: true })
  processedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}

export interface ServiceLifecyclePayload {
  /** `ready`: how the service is called at the provider. */
  reference?: string;
  /** `failed`: customer-safe reason. */
  message?: string;
  /** `renewed`: cost of a regular period at the provider in EUR, without margins; missing: unchanged. */
  regularPrice?: number;
}
