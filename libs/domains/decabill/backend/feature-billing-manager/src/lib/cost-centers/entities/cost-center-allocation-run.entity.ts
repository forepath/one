import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** One booked allocation of a key for a month (at most one booked run per key and period). */
@Entity('billing_cost_center_allocation_runs')
@Index('idx_billing_cost_center_allocation_runs_key', ['keyId', 'period'])
export class CostCenterAllocationRunEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'key_id' })
  keyId!: string;

  /** `YYYY-MM`. */
  @Column({ type: 'varchar', length: 7, name: 'period' })
  period!: string;

  @Column({ type: 'decimal', precision: 14, scale: 2, name: 'base_amount' })
  baseAmount!: string;

  /** `booked` | `reversed`. */
  @Column({ type: 'varchar', length: 12, name: 'status' })
  status!: string;

  /** `manual` | `automatic`. */
  @Column({ type: 'varchar', length: 12, name: 'trigger' })
  trigger!: string;

  @Column({ type: 'uuid', nullable: true, name: 'created_by_user_id' })
  createdByUserId?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', nullable: true, name: 'reversed_at' })
  reversedAt?: Date | null;
}
