import { nullableDecimalTransformer } from '@forepath/shared/backend/util-database';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn } from 'typeorm';

import type { CollectionCaseEventType } from '../constants/collection.constants';

/** History of a collection case (handover, submission, payouts, status changes, closing). */
@Entity('billing_collection_case_events')
export class CollectionCaseEventEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'case_id' })
  caseId!: string;

  @Column({ type: 'varchar', length: 24, name: 'type' })
  type!: CollectionCaseEventType;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    nullable: true,
    name: 'amount',
    transformer: nullableDecimalTransformer,
  })
  amount!: number | null;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    nullable: true,
    name: 'commission',
    transformer: nullableDecimalTransformer,
  })
  commission!: number | null;

  @Column({ type: 'timestamptz', name: 'occurred_at' })
  occurredAt!: Date;

  /** Payment settlement created for a payout. */
  @Column({ type: 'uuid', nullable: true, name: 'settlement_id' })
  settlementId!: string | null;

  /** Idempotency key of provider events (unique per case). */
  @Column({ type: 'varchar', length: 255, nullable: true, name: 'external_ref' })
  externalRef!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'note' })
  note!: string | null;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
