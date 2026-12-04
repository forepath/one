import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * An interactive MCP OAuth flow started for an Environment's remote MCP server, awaiting the IdP redirect to the
 * public callback. One row per (workspace, agent, server); a new start replaces the previous one. The callback
 * consumes the row once: it must echo the OAuth `state` (stored as SHA-256) and, when the authorization server sends
 * RFC 9207 `iss`, an issuer on the authorization endpoint's origin.
 */
@Entity('mcp_oauth_pending_flows')
@Index('IDX_mcp_oauth_pending_flows_target_unique', ['clientId', 'agentId', 'serverName'], { unique: true })
export class McpOAuthPendingFlowEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'client_id' })
  clientId!: string;

  @Column({ type: 'uuid', name: 'agent_id' })
  agentId!: string;

  @Column({ type: 'varchar', length: 255, name: 'server_name' })
  serverName!: string;

  /** Hex SHA-256 of the OAuth `state` sent in the authorization request. */
  @Column({ type: 'varchar', length: 64, name: 'state_hash' })
  stateHash!: string;

  /** Origin (scheme://host[:port]) of the authorization endpoint the user was sent to. */
  @Column({ type: 'varchar', length: 2048, name: 'issuer_origin' })
  issuerOrigin!: string;

  @Index('IDX_mcp_oauth_pending_flows_expires_at')
  @Column({ type: 'timestamptz', name: 'expires_at' })
  expiresAt!: Date;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
