import { decimalTransformer, nullableDecimalTransformer } from '@forepath/shared/backend/util-database';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import type { CustomerType } from '../../constants/customer-type.constants';
import { InvoiceEntity } from '../../entities/invoice.entity';
import type { DunningCloseReason, DunningInterestRule, DunningStatus } from '../constants/dunning.constants';

/** Dunning state of one overdue invoice (level, deadlines, charges, pause, suspension). */
@Entity('billing_dunning_cases')
export class DunningCaseEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'invoice_id' })
  invoiceId!: string;

  @ManyToOne(() => InvoiceEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'invoice_id' })
  invoice?: InvoiceEntity;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 16, name: 'status' })
  status!: DunningStatus;

  /** Highest notice level issued (0 = none yet). */
  @Column({ type: 'int', name: 'level', default: 0 })
  level!: number;

  /** Day the next step (next notice or collection handover) becomes due; null when nothing follows. */
  @Column({ type: 'date', nullable: true, name: 'next_action_on' })
  nextActionOn!: string | null;

  /** First day default interest accrues (day after the first notice's deadline). */
  @Column({ type: 'date', nullable: true, name: 'default_since' })
  defaultSince!: string | null;

  @Column({ type: 'date', nullable: true, name: 'paused_until' })
  pausedUntil!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'pause_reason' })
  pauseReason!: string | null;

  /** Buyer type of the invoice (statutory interest rate and flat fee). */
  @Column({ type: 'varchar', length: 16, nullable: true, name: 'customer_type' })
  customerType!: CustomerType | null;

  /** Interest rule frozen when the default started (later setting changes do not apply retroactively). */
  @Column({ type: 'varchar', length: 24, nullable: true, name: 'interest_rule' })
  interestRule!: DunningInterestRule | null;

  @Column({
    type: 'decimal',
    precision: 8,
    scale: 4,
    nullable: true,
    name: 'interest_fixed_rate',
    transformer: nullableDecimalTransformer,
  })
  interestFixedRate!: number | null;

  @Column({ type: 'varchar', length: 10, name: 'currency' })
  currency!: string;

  /** Default interest accrued until `interestAccruedUntil` (snapshot; recomputed daily and on every notice). */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'interest_accrued',
    default: 0,
    transformer: decimalTransformer,
  })
  interestAccrued!: number;

  @Column({ type: 'date', nullable: true, name: 'interest_accrued_until' })
  interestAccruedUntil!: string | null;

  /** Flat fee plus cost reimbursements charged so far. */
  @Column({ type: 'decimal', precision: 12, scale: 4, name: 'fees_total', default: 0, transformer: decimalTransformer })
  feesTotal!: number;

  @Column({ type: 'boolean', name: 'flat_fee_applied', default: false })
  flatFeeApplied!: boolean;

  /** Charges received (booked as income when the payment exceeded the principal). */
  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'charges_collected',
    default: 0,
    transformer: decimalTransformer,
  })
  chargesCollected!: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'charges_waived',
    default: 0,
    transformer: decimalTransformer,
  })
  chargesWaived!: number;

  /** Set when an admin waived the charges: no further interest or fees accrue. */
  @Column({ type: 'timestamptz', nullable: true, name: 'charges_waived_at' })
  chargesWaivedAt!: Date | null;

  /** Set once the customer's services were suspended because of this case. */
  @Column({ type: 'timestamptz', nullable: true, name: 'services_suspended_at' })
  servicesSuspendedAt!: Date | null;

  @Column({ type: 'uuid', nullable: true, name: 'collection_case_id' })
  collectionCaseId!: string | null;

  @Column({ type: 'timestamptz', nullable: true, name: 'closed_at' })
  closedAt!: Date | null;

  @Column({ type: 'varchar', length: 32, nullable: true, name: 'close_reason' })
  closeReason!: DunningCloseReason | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
