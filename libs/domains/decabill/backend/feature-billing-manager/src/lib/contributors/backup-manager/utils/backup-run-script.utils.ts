import {
  BACKUP_CACHE_DIR,
  BACKUP_COPY_DIR,
  BACKUP_STATE_DIR,
  BACKUP_TOOLS_DIR,
  backupExitCode,
} from '../constants/backup-manager.constants';

import { buildConsistentCopyScript } from './backup-consistent-copy.utils';
import {
  buildBackupDockerScript,
  buildBackupLockScript,
  buildBackupPrelude,
  buildBackupToolsScript,
  buildBackupWatchScript,
  buildEngineCommands,
  CONTAINER_DUMP_COMMANDS,
  CONTAINER_POSTGRES_CLEAN_COMMAND,
  quoteExact,
  quoteLines,
} from './backup-shell.utils';
import { buildVolumeLabelsScript } from './backup-volume-labels.utils';

/** Days that a copy of data stays after it was put back into the database. */
export const SAFETY_COPY_DAYS = 14;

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
 * lie in the run's tmpfs folder and go when the script ends. Stopped containers start again whatever happens; swarm
 * tasks keep running and are copied live, or paused for a moment with `pauseSeconds`.
 */
export function buildBackupRunScript(input: BackupScriptInput): string {
  const pause = input.pauseSeconds !== null && !input.stopContainers;

  return `RUN=${input.runId}
${buildBackupPrelude()}
STOPPED="$STATE/runs/$RUN.stopped"
start_stopped() {
  [ -s "$STOPPED" ] || return 0
  log "Starting the containers again"
  while read -r c; do docker start "$c" > /dev/null 2>&1 || warn container_not_started "$(cname "$c")"; done < "$STOPPED"
  rm -f "$STOPPED"
}
trap '${pause ? 'end_copy; ' : ''}start_stopped; rm -rf "$SEC"' EXIT
trap 'exit 143' TERM INT
${pause ? 'end_copy() { :; }\n' : ''}${buildBackupLockScript()}
${buildBackupToolsScript()}
${buildBackupDockerScript()}
# Left behind by a backup that was cut off.
rm -rf ${BACKUP_COPY_DIR}
ENTIRE=${input.entireServer ? 1 : 0}
STOP=${input.stopContainers ? 1 : 0}
printf '%s\\n' ${quoteLines(input.paths)} | grep -v '^$' > "$SEC/wanted"
printf '%s\\n' ${quoteLines(input.projects)} | grep -v '^$' > "$SEC/projects"
printf '%s\\n' ${quoteLines(input.volumes)} | grep -v '^$' > "$SEC/volumes"
printf '%s\\n' ${quoteLines(input.excludes.map((pattern) => pattern.replace(/\$/g, '$$$$')))} | grep -v '^$' > "$SEC/excludes"
: > "$SEC/files"; : > "$SEC/containers"; : > "$SEC/seen_volumes"
need_folders ${backupExitCode('docker_missing')}
DOCKER=0; has_docker && DOCKER=1
. /etc/os-release
emit os "\${ID:-}" "\${VERSION_ID:-}" "$(uname -m)"

${buildVolumeLabelsScript()}
warn_astray() { case "$ASTRAY" in *"does not answer") warn path_no_answer "$1" ;; *) warn path_through_link "$1" ;; esac; }
add_volume() {
  grep -qxF -- "$1" "$SEC/seen_volumes" && return 0
  local home dir mp f id="" count="" meta=""
  home="$(volume_home "$1")"
  # A restore was cut off before it wrote anything (only one of them runs at a time).
  [ -z "$home" ] || unlock_volume "$home"
  mp="$(volume_point "$1")"; dir="$(volume_dir "$1")"
  if [ -n "$dir" ] && ! answers "$dir"; then warn path_no_answer "$1"; printf '%s\\n' "$1" >> "$SEC/seen_volumes"; return 0; fi
  if volume_astray "$1"; then warn_astray "$1"; return 0; fi
  if [ -z "$dir" ] || { [ ! -d "$dir" ] && { [ -z "$home" ] || [ ! -f "$dir" ]; }; }; then warn volume_missing "$1"; return 0; fi
  printf '%s\\n' "$1" >> "$SEC/seen_volumes"
  if [ -n "$home" ]; then
    # Emptied behind the back of the service: an empty copy would be worth nothing, a restore of it even less.
    if [ -e "$home/used" ] && { [ -z "$(ls -A "$dir" | grep -vxF 'lost+found')" ] || { [ -f "$dir" ] && [ ! -s "$dir" ]; }; }; then warn volume_empty "$1"; return 0; fi
    [ ! -s "$home/blocked" ] || warn volume_blocked "$1"
    id="\${home##*/}"; count="$(head -c 15 "$home/count" 2> /dev/null)"; meta="$(head -c 4096 "$home/meta.json" 2> /dev/null)"
    for f in used count meta.json; do [ ! -f "$home/$f" ] || printf '%s\\n' "$home/$f" >> "$SEC/files"; done
  elif [ "$dir" != "$mp" ]; then
    # These folders are left out with the entire server; what a container shows at the mount point is not.
    case "$ENTIRE:$dir/" in 1:/tmp/*|1:/var/tmp/*|1:/run/*|1:/var/run/*|1:/dev/*) dir="$mp" ;; esac
  elif case "$(docker volume inspect -f '{{index .Options "device"}}' "$1" 2> /dev/null)" in /dev/*) ! findmnt -rn -M "$mp" > /dev/null ;; *) false ;; esac; then
    warn volume_not_mounted "$1"; return 0
  fi
  # Backed by a folder: with the entire server the folder itself is enough.
  if [ $ENTIRE = 1 ] && [ "$dir" != "$mp" ] && [ -n "$mp" ]; then printf '%s/*\\n' "$mp" >> "$SEC/excludes"; fi
  printf '%s\\n' "$dir" >> "$SEC/files"
  emit volume "$1" "$dir" "$id" "$count" "$meta" "$(volume_labels "$1")"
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
"; elif [ "$kind" = bind ] && ! answers "$src"; then warn path_no_answer "$src"
elif [ "$kind" = bind ] && usable_bind "$src"; then case "$src/" in "$dir"/*) ;; *) binds="$binds$src
" ;; esac; fi
    done < <(cmounts "$c")
  done
  [ -n "$dir" ] || { [ -d "/opt/compose/$p" ] && dir="/opt/compose/$p"; }
  if [ -n "$dir" ] && ! answers "$dir"; then warn path_no_answer "$dir"; return 0; fi
  if [ -z "$dir" ] || [ ! -d "$dir" ]; then warn project_missing "$p"; return 0; fi
  vols="$(printf '%s' "$vols" | sort -u)"; binds="$(printf '%s' "$binds" | sort -u)"
  printf '%s\\n' "$dir" >> "$SEC/files"
  if [ -n "$files" ]; then printf '%s\\n' "$files" | tr ',' '\\n' | while read -r c; do case "$c" in "$dir"/*) ;; /*) if ! answers "$c"; then warn path_no_answer "$c"; elif [ -f "$c" ]; then printf '%s\\n' "$c" >> "$SEC/files"; fi ;; esac; done; fi
  if [ -n "$binds" ]; then printf '%s\\n' "$binds" >> "$SEC/files"; fi
  emit project "$p" "$dir" "$files" "$vols" "$binds"
  if [ -n "$vols" ]; then while read -r name; do add_volume "$name"; done <<< "$vols"; fi
}

# A folder that is reached through a link of a container could be any folder of the server.
keep_safe_paths() {
  local p; : > "$SEC/files.safe"
  while IFS= read -r p; do if astray "\${p%/*}"; then warn_astray "$p"; else printf '%s\\n' "$p" >> "$SEC/files.safe"; fi; done < "$SEC/files"
  mv -f "$SEC/files.safe" "$SEC/files"
}
# Reading a drive that does not answer would never end, so it is left out.
skip_dead_mounts() {
  local m p; dead_mounts
  while IFS= read -r m; do
    printf '%s\\n' "$m" | sed 's/[][\\\\*?]/\\\\&/g; s/\\$/$$/g' >> "$SEC/excludes"
    [ $ENTIRE = 1 ] || while IFS= read -r p; do case "$m/" in "$p"/*) warn path_no_answer "$m"; break ;; esac; done < "$SEC/files"
  done < "$SEC/dead"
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
    # Docker forgets the definition of a volume that no service uses at the moment; its data is still there.
    for d in "$VOLUMES"/*/data; do { answers "$d" && [ ! -d "$d" ]; } || { d="\${d%/data}"; add_volume "dcb_$(printf '%s' "\${d##*/}" | tr -d -)"; }; done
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
  while IFS= read -r f; do if ! answers "$f"; then warn path_no_answer "$f"; elif [ -e "$f" ]; then printf '%s\\n' "$f" >> "$SEC/files"; else warn path_missing "$f"; fi; done < "$SEC/wanted"
fi
sort -u "$SEC/containers" -o "$SEC/containers"
sort -u "$SEC/files" -o "$SEC/files"
keep_safe_paths
skip_dead_mounts
[ -s "$SEC/files" ] || die ${backupExitCode('nothing_to_back_up')} "nothing of the selection exists on this server"

open_set ${input.createSet ? 'create' : 'existing'}

summary_of() { grep -a '"message_type":"summary"' "$1" | tail -n 1; }
TASK=()
dump() { # engine, container name (empty: on the server), project, file, command... (TASK: service and volume of a swarm task)
  local engine="$1" name="$2" project="$3" file="$4" s; shift 4
  log "Exporting the $engine databases of \${name:-the server}"
  : > "$SEC/err"
  if RESTIC_PROGRESS_FPS=0.2 noted "$SEC/err" r backup --json --host decabill --tag "run:$RUN" --stdin-filename "/$file" --stdin-from-command -- "$@" > "$SEC/dump.json"; then
    s="$(summary_of "$SEC/dump.json")"
    emit snapshot dump "$s" "$engine" "$name" "$project" "$file" "\${TASK[@]}"
  else
    tail -n 3 "$SEC/err" | cut -c1-300
    warn dump_failed "\${name:-$engine}"
  fi
}
${buildEngineCommands([
  ['DUMP', CONTAINER_DUMP_COMMANDS],
  ['CLEAN', { postgres: CONTAINER_POSTGRES_CLEAN_COMMAND }],
])}
if [ $DOCKER = 1 ]; then
  while read -r c; do
    [ "$(docker inspect -f '{{.State.Running}}' "$c" 2> /dev/null)" = true ] || continue
    e="$(engine_of "$c")"; [ -n "$e" ] || continue
    n="$(cname "$c")"; command="$(engine_command DUMP "$e")" || continue; TASK=()
    if is_task "$c"; then m="$(data_mount "$c" "$e")"; TASK=("$(task_service "$c")" "\${m%%|*}"); fi
    if [ "$e" = postgres ]; then docker exec "$c" sh -c "$CLEAN_postgres" < /dev/null > /dev/null 2>&1; [ $? != 4 ] || warn restore_login_left "$n"; fi
    dump "$e" "$n" "$(clabel "$c" com.docker.compose.project)" "$n.$e" docker exec "$c" sh -c "$command"
  done < "$SEC/containers"
  TASK=()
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
  : > "$SEC/tasks"
  while read -r c; do
    [ "$(docker inspect -f '{{.State.Running}}' "$c" 2> /dev/null)" = true ] || continue
    if is_task "$c"; then task_service "$c" >> "$SEC/tasks"; else printf '%s\\n' "$c"; fi
  done < "$SEC/containers" > "$STOPPED"
  while read -r c; do docker stop -t 60 "$c" > /dev/null 2>&1 || warn container_not_stopped "$(cname "$c")"; done < "$STOPPED"
  if [ -s "$SEC/tasks" ]; then
    while read -r s; do warn swarm_task_not_stopped "$s"; done < <(sort -u "$SEC/tasks")
  else
    emit stopped 1
  fi
fi

${
  pause
    ? `${buildBackupWatchScript()}
${buildConsistentCopyScript()}
end_copy() { resume script; [ -s "$PAUSED" ] || systemctl stop "$TIMER.timer" > /dev/null 2>&1; drop_copy; }
PAUSE_MAX=${input.pauseSeconds}
if [ $DOCKER = 1 ]; then consistent_copy; fi
`
    : ''
}log "Backing up the files"
: > "$SEC/err"
RESTIC_PROGRESS_FPS=0.2 NOTED_MAX=16777216 noted "$SEC/err" safely r backup --json --host decabill --tag "run:$RUN" --files-from-verbatim "$SEC/files" --exclude-file "$SEC/excludes" > "$STATE/runs/$RUN.progress"
CODE=$?
${pause ? 'end_copy\n' : ''}start_stopped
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
${buildSafetyCopiesScript()}
log "Backup finished"
exit 0`;
}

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
