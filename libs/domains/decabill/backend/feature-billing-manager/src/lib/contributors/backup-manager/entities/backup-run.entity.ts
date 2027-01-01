import { Column, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';

import type {
  BackupContents,
  BackupErrorCode,
  BackupMode,
  BackupRunKind,
  BackupRunStatus,
  BackupRunTrigger,
} from '../constants/backup-manager.constants';

import { BackupSetEntity } from './backup-set.entity';

export interface BackupSnapshotRef {
  id: string;
  kind: 'files' | 'dump';
  /** Dump: engine, container (null: installed on the server) and file name inside the snapshot. */
  engine?: 'postgres' | 'mysql' | 'mongodb';
  container?: string | null;
  project?: string | null;
  file?: string;
  /** Dump of a swarm task: its service and the volume with the database files. */
  service?: string;
  volume?: string;
  /** Dump: its size in bytes, compared before an import (absent in older backups). */
  size?: number;
}

export interface BackupProjectRef {
  name: string;
  directory: string;
  configFiles: string[];
  volumes: string[];
  binds: string[];
}

export interface BackupVolumeRef {
  name: string;
  /** Folder with the data in the backup. */
  mountpoint: string;
  /** Locked volume of a swarm service: its id, how often it was started and a readable name. */
  id?: string;
  count?: number | null;
  label?: string;
  /** Who the volume belongs to (see `BACKUP_VOLUME_LABELS`); absent in older backups and for locked volumes. */
  labels?: Record<string, string>;
}

/** Older backups without labels: the Compose file in the backup that should declare the volume. */
export interface BackupVolumeOrigin {
  project: string;
  key: string;
  file: string;
}

/** What a finished backup contains (reported by the server, validated and bounded). */
export interface BackupManifest {
  osId: string | null;
  osVersion: string | null;
  arch: string | null;
  projects: BackupProjectRef[];
  volumes: BackupVolumeRef[];
  /** Running containers that no Compose project describes: they cannot be created again by a restore. */
  looseContainers: string[];
  containersStopped: boolean;
  /** How long containers were paused for the copy (null or absent: not at all). */
  pausedSeconds?: number | null;
}

/** One backup of a service (also the safety backup before a restore). */
@Entity('billing_backup_runs')
@Index('IDX_billing_backup_runs_item', ['tenantId', 'subscriptionItemId', 'queuedAt'])
@Index('IDX_billing_backup_runs_user', ['tenantId', 'userId', 'queuedAt'])
@Index('IDX_billing_backup_runs_status', ['tenantId', 'status'])
@Index('IDX_billing_backup_runs_set', ['setId'])
@Index('IDX_billing_backup_runs_plan', ['planId', 'finishedAt'])
export class BackupRunEntity {
  @PrimaryGeneratedColumn('uuid', { name: 'id' })
  id!: string;

  @Column({ type: 'varchar', length: 64, name: 'tenant_id', default: 'default' })
  tenantId!: string;

  @Column({ type: 'uuid', name: 'user_id' })
  userId!: string;

  @Column({ type: 'uuid', name: 'subscription_id' })
  subscriptionId!: string;

  /** No foreign key: backups outlive the service. */
  @Column({ type: 'uuid', name: 'subscription_item_id' })
  subscriptionItemId!: string;

  /** Name of the service when the backup was made. */
  @Column({ type: 'varchar', length: 255, name: 'service_name' })
  serviceName!: string;

  @Column({ type: 'uuid', name: 'plan_id', nullable: true })
  planId!: string | null;

  @Column({ type: 'varchar', length: 100, name: 'plan_name', nullable: true })
  planName!: string | null;

  /** Null while no target was available. */
  @Column({ type: 'uuid', name: 'set_id', nullable: true })
  setId!: string | null;

  @ManyToOne(() => BackupSetEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'set_id' })
  set?: BackupSetEntity | null;

  @Column({ type: 'varchar', length: 16, name: 'kind', default: 'backup' })
  kind!: BackupRunKind;

  @Column({ type: 'varchar', length: 16, name: 'trigger' })
  trigger!: BackupRunTrigger;

  @Column({ type: 'varchar', length: 16, name: 'mode' })
  mode!: BackupMode;

  @Column({ type: 'varchar', length: 16, name: 'status', default: 'queued' })
  status!: BackupRunStatus;

  @Column({ type: 'jsonb', name: 'contents' })
  contents!: BackupContents;

  @Column({ type: 'boolean', name: 'stop_containers', default: false })
  stopContainers!: boolean;

  /** Longest pause of the containers for a consistent copy, in seconds (null: they are not paused). */
  @Column({ type: 'smallint', name: 'pause_seconds', nullable: true })
  pauseSeconds!: number | null;

  @Column({ type: 'jsonb', name: 'snapshots', default: () => "'[]'" })
  snapshots!: BackupSnapshotRef[];

  @Column({ type: 'jsonb', name: 'manifest', nullable: true })
  manifest!: BackupManifest | null;

  /** Host-reported warnings (short codes with a name, e.g. `dump_failed:db`). */
  @Column({ type: 'jsonb', name: 'warnings', default: () => "'[]'" })
  warnings!: string[];

  @Column({ type: 'bigint', name: 'files_total', nullable: true })
  filesTotal!: string | null;

  @Column({ type: 'bigint', name: 'bytes_total', nullable: true })
  bytesTotal!: string | null;

  /** Bytes written to the target by this backup. */
  @Column({ type: 'bigint', name: 'bytes_added', nullable: true })
  bytesAdded!: string | null;

  /** 0 to 100 while running. */
  @Column({ type: 'smallint', name: 'progress', nullable: true })
  progress!: number | null;

  @Column({ type: 'varchar', length: 64, name: 'error', nullable: true })
  error!: BackupErrorCode | null;

  @Column({ type: 'text', name: 'log', nullable: true })
  log!: string | null;

  /** Deletion requested (retention or by hand): the snapshots go with the next access to the set. */
  @Column({ type: 'boolean', name: 'deleting', default: false })
  deleting!: boolean;

  @Column({ type: 'timestamptz', name: 'deleting_since', nullable: true })
  deletingSince!: Date | null;

  @Column({ type: 'uuid', name: 'actor_user_id', nullable: true })
  actorUserId!: string | null;

  @Column({ type: 'timestamptz', name: 'queued_at', default: () => 'now()' })
  queuedAt!: Date;

  @Column({ type: 'timestamptz', name: 'started_at', nullable: true })
  startedAt!: Date | null;

  @Column({ type: 'timestamptz', name: 'finished_at', nullable: true })
  finishedAt!: Date | null;
}
