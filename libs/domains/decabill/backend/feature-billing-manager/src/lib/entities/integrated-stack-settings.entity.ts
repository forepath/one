import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';

/**
 * Tenant settings of an integrated stack (first-party contributors and DYNAMIC_INTEGRATED_STACK_MODULES).
 * Stacks are code, so their admin-editable child addons live here, keyed by the stack key.
 */
@Entity('billing_integrated_stack_settings')
@Unique('uq_billing_integrated_stack_settings_tenant_key', ['tenantId', 'stackKey'])
export class IntegratedStackSettingsEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 100, name: 'stack_key' })
  stackKey!: string;

  /** Addons selected together with this stack when it is the chosen provisioning option. */
  @Column({ type: 'jsonb', name: 'child_addon_ids', default: () => "'[]'::jsonb" })
  childAddonIds!: string[];

  /** Subset of childAddonIds that cannot be deselected while this stack is selected. */
  @Column({ type: 'jsonb', name: 'mandatory_child_addon_ids', default: () => "'[]'::jsonb" })
  mandatoryChildAddonIds!: string[];

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
