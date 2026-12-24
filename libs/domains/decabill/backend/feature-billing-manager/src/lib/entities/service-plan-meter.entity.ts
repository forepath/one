import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import type { MeterAttachmentSource } from '../constants/meter-attachment.constants';

import { MeterEntity } from './meter.entity';
import { ServicePlanEntity } from './service-plan.entity';

@Entity('billing_service_plan_meters')
@Unique('uq_billing_service_plan_meters_plan_meter', ['servicePlanId', 'meterId'])
export class ServicePlanMeterEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'service_plan_id' })
  servicePlanId!: string;

  @ManyToOne(() => ServicePlanEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'service_plan_id' })
  servicePlan?: ServicePlanEntity;

  @Column({ type: 'uuid', name: 'meter_id' })
  meterId!: string;

  @ManyToOne(() => MeterEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'meter_id' })
  meter?: MeterEntity;

  /** Null ⇒ use catalog default_unit_price_net. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'unit_price_net' })
  unitPriceNet?: string | null;

  /** Null ⇒ use catalog default_included_usage. */
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true, name: 'included_usage' })
  includedUsage?: string | null;

  @Column({ type: 'varchar', length: 16, name: 'source', default: 'manual' })
  source!: MeterAttachmentSource;

  @Column({ type: 'boolean', name: 'required', default: false })
  required!: boolean;

  /**
   * Unit price on customer cloud subscriptions. Null ⇒ like standard, except provider-sourced meters, which are not
   * charged (the customer pays the provider directly).
   */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'customer_cloud_unit_price_net' })
  customerCloudUnitPriceNet?: string | null;

  /** Included usage on customer cloud subscriptions. Null ⇒ like standard. */
  @Column({ type: 'numeric', precision: 18, scale: 6, nullable: true, name: 'customer_cloud_included_usage' })
  customerCloudIncludedUsage?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
