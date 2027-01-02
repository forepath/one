import type { DetachedRunState } from '@forepath/decabill/backend/util-contributor-host';

import type { BackupManifest, BackupSnapshotRef } from './backup-records.types';
import type { BackupSftpServer } from './backup-targets.types';

export interface BackupHostResult {
  state: DetachedRunState;
  exitCode: number | null;
  /** Exit code of the part after the restart (server restores). */
  finishedCode: number | null;
  restarting: boolean;
  log: string;
  progress: number | null;
  initialized: boolean;
  checked: boolean;
  /** SFTP: the host keys the server showed at the first connection, and the address they belong to. */
  hostKeys: string[];
  hostKeyServer: BackupSftpServer | null;
  snapshots: BackupSnapshotRef[];
  manifest: BackupManifest;
  warnings: string[];
  /** What stays stopped when a restore ends without its last words (same codes as `warnings`). */
  left: string[];
  filesTotal: number | null;
  bytesTotal: number | null;
  bytesAdded: number | null;
}

export interface BackupBrowseEntry {
  name: string;
  path: string;
  type: 'dir' | 'file' | 'symlink' | 'other';
  size: number | null;
  modifiedAt: string | null;
}
