import type { ProvisionedServerRecord } from '@agenstra/provisioning-api';
import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** The server that the application has ordered for a workspace. The database deletes it with the workspace. */
@Entity('provisioning_references')
export class ProvisioningReferenceEntity implements ProvisionedServerRecord {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'uuid', name: 'client_id' })
  clientId!: string;

  @Column({ type: 'varchar', length: 50, name: 'provider_type' })
  providerType!: string;

  @Column({ type: 'varchar', length: 255, name: 'server_id' })
  serverId!: string;

  @Column({ type: 'varchar', length: 255, nullable: true, name: 'server_name' })
  serverName?: string;

  @Column({ type: 'varchar', length: 45, nullable: true, name: 'public_ip' })
  publicIp?: string;

  @Column({ type: 'varchar', length: 45, nullable: true, name: 'private_ip' })
  privateIp?: string;

  // Stored encrypted at rest (AES-256-GCM). Decrypted transparently via transformer.
  @Column({
    type: 'text',
    nullable: true,
    name: 'provider_metadata',
    transformer: createAes256GcmTransformer(),
  })
  providerMetadata?: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
