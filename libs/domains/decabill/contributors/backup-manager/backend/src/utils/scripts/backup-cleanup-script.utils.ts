import { SAFETY_COPY_DAYS } from '../../constants/backup-host.constants';
import { backupExitCode } from '../backup-exit-codes.utils';

import { quoteExact } from './backup-quote.utils';
import { buildBackupLockScript, buildBackupPrelude, buildBackupToolsScript } from './backup-shell.utils';

/**
 * Copies of the earlier data of databases, made before an import. `put-back-*`: their data is in the database again, so
 * they go after a while. `before-restore-*`: the restore was not completed and they may be all that is left of the data,
 * so nothing ever removes them.
 */
export function buildSafetyCopiesScript(): string {
  return `find "$STATE/exports" -maxdepth 1 -type f -name 'put-back-*' -mtime +${SAFETY_COPY_DAYS} -delete 2> /dev/null
KEPT_COPIES="$(find "$STATE/exports" -maxdepth 1 -type f -name 'before-restore-*' -printf '%s\\n' 2> /dev/null | awk '{ n++; s += $1 } END { if (n) printf "%d (%d MiB)", n, s / 1048576 }')"
[ -z "$KEPT_COPIES" ] || log "Copies of earlier data from restores that were not completed, in $STATE/exports: $KEPT_COPIES"`;
}

/** Removes snapshots of a set, or the whole folder when none of its backups stay. */
export function buildBackupCleanupScript(input: {
  runId: string;
  snapshotIds: readonly string[];
  /** rclone location to delete entirely. */
  purgeLocation: string | null;
}): string {
  const body = input.purgeLocation
    ? `rc purge ${quoteExact(input.purgeLocation)} 2> "$SEC/err" || { grep -qiE 'directory not found|no such|not exist|550 ' "$SEC/err" || target_error "$SEC/err" ${backupExitCode('backup_failed')} "the backup set could not be removed"; }`
    : `open_set existing
r forget -q --prune --max-unused 10% ${input.snapshotIds.join(' ')} > "$SEC/out" 2> "$SEC/err" || target_error "$SEC/err" ${backupExitCode('backup_failed')} "the backups could not be removed"`;

  return `RUN=${input.runId}
${buildBackupPrelude()}
trap 'rm -rf "$SEC"' EXIT
trap 'exit 143' TERM INT
${buildBackupLockScript()}
${buildBackupToolsScript()}
${body}
log "Removed"
exit 0`;
}
