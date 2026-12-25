import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { InvoiceEntity } from './invoice.entity';
import { SubscriptionEntity } from './subscription.entity';

@Entity('billing_open_positions')
export class OpenPositionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @ManyToOne(() => SubscriptionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionEntity;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'description' })
  description?: string;

  /** Start of the time a period charge covers (corrections: null). It ends at `billUntil`. */
  @Column({ type: 'timestamp', nullable: true, name: 'bill_from' })
  billFrom?: Date | null;

  @Column({ type: 'timestamp', name: 'bill_until' })
  billUntil!: Date;

  @Column({ type: 'boolean', name: 'skip_if_no_billable_amount', default: true })
  skipIfNoBillableAmount!: boolean;

  /** Signed net adjustment (positive = extra charge, negative = credit) for non-recurring corrections. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'adjustment_net' })
  adjustmentNet?: string | null;

  /** Discriminator for the adjustment source, e.g. `config_change_server_type`. */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'adjustment_kind' })
  adjustmentKind?: string | null;

  /** Durable idempotency key for one-shot billing side effects (e.g. `config_change:{changeId}`). */
  @Column({ type: 'varchar', length: 128, nullable: true, name: 'source_ref' })
  sourceRef?: string | null;

  /** Currency of the open position (the subscription currency; ISO 4217, default EUR). */
  @Column({ type: 'varchar', length: 3, name: 'currency', default: 'EUR' })
  currency!: string;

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

  @Column({ type: 'uuid', nullable: true, name: 'invoice_ref_id' })
  invoiceRefId?: string;

  @ManyToOne(() => InvoiceEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'invoice_ref_id' })
  invoice?: InvoiceEntity;
}
