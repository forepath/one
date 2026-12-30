import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** Outcome of one operation run through the MCP server. */
export type McpActivityOutcome = 'success' | 'failed' | 'denied';

/**
 * One operation run through the MCP server: who, with which token, what and how it ended. Arguments and results are
 * never stored. Removed with the user and after the retention period.
 */
@Entity('mcp_activity')
@Index('IDX_mcp_activity_tenant_created', ['tenantId', 'createdAt'])
@Index('IDX_mcp_activity_user_id', ['userId'])
export class McpActivityEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'token_id' })
  tokenId!: string;

  @Column({ type: 'varchar', length: 200, name: 'operation' })
  operation!: string;

  @Column({ type: 'varchar', length: 16, name: 'access' })
  access!: string;

  @Column({ type: 'varchar', length: 100, name: 'area' })
  area!: string;

  @Column({ type: 'varchar', length: 16, name: 'outcome' })
  outcome!: McpActivityOutcome;

  /** HTTP status of the API (null for live events and calls rejected before they ran). */
  @Column({ type: 'integer', name: 'status_code', nullable: true })
  statusCode?: number | null;

  @Column({ type: 'integer', name: 'duration_ms', default: 0 })
  durationMs!: number;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
