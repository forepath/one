import type { BackupRestoreScope } from './backup-model.types';
import type { BackupProjectRef, BackupVolumeOrigin, BackupVolumeRef } from './backup-records.types';

export interface RestoreDump {
  snapshotId: string;
  file: string;
  engine: 'postgres' | 'mysql' | 'mongodb';
  container: string | null;
  project: string | null;
  /** Swarm tasks: name of the service and the volume with the database files. */
  service?: string | null;
  volume?: string | null;
  /** Bytes of the export (absent in older backups). */
  size?: number | null;
}

export interface RestoreScriptInput {
  runId: string;
  scope: BackupRestoreScope;
  /** Snapshot with the files (absent for `dump`). */
  filesSnapshot: string | null;
  /** Files: absolute paths. */
  paths: readonly string[];
  /** Files and dumps: target folder (null: original place). */
  folder: string | null;
  projects: readonly BackupProjectRef[];
  volumes: readonly RestoreVolume[];
  dumps: readonly RestoreDump[];
  importDatabases: boolean;
  overwrite: boolean;
  /** Folders that containers of the backed-up server used: they may be gone here, what they left behind is not. */
  containerFolders?: readonly string[];
  /** Server restores: the backed-up system, compared before anything is changed. */
  os: { id: string; version: string; arch: string } | null;
}

export interface BackupScriptInput {
  runId: string;
  entireServer: boolean;
  paths: readonly string[];
  excludes: readonly string[];
  projects: readonly string[];
  volumes: readonly string[];
  stopContainers: boolean;
  /** Pause containers for a consistent copy, at most this many seconds (null: no pause). Never with `stopContainers`. */
  pauseSeconds: number | null;
  /** The set may be created (first backup); otherwise a missing set is an error. */
  createSet: boolean;
  /** Verify the set afterwards (always on FTP targets, weekly on others). */
  check: boolean;
}

/** A volume of a restore; `origin` only when the backup has no labels for it. */
export type RestoreVolume = BackupVolumeRef & { origin?: BackupVolumeOrigin };
