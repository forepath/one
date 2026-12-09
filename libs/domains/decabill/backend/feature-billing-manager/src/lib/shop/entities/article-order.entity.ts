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

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
