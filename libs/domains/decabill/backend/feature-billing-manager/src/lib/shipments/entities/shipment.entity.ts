import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import type { DeliveryAddressSnapshot } from '../../shop/constants/shop.constants';
import { ShipmentStatus, type ShipmentCarrier } from '../constants/shipment.constants';

/**
 * Parcel of withdrawn articles for one customer and one destination (`SHP-{year}-{nnnnn}`). Its contents are the
 * withdrawal requests pointing at it (`billing_inventory_withdrawal_requests.shipment_id`).
 */
@Entity('billing_shipments')
@Index('uq_billing_shipments_number_scope_number', ['numberScope', 'shipmentNumber'], { unique: true })
@Index('idx_billing_shipments_user', ['tenantId', 'userId'])
@Index('idx_billing_shipments_status', ['tenantId', 'status'])
export class ShipmentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'shipment_number' })
  shipmentNumber!: string;

  @Column({ type: 'varchar', length: 64, name: 'number_scope', default: '__shared__' })
  numberScope!: string;

  @Column({ type: 'varchar', length: 16, name: 'status', default: ShipmentStatus.OPEN })
  status!: ShipmentStatus;

  /** The customer receiving the parcel (every request of the shipment belongs to them). */
  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  /** Destination (snapshot of the first request's delivery address; every request matches it). */
  @Column({ type: 'jsonb', name: 'delivery_address' })
  deliveryAddress!: DeliveryAddressSnapshot;

  @Column({ type: 'varchar', length: 24, nullable: true, name: 'carrier' })
  carrier?: ShipmentCarrier | null;

  /** Name of the delivery service when `carrier` is `other`. */
  @Column({ type: 'varchar', length: 120, nullable: true, name: 'carrier_name' })
  carrierName?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true, name: 'tracking_number' })
  trackingNumber?: string | null;

  /** Explicit tracking link (`other` only; known carriers get theirs computed). */
  @Column({ type: 'varchar', length: 500, nullable: true, name: 'tracking_url' })
  trackingUrl?: string | null;

  /** Internal note (never shown to the customer). */
  @Column({ type: 'text', nullable: true, name: 'note' })
  note?: string | null;

  @Column({ type: 'timestamp', nullable: true, name: 'shipped_at' })
  shippedAt?: Date | null;

  @Column({ type: 'timestamp', nullable: true, name: 'delivered_at' })
  deliveredAt?: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  /** What the carrier charged (net; controlling only: booked as an expense on the goods' cost center). */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'carrier_cost_net' })
  carrierCostNet?: string | null;

  @Column({ type: 'varchar', length: 3, nullable: true, name: 'carrier_cost_currency' })
  carrierCostCurrency?: string | null;

  /** Explicit cost center of the carrier cost (else the goods' cost center). */
  @Column({ type: 'uuid', nullable: true, name: 'carrier_cost_center_id' })
  carrierCostCenterId?: string | null;

  /** Raised on every carrier cost change: the cost center ledger books revision by revision. */
  @Column({ type: 'integer', name: 'carrier_cost_revision', default: 0 })
  carrierCostRevision!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
