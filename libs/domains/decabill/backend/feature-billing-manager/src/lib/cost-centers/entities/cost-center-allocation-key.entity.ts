import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export interface CostCenterAllocationShare {
  costCenterId: string;
  /** Percent of the sender's period expenses (all shares sum up to 100). */
  percent: number;
}

/** Allocation key (Umlageschlüssel): distributes a sender cost center's period expenses to receivers by percent. */
@Entity('billing_cost_center_allocation_keys')
export class CostCenterAllocationKeyEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 120, name: 'name' })
  name!: string;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'description' })
  description?: string | null;

  @Column({ type: 'uuid', name: 'source_cost_center_id' })
  sourceCostCenterId!: string;

  @Column({ type: 'jsonb', name: 'shares' })
  shares!: CostCenterAllocationShare[];

  @Column({ type: 'boolean', name: 'active', default: true })
  active!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
