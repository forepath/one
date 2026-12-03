import { Column, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Yearly plan figures of a cost center (net, plan vs. actual). */
@Entity('billing_cost_center_budgets')
@Index('uq_billing_cost_center_budgets_center_year', ['costCenterId', 'year'], { unique: true })
export class CostCenterBudgetEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'cost_center_id' })
  costCenterId!: string;

  @Column({ type: 'int', name: 'year' })
  year!: number;

  @Column({ type: 'decimal', precision: 14, scale: 2, name: 'income_budget', default: 0 })
  incomeBudget!: string;

  @Column({ type: 'decimal', precision: 14, scale: 2, name: 'expense_budget', default: 0 })
  expenseBudget!: string;

  /** Currency the budget was entered in (the functional currency of the editor). */
  @Column({ type: 'varchar', length: 3, name: 'currency', default: 'EUR' })
  currency!: string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'note' })
  note?: string | null;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
