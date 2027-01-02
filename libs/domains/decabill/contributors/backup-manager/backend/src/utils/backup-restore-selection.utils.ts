import { BadRequestException } from '@nestjs/common';

import type { CreateBackupRestoreDto } from '../dto/backup-manager.dto';
import type { BackupRunEntity } from '../entities/backup-run.entity';
import type { BackupContents } from '../types/backup-model.types';
import type { BackupRestoreSelection } from '../types/backup-records.types';

import { isSafeBackupPath, isSystemPath, normalizeBackupPath } from './backup-path.utils';

/** Checked selection: every entry must be part of the backup. */
export function normalizeSelection(
  dto: Omit<CreateBackupRestoreDto, 'subscriptionItemId' | 'safetyBackup'>,
  run: Pick<BackupRunEntity, 'contents' | 'manifest' | 'snapshots'>,
): BackupRestoreSelection {
  const entries = [...new Set(dto.scope === 'files' ? dto.entries.map(normalizeBackupPath) : dto.entries)];
  const requested = dto.folder?.trim();
  const folder = requested ? normalizeBackupPath(requested) : null;
  const known: Record<'projects' | 'volumes' | 'dump', string[]> = {
    projects: (run.manifest?.projects ?? []).map((project) => project.name),
    volumes: (run.manifest?.volumes ?? []).map((volume) => volume.name),
    dump: run.snapshots.filter((snapshot) => snapshot.kind === 'dump').map((snapshot) => snapshot.id),
  };

  if (dto.scope === 'server') {
    if (!run.contents.entireServer) throw new BadRequestException('This backup does not contain the entire server');
  } else if (entries.length === 0) {
    throw new BadRequestException('Choose what to restore');
  }

  if (folder && (!isSafeBackupPath(folder) || isSystemPath(folder))) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'folder_not_allowed',
      message: 'Choose another folder: this one is not allowed',
    });
  }

  if (dto.scope === 'files') {
    if (entries.some((path) => !isSafeBackupPath(path, 4096))) throw new BadRequestException('Invalid path');

    if (!folder && entries.some(isSystemPath)) {
      throw new BadRequestException({
        statusCode: 400,
        error: 'Bad Request',
        code: 'system_folder',
        message: 'System folders cannot be restored to their original place. Choose another folder.',
      });
    }
  } else if (dto.scope !== 'server') {
    const available = known[dto.scope];

    if (entries.some((entry) => !available.includes(entry))) {
      throw new BadRequestException('The selection is not part of this backup');
    }
  }

  return {
    scope: dto.scope,
    entries: dto.scope === 'server' ? [] : entries,
    folder: dto.scope === 'files' || dto.scope === 'dump' ? folder : null,
    // Files copied while the databases were stopped are consistent; otherwise the export is the better source.
    importDatabases: dto.importDatabases ?? run.manifest?.containersStopped !== true,
    overwrite: dto.overwrite === true,
  };
}

/** What a restore overwrites (null: nothing). */
export function safetyContents(selection: BackupRestoreSelection): BackupContents | null {
  const empty: BackupContents = {
    entireServer: false,
    paths: [],
    excludes: [],
    projects: [],
    volumes: [],
    applications: [],
  };

  switch (selection.scope) {
    case 'server':
      return { ...empty, entireServer: true };
    case 'files':
      return selection.folder ? null : { ...empty, paths: selection.entries };
    case 'projects':
      return selection.overwrite ? { ...empty, projects: selection.entries } : null;
    case 'volumes':
      return selection.overwrite ? { ...empty, volumes: selection.entries } : null;
    default:
      return null;
  }
}
