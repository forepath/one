import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { CatalogPriceTargetType } from '../constants/catalog-price.constants';

/**
 * Explicit price of a catalog item in one currency other than EUR (EUR stays the canonical price on the item itself).
 * Currencies without a row are derived from the EUR price at the ECB rate (`CurrencyPricingService`).
 */
@Entity('billing_catalog_prices')
@Index('uq_billing_catalog_prices_target_currency', ['targetType', 'targetId', 'currency'], { unique: true })
export class CatalogPriceEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  /** Tenant of the catalog item (stamped on write; target ids are globally unique). */
  @Index('idx_billing_catalog_prices_tenant')
  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 32, name: 'target_type' })
  targetType!: CatalogPriceTargetType;

  @Column({ type: 'uuid', name: 'target_id' })
  targetId!: string;

  /** ISO 4217 code (known currency, never EUR). */
  @Column({ type: 'varchar', length: 3, name: 'currency' })
  currency!: string;

  /** Net price in `currency` (see `CatalogPriceTargetType` for which field of the item it replaces). */
  @Column({ type: 'numeric', precision: 14, scale: 4, name: 'amount' })
  amount!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
