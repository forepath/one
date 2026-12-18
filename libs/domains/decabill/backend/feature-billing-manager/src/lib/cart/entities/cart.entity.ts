import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

import { CartItemEntity } from './cart-item.entity';

/**
 * Shopping cart of a customer account (one per customer): shop articles and configured plans waiting for one
 * checkout. Holds no prices (re-priced live) and reserves no stock. `revision` grows with every change, so a checkout
 * of a cart that changed since it was shown is rejected.
 */
@Entity('billing_carts')
@Unique('uq_billing_carts_tenant_user', ['tenantId', 'userId'])
export class CartEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  /** Saved delivery address for every good of the checkout (articles and plan articles); null: the default. */
  @Column({ type: 'uuid', nullable: true, name: 'delivery_address_id' })
  deliveryAddressId?: string | null;

  @Column({ type: 'text', nullable: true, name: 'customer_note' })
  customerNote?: string | null;

  @Column({ type: 'int', default: 0, name: 'revision' })
  revision!: number;

  /** Set while a checkout runs (one at a time; cart changes wait); null otherwise. */
  @Column({ type: 'timestamp', nullable: true, name: 'checkout_started_at' })
  checkoutStartedAt?: Date | null;

  @OneToMany(() => CartItemEntity, (item) => item.cart)
  items?: CartItemEntity[];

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
