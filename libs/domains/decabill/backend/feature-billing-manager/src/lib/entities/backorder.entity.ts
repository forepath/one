import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { DeliveryAddressSnapshot } from '../shop/constants/shop.constants';
import { withLegacyScriptKeys } from '../utils/legacy-script-keys.utils';

export enum BackorderStatus {
  PENDING = 'pending',
  RETRYING = 'retrying',
  /** Claimed by a retry that is creating the subscription / provisioning the server right now. */
  FULFILLING = 'fulfilling',
  FULFILLED = 'fulfilled',
  CANCELLED = 'cancelled',
  FAILED = 'failed',
}

@Entity('billing_backorders')
export class BackorderEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'service_type_id' })
  serviceTypeId!: string;

  @Column({ type: 'uuid', name: 'plan_id' })
  planId!: string;

  /** Requested config snapshot; encrypted at rest via AES-256-GCM. */
  @Column({
    type: 'text',
    name: 'requested_config_snapshot',
    nullable: true,
    transformer: withLegacyScriptKeys(createJsonAes256GcmTransformer()),
  })
  requestedConfigSnapshot!: Record<string, unknown>;

  @Column({ type: 'enum', enum: BackorderStatus, name: 'status', default: BackorderStatus.PENDING })
  status!: BackorderStatus;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'failure_reason' })
  failureReason?: string;

  @Column({ type: 'jsonb', name: 'provider_errors', default: () => "'{}'::jsonb" })
  providerErrors!: Record<string, unknown>;

  @Column({ type: 'jsonb', name: 'preferred_alternatives', default: () => "'{}'::jsonb" })
  preferredAlternatives!: Record<string, unknown>;

  /** Where the plan's goods ship to (chosen at order time; null: the customer's default address at fulfilment). */
  @Column({ type: 'jsonb', nullable: true, name: 'delivery_address' })
  deliveryAddress?: DeliveryAddressSnapshot | null;

  @Column({ type: 'timestamp', nullable: true, name: 'retry_after' })
  retryAfter?: Date;

  /** Customer's purchase order reference ("your reference", BT-13); see `CustomerReferenceSnapshot`. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_order_reference' })
  customerOrderReference?: string | null;

  /** Date of the customer's order (printed with the order reference). */
  @Column({ type: 'date', nullable: true, name: 'customer_order_date' })
  customerOrderDate?: string | null;

  /** Customer's contract reference (BT-12). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_contract_reference' })
  customerContractReference?: string | null;

  /** Customer's project reference (BT-11). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'customer_project_reference' })
  customerProjectReference?: string | null;

  /** Buyer reference (BT-10) of this document; overrides the customer profile value. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'buyer_reference' })
  buyerReference?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
