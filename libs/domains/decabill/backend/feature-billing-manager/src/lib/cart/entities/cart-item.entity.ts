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

import { withLegacyScriptKeys } from '../../utils/legacy-script-keys.utils';
import { CartItemKind } from '../constants/cart.constants';

import { CartEntity } from './cart.entity';

/**
 * One line of a cart: a shop article with a quantity (one line per article), or a configured plan (one subscription
 * per line). Plan configurations may carry secrets (client secrets, API tokens, passwords) and are encrypted at rest,
 * like the configuration snapshots of subscription items and backorders.
 */
@Entity('billing_cart_items')
export class CartItemEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'cart_id' })
  cartId!: string;

  @ManyToOne(() => CartEntity, (cart) => cart.items, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'cart_id' })
  cart?: CartEntity;

  @Column({ type: 'int', name: 'position' })
  position!: number;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: CartItemKind;

  @Column({ type: 'uuid', nullable: true, name: 'article_id' })
  articleId?: string | null;

  @Column({ type: 'numeric', precision: 14, scale: 3, nullable: true, name: 'quantity' })
  quantity?: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'plan_id' })
  planId?: string | null;

  @Column({ type: 'jsonb', name: 'addon_ids', default: () => "'[]'::jsonb" })
  addonIds!: string[];

  /** Requested plan configuration; encrypted at rest via AES-256-GCM. */
  @Column({
    type: 'text',
    nullable: true,
    name: 'requested_config',
    transformer: withLegacyScriptKeys(createJsonAes256GcmTransformer()),
  })
  requestedConfig?: Record<string, unknown> | null;

  /** Add-on configurations per add-on id; encrypted at rest via AES-256-GCM. */
  @Column({ type: 'text', nullable: true, name: 'addon_configs', transformer: createJsonAes256GcmTransformer() })
  addonConfigs?: Record<string, Record<string, string>> | null;

  /** Promotion code assigned to this line at checkout (at most one per line). */
  @Column({ type: 'varchar', length: 64, nullable: true, name: 'promotion_code' })
  promotionCode?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
