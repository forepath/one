import { createAes256GcmTransformer } from '@forepath/shared/backend';
import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

import type { AppStoreEntryProblem, AppStoreWebEntryMode } from '../constants/application-store.constants';

/** Server of a swarm in the role of the web entry. */
export interface WebEntryServer {
  subscriptionId: string;
  itemId: string;
}

/**
 * Servers that the web addresses of a swarm lead to. A list with a mode, so that more than one server is possible
 * later; `single` has at most one. No foreign key to the swarm: what a swarm leaves behind on servers and at DNS
 * providers still has to be removed after it is gone.
 */
@Entity('billing_app_store_web_entries')
@Index('idx_billing_app_store_web_entries_tenant', ['tenantId'])
export class AppStoreWebEntryEntity {
  @PrimaryColumn({ type: 'uuid', name: 'swarm_id' })
  swarmId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'varchar', length: 16, name: 'mode', default: 'single' })
  mode!: AppStoreWebEntryMode;

  @Column({ type: 'jsonb', name: 'servers', default: () => "'[]'" })
  servers!: WebEntryServer[];

  /** Raised with every change of the servers: work that began before does not write over it. */
  @Column({ type: 'integer', name: 'generation', default: 1 })
  generation!: number;

  /** Staff chose the servers; otherwise records only go where the customer may change them. */
  @Column({ type: 'boolean', name: 'as_admin', default: false })
  asAdmin!: boolean;

  /** Secret the ingress shows the gateways of the applications. */
  @Column({ type: 'text', name: 'gateway_key', transformer: createAes256GcmTransformer() })
  gatewayKey!: string;

  /** Installations that may know something of the former server and still have to be compared. */
  @Column({ type: 'jsonb', name: 'follow', default: () => "'[]'" })
  follow!: string[];

  @Column({ type: 'varchar', length: 16, name: 'state', default: 'pending' })
  state!: 'ready' | 'pending' | 'problem';

  @Column({ type: 'varchar', length: 32, name: 'problem', nullable: true })
  problem!: AppStoreEntryProblem | null;

  @Column({ type: 'varchar', length: 500, name: 'error', nullable: true })
  error!: string | null;

  @Column({ type: 'uuid', name: 'lease_token', nullable: true })
  leaseToken!: string | null;

  @Column({ type: 'timestamptz', name: 'leased_until', nullable: true })
  leasedUntil!: Date | null;

  @Column({ type: 'timestamptz', name: 'checked_at', nullable: true })
  checkedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', name: 'updated_at' })
  updatedAt!: Date;
}
