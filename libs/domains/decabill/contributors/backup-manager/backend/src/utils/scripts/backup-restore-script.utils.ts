import type { RestoreScriptInput } from '../../types/backup-scripts.types';
import { backupExitCode } from '../backup-exit-codes.utils';
import { buildSystemPathScript } from '../backup-path.utils';

import { quoteExact, quoteLines } from './backup-quote.utils';
import { escapeResticPattern } from './backup-restic-patterns.utils';
import { buildDockerRestoreBody } from './backup-restore-docker-script.utils';
import { buildExportRoomScript, buildExportsScript } from './backup-restore-exports-script.utils';
import { buildImportScript } from './backup-restore-import-script.utils';
import { buildServerRestoreBody } from './backup-restore-server-script.utils';
import { buildSwarmStateScript, buildSwarmUseScript } from './backup-restore-swarm-script.utils';
import {
  buildBackupDockerScript,
  buildBackupLockScript,
  buildBackupPrelude,
  buildBackupToolsScript,
  buildBackupWatchScript,
} from './backup-shell.utils';
import { buildRestoreLockedVolumeScript } from './backup-volume.utils';

/** Restores parts of a backup, or the entire server (which restarts at the end and finishes after the start). */
export function buildRestoreScript(input: RestoreScriptInput): string {
  const head = `RUN=${input.runId}
${buildBackupPrelude()}
STARTED=0
settle() { :; }
give_back() { :; }
trap 'settle; give_back; rm -rf "$SEC"; [ "$STARTED" = 1 ] || rm -rf "$STATE/tmp/$RUN"' EXIT
trap 'exit 143' TERM INT
${buildBackupLockScript(600)}
${buildBackupToolsScript()}
${buildBackupDockerScript(input.containerFolders)}
${input.scope === 'server' ? 'writable_folders || : > "$SEC/writable"' : `need_folders ${backupExitCode('docker_missing')}`}
${buildBackupWatchScript()}
${buildSystemPathScript()}
${buildExportRoomScript()}
SNAP=${input.filesSnapshot ?? ''}
${buildExportsScript(input)}
open_set existing
# Files of a system without SELinux have no labels, and removing the ones here is refused: they stay as they are then.
rr() {
  r restore "$@" 2> "$SEC/err" && return 0
  if grep -q 'security\\.selinux' "$SEC/err"; then r restore --exclude-xattr security.selinux "$@" 2> "$SEC/err" && return 0; fi
  sed -i "s#$VIEW/#/#g" "$SEC/err"
  return 1
}
# Paths of the backup below \`DEST\`. A link of the administrator above one is followed here, before anything is written.
take_path() { # path, the same as a pattern; fails when a container could have made the link
  if astray "\${DEST%/}\${1%/*}"; then return 1; fi
  ARRIVED="\${ARRIVED%/}"
  if [ "$ARRIVED" = "$BASE\${1%/*}" ]; then printf '%s\\n' "$2" >> "$SEC/include"; printf '%s/\\n' "$ARRIVED" >> "$SEC/places"
  else printf '%s\\n%s\\n/%s\\n' "$ARRIVED" "\${1%/*}" "\${2##*/}" >> "$SEC/detours"; fi
}
take_into() { : > "$SEC/include"; : > "$SEC/places"; : > "$SEC/detours"; DEST="$1"; if astray "$1"; then return 1; fi; BASE="\${ARRIVED%/}"; } # folder on the server
restore_some() { # snapshot (and folder in it), folder on the server, file with patterns, folders it writes to
  writing "$4" guarded mkdir -p -- "$VIEW$2" 2> "$SEC/err" || return 1
  writing "$4" rr "$1" --target "$VIEW$2" --include-file "$3" --json | tail -n 1 > "$SEC/summary"
  [ "\${PIPESTATUS[0]}" = 0 ] || return 1
  # A file that is the same on the server already is only skipped.
  ! grep -qE '"(total_files|files_restored|files_skipped)":' "$SEC/summary" || FOUND=1
}
restore_taken() {
  local up from leaf
  if [ -s "$SEC/include" ]; then restore_some "$SNAP" "$BASE/" "$SEC/include" "$(sort -u "$SEC/places")" || return 1; fi
  while IFS= read -r up && IFS= read -r from && IFS= read -r leaf; do
    printf '%s\\n' "$leaf" > "$SEC/leaf"
    restore_some "$SNAP:$from" "$up/" "$SEC/leaf" "$up/" || return 1
  done < "$SEC/detours"
}
# Owner and mode of a restored folder itself: a restore of "snapshot:folder" only covers what is in it.
# Go file mode bits: 23 setuid, 22 setgid, 20 sticky.
dir_attributes() { # path in the backup, folder on the server
  local node mode uid gid
  node="$(r ls --json "$SNAP" "$1" 2> /dev/null | grep -m 1 '"type":"dir"')"
  mode="$(printf '%s' "$node" | sed -n 's/.*"mode":\\([0-9]*\\).*/\\1/p')"
  uid="$(printf '%s' "$node" | sed -n 's/.*"uid":\\([0-9]*\\).*/\\1/p')"
  gid="$(printf '%s' "$node" | sed -n 's/.*"gid":\\([0-9]*\\).*/\\1/p')"
  [ -n "$mode" ] && [ -n "$uid" ] && [ -n "$gid" ] || return 1
  guarded chown "$uid:$gid" -- "$2" && guarded chmod "$(printf '%o' $(( (mode & 511) | (mode >> 23 & 1) << 11 | (mode >> 22 & 1) << 10 | (mode >> 20 & 1) << 9 )))" -- "$2"
}
failed() { target_error "$SEC/err" ${backupExitCode('restore_failed')} "the restore failed"; }`;

  switch (input.scope) {
    case 'files':
      return `${head}
take_into ${quoteExact(input.folder ?? '/')} || die ${backupExitCode('restore_failed')} "$DEST $ASTRAY: choose another folder"
printf '%s\\n' ${quoteLines(input.paths.map((path) => `${input.folder ?? ''}${path}`))} > "$SEC/writes"
printf '%s\\n' ${quoteLines(input.paths)} > "$SEC/paths"
printf '%s\\n' ${quoteLines(input.paths.map(escapeResticPattern))} > "$SEC/patterns"
${buildRestoreLockedVolumeScript()}
${buildSwarmUseScript()}
${buildSwarmStateScript()}
refuse_silent
settle_swarm
refuse_swarm_use
: > "$SEC/touched"
touched_volumes > "$SEC/found"
if [ -s "$SEC/found" ]; then
  # A volume stays locked when its files are not complete: what can fail is tried first.
  while IFS= read -r p; do
    [ -n "$(entry_type "$p")" ] || die ${backupExitCode('restore_failed')} "$p is not in the backup"
  done < "$SEC/paths"
  lock_touched
fi
refuse_swarm_use
WROTE="$(date +%s)"
begin_writing
writing "$BASE/" guarded mkdir -p -- "$VIEW$BASE/" || die ${backupExitCode('restore_failed')} "the folder cannot be created"
log "Restoring the files"
FOUND=0
restore_taken || failed
restore_around_swarm
restore_inside_volumes
refuse_swarm_use
open_touched || failed
[ $FOUND = 1 ] || die ${backupExitCode('restore_failed')} "the selected files are not in the backup"
log "Restore finished"
exit 0`;
    case 'dump':
      return `${head}
DEST=${quoteExact(input.folder ?? '/root')}
if system_path "$(real_path "$DEST")"; then die ${backupExitCode('restore_failed')} "$DEST leads to a system folder"; fi
if astray "$DEST"; then die ${backupExitCode('restore_failed')} "$DEST $ASTRAY: choose another folder"; fi
TO="$ARRIVED"
if on_dead "$TO"; then die ${backupExitCode('restore_failed')} "$DEST is on a drive that does not answer"; fi
writing "$TO" guarded mkdir -p -- "$VIEW$TO" || die ${backupExitCode('restore_failed')} "the folder cannot be created"
writing "$TO" fetch_exports "$TO" "$VIEW$TO"
log "Restore finished"
exit 0`;
    case 'server':
      return `${head}
${buildImportScript()}
${buildServerRestoreBody(input)}`;
    default:
      return `${head}
${buildImportScript()}
${buildDockerRestoreBody(input)}`;
  }
}
