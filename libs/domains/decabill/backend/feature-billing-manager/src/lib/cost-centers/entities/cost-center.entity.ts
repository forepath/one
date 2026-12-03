import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** Cost center master data (per tenant; optional parent for roll-ups). Internal only. */
@Entity('billing_cost_centers')
@Index('uq_billing_cost_centers_tenant_number', ['tenantId', 'number'], { unique: true })
export class CostCenterEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id' })
  tenantId!: string;

  /** Cost center number (DATEV KOST1). */
  @Column({ type: 'varchar', length: 32, name: 'number' })
  number!: string;

  @Column({ type: 'varchar', length: 120, name: 'name' })
  name!: string;

  @Column({ type: 'text', nullable: true, name: 'description' })
  description?: string | null;

  /** `primary` | `auxiliary` | `overhead`. */
  @Column({ type: 'varchar', length: 16, name: 'kind', default: 'primary' })
  kind!: string;

  @Column({ type: 'uuid', nullable: true, name: 'parent_id' })
  parentId?: string | null;

  /** Person responsible (free text, e.g. name or team). */
  @Column({ type: 'varchar', length: 120, nullable: true, name: 'responsible' })
  responsible?: string | null;

  /** Tenant default: receives everything no other rule assigns (one per tenant). */
  @Column({ type: 'boolean', name: 'is_default', default: false })
  isDefault!: boolean;

  @Column({ type: 'boolean', name: 'active', default: true })
  active!: boolean;

  @Column({ type: 'date', nullable: true, name: 'valid_from' })
  validFrom?: string | null;

  @Column({ type: 'date', nullable: true, name: 'valid_to' })
  validTo?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
