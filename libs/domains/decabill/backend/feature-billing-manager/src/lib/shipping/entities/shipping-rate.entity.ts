import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Weight bracket of a shipping zone: orders up to `maxWeightKg` (total article weight; null = any weight) pay
 * `priceNet` (in the zone's currency; other currencies from `billing_catalog_prices` target `shipping_rate`, else the
 * ECB rate). The smallest bracket that fits applies.
 */
@Entity('billing_shipping_rates')
@Index('idx_billing_shipping_rates_zone', ['zoneId'])
export class ShippingRateEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'zone_id' })
  zoneId!: string;

  @Column({ type: 'numeric', precision: 10, scale: 3, nullable: true, name: 'max_weight_kg' })
  maxWeightKg?: string | null;

  @Column({ type: 'numeric', precision: 12, scale: 4, name: 'price_net' })
  priceNet!: string;
}
