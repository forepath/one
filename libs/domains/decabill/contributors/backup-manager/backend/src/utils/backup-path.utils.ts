import { BACKUP_VOLUMES_DIR } from '../constants/backup-host.constants';

/**
 * System folders that a restore of files never writes to (another folder or the whole server is needed), what Decabill
 * keeps on the server, and Docker's identity in a swarm. Both lists are checked here and again on the server, where
 * links show the real destination: only syntax that `grep -E` knows as well (see `buildSystemPathScript`).
 */
const SYSTEM_PATHS =
  /^\/(|(etc\/decabill|var\/lib\/decabill|(opt|var\/cache)\/decabill-backup)(\/.*)?|var\/lib\/docker\/swarm(\/.*)?|(usr|bin|sbin|lib|lib32|lib64|libx32|boot|proc|sys|dev|run)(\/.*)?|etc|var|var\/lib)$/;
/** Single entries in the data of a locked volume: restored under its lock. */
const LOCKED_VOLUME_ENTRY = new RegExp(`^${BACKUP_VOLUMES_DIR}/[a-f0-9-]{36}/data/.+$`);
/** What a volume may not stand for: a restore replaces the whole folder. */
const VOLUME_SYSTEM_PATHS =
  /^\/(|(etc|usr|bin|sbin|lib|lib32|lib64|libx32|boot|proc|sys|dev|run)(\/.*)?|var|var\/run(\/.*)?|var\/lib|var\/lib\/(docker|containerd)(\/.*)?|(var\/lib\/decabill|(opt|var\/cache)\/decabill-backup)(\/.*)?)$/;

/** One spelling per path: no double slashes and none at the end. */
export function normalizeBackupPath(path: string): string {
  const segments = path.split('/').filter(Boolean);

  return `${path.startsWith('/') ? '/' : ''}${segments.join('/')}`;
}

export function isSystemPath(path: string): boolean {
  const normal = normalizeBackupPath(path);

  return SYSTEM_PATHS.test(normal) && !LOCKED_VOLUME_ENTRY.test(normal);
}

export function isVolumeSystemPath(path: string): boolean {
  return VOLUME_SYSTEM_PATHS.test(normalizeBackupPath(path));
}

/** The same checks on the server, for paths without links in them: `system_path` and `system_volume`. */
export function buildSystemPathScript(): string {
  const matches = (pattern: RegExp): string => `grep -qE '${pattern.source.replace(/\\\//g, '/')}' <<< "$1"`;

  return `system_path() { ${matches(SYSTEM_PATHS)} && ! ${matches(LOCKED_VOLUME_ENTRY)}; }
system_volume() { ${matches(VOLUME_SYSTEM_PATHS)}; }
# Where a path of a restore really ends up. A link at its end is replaced, unless it leads to a folder.
real_path() { if ! on_dead "$1" && [ -L "$1" ] && ! in_time 5 test -d "$1"; then printf '%s/%s\\n' "$(where "\${1%/*}/")" "\${1##*/}"; else where "$1"; fi; }`;
}

/** Absolute, single-line path without `.` or `..` segments. */
export function isSafeBackupPath(path: string, maxLength = 1024): boolean {
  return (
    path.length <= maxLength &&
    path.startsWith('/') &&
    // eslint-disable-next-line no-control-regex
    !/[\u0000-\u001f\u007f]/.test(path) &&
    !path.split('/').some((segment) => segment === '.' || segment === '..')
  );
}
