import type { BackupRestoreScope, BackupRunStatus } from './backup-model.types';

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

export interface BackupRestoreSelection {
  scope: BackupRestoreScope;
  /** Files: absolute paths; volumes and projects: names; dump: snapshot ids. */
  entries: string[];
  /** Files and dumps: write below this folder instead of the original place. */
  folder: string | null;
  /** Import the database exports instead of keeping the copied database files. */
  importDatabases: boolean;
  /** Replace projects and volumes that already exist on the destination server. */
  overwrite: boolean;
}

export interface RetentionCandidate {
  id: string;
  finishedAt: Date;
}

export interface BackupRunFilter {
  userId?: string;
  subscriptionItemId?: string;
  planId?: string;
  status?: BackupRunStatus;
}
