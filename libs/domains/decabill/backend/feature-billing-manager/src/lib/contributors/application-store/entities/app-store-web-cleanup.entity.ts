import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * `gateway`: of a former entry server, or of an application that goes. `records`: DNS records of a server that is
 * deleted; random addresses stay with the application. `names`: records and random addresses of an application that is
 * gone. `network`: the one between the application and its gateway.
 */
export type WebCleanupKind = 'gateway' | 'records' | 'names' | 'network';

/**
 * What applications in swarms still have outside of their stack and no longer need. Written before anything is taken
 * away and deleted when it is gone, so that an error or a stopped process leaves nothing behind that nobody knows.
 * No foreign keys: it outlives the application and the swarm.
 */
@Entity('billing_app_store_web_cleanups')
@Index('idx_billing_app_store_web_cleanups_swarm', ['tenantId', 'swarmId'])
export class AppStoreWebCleanupEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'swarm_id' })
  swarmId!: string;

  @Column({ type: 'uuid', name: 'installation_id' })
  installationId!: string;

  @Column({ type: 'varchar', length: 16, name: 'kind' })
  kind!: WebCleanupKind;

  /** Server it is on; null for a network. */
  @Column({ type: 'uuid', name: 'subscription_id', nullable: true })
  subscriptionId!: string | null;

  @Column({ type: 'uuid', name: 'item_id', nullable: true })
  itemId!: string | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;
}
