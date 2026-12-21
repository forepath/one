import { Column, CreateDateColumn, Entity, Index, PrimaryColumn, UpdateDateColumn } from 'typeorm';

export type AntivirusScanKind = 'manual' | 'scheduled';
export type AntivirusScanStatus = 'running' | 'completed' | 'failed' | 'canceled';
export type AntivirusFindingState = 'detected' | 'quarantined' | 'deleted' | 'missing';

/** One detected file of a scan (paths are shown to the service owner and admins only, never in webhooks). */
export interface AntivirusScanFinding {
  id: string;
  path: string;
  signature: string;
  state: AntivirusFindingState;
  /** Quarantine entry of a quarantined finding. */
  quarantineId?: string | null;
  /** `device:inode` of the file right after the scan; actions refuse files that changed (null: cannot be handled). */
  identity?: string | null;
  handledAt?: string | null;
}

/**
 * Antivirus scan of a service (manual or scheduled). The id is also the run id on the host
 * (`/var/lib/decabill/antivirus/runs/<id>.*`, unit `decabill-antivirus-<id>`).
 */
@Entity('billing_antivirus_scans')
@Index('idx_billing_antivirus_scans_item_started', ['subscriptionItemId', 'startedAt'])
// One running scan per service (the start check relies on it).
@Index('uq_billing_antivirus_scans_item_running', ['subscriptionItemId'], {
  unique: true,
  where: `"status" = 'running'`,
})
export class AntivirusScanEntity {
  @PrimaryColumn({ type: 'uuid' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: AntivirusScanKind;

  /** Empty: full system scan. */
  @Column({ type: 'jsonb', default: () => "'[]'" })
  paths!: string[];

  @Column({ type: 'varchar', length: 16 })
  status!: AntivirusScanStatus;

  @Column({ type: 'timestamp with time zone', name: 'started_at' })
  startedAt!: Date;

  @Column({ type: 'timestamp with time zone', name: 'finished_at', nullable: true })
  finishedAt!: Date | null;

  @Column({ type: 'int', name: 'scanned_files', nullable: true })
  scannedFiles!: number | null;

  @Column({ type: 'int', name: 'infected_files', default: 0 })
  infectedFiles!: number;

  @Column({ type: 'int', name: 'exit_code', nullable: true })
  exitCode!: number | null;

  /** The scanner reported errors (unreadable files) but finished. */
  @Column({ type: 'boolean', default: false })
  warnings!: boolean;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  findings!: AntivirusScanFinding[];

  /** More files were infected than findings are kept. */
  @Column({ type: 'boolean', name: 'findings_truncated', default: false })
  findingsTruncated!: boolean;

  /** Finding records the parser refused (control characters, record continuing a split file name); not truncation. */
  @Column({ type: 'int', name: 'rejected_records', default: 0 })
  rejectedRecords!: number;

  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  /** Set once the result webhooks / email went out (exactly once per scan). */
  @Column({ type: 'timestamp with time zone', name: 'notified_at', nullable: true })
  notifiedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
