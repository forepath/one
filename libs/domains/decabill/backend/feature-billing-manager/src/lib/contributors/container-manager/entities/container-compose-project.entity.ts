import { createAes256GcmTransformer } from '@forepath/shared/backend';
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { SubscriptionItemEntity } from '../../../entities/subscription-item.entity';

/**
 * Compose project deployed or edited through the Container Manager: the last saved compose file and `.env` (both
 * encrypted at rest, AES-256-GCM) plus where they live on the host. The host stays the source of truth for running
 * projects; this copy records what Decabill applied.
 */
@Entity('billing_container_compose_projects')
@Index('uq_billing_container_compose_projects_item_name', ['subscriptionItemId', 'name'], { unique: true })
@Index('idx_billing_container_compose_projects_owner', ['subscriptionItemId', 'ownerModule'])
export class ContainerComposeProjectEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @ManyToOne(() => SubscriptionItemEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'subscription_item_id' })
  subscriptionItem?: SubscriptionItemEntity;

  /** Compose project name (`docker compose -p`). */
  @Column({ type: 'varchar', length: 63, name: 'name' })
  name!: string;

  /** Project directory on the host. */
  @Column({ type: 'varchar', length: 512, name: 'directory' })
  directory!: string;

  /** Created by the Container Manager (directory under `/opt/compose`, removed with the project). */
  @Column({ type: 'boolean', name: 'managed', default: false })
  managed!: boolean;

  /**
   * Add-on that manages the project (e.g. `application-store`): read-only in the Container Manager, changed only
   * through that add-on. Null for projects the Container Manager owns or merely found on the host.
   */
  @Column({ type: 'varchar', length: 64, name: 'owner_module', nullable: true })
  ownerModule!: string | null;

  /** The owner's reference (e.g. installation id). */
  @Column({ type: 'varchar', length: 128, name: 'owner_ref', nullable: true })
  ownerRef!: string | null;

  /** Informational origin of a project created from a template (`<module>:<app>@<version>`); not an owner. */
  @Column({ type: 'varchar', length: 192, name: 'origin', nullable: true })
  origin!: string | null;

  @Column({ type: 'text', name: 'compose_yaml', transformer: createAes256GcmTransformer() })
  composeYaml!: string;

  @Column({ type: 'text', name: 'env_file', nullable: true, transformer: createAes256GcmTransformer() })
  envFile!: string | null;

  @Column({ type: 'timestamptz', name: 'last_deployed_at', nullable: true })
  lastDeployedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
