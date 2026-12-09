import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

import type { CheckoutComponentKind, CheckoutComponentStatus } from '../constants/cart.constants';

/** Outcome of one component of a checkout (stored as given to the customer; no prices, no configuration). */
export interface CheckoutComponentRecord {
  kind: CheckoutComponentKind;
  status: CheckoutComponentStatus;
  /** Cart lines the component was made of (the lines are gone once placed). */
  cartItemIds: string[];
  articleOrderId?: string | null;
  subscriptionId?: string | null;
  promotionCode?: string | null;
  /** The code could no longer be redeemed (limit reached in the meantime): placed without the discount. */
  promotionLost?: boolean;
  /** Why the component was not placed (or was backordered). */
  error?: string | null;
}

/**
 * One checkout of a cart: what was ordered (article order, subscriptions), the outcome per component and the
 * customer's acceptance of the terms and the privacy policy (the documents' links as shown when ordering).
 */
@Entity('billing_checkouts')
@Index('idx_billing_checkouts_user', ['tenantId', 'userId'])
export class CheckoutEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'int', name: 'cart_revision' })
  cartRevision!: number;

  @Column({ type: 'timestamp', name: 'legal_accepted_at' })
  legalAcceptedAt!: Date;

  @Column({ type: 'varchar', length: 2048, nullable: true, name: 'terms_url' })
  termsUrl?: string | null;

  @Column({ type: 'varchar', length: 2048, nullable: true, name: 'privacy_url' })
  privacyUrl?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'article_order_id' })
  articleOrderId?: string | null;

  @Column({ type: 'jsonb', name: 'subscription_ids', default: () => "'[]'::jsonb" })
  subscriptionIds!: string[];

  @Column({ type: 'jsonb', name: 'components', default: () => "'[]'::jsonb" })
  components!: CheckoutComponentRecord[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
