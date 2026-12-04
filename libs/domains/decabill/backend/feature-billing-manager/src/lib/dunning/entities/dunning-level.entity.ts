import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

import { decimalTransformer } from '../utils/decimal.transformer';

/** Tenant dunning level (built-in defaults apply while a tenant has no rows). */
@Entity('billing_dunning_levels')
export class DunningLevelEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'int', name: 'level' })
  level!: number;

  @Column({ type: 'varchar', length: 100, name: 'name' })
  name!: string;

  /** Level 1: days after the invoice due date; later levels: days after the previous notice's deadline. */
  @Column({ type: 'int', name: 'days_after_previous' })
  daysAfterPrevious!: number;

  @Column({ type: 'int', name: 'payment_deadline_days' })
  paymentDeadlineDays!: number;

  @Column({
    type: 'decimal',
    precision: 12,
    scale: 4,
    name: 'cost_reimbursement',
    default: 0,
    transformer: decimalTransformer,
  })
  costReimbursement!: number;

  @Column({ type: 'text', nullable: true, name: 'intro_text' })
  introText!: string | null;

  @Column({ type: 'text', nullable: true, name: 'closing_text' })
  closingText!: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
