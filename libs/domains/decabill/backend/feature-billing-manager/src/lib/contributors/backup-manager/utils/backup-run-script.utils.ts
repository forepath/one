import {
  BACKUP_CACHE_DIR,
  BACKUP_STATE_DIR,
  BACKUP_TOOLS_DIR,
  backupExitCode,
} from '../constants/backup-manager.constants';

import {
  buildBackupDockerScript,
  buildBackupLockScript,
  buildBackupPrelude,
  buildBackupToolsScript,
  CONTAINER_DUMP_COMMANDS,
  quoteExact,
  quoteLines,
} from './backup-shell.utils';

export interface BackupScriptInput {
  runId: string;
  entireServer: boolean;
  paths: readonly string[];
  excludes: readonly string[];
  projects: readonly string[];
  volumes: readonly string[];
  stopContainers: boolean;
  /** The set may be created (first backup); otherwise a missing set is an error. */
  createSet: boolean;
  /** Verify the set afterwards (always on FTP targets, weekly on others). */
  check: boolean;
}

/** Never part of an entire-server backup: kernel file systems, scratch space and our own working files. */
export const BACKUP_SERVER_EXCLUDES = [
  '/proc/*',
  '/sys/*',
  '/dev/*',
  '/run/*',
  '/tmp/*',
  '/var/tmp/*',
  '/lost+found',
  '/swapfile',
  '/swap.img',
  '/var/log/journal/*',
  '/var/lib/containerd/*',
  BACKUP_CACHE_DIR,
  BACKUP_TOOLS_DIR,
  BACKUP_STATE_DIR,
] as const;

/**
 * One backup: database exports first (each its own snapshot), then the files. Runs detached as root; the credentials
 * lie in the run's tmpfs folder and go when the script ends. Stopped containers start again whatever happens.
 */
export function buildBackupRunScript(input: BackupScriptInput): string {
  return `RUN=${input.runId}
${buildBackupPrelude()}
STOPPED="$STATE/runs/$RUN.stopped"
start_stopped() {
  [ -s "$STOPPED" ] || return 0
  log "Starting the containers again"
  while read -r c; do docker start "$c" > /dev/null 2>&1 || warn container_not_started "$(cname "$c")"; done < "$STOPPED"
  rm -f "$STOPPED"
}
trap 'start_stopped; rm -rf "$SEC"' EXIT
trap 'exit 143' TERM INT
${buildBackupLockScript()}
${buildBackupToolsScript()}
${buildBackupDockerScript()}
ENTIRE=${input.entireServer ? 1 : 0}
STOP=${input.stopContainers ? 1 : 0}
printf '%s\\n' ${quoteLines(input.paths)} | grep -v '^$' > "$SEC/wanted"
printf '%s\\n' ${quoteLines(input.projects)} | grep -v '^$' > "$SEC/projects"
printf '%s\\n' ${quoteLines(input.volumes)} | grep -v '^$' > "$SEC/volumes"
printf '%s\\n' ${quoteLines(input.excludes.map((pattern) => pattern.replace(/\$/g, '$$$$')))} | grep -v '^$' > "$SEC/excludes"
: > "$SEC/files"; : > "$SEC/containers"; : > "$SEC/seen_volumes"
DOCKER=0; has_docker && DOCKER=1
. /etc/os-release
emit os "\${ID:-}" "\${VERSION_ID:-}" "$(uname -m)"

add_volume() {
  grep -qxF -- "$1" "$SEC/seen_volumes" && return 0
  local mp; mp="$(docker volume inspect -f '{{.Mountpoint}}' "$1" 2> /dev/null)"
  if [ -z "$mp" ] || [ ! -d "$mp" ]; then warn volume_missing "$1"; return 0; fi
  printf '%s\\n' "$1" >> "$SEC/seen_volumes"
  printf '%s\\n' "$mp" >> "$SEC/files"
  emit volume "$1" "$mp"
}
usable_bind() {
  case "$1" in
    /|/proc|/proc/*|/sys|/sys/*|/dev|/dev/*|/run|/run/*|/var/run|/var/run/*|/tmp|/etc/localtime|/etc/timezone|/etc/passwd|/etc/group|/var/lib/docker|/var/lib/docker/*|/var/log|*.sock) return 1 ;;
  esac
  [ -f "$1" ] || [ -d "$1" ]
}
add_project() {
  local p="$1" dir="" files="" vols="" binds="" c kind name src dst
  for c in $(project_containers "$p" -aq); do
    [ -n "$dir" ] || dir="$(clabel "$c" com.docker.compose.project.working_dir)"
    [ -n "$files" ] || files="$(clabel "$c" com.docker.compose.project.config_files)"
    printf '%s\\n' "$c" >> "$SEC/containers"
    while IFS='|' read -r kind name src dst; do
      if [ "$kind" = volume ]; then vols="$vols$name
"; elif [ "$kind" = bind ] && usable_bind "$src"; then case "$src/" in "$dir"/*) ;; *) binds="$binds$src
" ;; esac; fi
    done < <(cmounts "$c")
  done
  [ -n "$dir" ] || { [ -d "/opt/compose/$p" ] && dir="/opt/compose/$p"; }
  if [ -z "$dir" ] || [ ! -d "$dir" ]; then warn project_missing "$p"; return 0; fi
  vols="$(printf '%s' "$vols" | sort -u)"; binds="$(printf '%s' "$binds" | sort -u)"
  printf '%s\\n' "$dir" >> "$SEC/files"
  if [ -n "$files" ]; then printf '%s\\n' "$files" | tr ',' '\\n' | while read -r c; do case "$c" in "$dir"/*) ;; /*) [ -f "$c" ] && printf '%s\\n' "$c" >> "$SEC/files" ;; esac; done; fi
  if [ -n "$binds" ]; then printf '%s\\n' "$binds" >> "$SEC/files"; fi
  emit project "$p" "$dir" "$files" "$vols" "$binds"
  if [ -n "$vols" ]; then while read -r name; do add_volume "$name"; done <<< "$vols"; fi
}

if [ $ENTIRE = 1 ]; then
  printf '/\\n' > "$SEC/files"
  printf '%s\\n' ${quoteLines(BACKUP_SERVER_EXCLUDES)} >> "$SEC/excludes"
  findmnt -rn -o TARGET,FSTYPE | awk '$2 !~ /^(ext[234]|xfs|btrfs|f2fs|zfs|vfat|jfs|reiserfs)$/ && $1 != "/" { print $1 }' | while read -r m; do printf '%b/*\\n' "$m"; done >> "$SEC/excludes"
  if [ $DOCKER = 1 ]; then
    ROOT="$(docker info -f '{{.DockerRootDir}}' 2> /dev/null)"; ROOT="\${ROOT:-/var/lib/docker}"
    printf '%s/*\\n!%s/volumes\\n' "$ROOT" "$ROOT" >> "$SEC/excludes"
    docker ps -aq --no-trunc | while read -r c; do clabel "$c" com.docker.compose.project; done | grep -v '^$' | sort -u > "$SEC/projects"
    while read -r p; do add_project "$p"; done < "$SEC/projects"
    docker volume ls -q --filter driver=local | while read -r v; do add_volume "$v"; done
    docker ps -q --no-trunc | while read -r c; do [ -n "$(clabel "$c" com.docker.compose.project)" ] || emit loose "$(cname "$c")"; done
    docker ps -q --no-trunc > "$SEC/containers"
    printf '/\\n' > "$SEC/files"
  fi
else
  if [ -s "$SEC/projects" ] || [ -s "$SEC/volumes" ]; then
    [ $DOCKER = 1 ] || die ${backupExitCode('docker_missing')} "Docker does not run on this server"
  fi
  while read -r p; do add_project "$p"; done < "$SEC/projects"
  while read -r v; do
    add_volume "$v"
    docker ps -q --no-trunc --filter "volume=$v" >> "$SEC/containers"
  done < "$SEC/volumes"
  while IFS= read -r f; do if [ -e "$f" ]; then printf '%s\\n' "$f" >> "$SEC/files"; else warn path_missing "$f"; fi; done < "$SEC/wanted"
fi
sort -u "$SEC/containers" -o "$SEC/containers"
sort -u "$SEC/files" -o "$SEC/files"
[ -s "$SEC/files" ] || die ${backupExitCode('nothing_to_back_up')} "nothing of the selection exists on this server"

open_set ${input.createSet ? 'create' : 'existing'}

summary_of() { grep -a '"message_type":"summary"' "$1" | tail -n 1; }
dump() { # engine, container name (empty: on the server), project, file, command...
  local engine="$1" name="$2" project="$3" file="$4" s; shift 4
  log "Exporting the $engine databases of \${name:-the server}"
  if r backup --json --host decabill --tag "run:$RUN" --stdin-filename "/$file" --stdin-from-command -- "$@" > "$SEC/dump.json" 2> "$SEC/err"; then
    s="$(summary_of "$SEC/dump.json")"
    emit snapshot dump "$s" "$engine" "$name" "$project" "$file"
  else
    tail -n 3 "$SEC/err" | cut -c1-300
    warn dump_failed "\${name:-$engine}"
  fi
}
${Object.entries(CONTAINER_DUMP_COMMANDS)
  .map(([engine, command]) => `DUMP_${engine}=${quoteExact(command)}`)
  .join('\n')}
if [ $DOCKER = 1 ]; then
  while read -r c; do
    [ "$(docker inspect -f '{{.State.Running}}' "$c" 2> /dev/null)" = true ] || continue
    e="$(engine_of "$c")"; [ -n "$e" ] || continue
    n="$(cname "$c")"; v="DUMP_$e"
    dump "$e" "$n" "$(clabel "$c" com.docker.compose.project)" "$n.$e" docker exec "$c" sh -c "\${!v}"
  done < "$SEC/containers"
fi
if [ $ENTIRE = 1 ]; then
  if pgrep -u postgres -x postgres > /dev/null 2>&1 && command -v pg_dumpall > /dev/null && [ "$(ps -o cgroup= -p "$(pgrep -o -u postgres -x postgres)" | grep -cE 'docker|containerd')" = 0 ]; then
    dump postgres "" "" server.postgres runuser -u postgres -- sh -c 'cd /; exec pg_dumpall --clean --if-exists'
  fi
  if { systemctl is-active --quiet mariadb || systemctl is-active --quiet mysql || systemctl is-active --quiet mysqld; } 2> /dev/null; then
    dump mysql "" "" server.mysql sh -c 'D="$(command -v mariadb-dump || command -v mysqldump)" || exit 9; exec "$D" --single-transaction --quick --routines --triggers --events --all-databases'
  fi
  if systemctl is-active --quiet mongod 2> /dev/null && command -v mongodump > /dev/null; then
    dump mongodb "" "" server.mongodb mongodump --quiet --archive
  fi
fi

if [ $STOP = 1 ] && [ $DOCKER = 1 ]; then
  log "Stopping the containers"
  while read -r c; do [ "$(docker inspect -f '{{.State.Running}}' "$c" 2> /dev/null)" = true ] && printf '%s\\n' "$c"; done < "$SEC/containers" > "$STOPPED"
  while read -r c; do docker stop -t 60 "$c" > /dev/null 2>&1 || warn container_not_stopped "$(cname "$c")"; done < "$STOPPED"
  emit stopped 1
fi

log "Backing up the files"
RESTIC_PROGRESS_FPS=0.2 r backup --json --host decabill --tag "run:$RUN" --files-from-verbatim "$SEC/files" --exclude-file "$SEC/excludes" > "$STATE/runs/$RUN.progress" 2> "$SEC/err"
CODE=$?
start_stopped
grep -av '"message_type":"status"' "$SEC/err" | tail -n 20 | cut -c1-300
S="$(summary_of "$STATE/runs/$RUN.progress")"
rm -f "$STATE/runs/$RUN.progress"
if [ $CODE != 0 ] && { [ $CODE != 3 ] || [ -z "$S" ]; }; then target_error "$SEC/err" ${backupExitCode('backup_failed')} "the backup failed"; fi
[ $CODE = 3 ] && warn files_unreadable "$(grep -c '"message_type":"error"' "$SEC/err")"
emit snapshot files "$S"
${
  input.check
    ? `log "Checking the backup set"
r check -q > "$SEC/check" 2>&1 || { tail -n 5 "$SEC/check" | cut -c1-300; die ${backupExitCode('check_failed')} "the check of the backup set found errors"; }
emit checked 1`
    : ''
}
find "$STATE/runs" -maxdepth 1 -type f -mtime +30 -delete 2> /dev/null
log "Backup finished"
exit 0`;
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
