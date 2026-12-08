import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Saved delivery address of a customer (goods of article orders and plans with articles). One address per customer is
 * the default; orders snapshot the address they ship to.
 */
@Entity('billing_customer_delivery_addresses')
@Index('idx_billing_customer_delivery_addresses_user', ['tenantId', 'userId'])
export class CustomerDeliveryAddressEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  /** Customer's own name for the address (e.g. "Office"). */
  @Column({ type: 'varchar', length: 100, nullable: true, name: 'label' })
  label?: string | null;

  @Column({ type: 'varchar', length: 255, name: 'recipient_name' })
  recipientName!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'company' })
  company?: string | null;

  @Column({ type: 'varchar', length: 255, name: 'address_line_1' })
  addressLine1!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'address_line_2' })
  addressLine2?: string | null;

  @Column({ type: 'varchar', length: 30, name: 'postal_code' })
  postalCode!: string;

  @Column({ type: 'varchar', length: 255, name: 'city' })
  city!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'state' })
  state?: string | null;

  @Column({ type: 'varchar', length: 2, name: 'country' })
  country!: string;

  @Column({ type: 'varchar', length: 50, nullable: true, name: 'phone' })
  phone?: string | null;

  @Column({ type: 'boolean', default: false, name: 'is_default' })
  isDefault!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
