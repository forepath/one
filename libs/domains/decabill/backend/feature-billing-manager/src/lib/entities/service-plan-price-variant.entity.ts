import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { ServicePlanEntity } from './service-plan.entity';

/**
 * Infrastructure base price of one combination a plan can be ordered in (provider, region, server type). Written by the
 * daily price recalculation only; plans without it have no rows. Margins stay on the plan and are added when a price is
 * calculated.
 */
@Entity('billing_service_plan_price_variants')
@Index('UQ_billing_service_plan_price_variants', ['servicePlanId', 'providerId', 'region', 'serverType'], {
  unique: true,
})
export class ServicePlanPriceVariantEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'service_plan_id' })
  servicePlanId!: string;

  @ManyToOne(() => ServicePlanEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_plan_id' })
  servicePlan?: ServicePlanEntity;

  @Column({ type: 'varchar', length: 64, name: 'provider_id' })
  providerId!: string;

  @Column({ type: 'varchar', length: 64, name: 'region' })
  region!: string;

  @Column({ type: 'varchar', length: 100, name: 'server_type' })
  serverType!: string;

  /** Monthly EUR price without margins. */
  @Column({ type: 'numeric', precision: 12, scale: 4, name: 'base_price' })
  basePrice!: string;

  /** Monthly price as listed by the provider, in `providerCurrency`. */
  @Column({ type: 'numeric', precision: 14, scale: 4, name: 'provider_price', nullable: true })
  providerPrice?: string | null;

  @Column({ type: 'varchar', length: 3, name: 'provider_currency', nullable: true })
  providerCurrency?: string | null;

  /** False when the provider no longer listed the combination in the last run (the last price is kept). */
  @Column({ type: 'boolean', name: 'is_available', default: true })
  isAvailable!: boolean;

  /** Day of the run that confirmed the price last. */
  @Column({ type: 'date', name: 'run_date' })
  runDate!: string;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
