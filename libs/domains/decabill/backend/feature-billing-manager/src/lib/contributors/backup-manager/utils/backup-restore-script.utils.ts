import {
  BACKUP_CACHE_DIR,
  BACKUP_FINISH_UNIT,
  BACKUP_STATE_DIR,
  BACKUP_TOOLS_DIR,
  backupExitCode,
  type BackupRestoreScope,
} from '../constants/backup-manager.constants';
import type { BackupProjectRef, BackupVolumeRef } from '../entities/backup-run.entity';

import { BACKUP_SERVER_EXCLUDES } from './backup-run-script.utils';
import {
  buildBackupDockerScript,
  buildBackupLockScript,
  buildBackupPrelude,
  buildBackupToolsScript,
  CONTAINER_IMPORT_COMMANDS,
  CONTAINER_READY_COMMANDS,
  quoteExact,
  quoteLines,
} from './backup-shell.utils';

export interface RestoreDump {
  snapshotId: string;
  file: string;
  engine: 'postgres' | 'mysql' | 'mongodb';
  container: string | null;
  project: string | null;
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
  volumes: readonly BackupVolumeRef[];
  dumps: readonly RestoreDump[];
  importDatabases: boolean;
  overwrite: boolean;
  /** Server restores: the backed-up system, compared before anything is changed. */
  os: { id: string; version: string; arch: string } | null;
}

/**
 * Stays as it is on the destination server of an entire-server restore: boot, kernel modules, network, host identity,
 * SSH access and everything Decabill manages. Anything else would cut the server off or keep it from starting.
 */
export const RESTORE_PROTECTED_ETC = [
  'fstab',
  'crypttab',
  'mdadm',
  'mdadm.conf',
  'lvm',
  'network',
  'netplan',
  'NetworkManager',
  'systemd/network',
  'systemd/resolved.conf*',
  'sysconfig/network',
  'sysconfig/network-scripts',
  'resolv.conf',
  'hostname',
  'hosts',
  'machine-id',
  'ssh',
  'cloud',
  'default/grub',
  'default/grub.d',
  'grub.d',
  'grub2.cfg',
  'grub2-efi.cfg',
  'kernel',
  'dracut.conf*',
  'initramfs-tools',
  'udev/rules.d/70-persistent-*',
  'wireguard',
  'decabill*',
  'systemd/system/decabill*',
  'systemd/system/*.wants/decabill*',
  'systemd/system/*.requires/decabill*',
  'sysctl.d/*decabill*',
] as const;

export const RESTORE_PROTECTED_USR = [
  'lib/modules',
  'lib/firmware',
  'lib/systemd/system/decabill*',
  'local/sbin/decabill*',
  'local/bin/decabill*',
  'local/lib/decabill*',
] as const;

export const RESTORE_PROTECTED_ROOT = [
  '/boot',
  '/etc',
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib32',
  '/lib64',
  '/libx32',
  '/mnt/*',
  '/media/*',
  '/root/.ssh',
  '/opt/decabill*',
  '/var/lib/decabill*',
  '/var/lib/cloud',
  '/var/lib/dhcp',
  '/var/lib/dhclient',
  '/var/lib/NetworkManager',
  '/var/lib/systemd/random-seed',
  '/.autorelabel',
] as const;

/** System folders that are never written to directly from a file selection (use another folder or the whole server). */
export const RESTORE_REFUSED_ORIGINAL_PATHS =
  /^\/(?:|(?:usr|bin|sbin|lib|lib32|lib64|libx32|boot|proc|sys|dev|run)(?:\/.*)?|etc|var|var\/lib)$/;

/**
 * A literal path as a line of a restic pattern file: glob characters escaped, `$` doubled (restic fills in environment
 * variables) and a space at the end kept (restic trims the lines).
 */
export function escapeResticPattern(path: string): string {
  return path
    .replace(/[\\*?[\]]/g, '\\$&')
    .replace(/\$/g, '$$$$')
    .replace(/ $/, '[ ]');
}

/** Database import and container helpers, used by the restore itself and after the restart of a server restore. */
function buildImportScript(): string {
  return `${Object.entries(CONTAINER_IMPORT_COMMANDS)
    .map(([engine, command]) => `IMPORT_${engine}=${quoteExact(command)}`)
    .join('\n')}
${Object.entries(CONTAINER_READY_COMMANDS)
  .map(([engine, command]) => `READY_${engine}=${quoteExact(command)}`)
  .join('\n')}
wait_ready() { # container, engine
  local v="READY_$2" ok=0 i
  for i in $(seq 1 90); do
    if docker exec "$1" sh -c "\${!v}" > /dev/null 2>&1; then ok=$((ok + 1)); [ $ok -ge 3 ] && return 0; else ok=0; fi
    sleep 2
  done
  return 1
}
data_dir() { # container, engine: folder on the server that holds the database files
  cmounts "$1" | while IFS='|' read -r kind name src dst; do
    case "$2:$dst" in
      postgres:/var/lib/postgresql*|postgres:/bitnami/postgresql|mysql:/var/lib/mysql|mysql:/bitnami/mysql|mysql:/bitnami/mariadb|mongodb:/data/db|mongodb:/bitnami/mongodb) printf '%s\\n' "$src" ;;
    esac
  done | head -n 1
}
# Fresh database files plus the import of the export; the copied files come back when that fails.
import_container() { # container, engine, export file
  local c="$1" e="$2" f="$3" n d v="IMPORT_$2"; n="$(cname "$c")"
  d="$(data_dir "$c" "$e")"
  log "Importing the $e databases of $n"
  docker stop -t 60 "$c" > /dev/null 2>&1
  if [ -n "$d" ] && [ -d "$d" ]; then
    rm -rf "$d.decabill-copy"; mkdir "$d.decabill-copy"
    find "$d" -mindepth 1 -maxdepth 1 -exec mv -t "$d.decabill-copy" -- {} +
  fi
  docker start "$c" > /dev/null 2>&1
  if wait_ready "$c" "$e" && docker exec -i "$c" sh -c "\${!v}" < "$f" > /dev/null 2> "$f.err"; then
    grep -iE '^(ERROR|psql:.*ERROR)' "$f.err" | grep -vE 'current user cannot be dropped|already exists|cannot be dropped because some objects depend' | head -n 5 | cut -c1-300
    [ -n "$d" ] && rm -rf "$d.decabill-copy"
    rm -f "$f" "$f.err"
    return 0
  fi
  tail -n 3 "$f.err" 2> /dev/null | cut -c1-300
  if [ -n "$d" ] && [ -d "$d.decabill-copy" ]; then
    docker stop -t 60 "$c" > /dev/null 2>&1
    find "$d" -mindepth 1 -delete
    find "$d.decabill-copy" -mindepth 1 -maxdepth 1 -exec mv -t "$d" -- {} +
    rm -rf "$d.decabill-copy"
    docker start "$c" > /dev/null 2>&1
  fi
  mkdir -p "$STATE/exports"; mv -f "$f" "$STATE/exports/" 2> /dev/null; rm -f "$f.err"
  warn import_failed "$n"
}
compose() { # project, folder, files (comma), arguments...
  local p="$1" d="$2" list="$3" f; shift 3
  local args=(--project-name "$p" --project-directory "$d")
  while read -r f; do [ -n "$f" ] && [ -f "$f" ] && args+=(--file "$f"); done <<< "$(printf '%s' "$list" | tr ',' '\\n')"
  (cd "$d" && docker compose "\${args[@]}" "$@" < /dev/null)
}
# Starts a project; databases with an export start first and get it before the applications connect.
start_project() { # project, folder, files
  local p="$1" d="$2" list="$3" id engine container project file c
  if ! compose "$p" "$d" "$list" up --no-start > "$STATE/tmp/compose.log" 2>&1; then
    tail -n 5 "$STATE/tmp/compose.log" | cut -c1-300; warn project_not_started "$p"; return 0
  fi
  while IFS='|' read -r id engine container project file; do
    [ "$project" = "$p" ] && [ -f "$EXPORTS/$file" ] || continue
    c="$(docker ps -aq --no-trunc --filter "name=^/$container$" | head -n 1)"
    if [ -n "$c" ]; then import_container "$c" "$engine" "$EXPORTS/$file"; else warn import_failed "$container"; fi
  done < "$EXPORTS/list"
  if ! compose "$p" "$d" "$list" up -d > "$STATE/tmp/compose.log" 2>&1; then
    tail -n 5 "$STATE/tmp/compose.log" | cut -c1-300; warn project_not_started "$p"
  fi
}`;
}

function buildExportsScript(input: RestoreScriptInput): string {
  const rows = input.dumps.map((dump) =>
    [dump.snapshotId, dump.engine, dump.container ?? '', dump.project ?? '', dump.file].join('|'),
  );

  return `EXPORTS="$STATE/tmp/$RUN"; mkdir -p "$EXPORTS"
printf '%s\\n' ${quoteLines(rows)} | grep -v '^$' > "$EXPORTS/list"
fetch_exports() { # folder
  local id engine container project file
  while IFS='|' read -r id engine container project file; do
    log "Fetching the export $file"
    r dump "$id" "/$file" > "$1/$file" 2> "$SEC/err" || target_error "$SEC/err" ${backupExitCode('restore_failed')} "a database export could not be read"
  done < "$EXPORTS/list"
}`;
}

/** Restores parts of a backup, or the entire server (which restarts at the end and finishes after the start). */
export function buildRestoreScript(input: RestoreScriptInput): string {
  const head = `RUN=${input.runId}
${buildBackupPrelude()}
STARTED=0
trap 'rm -rf "$SEC"; [ "$STARTED" = 1 ] || rm -rf "$STATE/tmp/$RUN"' EXIT
trap 'exit 143' TERM INT
${buildBackupLockScript(600)}
${buildBackupToolsScript()}
${buildBackupDockerScript()}
SNAP=${input.filesSnapshot ?? ''}
${buildExportsScript(input)}
open_set existing
# Files of a system without SELinux have no labels, and removing the ones here is refused: they stay as they are then.
rr() {
  r restore "$@" 2> "$SEC/err" && return 0
  grep -q 'security\\.selinux' "$SEC/err" || return 1
  r restore --exclude-xattr security.selinux "$@" 2> "$SEC/err"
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
  chown "$uid:$gid" "$2" && chmod "$(printf '%o' $(( (mode & 511) | (mode >> 23 & 1) << 11 | (mode >> 22 & 1) << 10 | (mode >> 20 & 1) << 9 )))" "$2"
}
failed() { target_error "$SEC/err" ${backupExitCode('restore_failed')} "the restore failed"; }`;

  switch (input.scope) {
    case 'files':
      return `${head}
printf '%s\\n' ${quoteLines(input.paths.map(escapeResticPattern))} > "$SEC/include"
DEST=${quoteExact(input.folder ?? '/')}
mkdir -p "$DEST" || die ${backupExitCode('restore_failed')} "the folder cannot be created"
log "Restoring the files"
rr "$SNAP" --target "$DEST" --include-file "$SEC/include" --json | tail -n 1 > "$SEC/summary"
[ "\${PIPESTATUS[0]}" = 0 ] || failed
grep -q '"total_files":' "$SEC/summary" || die ${backupExitCode('restore_failed')} "the selected files are not in the backup"
log "Restore finished"
exit 0`;
    case 'dump':
      return `${head}
DEST=${quoteExact(input.folder ?? '/root')}
mkdir -p "$DEST" || die ${backupExitCode('restore_failed')} "the folder cannot be created"
fetch_exports "$DEST"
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

function volumeRows(volumes: readonly BackupVolumeRef[]): string {
  return quoteLines(volumes.map((volume) => `${volume.name}|${volume.mountpoint}`));
}

function projectRows(projects: readonly BackupProjectRef[]): string {
  return quoteLines(projects.map((project) => `${project.name}|${project.directory}|${project.configFiles.join(',')}`));
}

function buildDockerRestoreBody(input: RestoreScriptInput): string {
  const extraPaths = [
    ...new Set(
      input.projects.flatMap((project) => [
        ...project.binds,
        ...project.configFiles.filter((file) => !file.startsWith(`${project.directory}/`)),
      ]),
    ),
  ];

  return `has_docker || die ${backupExitCode('docker_missing')} "Docker does not run on this server"
OVERWRITE=${input.overwrite ? 1 : 0}
printf '%s\\n' ${projectRows(input.projects)} | grep -v '^$' > "$SEC/projects"
printf '%s\\n' ${volumeRows(input.volumes)} | grep -v '^$' > "$SEC/volumes"
if [ $OVERWRITE = 0 ]; then
  while IFS='|' read -r p d files; do
    if [ -n "$(project_containers "$p" -aq)" ] || [ -n "$(ls -A "$d" 2> /dev/null)" ]; then die ${backupExitCode('project_exists')} "the project $p already exists on this server"; fi
  done < "$SEC/projects"
  while IFS='|' read -r v mp; do
    if docker volume inspect "$v" > /dev/null 2>&1; then die ${backupExitCode('project_exists')} "the volume $v already exists on this server"; fi
  done < "$SEC/volumes"
fi
${input.importDatabases ? 'fetch_exports "$EXPORTS"' : ''}
: > "$SEC/restart"
while IFS='|' read -r p d files; do
  log "Stopping the project $p"
  for c in $(project_containers "$p" -q); do docker stop -t 60 "$c" > /dev/null 2>&1; done
done < "$SEC/projects"
while IFS='|' read -r v mp; do
  docker ps -q --no-trunc --filter "volume=$v" | while read -r c; do printf '%s\\n' "$c" >> "$SEC/restart"; docker stop -t 60 "$c" > /dev/null 2>&1; done
done < "$SEC/volumes"
restart_all() { sort -u "$SEC/restart" | while read -r c; do docker start "$c" > /dev/null 2>&1 || warn container_not_started "$(cname "$c")"; done; }
restore_dir() { # path in the backup, folder on the server
  (umask 022; mkdir -p "$2")
  rr "$SNAP:$1" --target "$2" --delete -q > /dev/null && dir_attributes "$1" "$2"
}
while IFS='|' read -r v mp; do
  log "Restoring the volume $v"
  docker volume inspect "$v" > /dev/null 2>&1 || docker volume create "$v" > /dev/null 2> "$SEC/err" || failed
  to="$(docker volume inspect -f '{{.Mountpoint}}' "$v")"
  [ -n "$to" ] || failed
  restore_dir "$mp" "$to" || { restart_all; failed; }
done < "$SEC/volumes"
while IFS='|' read -r p d files; do
  log "Restoring the project $p"
  restore_dir "$d" "$d" || failed
done < "$SEC/projects"
printf '%s\\n' ${quoteLines(extraPaths.map(escapeResticPattern))} | grep -v '^$' > "$SEC/include"
if [ -s "$SEC/include" ]; then rr "$SNAP" --target / --include-file "$SEC/include" -q > /dev/null || failed; fi
while IFS='|' read -r p d files; do
  log "Starting the project $p"
  start_project "$p" "$d" "$files"
done < "$SEC/projects"
${
  input.scope === 'volumes' && input.importDatabases
    ? `while IFS='|' read -r id engine container project file; do
  c="$(docker ps -aq --no-trunc --filter "name=^/$container$" | head -n 1)"
  if [ -n "$c" ]; then import_container "$c" "$engine" "$EXPORTS/$file"; else mkdir -p "$STATE/exports"; mv -f "$EXPORTS/$file" "$STATE/exports/"; warn import_failed "$container"; fi
done < "$EXPORTS/list"`
    : ''
}
restart_all
log "Restore finished"
exit 0`;
}

/** Runs once after the restart of a server restore: starts the projects, imports the exports, reports the result. */
export function buildRestoreFinishScript(input: RestoreScriptInput): string {
  return `RUN=${input.runId}
${buildBackupPrelude()}
rmdir "$SEC" 2> /dev/null
exec >> "$STATE/runs/$RUN.log" 2>&1
finish() {
  [ -f "$STATE/runs/$RUN.finished" ] || echo "$1" > "$STATE/runs/$RUN.finished"
  systemctl disable ${BACKUP_FINISH_UNIT} > /dev/null 2>&1
  rm -f /etc/systemd/system/${BACKUP_FINISH_UNIT} "$STATE/finish.sh"; rm -rf "$STATE/tmp/$RUN"
  systemctl daemon-reload
}
trap 'finish $?' EXIT
log "The server started again"
${buildBackupDockerScript()}
EXPORTS="$STATE/tmp/$RUN"
${buildImportScript()}
while IFS='|' read -r id engine container project file; do
  [ -z "$container" ] && [ -f "$EXPORTS/$file" ] || continue
  log "Importing the $engine databases of the server"
  case "$engine" in
    postgres) for i in $(seq 1 60); do runuser -u postgres -- pg_isready -q && break; sleep 2; done; (cd / && runuser -u postgres -- psql -q -o /dev/null -d postgres) < "$EXPORTS/$file" > /dev/null 2> "$EXPORTS/err" ;;
    mysql) D="$(command -v mariadb || command -v mysql)"; for i in $(seq 1 60); do "$D" -e 'SELECT 1' > /dev/null 2>&1 && break; sleep 2; done; "$D" < "$EXPORTS/$file" > /dev/null 2> "$EXPORTS/err" ;;
    mongodb) sleep 10; mongorestore --quiet --archive --drop < "$EXPORTS/$file" > /dev/null 2> "$EXPORTS/err" ;;
  esac || { tail -n 3 "$EXPORTS/err" | cut -c1-300; mkdir -p "$STATE/exports"; mv -f "$EXPORTS/$file" "$STATE/exports/"; warn import_failed "$engine"; }
done < "$EXPORTS/list"
printf '%s\\n' ${projectRows(input.projects)} | grep -v '^$' > "$EXPORTS/projects"
if [ -s "$EXPORTS/projects" ]; then
  for i in $(seq 1 60); do has_docker && break; sleep 2; done
  if has_docker; then
    while IFS='|' read -r p d files; do log "Starting the project $p"; start_project "$p" "$d" "$files"; done < "$EXPORTS/projects"
  else
    warn docker_not_running ""
  fi
fi
log "Restore finished"
exit 0`;
}

function buildServerRestoreBody(input: RestoreScriptInput): string {
  const os = input.os ?? { id: '', version: '', arch: '' };
  const finish = Buffer.from(`set -o pipefail\n${buildRestoreFinishScript(input)}\n`, 'utf-8').toString('base64');
  const etcExcludes = RESTORE_PROTECTED_ETC.map((entry) => `/${entry}`);
  const usrExcludes = RESTORE_PROTECTED_USR.map((entry) => `/${entry}`);

  return `. /etc/os-release
if [ "\${ID:-}" != ${quoteExact(os.id)} ] || [ "\${VERSION_ID:-}" != ${quoteExact(os.version)} ] || [ "$(uname -m)" != ${quoteExact(os.arch)} ]; then
  die ${backupExitCode('os_mismatch')} "this server runs \${ID:-} \${VERSION_ID:-} ($(uname -m)), the backup is from ${[os.id, os.version, os.arch].map((value) => value.replace(/[^A-Za-z0-9._-]/g, '')).join(' ')}"
fi
command -v rsync > /dev/null || die ${backupExitCode('tools_missing')} "rsync is not installed"
STAGE="$STATE/stage"; rm -rf "$STAGE"; mkdir -p "$STAGE"
NEED="$(r stats --mode restore-size --json "$SNAP" 2> /dev/null | sed -n 's/.*"total_size":\\([0-9]*\\).*/\\1/p')"
SIZE="$(df -B1 --output=size / | tail -n 1 | tr -dc 0-9)"
FREE="$(df -B1 --output=avail / | tail -n 1 | tr -dc 0-9)"
if [ "\${NEED:-0}" -gt $((SIZE * 95 / 100)) ] || [ "$FREE" -lt 2147483648 ]; then die ${backupExitCode('no_space')} "the server has too little disk space for this backup"; fi
fetch_exports "$EXPORTS"
SYSTEM=""
for d in usr etc bin sbin lib lib32 lib64 libx32; do
  if [ -L "/$d" ] || [ ! -d "/$d" ]; then continue; fi
  log "Reading /$d"
  mkdir -p "$STAGE/$d"
  rr "$SNAP:/$d" --target "$STAGE/$d" -q > /dev/null && dir_attributes "/$d" "$STAGE/$d" || { rm -rf "$STAGE"; failed; }
  SYSTEM="$SYSTEM $d"
done
[ -s "$STAGE/etc/passwd" ] || { rm -rf "$STAGE"; die ${backupExitCode('restore_failed')} "the backup holds no system"; }

log "Stopping the services"
printf '%s\\n' ${quoteLines([...RESTORE_PROTECTED_ROOT, ...BACKUP_SERVER_EXCLUDES])} > "$SEC/keep"
findmnt -rn -o TARGET,FSTYPE | awk '$2 !~ /^(ext[234]|xfs|btrfs|f2fs|zfs|jfs|reiserfs)$/ && $1 != "/" { print $1 }' | while read -r m; do printf '%b\\n' "$m"; done >> "$SEC/keep"
if has_docker; then
  ROOT="$(docker info -f '{{.DockerRootDir}}' 2> /dev/null)"; ROOT="\${ROOT:-/var/lib/docker}"
  docker ps -q | xargs -r docker stop -t 60 > /dev/null 2>&1
else
  ROOT=/var/lib/docker
fi
printf '%s/*\\n!%s/volumes\\n' "$ROOT" "$ROOT" >> "$SEC/keep"
systemctl stop docker.socket docker containerd postgresql mariadb mysql mysqld mongod nginx apache2 httpd php-fpm redis redis-server cron crond unattended-upgrades > /dev/null 2>&1

STARTED=1
log "Restoring the data"
rr "$SNAP" --target / --delete --exclude-file "$SEC/keep" -q > /dev/null
CODE=$?
if [ $CODE != 0 ]; then tail -n 10 "$SEC/err" | cut -c1-300; warn files_not_restored "$(grep -c . "$SEC/err")"; fi
# Attached disks usually lie there: they stay as they are, their files can be restored on their own.
for d in /mnt /media; do
  if [ -n "$(r ls --json "$SNAP" "$d" 2> /dev/null | grep -m 1 '"type":"file"')" ]; then warn mounts_not_restored "$d"; fi
done
printf '%s\\n' ${quoteLines(etcExcludes)} > "$SEC/keep_etc"
printf '%s\\n' ${quoteLines(usrExcludes)} > "$SEC/keep_usr"
printf '/modules\\n/firmware\\n' > "$SEC/keep_lib"
: > "$SEC/keep_other"
mkdir -p "$STATE"
printf '%s' ${quoteExact(finish)} | base64 -d > "$STATE/finish.sh"
for d in $SYSTEM; do
  log "Restoring /$d"
  case $d in etc|usr|lib) k="$SEC/keep_$d" ;; *) k="$SEC/keep_other" ;; esac
  # rsync writes every file next to the old one and renames it: running programs keep the version they started with.
  rsync -aHAX --delete --numeric-ids --exclude-from="$k" "$STAGE/$d/" "/$d/" 2> "$SEC/err" || { tail -n 5 "$SEC/err" | cut -c1-300; warn files_not_restored "/$d"; }
done
rm -rf "$STAGE"
cat > /etc/systemd/system/${BACKUP_FINISH_UNIT} <<UNIT
[Unit]
Description=Decabill: finish the restore of this server
After=network-online.target docker.service
Wants=network-online.target
[Service]
Type=oneshot
TimeoutStartSec=3600
ExecStart=/bin/bash ${BACKUP_STATE_DIR}/finish.sh
[Install]
WantedBy=multi-user.target
UNIT
command -v restorecon > /dev/null && restorecon -RF /etc/systemd/system ${BACKUP_STATE_DIR} > /dev/null 2>&1
systemctl daemon-reload
systemctl enable ${BACKUP_FINISH_UNIT} > /dev/null 2>&1 || warn finish_not_scheduled ""
emit restart 1
log "Restarting the server"
systemd-run --quiet --collect --on-active=10 systemctl reboot
exit 0`;
}

/** Paths used by the restore (kept in one place for the uninstall script). */
export const BACKUP_HOST_PATHS = [BACKUP_TOOLS_DIR, BACKUP_CACHE_DIR, BACKUP_STATE_DIR] as const;
