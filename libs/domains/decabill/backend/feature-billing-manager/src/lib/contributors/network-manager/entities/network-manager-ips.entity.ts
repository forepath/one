import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

import type { NetworkIpsConfig } from '../utils/network-ips-config.utils';

/** `installing` and `removing` run in the background; `failed` keeps the reason in `error`. */
export type NetworkIpsStatus = 'off' | 'installing' | 'active' | 'removing' | 'failed';

/** Host counters of the last collection (Fail2Ban counts from its start), for the charts. Never addresses. */
export interface NetworkIpsCounters {
  epoch: string | null;
  hash: string | null;
  failed: number;
  blocked: number;
}

/** IDS / IPS settings of one service. Blocked addresses are personal data: read live, never stored. */
@Entity('billing_network_manager_ips')
export class NetworkManagerIpsEntity {
  @PrimaryColumn({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'off' })
  status!: NetworkIpsStatus;

  @Column({ type: 'timestamptz', name: 'status_changed_at', default: () => 'now()' })
  statusChangedAt!: Date;

  /** Install or removal in progress: only the process that has this id may finish it. */
  @Column({ type: 'uuid', name: 'run_id', nullable: true })
  runId!: string | null;

  /** Last sign of life of that process. */
  @Column({ type: 'timestamptz', name: 'heartbeat_at', nullable: true })
  heartbeatAt!: Date | null;

  /** The add-on was removed: the job removes IDS / IPS from the server as soon as no change runs there. */
  @Column({ type: 'timestamptz', name: 'removal_requested_at', nullable: true })
  removalRequestedAt!: Date | null;

  @Column({ type: 'varchar', length: 300, name: 'error', nullable: true })
  error!: string | null;

  /** Own settings. With a preset only the allowlist counts (added to the preset's). */
  @Column({ type: 'jsonb', name: 'config' })
  config!: NetworkIpsConfig;

  @Column({ type: 'jsonb', name: 'counters', nullable: true })
  counters!: NetworkIpsCounters | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
