import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Default cost center of a master data record (service plan, addon, project, inventory article, supplier). */
@Entity('billing_cost_center_assignments')
@Index('uq_billing_cost_center_assignments_target', ['targetType', 'targetId'], { unique: true })
export class CostCenterAssignmentEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 24, name: 'target_type' })
  targetType!: string;

  @Column({ type: 'uuid', name: 'target_id' })
  targetId!: string;

  @Index('idx_billing_cost_center_assignments_center')
  @Column({ type: 'uuid', name: 'cost_center_id' })
  costCenterId!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
