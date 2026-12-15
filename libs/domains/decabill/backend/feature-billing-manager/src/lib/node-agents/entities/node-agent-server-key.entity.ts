import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Tenant signing key (Ed25519) of the node agent protocol: signs session accepts and listener probes. Agents pin its
 * fingerprint at install time. The private key is encrypted at rest; retired keys are kept for the record only.
 */
@Entity('billing_node_agent_server_keys')
@Index('idx_billing_node_agent_server_keys_tenant', ['tenantId', 'retiredAt'])
export class NodeAgentServerKeyEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 64, name: 'public_key' })
  publicKey!: string;

  @Column({ type: 'text', name: 'private_key', transformer: createAes256GcmTransformer() })
  privateKeyPem!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @Column({ type: 'timestamptz', name: 'retired_at', nullable: true })
  retiredAt?: Date | null;
}
