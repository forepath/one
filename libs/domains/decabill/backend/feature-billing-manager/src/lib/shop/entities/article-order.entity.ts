import { Column, CreateDateColumn, Entity, Index, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { ArticleOrderStatus, type DeliveryAddressSnapshot } from '../constants/shop.constants';

import { ArticleOrderLineEntity } from './article-order-line.entity';

/** Customer purchase of shop articles (`ORD-{year}-{nnnnn}`). Invoiced on confirmation; lines raise withdrawals. */
@Entity('billing_article_orders')
@Index('uq_billing_article_orders_number_scope_number', ['numberScope', 'orderNumber'], { unique: true })
@Index('idx_billing_article_orders_user', ['tenantId', 'userId'])
@Index('idx_billing_article_orders_status', ['tenantId', 'status'])
export class ArticleOrderEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'order_number' })
  orderNumber!: string;

  @Column({ type: 'varchar', length: 64, name: 'number_scope', default: '__shared__' })
  numberScope!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 24, name: 'status' })
  status!: ArticleOrderStatus;

  /** Where the goods ship to (snapshot of the chosen delivery address at order time). */
  @Column({ type: 'jsonb', name: 'delivery_address' })
  deliveryAddress!: DeliveryAddressSnapshot;

  @Column({ type: 'varchar', length: 3, name: 'currency', default: 'EUR' })
  currency!: string;

  /** Net total of the lines (catalog prices at order time). */
  @Column({ type: 'numeric', precision: 14, scale: 4, name: 'total_net', default: 0 })
  totalNet!: string;

  /** Shipping charge (net, order currency) quoted when the order was placed; null: none (free or not configured). */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'shipping_net' })
  shippingNet?: string | null;

  @Column({ type: 'text', nullable: true, name: 'customer_note' })
  customerNote?: string | null;

  /** Invoice issued on confirmation. */
  @Column({ type: 'uuid', nullable: true, name: 'invoice_id' })
  invoiceId?: string | null;

  @Column({ type: 'timestamp', nullable: true, name: 'confirmed_at' })
  confirmedAt?: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'decided_by_user_id' })
  decidedByUserId?: string | null;

  @Column({ type: 'text', nullable: true, name: 'decision_note' })
  decisionNote?: string | null;

  @Column({ type: 'timestamp', nullable: true, name: 'closed_at' })
  closedAt?: Date | null;

  /** Statutory withdrawal (status `withdrawn`). */
  @Column({ type: 'timestamp', nullable: true, name: 'withdrawn_at' })
  withdrawnAt?: Date | null;

  /** Why the last backorder attempt could not place the order. */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'backorder_reason' })
  backorderReason?: string | null;

  @OneToMany(() => ArticleOrderLineEntity, (line) => line.order)
  lines?: ArticleOrderLineEntity[];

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
