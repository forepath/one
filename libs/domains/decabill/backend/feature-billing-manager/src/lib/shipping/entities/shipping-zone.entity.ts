import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Destination zone for shipping costs: the countries it covers (ISO 3166-1 alpha-2, each in at most one zone of the
 * tenant), its currency (base of its rates and of the free-shipping threshold) and an optional free-shipping threshold
 * (net goods value). Its rates are `billing_shipping_rates`.
 */
@Entity('billing_shipping_zones')
@Index('idx_billing_shipping_zones_tenant', ['tenantId', 'position'])
export class ShippingZoneEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 120, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 2, array: true, name: 'countries', default: () => "'{}'" })
  countries!: string[];

  @Column({ type: 'varchar', length: 3, name: 'currency', default: 'EUR' })
  currency!: string;

  /** Net goods value from which shipping is free (in `currency`; other currencies via the ECB rate); null: never. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'free_from_net' })
  freeFromNet?: string | null;

  @Column({ type: 'boolean', name: 'is_active', default: true })
  isActive!: boolean;

  @Column({ type: 'integer', name: 'position', default: 0 })
  position!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
