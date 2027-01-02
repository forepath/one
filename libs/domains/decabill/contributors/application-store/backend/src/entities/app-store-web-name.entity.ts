import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryColumn } from 'typeorm';

import { AppStoreInstallationEntity } from './app-store-installation.entity';

/**
 * Host names of applications, by the server their visitors arrive at (in a swarm its entry server): the key keeps two
 * requests at the same time from getting the same name. Installations from before the table existed may share a name;
 * only the oldest of them is in here then, so the bindings of a server are looked at as well.
 */
@Entity('billing_app_store_web_names')
@Index('idx_billing_app_store_web_names_installation', ['installationId'])
export class AppStoreWebNameEntity {
  @PrimaryColumn({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @PrimaryColumn({ type: 'varchar', length: 253, name: 'fqdn' })
  fqdn!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'installation_id' })
  installationId!: string;

  @ManyToOne(() => AppStoreInstallationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'installation_id', foreignKeyConstraintName: 'FK_billing_app_store_web_names_installation' })
  installation?: AppStoreInstallationEntity;
}
