import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import { TaxCategory } from '../../constants/tax-category.constants';

import { ArticleOrderEntity } from './article-order.entity';

/** One article of an article order with the price and name frozen at order time. */
@Entity('billing_article_order_lines')
@Index('idx_billing_article_order_lines_article', ['articleId'])
export class ArticleOrderLineEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Index('idx_billing_article_order_lines_order')
  @Column({ type: 'uuid', name: 'order_id' })
  orderId!: string;

  @ManyToOne(() => ArticleOrderEntity, (order) => order.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'order_id' })
  order?: ArticleOrderEntity;

  @Column({ type: 'int', name: 'position' })
  position!: number;

  @Column({ type: 'uuid', name: 'article_id' })
  articleId!: string;

  @Column({ type: 'varchar', length: 32, name: 'article_number' })
  articleNumber!: string;

  @Column({ type: 'varchar', length: 255, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 16, name: 'unit', default: 'piece' })
  unit!: string;

  @Column({ type: 'decimal', precision: 14, scale: 3, name: 'quantity' })
  quantity!: string;

  @Column({ type: 'numeric', precision: 12, scale: 4, name: 'unit_price_net' })
  unitPriceNet!: string;

  @Column({ type: 'varchar', length: 32, name: 'tax_category', default: TaxCategory.STANDARD })
  taxCategory!: TaxCategory;

  /** Withdrawal request raised on confirmation. */
  @Column({ type: 'uuid', nullable: true, name: 'withdrawal_request_id' })
  withdrawalRequestId?: string | null;
}
