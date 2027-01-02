import {
  type ArticleOrderRecord,
  HOST_TABLES,
  type SubscriptionRecord,
} from '@forepath/decabill/backend/util-contributor-host';
import { Column, CreateDateColumn, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { PromotionRedemptionContext, PromotionRedemptionStatus } from '../constants/promotion.constants';

import { PromotionEntity } from './promotion.entity';

@Entity('billing_promotion_redemptions')
export class PromotionRedemptionEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'promotion_id' })
  promotionId!: string;

  @ManyToOne(() => PromotionEntity, { onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'promotion_id' })
  promotion?: PromotionEntity;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  /** Exactly one of `subscriptionId` and `articleOrderId` is set. */
  @Column({ type: 'uuid', nullable: true, name: 'subscription_id' })
  subscriptionId!: string | null;

  @ManyToOne(HOST_TABLES.subscriptions, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_id' })
  subscription?: SubscriptionRecord;

  /** Article order the redemption discounts (once, on its invoice). */
  @Column({ type: 'uuid', nullable: true, name: 'article_order_id' })
  articleOrderId?: string | null;

  @ManyToOne(HOST_TABLES.articleOrders, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'article_order_id' })
  articleOrder?: ArticleOrderRecord;

  /** Article orders: the article ids the redemption covers (only its own lines are discounted). */
  @Column({ type: 'jsonb', nullable: true, name: 'article_ids' })
  articleIds?: string[] | null;

  @Column({ type: 'varchar', length: 64, name: 'code_snapshot' })
  codeSnapshot!: string;

  @Column({
    type: 'enum',
    enum: PromotionRedemptionContext,
    enumName: 'promotion_redemption_context_enum',
    name: 'redemption_context',
  })
  redemptionContext!: PromotionRedemptionContext;

  @Column({
    type: 'enum',
    enum: PromotionRedemptionStatus,
    enumName: 'promotion_redemption_status_enum',
    default: PromotionRedemptionStatus.ACTIVE,
    name: 'status',
  })
  status!: PromotionRedemptionStatus;

  @Column({ type: 'timestamp', name: 'redeemed_at' })
  redeemedAt!: Date;

  @Column({ type: 'timestamp', name: 'benefit_starts_at' })
  benefitStartsAt!: Date;

  @Column({ type: 'timestamp', nullable: true, name: 'benefit_ends_at' })
  benefitEndsAt?: Date;

  @Column({ type: 'decimal', precision: 12, scale: 4, nullable: true, name: 'remaining_amount_net' })
  remainingAmountNet?: number;

  @Column({ type: 'int', nullable: true, name: 'remaining_billing_periods' })
  remainingBillingPeriods?: number;

  /** End of the last billing period the promotion counted: the rest of it is covered when it is charged separately. */
  @Column({ type: 'timestamp', nullable: true, name: 'covered_until' })
  coveredUntil?: Date | null;

  /** Currency the redemption was redeemed in (fixed amounts and `remainingAmountNet` are in it; default EUR). */
  @Column({ type: 'varchar', length: 3, name: 'currency', default: 'EUR' })
  currency!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
