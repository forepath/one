import type { SubscriptionAddonStatus } from '@forepath/decabill/backend/util-contributor-host';
import { createJsonAes256GcmTransformer } from '@forepath/shared/backend';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { AddonEntity } from './addon.entity';
import { BillingIntervalType } from './service-plan.entity';
import { SubscriptionEntity } from './subscription.entity';

export type { SubscriptionAddonStatus };

@Entity('billing_subscription_addons')
export class SubscriptionAddonEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @ManyToOne(() => SubscriptionEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionEntity;

  @Column({ type: 'uuid', name: 'addon_id' })
  addonId!: string;

  @ManyToOne(() => AddonEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'addon_id' })
  addon?: AddonEntity;

  /** Ran until the subscription ended: its last charge still includes the add-on. */
  @Column({ type: 'boolean', name: 'ended_with_subscription', default: false })
  endedWithSubscription!: boolean;

  @Column({ type: 'varchar', length: 32, name: 'status', default: 'pending' })
  status!: SubscriptionAddonStatus;

  @Column({
    type: 'text',
    nullable: true,
    name: 'config_snapshot',
    transformer: createJsonAes256GcmTransformer(),
  })
  configSnapshot?: Record<string, unknown>;

  /** Period-normalized unit price snapshot at order time (plan billing period). */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'unit_price_snapshot' })
  unitPriceSnapshot?: string | null;

  /** Setup fee fixed when the add-on was added; null: none. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'setup_fee_snapshot' })
  setupFeeSnapshot?: string | null;

  /** Price per plan period during the first full interval of the add-on; null: `unitPriceSnapshot`. */
  @Column({ type: 'numeric', precision: 12, scale: 4, nullable: true, name: 'first_unit_price_snapshot' })
  firstUnitPriceSnapshot?: string | null;

  /** Currency of `unitPriceSnapshot` (the subscription currency; ISO 4217, default EUR). */
  @Column({ type: 'varchar', length: 3, name: 'currency', default: 'EUR' })
  currency!: string;

  @Column({ type: 'varchar', length: 16, nullable: true, name: 'price_interval_type' })
  priceIntervalType?: BillingIntervalType | null;

  @Column({ type: 'int', nullable: true, name: 'price_interval_value' })
  priceIntervalValue?: number | null;

  /** Addon display name snapshot for invoices after catalog changes. */
  @Column({ type: 'varchar', length: 255, name: 'addon_name_snapshot' })
  addonNameSnapshot!: string;

  @Column({ type: 'timestamptz', nullable: true, name: 'activated_at' })
  activatedAt?: Date | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'deactivated_at' })
  deactivatedAt?: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
