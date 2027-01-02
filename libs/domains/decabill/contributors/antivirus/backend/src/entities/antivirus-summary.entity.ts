import { Column, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

/** Cached Antivirus state of one service (overview summary, service detail `addonSummaries.antivirus`). */
@Entity('billing_antivirus_summaries')
export class AntivirusSummaryEntity {
  @PrimaryColumn({ type: 'uuid', name: 'item_id' })
  itemId!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  @Column({ type: 'boolean', default: false })
  installed!: boolean;

  @Column({ type: 'varchar', length: 64, name: 'engine_version', nullable: true })
  engineVersion!: string | null;

  /** Version of the `daily` database (the one that changes several times a day). */
  @Column({ type: 'varchar', length: 32, name: 'signature_version', nullable: true })
  signatureVersion!: string | null;

  @Column({ type: 'timestamp with time zone', name: 'signatures_updated_at', nullable: true })
  signaturesUpdatedAt!: Date | null;

  @Column({ type: 'boolean', name: 'daemon_active', default: false })
  daemonActive!: boolean;

  /** The host runs in daemon mode (the resident scanner should be active). */
  @Column({ type: 'boolean', name: 'daemon_expected', default: false })
  daemonExpected!: boolean;

  @Column({ type: 'timestamp with time zone', name: 'last_scan_at', nullable: true })
  lastScanAt!: Date | null;

  @Column({ type: 'int', name: 'last_infected_count', default: 0 })
  lastInfectedCount!: number;

  @Column({ type: 'int', name: 'quarantine_count', default: 0 })
  quarantineCount!: number;

  @Column({ type: 'timestamp with time zone', name: 'last_collected_at' })
  lastCollectedAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
