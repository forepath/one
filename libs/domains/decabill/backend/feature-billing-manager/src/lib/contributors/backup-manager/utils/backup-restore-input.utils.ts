import type { BackupRestoreEntity } from '../entities/backup-restore.entity';
import type { BackupProjectRef, BackupRunEntity, BackupVolumeRef } from '../entities/backup-run.entity';

import type { RestoreDump, RestoreScriptInput } from './backup-restore-script.utils';

/** Script input of a restore: only entries the backup really contains end up in it. */
export function restoreScriptInput(
  restore: Pick<BackupRestoreEntity, 'id' | 'selection'>,
  run: Pick<BackupRunEntity, 'snapshots' | 'manifest'>,
): RestoreScriptInput {
  const { selection } = restore;
  const manifest = run.manifest;
  const allProjects = manifest?.projects ?? [];
  const allVolumes = manifest?.volumes ?? [];
  const allDumps = run.snapshots.filter((snapshot) => snapshot.kind === 'dump');
  let projects: BackupProjectRef[] = [];
  let volumes: BackupVolumeRef[] = [];
  let dumps: typeof allDumps = [];

  switch (selection.scope) {
    case 'server':
      projects = allProjects;
      dumps = selection.importDatabases ? allDumps : [];
      break;

    case 'projects': {
      projects = allProjects.filter((project) => selection.entries.includes(project.name));

      const names = new Set(projects.flatMap((project) => project.volumes));

      volumes = allVolumes.filter((volume) => names.has(volume.name));
      dumps = selection.importDatabases
        ? allDumps.filter((dump) => projects.some((project) => project.name === dump.project))
        : [];
      break;
    }

    case 'volumes':
      volumes = allVolumes.filter((volume) => selection.entries.includes(volume.name));
      break;
    case 'dump':
      dumps = allDumps.filter((dump) => selection.entries.includes(dump.id));
      break;
    default:
      break;
  }

  return {
    runId: restore.id,
    scope: selection.scope,
    filesSnapshot: run.snapshots.find((snapshot) => snapshot.kind === 'files')?.id ?? null,
    paths: selection.scope === 'files' ? selection.entries : [],
    folder: selection.folder,
    projects,
    volumes,
    dumps: dumps.map(
      (dump): RestoreDump => ({
        snapshotId: dump.id,
        file: dump.file ?? `${dump.id}.dump`,
        engine: dump.engine ?? 'postgres',
        container: dump.container ?? null,
        project: dump.project ?? null,
      }),
    ),
    importDatabases: selection.importDatabases,
    overwrite: selection.overwrite,
    os: manifest ? { id: manifest.osId ?? '', version: manifest.osVersion ?? '', arch: manifest.arch ?? '' } : null,
  };
}
