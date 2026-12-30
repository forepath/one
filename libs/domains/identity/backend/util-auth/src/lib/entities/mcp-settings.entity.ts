import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/**
 * Administrator settings of the remote MCP server, one row per tenant (no row = defaults: everything on). They only
 * ever narrow what a token may do; the token's scopes and the user's rights always apply on top.
 */
@Entity('mcp_settings')
@Index('UQ_mcp_settings_tenant_id', ['tenantId'], { unique: true })
export class McpSettingsEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'boolean', name: 'enabled', default: true })
  enabled!: boolean;

  @Column({ type: 'boolean', name: 'allow_read', default: true })
  allowRead!: boolean;

  @Column({ type: 'boolean', name: 'allow_write', default: true })
  allowWrite!: boolean;

  @Column({ type: 'boolean', name: 'allow_delete', default: true })
  allowDelete!: boolean;

  /** Areas (scope resources such as `invoices`) switched off. */
  @Column({ type: 'jsonb', name: 'disabled_areas', default: () => "'[]'::jsonb" })
  disabledAreas!: string[];

  /** Single operation ids switched off. */
  @Column({ type: 'jsonb', name: 'disabled_operations', default: () => "'[]'::jsonb" })
  disabledOperations!: string[];

  @Column({ type: 'uuid', name: 'updated_by_user_id', nullable: true })
  updatedByUserId?: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
