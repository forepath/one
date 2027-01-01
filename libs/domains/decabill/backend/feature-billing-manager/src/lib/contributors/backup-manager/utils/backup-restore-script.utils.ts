import { gzipSync } from 'node:zlib';

import { INGRESS_NETWORK_NAME } from '@forepath/decabill/shared/util-app-store';

import {
  BACKUP_CACHE_DIR,
  BACKUP_FINISH_UNIT,
  BACKUP_LOCK_PATH,
  BACKUP_STATE_DIR,
  BACKUP_TOOLS_DIR,
  backupExitCode,
  type BackupRestoreScope,
} from '../constants/backup-manager.constants';
import type { BackupProjectRef, BackupVolumeRef } from '../entities/backup-run.entity';

import { buildSystemPathScript } from './backup-path.utils';
import { BACKUP_SERVER_EXCLUDES, buildSafetyCopiesScript } from './backup-run-script.utils';
import {
  buildBackupDockerScript,
  buildBackupLockScript,
  buildBackupPrelude,
  buildBackupToolsScript,
  buildBackupWatchScript,
  buildEngineCommands,
  CONTAINER_CLOSE_COMMANDS,
  CONTAINER_DISCONNECT_COMMANDS,
  CONTAINER_IMPORT_COMMANDS,
  CONTAINER_KEEP_COMMANDS,
  CONTAINER_OPEN_COMMANDS,
  CONTAINER_POSTGRES_CLEAN_COMMAND,
  CONTAINER_POSTGRES_CLEAR_COMMAND,
  CONTAINER_READY_COMMANDS,
  CONTAINER_SEAL_COMMANDS,
  CONTAINER_TASK_DUMP_COMMANDS,
  CONTAINER_TASK_IMPORT_COMMANDS,
  quoteExact,
  quoteLines,
  RESTORE_LOGIN,
} from './backup-shell.utils';
import { buildCreateVolumeScript, type RestoreVolume } from './backup-volume-labels.utils';
import { buildRestoreLockedVolumeScript, RESTORING_REASON, VOLUME_IN_USE_EXIT } from './backup-volume.utils';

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
  const variables: Array<[string, Partial<Record<string, string>>]> = [
    ['IMPORT', CONTAINER_IMPORT_COMMANDS],
    ['DISCONNECT', CONTAINER_DISCONNECT_COMMANDS],
    ['KEEP', CONTAINER_KEEP_COMMANDS],
    ['CLOSE', CONTAINER_CLOSE_COMMANDS],
    ['SEAL', CONTAINER_SEAL_COMMANDS],
    ['OPEN', CONTAINER_OPEN_COMMANDS],
    ['CLEAN', { postgres: CONTAINER_POSTGRES_CLEAN_COMMAND }],
    ['TASK_IMPORT', CONTAINER_TASK_IMPORT_COMMANDS],
    ['TASK_DUMP', CONTAINER_TASK_DUMP_COMMANDS],
    ['CLEAR', { postgres: CONTAINER_POSTGRES_CLEAR_COMMAND }],
    ['READY', CONTAINER_READY_COMMANDS],
  ];

  return `${buildEngineCommands(variables)}
wait_ready() { # container, engine
  local command ok=0 i; command="$(engine_command READY "$2")" || return 1
  for i in $(seq 1 90); do
    if docker exec "$1" sh -c "$command" > /dev/null 2>&1; then ok=$((ok + 1)); [ $ok -ge 3 ] && return 0; else ok=0; fi
    sleep 2
  done
  return 1
}
data_dir() { # container, engine: folder with the database files, also of a volume that another folder backs
  local m; m="$(data_mount "$1" "$2")"
  case "$m" in '|'*|'') printf '%s' "\${m#|}" ;; *) volume_dir "\${m%%|*}" ;; esac
}
keep_export() { mkdir -p "$STATE/exports"; mv -f "$1" "$STATE/exports/" 2> /dev/null; }
# The recorded container; of a swarm service the task that runs here now, with the recorded volume and preferably slot.
find_container() { # container, service (swarm tasks), volume
  local c first="" args=()
  if [ -z "$2" ]; then docker ps -aq --no-trunc --filter "name=^/$1$" | head -n 1; return; fi
  [ -z "$3" ] || args=(--filter "volume=$3")
  for c in $(docker ps -q --no-trunc --filter "label=com.docker.swarm.service.name=$2" "\${args[@]}"); do
    case "$(cname "$c")" in "\${1%.*}".*) first="$c"; break ;; esac
    first="\${first:-$c}"
  done
  printf '%s' "$first"
}
# Keeps everybody but the container itself away from a database while it is replaced: applications would hold on to the
# old data and write between old and restored data. The rule lives in the network of the container and ends with it.
container_pid() { docker inspect -f '{{.State.Pid}}' "$1" 2> /dev/null; }
in_net() { local pid; pid="$(container_pid "$1")"; shift; [ "\${pid:-0}" -gt 0 ] && nsenter -t "$pid" -n -- "$@"; }
# On the network of the server the rule would cut off the entire server, SSH included.
own_net() { # container
  local own host; own="$(readlink "/proc/$(container_pid "$1")/ns/net" 2> /dev/null)"; host="$(readlink /proc/1/ns/net 2> /dev/null)"
  [ -n "$own" ] && [ -n "$host" ] && [ "$own" != "$host" ]
}
close_network() { # container
  local rule='INPUT ! -i lo -p tcp -j DROP'
  if command -v nft > /dev/null; then
    in_net "$1" nft 'table inet decabill_restore { chain input { type filter hook input priority -300; iifname != "lo" meta l4proto tcp drop; }; }' 2> /dev/null && return 0
  fi
  in_net "$1" iptables -w -I $rule 2> /dev/null || return 1
  in_net "$1" ip6tables -w -I $rule 2> /dev/null || ! in_net "$1" grep -qv ' lo$' /proc/self/net/if_inet6 2> /dev/null
}
# PostgreSQL reads its login rules from a file in the data folder. It is never changed: other rules are mounted over it
# in the container only and end with the container, so a new task, a restart or a backup always finds the real ones.
# "mount -N" does that without running a program of the container. "umount -N" does not work, a mount can be moved.
covered() { # process, name of the lock, file
  local root at
  # "/dev/shm" can be a folder of a volume, and the container can delete the file that is mounted.
  while read -r root at; do case "\${root%//deleted}" in */"$2") [ "$at" != "$3" ] || return 0 ;; esac; done < <(findmnt -N "$1" -rno FSROOT,TARGET 2> /dev/null)
  return 1
}
spread() { # name of the lock: where it shows on the server
  local root at
  while read -r root at; do case "\${root%//deleted}" in */"$1") printf '%s\\n' "$at" ;; esac; done < <(findmnt -rno FSROOT,TARGET 2> /dev/null)
}
cover_rules() { # container, name of the lock, file
  local pid at i; pid="$(container_pid "$1")"
  mount -N "$pid" --bind -- "/dev/shm/$2" "$3" || return 1
  if [ -z "$(spread "$2")" ]; then
    covered "$pid" "$2" "$3" && return 0
    # On top is what was mounted just now, whatever it looks like.
    mount -N "$pid" --move -- "$3" "/dev/shm/$2.off"
    return 1
  fi
  # A volume can be shared with the server ("shared" propagation), also at several places: there it would stay.
  for i in 1 2 3 4 5 6 7 8 9 10; do
    at="$(spread "$2" | head -n 1)"; [ -n "$at" ] || break
    umount -- "$(printf '%b' "$at")" || sleep 1
  done
  [ -z "$at" ] || log "The login rules of the restore are still mounted on $at"
  uncover_rules "$1" "$2" "$3"
  return 1
}
uncover_rules() { # container, name of the lock, file
  local pid; pid="$(container_pid "$1")"
  if covered "$pid" "$2" "$3"; then mount -N "$pid" --move -- "$3" "/dev/shm/$2.off"; fi
  ! covered "$pid" "$2" "$3"
}
# What these commands may print. It comes out of the container: anything else counts as not closed.
kept_ok() { # engine, output
  local paths='^/[A-Za-z0-9._/@+=,:-]{1,1000} /[A-Za-z0-9._/@+=,:-]{1,1000}$'
  case "$1" in
    postgres) [[ "$2" =~ $paths ]] ;;
    mysql) case "$2" in 0|1|ON|OFF) return 0 ;; *) return 1 ;; esac ;;
    mongodb) [ -z "$2" ] ;;
    *) return 1 ;;
  esac
}
LOCKS=0
# Setting of a database that closing changes, noted before that: neither a kill nor a second try may forget it.
keep_setting() { # container, engine
  local command value code pid noted="$STATE/runs/$1.kept"
  command="$(engine_command KEEP "$2")" || return 0
  if [ -e "$noted" ] && read -r pid value < "$noted" && [ "$pid" = "$LOCK_PID" ] && kept_ok "$2" "$value"; then KEPT="$value"; return 0; fi
  value="$(noted "$SEC/close" timeout 90 docker exec "$1" sh -c "$command" | head -c 4096; exit "\${PIPESTATUS[0]}")"; code=$?
  [ $code = 0 ] && kept_ok "$2" "$value" || return 1
  KEPT="$value"
  printf '%s %s\\n' "$LOCK_PID" "$value" > "$noted"
}
close_database() { # container, engine: the list "closed" is what the watcher opens when this script is killed
  local command seal kept closed="$STATE/runs/$RUN.closed" code
  KEPT=""; LOCK_PID=""
  command="$(engine_command CLOSE "$2")" || return 1
  own_net "$1" && watch_restore || return 1
  LOCK_PID="$(container_pid "$1")"
  # A name for each lock: what is left of an earlier one in this container cannot be used again.
  LOCKS=$((LOCKS + 1)); LOCK="decabill-pg-hba-$RUN-$LOCKS"
  printf '%s %s %s\\n' "$1" "$2" "$LOCK" > "$closed"
  close_network "$1" && keep_setting "$1" "$2" || return 1
  printf '%s %s %s %s\\n' "$1" "$2" "$LOCK" "$KEPT" > "$closed"
  kept="$(noted "$SEC/close" timeout 90 docker exec -e DECABILL_KEY "$1" sh -c "$command" sh "$LOCK" | head -c 4096; exit "\${PIPESTATUS[0]}")"; code=$?
  case "$2" in postgres) kept_ok "$2" "$kept" ;; *) [ -z "$kept" ] ;; esac || {
    [ $code != 0 ] || echo "The database container gave an unexpected answer" >> "$SEC/close"; return 1
  }
  if [ "$2" = postgres ]; then KEPT="$kept"; printf '%s %s %s %s\\n' "$1" "$2" "$LOCK" "$KEPT" > "$closed"; fi
  [ $code = 0 ] || return $code
  seal="$(engine_command SEAL "$2")" || return 0
  cover_rules "$1" "$LOCK" "\${kept%% *}" 2>> "$SEC/close" && noted "$SEC/close" timeout 90 docker exec -e DECABILL_KEY "$1" sh -c "$seal" > /dev/null
}
# The lock ends with the container: after a restart or in another task everybody gets in again.
still_locked() { [ -n "\${LOCK_PID:-}" ] && [ "$(container_pid "$1")" = "$LOCK_PID" ]; }
# 0: open. 1: not open. 3: open, but the password of the container does not work any more. 4: login of the restore left.
open_database() { # container, engine, name of the lock, output of the closing command
  local command code=0 first="" second=""
  case "$2" in postgres|mysql|mongodb) ;; *) return 1 ;; esac
  if [ -n "$4" ]; then kept_ok "$2" "$4" || return 1; first="\${4%% *}"; second="\${4#"$first"}"; second="\${second# }"; fi
  if [ "$2" = postgres ] && [ -n "$first" ]; then uncover_rules "$1" "$3" "$first" 2> /dev/null || return 1; fi
  if command="$(engine_command OPEN "$2")"; then
    timeout 90 docker exec -e DECABILL_KEY "$1" sh -c "$command" sh "$first" "$second" > /dev/null 2>&1; code=$?
    case $code in 0|3|4) ;; *) return 1 ;; esac
  fi
  in_net "$1" nft delete table inet decabill_restore 2> /dev/null
  while in_net "$1" iptables -w -D INPUT ! -i lo -p tcp -j DROP 2> /dev/null; do :; done
  while in_net "$1" ip6tables -w -D INPUT ! -i lo -p tcp -j DROP 2> /dev/null; do :; done
  if [ "$2" = mongodb ] && ! docker exec "$1" sh -c "$READY_mongodb" > /dev/null 2>&1; then code=3; fi
  rm -f "$STATE/runs/$1.kept"
  return $code
}
opened() { # result of open_database, service
  case "$1" in 3) warn swarm_password_changed "$2" ;; 4) warn restore_login_left "$2" ;; esac
}
# After a failure without any change to the data: opens the database, or finds the task that has replaced it.
reopen_database() { # container, engine, service, volume, container name
  local i now code
  # Closing did not even begin.
  [ -n "$LOCK_PID" ] || return 0
  for i in 1 2 3 4 5; do
    still_locked "$1" || break
    open_database "$1" "$2" "$LOCK" "$KEPT"; code=$?
    if [ $code != 1 ]; then opened $code "$3"; return 0; fi
    sleep 2
  done
  if still_locked "$1"; then return 1; fi
  # The lock is gone with the container; only the login of the restore is part of the data.
  [ "$2" = postgres ] || return 0
  for i in $(seq 30); do now="$(find_container "$5" "$3" "$4")"; [ -z "$now" ] || break; sleep 2; done
  if ! { [ -n "$now" ] && wait_ready "$now" "$2" && docker exec "$now" sh -c "$CLEAN_postgres" > /dev/null 2>&1; }; then warn restore_login_left "$3"; fi
  return 0
}
# A health check that logs in fails while the database is closed, and the swarm would replace the task meanwhile.
health_ok() { # container
  local -a check=(); local i
  mapfile -t -d $'\\x1f' check < <(docker inspect -f '{{with .Config.Healthcheck}}{{range .Test}}{{.}}{{"\\x1f"}}{{end}}{{end}}' "$1" 2> /dev/null)
  case "\${check[0]:-}" in CMD) unset 'check[-1]'; check=("\${check[@]:1}") ;; CMD-SHELL) check=(sh -c "\${check[1]:-}") ;; *) return 0 ;; esac
  for i in 1 2; do timeout 30 docker exec "$1" "\${check[@]}" > /dev/null 2>&1 && return 0; sleep 2; done
  return 1
}
has_line() { [ "$(grep -caE "$1")" != 0 ]; }
# An export that was cut off would replace whole databases with a part of them.
complete_export() { # engine, file, size noted with the backup (empty: older backups)
  [ -s "$2" ] || return 1
  [ -z "\${3:-}" ] || [ "$(stat -c %s -- "$2")" = "$3" ] || return 1
  case "$1" in
    postgres) tail -c 4096 -- "$2" | has_line '^-- PostgreSQL database cluster dump complete' ;;
    mongodb) [ "$(tail -c 4 -- "$2" | od -An -tx1 | tr -d ' \\n')" = ffffffff ] ;;
    # Without comments (an option of the customer) there is no such line.
    mysql) ! head -c 4096 -- "$2" | has_line '^-- (MySQL|MariaDB) ' || tail -c 4096 -- "$2" | has_line '^-- Dump completed' ;;
    *) return 1 ;;
  esac
}
# The login of a restore is never part of an export: it would change its own password while it imports. Roles are named
# before the first database: "sed -u" reads only up to there, so a huge row never has to fit into its memory.
strip_login() { # engine
  [ "$1" != postgres ] || sed -u -E '/^-- PostgreSQL database dump$/q; /^((DROP ROLE IF EXISTS|CREATE ROLE|ALTER ROLE) ${RESTORE_LOGIN}[ ;]|GRANT .* TO ${RESTORE_LOGIN}[ ;])/d' || return 1
  cat
}
# psql goes on after errors and still ends well. Expected are only those about the login itself and existing roles.
import_errors() { grep -E '(ERROR|FATAL|PANIC):|^psql: error' "$1" | grep -vE 'ERROR: +((current|session) user cannot be dropped|cannot drop role [^ ]+ because it is required by the database system|role "[^"]*" (already exists|cannot be dropped because some objects depend on it))'; }
# Databases of the export are removed before its first line of data: what cannot be removed would keep its old rows.
clear_databases() { # container, engine, export file
  local d n q="'" dq='"'
  [ "$2" = postgres ] || return 0
  : > "$SEC/clear"
  { sed -nE '/^(CREATE|DROP|ALTER) ROLE /q; s/^DROP DATABASE IF EXISTS ("([^"]|"")+"|[a-z_][a-z0-9_$]*);$/\\1/p' "$3" | while IFS= read -r d; do
      n="$d"; case "$n" in "$dq"*) n="\${n#"$dq"}"; n="\${n%"$dq"}"; n="\${n//$dq$dq/$dq}" ;; esac
      # Templates cannot be removed. The export brings the mark back.
      printf "UPDATE pg_catalog.pg_database SET datistemplate = false WHERE datname = '%s';\\nDROP DATABASE IF EXISTS %s;\\n" "\${n//$q/$q$q}" "$d"
    done
    printf 'DROP DATABASE IF EXISTS postgres;\\nCREATE DATABASE postgres TEMPLATE template0;\\n'
  } | noted "$SEC/clear" docker exec -i -e DECABILL_KEY "$1" sh -c "$CLEAR_postgres" > /dev/null
}
import_once() { # container, engine, export file
  local i disconnect import
  disconnect="$(engine_command DISCONNECT "$2")" && import="$(engine_command TASK_IMPORT "$2")" || return 1
  for i in 1 2 3; do
    : > "$SEC/clear"; : > "$SEC/import"
    if noted "$SEC/clear" timeout 90 docker exec -e DECABILL_KEY "$1" sh -c "$disconnect" > /dev/null && clear_databases "$1" "$2" "$3"; then
      strip_login "$2" < "$3" | noted "$SEC/import" docker exec -i -e DECABILL_KEY "$1" sh -c "$import" > /dev/null
      # Both ends count: an import of a stream that was cut off looks like a complete one to the database.
      piped "\${PIPESTATUS[@]}" && [ -z "$(import_errors "$SEC/import")" ] && return 0
      { import_errors "$SEC/import" || tail -n 3 "$SEC/import"; } | head -n 5 | cut -c1-300
      return 1
    fi
    sleep 2
  done
  tail -n 3 "$SEC/clear" | cut -c1-300
  return 1
}
# Imports into the running database: a swarm task cannot be stopped, so its files stay and its data is exported first.
import_task() { # container, engine, export file, its size
  local c="$1" e="$2" f="$3" n s before home="" volume disconnect export reason=swarm_import_failed code limit
  n="$(cname "$c")"; s="$(task_service "$c")"; volume="$(data_mount "$c" "$e")"; volume="\${volume%%|*}"
  # The copy of an earlier restore may be all that is left of the data: every one has its own name.
  before="$STATE/exports/before-restore-$(date -u +%Y%m%dT%H%M%SZ)-\${RUN%%-*}-\${f##*/}"
  disconnect="$(engine_command DISCONNECT "$e")" && export="$(engine_command TASK_DUMP "$e")" || { keep_export "$f"; warn swarm_import_failed "$s"; return 0; }
  if ! own_net "$c"; then keep_export "$f"; warn swarm_import_host_network "$s"; return 0; fi
  mkdir -p "$STATE/exports"; rm -f -- "$STATE/exports/"before-restore-*.part
${buildSafetyCopiesScript()}
  limit="$(export_room "$STATE/exports")"
  if [ "$limit" = 0 ]; then keep_export "$f"; warn swarm_import_no_space "$s"; return 0; fi
  if ! complete_export "$e" "$f" "$4"; then log "The export is not complete"; keep_export "$f"; warn swarm_import_failed "$s"; return 0; fi
  log "Importing the $e databases into the running swarm task $n"
  DECABILL_KEY="$(od -An -tx1 -N24 /dev/urandom | tr -d ' \\n')"; export DECABILL_KEY; : > "$SEC/close"
  LOCK_PID=""; KEPT=""; LOCK=""
  safety_export() {
    wait_ready "$c" "$e" && close_database "$c" "$e" || return 1
    if ! health_ok "$c"; then
      # A task that ended meanwhile fails as well, which says nothing about the check.
      ! still_locked "$c" || reason=swarm_import_health_check
      return 1
    fi
    # Connections that are still open would block the export or go on writing.
    noted "$SEC/close" timeout 90 docker exec -e DECABILL_KEY "$c" sh -c "$disconnect" > /dev/null || return 1
    noted "$SEC/close" docker exec -e DECABILL_KEY "$c" sh -c "$export" | strip_login "$e" | head -c $((limit + 1)) > "$before.part"
    code=("\${PIPESTATUS[@]}")
    if [ "$(stat -c %s -- "$before.part")" -gt "$limit" ]; then reason=swarm_import_no_space; return 1; fi
    piped "\${code[@]}" && complete_export "$e" "$before.part" && sync "$before.part" && still_locked "$c" && mv "$before.part" "$before"
  }
  if ! safety_export; then
    tail -n 3 "$SEC/close" | cut -c1-300
    # The swarm can be faster than the check above. The state of an ended container is always "unhealthy".
    case "$(docker inspect -f '{{with .State.Health}}{{.FailingStreak}}{{end}}' "$c" 2> /dev/null)" in ""|0) ;; *) reason=swarm_import_health_check ;; esac
    rm -f "$before.part"; keep_export "$f"
    if reopen_database "$c" "$e" "$s" "$volume" "$n"; then
      rm -f "$STATE/runs/$RUN.closed"; warn $reason "$s"
    else
      # The watcher tries once more.
      : > "$SEC/database_closed"; warn swarm_database_closed "$s"
    fi
    return 0
  fi
  # Until an import is complete nobody gets in again: not when this script is killed (the watcher has nothing to open),
  # and a volume that Decabill locks is blocked for every new task.
  if [ -n "$volume" ]; then home="$(volume_home "$volume")"; fi
  if [ -n "$home" ]; then echo ${RESTORING_REASON} > "$home/blocked"; rm -f "$home/mount"; sync -f "$home"; fi
  rm -f "$STATE/runs/$RUN.closed"
  if import_once "$c" "$e" "$f" && still_locked "$c"; then
    open_database "$c" "$e" "$LOCK" "$KEPT"; code=$?
    if [ $code != 1 ]; then
      [ -z "$home" ] || rm -f "$home/blocked"
      opened $code "$s"; rm -f "$f" "$before"; return 0
    fi
  else
    log "Putting the earlier data back"
    if ! still_locked "$c" && [ -z "$home" ]; then
      # Another task has taken over; nothing blocks a volume without a lock.
      c="$(find_container "$n" "$s" "$volume")"
      # Nothing is imported while applications could be connected to it.
      { [ -n "$c" ] && wait_ready "$c" "$e" && close_database "$c" "$e"; } || c=""
      rm -f "$STATE/runs/$RUN.closed"
    fi
    if [ -n "$c" ] && still_locked "$c" && import_once "$c" "$e" "$before" && still_locked "$c"; then
      open_database "$c" "$e" "$LOCK" "$KEPT"; code=$?
      if [ $code != 1 ]; then
        [ -z "$home" ] || rm -f "$home/blocked"
        # Its data is in the database again: this copy may go one day.
        mv -f "$before" "$STATE/exports/put-back-\${before##*/before-restore-}"
        opened $code "$s"; keep_export "$f"; warn swarm_import_failed "$s"; return 0
      fi
    fi
  fi
  keep_export "$f"; : > "$SEC/database_closed"
  warn swarm_database_closed "$s"
}
# Fresh database files plus the import of the export; the copied files come back when that fails.
import_container() { # container, engine, export file, its size
  local c="$1" e="$2" f="$3" n d command; n="$(cname "$c")"
  if is_task "$c"; then import_task "$c" "$e" "$f" "\${4:-}"; return 0; fi
  if ! command="$(engine_command IMPORT "$e")" || ! complete_export "$e" "$f" "\${4:-}"; then log "The export of $n is not complete"; keep_export "$f"; warn import_failed "$n"; return 0; fi
  d="$(data_dir "$c" "$e")"
  log "Importing the $e databases of $n"
  docker stop -t 60 "$c" > /dev/null 2>&1
  if [ -n "$d" ] && [ -d "$d" ]; then
    rm -rf "$d.decabill-copy"; mkdir "$d.decabill-copy"
    find "$d" -mindepth 1 -maxdepth 1 -exec mv -t "$d.decabill-copy" -- {} +
  fi
  docker start "$c" > /dev/null 2>&1; : > "$f.err"
  if wait_ready "$c" "$e" && { strip_login "$e" < "$f" | noted "$f.err" docker exec -i "$c" sh -c "$command" > /dev/null; piped "\${PIPESTATUS[@]}"; }; then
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
# Applications of the store expect the network of its shared web entry, which a new server does not have yet. With these
# labels the web entry takes it over when the store installs it.
web_network() {
  grep -qF ${INGRESS_NETWORK_NAME} "$STATE/tmp/compose.log" && ! docker network inspect ${INGRESS_NETWORK_NAME} > /dev/null 2>&1 &&
    docker network create --label com.docker.compose.project=as-ingress --label com.docker.compose.network=ingress ${INGRESS_NETWORK_NAME} > /dev/null 2>&1
}
start_project() { # project, folder, files
  local p="$1" d="$2" list="$3" id engine container project file service volume size c
  if ! { compose "$p" "$d" "$list" up --no-start > "$STATE/tmp/compose.log" 2>&1 ||
    { web_network && compose "$p" "$d" "$list" up --no-start > "$STATE/tmp/compose.log" 2>&1; }; }; then
    tail -n 5 "$STATE/tmp/compose.log" | cut -c1-300; warn project_not_started "$p"
    while IFS='|' read -r id engine container project file service volume size; do
      [ "$project" = "$p" ] && [ -f "$EXPORTS/$file" ] || continue
      keep_export "$EXPORTS/$file"; log "The export of $container was not imported and stays in $STATE/exports/$file"
    done < "$EXPORTS/list"
    return 0
  fi
  while IFS='|' read -r id engine container project file service volume size; do
    [ "$project" = "$p" ] && [ -f "$EXPORTS/$file" ] || continue
    c="$(docker ps -aq --no-trunc --filter "name=^/$container$" | head -n 1)"
    if [ -n "$c" ]; then import_container "$c" "$engine" "$EXPORTS/$file" "$size"; else warn import_failed "$container"; fi
  done < "$EXPORTS/list"
  if ! up_project "$p" "$d" "$list"; then
    tail -n 5 "$STATE/tmp/compose.log" | cut -c1-300; warn project_not_started "$p"
    log "The project $p is restored, but not all of it started. Remove the reason above, then start it: docker compose -p $p start"
  fi
}
# A container whose file was a folder meanwhile keeps the wrong mount point: only a new one starts. No other container is
# replaced, it would lose what it has written outside its volumes.
up_project() { # project, folder, files
  local c service renewed=" "
  while ! compose "$1" "$2" "$3" up -d > "$STATE/tmp/compose.log" 2>&1; do
    wrong_mount < "$STATE/tmp/compose.log" || return 1
    service=""
    for c in $(project_containers "$1" -aq); do
      docker inspect -f '{{.State.Error}}' "$c" 2> /dev/null | wrong_mount || continue
      service="$(clabel "$c" com.docker.compose.service)"
      case "$renewed" in *" $service "*) service="" ;; esac
      [ -z "$service" ] || break
    done
    # Once per service, whatever the reason is that it fails again.
    [ -n "$service" ] || return 1
    renewed="$renewed$service "
    log "Renewing the container of $service in $1: it was made for a folder where a file is now, or the other way round"
    compose "$1" "$2" "$3" up -d --force-recreate --no-deps "$service" > "$STATE/tmp/compose.log" 2>&1 || wrong_mount < "$STATE/tmp/compose.log" || return 1
  done
}
wrong_mount() { grep -qiE 'mount a directory onto a file|mount.*: not a directory'; }`;
}

function buildExportRoomScript(): string {
  return `# Space that exports may take: a container decides how much it sends, and a full disk would stop the entire server.
export_room() { # folder
  local total free reserve; read -r total free < <(df -B1 --output=size,avail "$1" 2> /dev/null | tail -n 1)
  reserve=$((\${total:-0} / 20)); [ $reserve -le 1073741824 ] || reserve=1073741824
  free=$((\${free:-0} - reserve)); [ $free -gt 0 ] || free=0
  echo $free
}`;
}

function buildExportsScript(input: RestoreScriptInput): string {
  const rows = input.dumps.map((dump) =>
    [
      dump.snapshotId,
      dump.engine,
      dump.container ?? '',
      dump.project ?? '',
      dump.file,
      dump.service ?? '',
      dump.volume ?? '',
      dump.size ?? '',
    ].join('|'),
  );

  return `EXPORTS="$STATE/tmp/$RUN"; mkdir -p "$EXPORTS"
printf '%s\\n' ${quoteLines(rows)} | grep -v '^$' > "$EXPORTS/list"
fetch_exports() { # folder, the same as "writing" shows it
  local id engine container project file service volume size limit code to="\${2:-$1}"
  while IFS='|' read -r id engine container project file service volume size; do
    log "Fetching the export $file"
    limit="$(export_room "$1")"
    guarded rm -f -- "$to/$file"
    r dump "$id" "/$file" 2> "$SEC/err" | head -c $((limit + 1)) | guarded tee -- "$to/$file" > /dev/null
    code=("\${PIPESTATUS[@]}")
    if [ "$(guarded stat -c %s -- "$to/$file" 2> /dev/null || echo 0)" -gt "$limit" ]; then guarded rm -f -- "$to/$file"; die ${backupExitCode('no_space')} "there is too little disk space for the export $file"; fi
    piped "\${code[@]}" || target_error "$SEC/err" ${backupExitCode('restore_failed')} "a database export could not be read"
  done < "$EXPORTS/list"
}`;
}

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

/**
 * `refuse_swarm_use [undo]`: ends the restore while running swarm tasks use one of the folders in `$SEC/writes`. They
 * cannot be stopped from here, and files must not change below a running application.
 */
function buildSwarmUseScript(): string {
  return `# Start of the last half minute, or of the first write: "swarm_users" counts what was started or ended since then.
since() { local s; s=$(($(date +%s) - 30)); if [ "\${WROTE:-$s}" -lt "$s" ]; then s=$WROTE; fi; echo "$s"; }
# Services of tasks here that work in, above or below the folders: "1|name" runs, "0|name" was started or ended just now or since writing began.
swarm_users() {
  local volumes since c live status created ended kind rw name src t
  volumes="$(volumes_root)"; since="$(since)"
  docker ps -aq --no-trunc --filter label=com.docker.swarm.task.id 2> /dev/null | while read -r c; do
    live=1
    IFS='|' read -r status created ended < <(docker inspect -f '{{.State.Status}}|{{.Created}}|{{.State.FinishedAt}}' "$c" 2> /dev/null)
    case "$status" in
      running|paused|restarting) ;;
      # A service that fails again and again has no running task between two attempts.
      *) live=0; for t in "$created" "$ended"; do [ "$(date -d "$t" +%s 2> /dev/null || echo 0)" -lt "$since" ] || live=2; done
         [ $live = 2 ] || continue; live=0 ;;
    esac
    mount_rows "$c" | while IFS='|' read -r kind rw name src; do
      # Folders that are only read are left alone, a volume in use never is.
      case "$kind:$rw" in volume:*|bind:true) ;; *) continue ;; esac
      # Attempts to start on a locked volume fail and change nothing.
      if [ $live = 0 ] && [ "$kind" = volume ] && [ -n "$(volume_home "$name")" ]; then continue; fi
      printf '%s\\n' "$src"
      # A volume can stand for a folder elsewhere.
      if [ "$kind" = volume ]; then volume_dir "$name"; docker volume inspect -f '{{index .Options "device"}}' "$name" 2> /dev/null | grep '^/'; fi
    done | while IFS= read -r src; do
      # The root folder becomes empty first: bash does not match "\${x%/}"/* when nothing is left of it.
      src="$(where "$src")"; src="\${src%/}"
      # Monitoring and management tools mount the whole server or all volumes: that is no use of this data.
      case "$volumes" in "$src"/*) continue ;; esac
      while IFS= read -r t; do
        t="$(where "$t")"; t="\${t%/}"
        case "$t/" in "$src"/*) printf '%s|%s\\n' $live "$(task_service "$c")"; break ;; esac
        case "$src/" in "$t"/*) printf '%s|%s\\n' $live "$(task_service "$c")"; break ;; esac
      done < "$SEC/writes"
    done
  done | sort -u
}
refuse_silent() { # network drives whose server is gone: writing there would never end
  local p; while IFS= read -r p; do if on_dead "$p"; then die ${backupExitCode('restore_failed')} "$p is on a drive that does not answer"; fi; done < "$SEC/writes"
}
settle_swarm() { # tasks of a service that was just scaled to 0 are over soon, those of a failing one come again
  local i; for i in $(seq 1 18); do swarm_users > "$SEC/users"; { [ -s "$SEC/users" ] && ! grep -q '^1' "$SEC/users"; } || return 0; sleep 5; done
}
refuse_swarm_use() { # function that puts things back
  local s; swarm_users > "$SEC/users"
  [ -s "$SEC/users" ] || return 0
  if [ -n "\${1:-}" ]; then "$1"; fi
  while read -r s; do warn swarm_task_running "$s"; done < <(cut -d'|' -f2- "$SEC/users" | sort -u)
  die ${backupExitCode('swarm_task_running')} "swarm tasks use this data: scale their services to 0 and restore again"
}`;
}

/**
 * Splits the selected paths: folders above Docker's swarm state (membership, keys) are restored without it, everything
 * else goes to `$SEC/include`. Expects `$SEC/paths` and `$SEC/patterns` (line by line the same entries) and `DEST`.
 */
function buildSwarmStateScript(): string {
  return `data_root() { grep -o '"data-root"[[:space:]]*:[[:space:]]*"[^"]*"' "$1" 2> /dev/null | head -n 1 | cut -d'"' -f4; }
r dump "$SNAP" /etc/docker/daemon.json > "$SEC/daemon.json" 2> /dev/null
for d in "$(docker info -f '{{.DockerRootDir}}' 2> /dev/null)" "$(data_root /etc/docker/daemon.json)" "$(data_root "$SEC/daemon.json")" /var/lib/docker; do
  [ -z "$d" ] || printf '%s/swarm\\n' "$(where "$d")"
done | sort -u > "$SEC/states"
: > "$SEC/around"; : > "$SEC/inside"
while IFS= read -r p && IFS= read -r pattern <&5; do
  to="$(real_path "\${DEST%/}$p")"; to="\${to%/}"; above=0
  # A link at the end is replaced, one above decides where root writes.
  full="\${DEST%/}$p"
  if astray "\${full%/*}"; then die ${backupExitCode('restore_failed')} "$p $ASTRAY: choose another folder"; fi
  # Checked before as text; only here links show where it really goes.
  if system_path "\${to:-/}"; then die ${backupExitCode('restore_failed')} "$p leads to a system folder: choose another folder"; fi
  case "$to" in "$VOLUMES"/*)
    # The lock gives the data another name meanwhile.
    d="\${to#"$VOLUMES"/}"; d="\${d%%/*}"
    [ "$to" = "$p" ] || die ${backupExitCode('restore_failed')} "$p leads to a locked volume"
    printf '%s|%s\\n' "$d" "\${pattern#"$VOLUMES/$d/data"}" >> "$SEC/inside"; continue ;;
  esac
  while IFS= read -r d; do
    case "$to/" in "$d"/*) die ${backupExitCode('restore_failed')} "$to belongs to the Docker swarm of this server and cannot be restored" ;; esac
    case "$d" in "$to"/*) above=1 ;; esac
  done < "$SEC/states"
  if [ $above = 1 ] && astray "$full"; then die ${backupExitCode('restore_failed')} "$p $ASTRAY: choose another folder"; fi
  if [ $above = 1 ]; then printf '%s\\n' "$p" >> "$SEC/around"; else take_path "$p" "$pattern" || die ${backupExitCode('restore_failed')} "$p $ASTRAY: choose another folder"; fi
done < "$SEC/paths" 5< "$SEC/patterns"
restore_inside_volumes() {
  local id
  while IFS= read -r id; do
    grep "^$id|" "$SEC/inside" | cut -d'|' -f2- > "$SEC/entries"
    if astray "$VOLUMES/$id/restoring"; then failed; fi
    writing "$ARRIVED" rr "$SNAP:$VOLUMES/$id/data" --target "$VIEW$ARRIVED" --include-file "$SEC/entries" -q > /dev/null || failed
    FOUND=1
  done < <(cut -d'|' -f1 "$SEC/inside" | sort -u)
}
restore_around_swarm() {
  local p to d
  while IFS= read -r p; do
    if astray "\${DEST%/}$p"; then die ${backupExitCode('restore_failed')} "$p $ASTRAY: choose another folder"; fi
    to="\${ARRIVED%/}"
    while IFS= read -r d; do
      case "$d" in "$to"/*) printf '%s\\n' "\${d#"$to"}" | sed 's/[][\\\\*?]/\\\\&/g; s/\\$/$$/g' ;; esac
    done < "$SEC/states" > "$SEC/without"
    log "Restoring $p without the Docker swarm state"
    writing "$to/" guarded mkdir -p -- "$VIEW$to/"
    writing "$to/" rr "$SNAP:$p" --target "$VIEW$to/" --exclude-file "$SEC/without" -q > /dev/null || failed
    [ "$p" = / ] || writing "$to/" dir_attributes "$p" "$VIEW$to/"
    FOUND=1
  done < "$SEC/around"
}`;
}

function volumeRows(volumes: readonly BackupVolumeRef[]): string {
  return quoteLines(volumes.map((volume) => `${volume.name}|${volume.mountpoint}|${volume.id ?? ''}`));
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
${buildRestoreLockedVolumeScript()}
printf '%s\\n' ${projectRows(input.projects)} | grep -v '^$' > "$SEC/projects"
printf '%s\\n' ${volumeRows(input.volumes)} | grep -v '^$' > "$SEC/volumes"
${buildCreateVolumeScript(input.volumes)}
# Where the data of a locked volume goes: to the path it stands for here, else to the one in the backup.
locked_path() { local d; for d in data restoring; do if [ -L "$VOLUMES/$1/$d" ]; then target "$VOLUMES/$1/$d"; return; fi; done; if [ -d "$VOLUMES/$1/data" ]; then printf '%s\\n' "$VOLUMES/$1/data"; else case "$2" in "$VOLUMES"/*) printf '%s\\n' "$VOLUMES/$1/data" ;; *) where "$2" ;; esac; fi; }
# The paths were checked as text; a link on this server may lead somewhere else.
refuse_moved() { # path, function that puts things back, what must be free of such links (default: the folder it lies in)
  local to; to="$(real_path "$1")"
  if astray "\${3:-\${1%/*}}"; then "\${2:-:}"; die ${backupExitCode('restore_failed')} "$1 $ASTRAY"; fi
  if [ "$to" = "$1" ]; then case "$to/" in "$STATE"/*|"$TOOLS"/*) ;; *) return 0 ;; esac; else system_path "$to" || return 0; fi
  "\${2:-:}"; die ${backupExitCode('restore_failed')} "$1 leads to a system folder"
}
while IFS='|' read -r v mp id; do
  if volume_astray "$v" || { [ -n "$id" ] && [ ! -d "$VOLUMES/$id" ] && astray "$mp"; }; then die ${backupExitCode('restore_failed')} "the volume $v $ASTRAY" >&2; fi
  # Not there yet: Docker answers with an empty line, which would stand for the entire server.
  if [ -z "$id" ]; then volume_dir "$v" | grep '^/'; continue; fi
  # Docker silently uses a plain volume of this name and ignores the lock.
  if docker volume inspect "$v" > /dev/null 2>&1 && [ "$(docker volume inspect -f '{{index .Options "device"}}' "$v")" != "$VOLUMES/$id/mount" ]; then
    die ${backupExitCode('volume_conflict')} "the volume $v exists on this server without its lock" >&2
  fi
  to="$(locked_path "$id" "$mp")"
  case "$to" in "$VOLUMES"/*) ;; *) if system_volume "$to"; then die ${backupExitCode('restore_failed')} "the volume $v leads to a system folder" >&2; fi ;; esac
  printf '%s\\n' "$VOLUMES/$id" "$to"
done < "$SEC/volumes" > "$SEC/writes"
printf '%s\\n' ${quoteLines([...input.projects.map((project) => project.directory), ...extraPaths])} | grep -v '^$' >> "$SEC/writes"
${buildSwarmUseScript()}
refuse_silent
settle_swarm
refuse_swarm_use
# What can be refused is refused before anything stops.
while IFS='|' read -r p d files; do refuse_moved "$d" : "$d"; done < "$SEC/projects"
printf '%s\\n' ${quoteLines(extraPaths)} | grep -v '^$' > "$SEC/extra"
while IFS= read -r p; do refuse_moved "$p"; done < "$SEC/extra"
if [ $OVERWRITE = 0 ]; then
  while IFS='|' read -r p d files; do
    if [ -n "$(project_containers "$p" -aq)" ] || [ -n "$(ls -A "$d" 2> /dev/null)" ]; then die ${backupExitCode('project_exists')} "the project $p already exists on this server"; fi
  done < "$SEC/projects"
  while IFS='|' read -r v mp id; do
    if [ -n "$id" ]; then [ -n "$(ls -A "$(locked_path "$id" "$mp")" 2> /dev/null)" ] || continue; elif ! docker volume inspect "$v" > /dev/null 2>&1; then continue; fi
    die ${backupExitCode('project_exists')} "the volume $v already exists on this server"
  done < "$SEC/volumes"
fi
${input.importDatabases ? 'fetch_exports "$EXPORTS"' : ''}
while IFS='|' read -r v mp id; do
  [ -n "$(node_type "$mp")" ] || die ${backupExitCode('restore_failed')} "the volume $v cannot be read from the backup"
done < "$SEC/volumes"
: > "$SEC/restart"; : > "$SEC/stopped_projects"; : > "$SEC/pending"; CHANGED=0
# Until the first write these containers start again even when this script is killed, see \`buildBackupRecoverScript\`.
STOPPED="$STATE/runs/$RUN.stopped"
# After it they stay stopped. When this script is killed, \`settle\` cannot say so: the status script reads it from here.
note_left() {
  local p
  { while IFS= read -r p; do printf 'project_stopped:%s\\n' "$p"; done < "$SEC/pending"
    while IFS= read -r p; do printf 'container_not_started:%s\\n' "$(cname "$p")"; done < <(sort -u "$SEC/restart")
  } > "$STATE/runs/$RUN.left.new"; mv -f "$STATE/runs/$RUN.left.new" "$STATE/runs/$RUN.left"
}
restart_all() {
  sort -u "$SEC/restart" | while read -r c; do docker start "$c" > /dev/null 2>&1 || warn container_not_started "$(cname "$c")"; done; : > "$SEC/restart"
  [ $CHANGED = 0 ] || note_left
}
# As long as nothing was changed, the stopped projects can go on as well.
undo_stops() { give_back; if [ $CHANGED = 0 ]; then cat "$SEC/stopped_projects" >> "$SEC/restart"; : > "$SEC/pending"; fi; restart_all; rm -f "$STOPPED"; }
settle() { # at the end of this script, whatever ended it: a stopped project goes on, or the customer hears about it
  local p
  if [ $CHANGED = 0 ]; then [ ! -e "$STOPPED" ] || undo_stops; return 0; fi
  rm -f "$STATE/runs/$RUN.left"
  while IFS= read -r p; do
    log "The project $p stays stopped, because its files are restored only partly. Restore it again, or start it as it is: docker compose -p $p start"
    warn project_stopped "$p"
  done < "$SEC/pending"
  while IFS= read -r p; do warn container_not_started "$(cname "$p")"; done < <(sort -u "$SEC/restart")
}
while IFS='|' read -r p d files; do
  log "Stopping the project $p"
  for c in $(project_containers "$p" -q); do
    printf '%s\\n' "$c" | tee -a "$STOPPED" >> "$SEC/stopped_projects"; grep -qxF -- "$p" "$SEC/pending" || printf '%s\\n' "$p" >> "$SEC/pending"
    docker stop -t 60 "$c" > /dev/null 2>&1
  done
done < "$SEC/projects"
while IFS='|' read -r v mp id; do
  docker ps -q --no-trunc --filter "volume=$v" | while read -r c; do is_task "$c" && continue; printf '%s\\n' "$c" | tee -a "$STOPPED" >> "$SEC/restart"; docker stop -t 60 "$c" > /dev/null 2>&1; done
done < "$SEC/volumes"
# The first write. Locked volumes that belong to these folders cannot be given back any more.
changing() { WROTE="\${WROTE:-$(date +%s)}"; CHANGED=1; rm -f "$STOPPED"; if [ -s "$SEC/touched" ]; then begin_writing; fi; note_left; }
restore_dir() { # path in the backup, folder on the server
  if astray "$2"; then echo "$2 $ASTRAY" > "$SEC/err"; return 1; fi
  writing "$ARRIVED" fill_folder "$1" "$ARRIVED"
}
# All locks first: a service with several volumes starts when the last one is complete.
while IFS='|' read -r v mp id; do
  [ -n "$id" ] || continue
  lock_volume "$id" "$mp" || { undo_stops; die ${backupExitCode('restore_failed')} "the volume $v could not be locked"; }
  refuse_swarm_use undo_stops
  if in_use "$v"; then undo_stops; die ${VOLUME_IN_USE_EXIT} "the volume $v is still in use"; fi
done < "$SEC/volumes"
lock_touched undo_stops
while IFS='|' read -r v mp id; do
  [ -z "$id" ] || continue
  log "Restoring the volume $v"
  docker volume inspect "$v" > /dev/null 2>&1 || create_volume "$v" || failed
  to="$(volume_dir "$v")"
  [ -n "$to" ] || failed
  if [ "$to" != "$(volume_point "$v")" ] && system_volume "$(where "$to")"; then undo_stops; die ${backupExitCode('restore_failed')} "the volume $v leads to a system folder"; fi
  # A task may have started since the first look.
  printf '%s\\n' "$to" >> "$SEC/writes"
  refuse_swarm_use undo_stops
  changing
  restore_dir "$mp" "$to" || { restart_all; failed; }
  refuse_swarm_use undo_stops
done < "$SEC/volumes"
while IFS='|' read -r p d files; do
  refuse_moved "$d" undo_stops "$d"
  refuse_swarm_use undo_stops
  changing
  log "Restoring the project $p"
  restore_dir "$d" "$d" || failed
  refuse_swarm_use undo_stops
done < "$SEC/projects"
printf '%s\\n' ${quoteLines(extraPaths.map(escapeResticPattern))} | grep -v '^$' > "$SEC/patterns"
if [ -s "$SEC/extra" ]; then
  take_into /
  while IFS= read -r p && IFS= read -r pattern <&5; do
    refuse_moved "$p" undo_stops
    take_path "$p" "$pattern" || { undo_stops; die ${backupExitCode('restore_failed')} "$p $ASTRAY"; }
  done < "$SEC/extra" 5< "$SEC/patterns"
  refuse_swarm_use undo_stops
  changing
  restore_taken || failed
  refuse_swarm_use undo_stops
fi
open_touched || failed
while IFS='|' read -r v mp id; do
  [ -n "$id" ] || continue
  log "Restoring the volume $v"
  changing
  fill_volume "$mp" "$id" || { restart_all; failed; }
done < "$SEC/volumes"
while IFS='|' read -r p d files; do
  log "Starting the project $p"
  start_project "$p" "$d" "$files"
  grep -vxF -- "$p" "$SEC/pending" > "$SEC/pending.new"; mv -f "$SEC/pending.new" "$SEC/pending"; note_left
done < "$SEC/projects"
${
  input.scope === 'volumes' && input.importDatabases
    ? `: > "$SEC/imported"
# The database, not the container: the swarm may replace that one during the import.
database_of() { # container, service, volume
  if [ -n "$3" ]; then printf 'volume %s' "$3"; elif [ -n "$2" ]; then printf 'task %s' "$(cname "$1" | sed 's/\\.[^.]*$//')"; else printf 'container %s' "$1"; fi
}
# First the exports whose slot of the service runs here, then the others. A database takes only one of them.
for slot in same any; do
  while IFS='|' read -r id engine container project file service volume size; do
    [ -f "$EXPORTS/$file" ] || continue
    c="$(find_container "$container" "$service" "$volume")"
    if [ $slot = same ] && [ -n "$service" ] && [ -n "$c" ]; then case "$(cname "$c")" in "\${container%.*}".*) ;; *) continue ;; esac; fi
    if [ -n "$c" ] && ! grep -qxF -- "$(database_of "$c" "$service" "$volume")" "$SEC/imported"; then
      printf '%s\\n' "$(database_of "$c" "$service" "$volume")" >> "$SEC/imported"
      import_container "$c" "$engine" "$EXPORTS/$file" "$size"
    elif [ -n "$service" ]; then
      keep_export "$EXPORTS/$file"; warn swarm_service_not_running "$service"
    else
      keep_export "$EXPORTS/$file"; warn import_failed "$container"
    fi
  done < "$EXPORTS/list"
done`
    : ''
}
restart_all
if [ -e "$SEC/database_closed" ]; then die ${backupExitCode('database_closed')} "a database could not be imported and stays closed: scale its service to 0 and restore its volume again"; fi
log "Restore finished"
exit 0`;
}

/** Runs once after the restart of a server restore: starts the projects, imports the exports, reports the result. */
export function buildRestoreFinishScript(input: RestoreScriptInput): string {
  return `RUN=${input.runId}
${buildBackupPrelude()}
rmdir "$SEC" 2> /dev/null
exec >> "$STATE/runs/$RUN.log" 2>&1
# Decabill starts no backup until this has reported; the lock keeps one out that starts anyway.
exec 8>${BACKUP_LOCK_PATH}; flock -w 600 8 || log "Another task holds the lock of this server"
DONE=""
finish() {
  # Another restart in the middle: this unit stays enabled and begins again. Exports that were imported are gone by then.
  if [ -z "$DONE" ] && [ "$(systemctl is-system-running 2> /dev/null)" = stopping ]; then log "The server restarts, this goes on afterwards"; return 0; fi
  # A script that was stopped shows the code of its last command, which may be 0.
  [ -n "$DONE" ] || [ "$1" != 0 ] || set -- 1
  [ -f "$STATE/runs/$RUN.finished" ] || echo "$1" > "$STATE/runs/$RUN.finished"
  systemctl disable ${BACKUP_FINISH_UNIT} > /dev/null 2>&1
  rm -f /etc/systemd/system/${BACKUP_FINISH_UNIT} "$STATE/finish.sh"; rm -rf "$STATE/tmp/$RUN"
  systemctl daemon-reload
}
trap 'finish $?' EXIT
log "The server started again"
${buildBackupDockerScript()}
${buildBackupWatchScript()}
EXPORTS="$STATE/tmp/$RUN"
${buildImportScript()}
while IFS='|' read -r id engine container project file service volume size; do
  [ -z "$container" ] && [ -f "$EXPORTS/$file" ] || continue
  log "Importing the $engine databases of the server"
  : > "$EXPORTS/err"
  complete_export "$engine" "$EXPORTS/$file" "$size" && case "$engine" in
    postgres) for i in $(seq 1 60); do runuser -u postgres -- pg_isready -q && break; sleep 2; done; (cd / && runuser -u postgres -- psql -q -o /dev/null -d postgres) < "$EXPORTS/$file" > /dev/null 2> "$EXPORTS/err" ;;
    mysql) D="$(command -v mariadb || command -v mysql)"; for i in $(seq 1 60); do "$D" -e 'SELECT 1' > /dev/null 2>&1 && break; sleep 2; done; "$D" < "$EXPORTS/$file" > /dev/null 2> "$EXPORTS/err" ;;
    mongodb) sleep 10; mongorestore --quiet --archive --drop < "$EXPORTS/$file" > /dev/null 2> "$EXPORTS/err" ;;
  esac || { tail -n 3 "$EXPORTS/err" | cut -c1-300; mkdir -p "$STATE/exports"; mv -f "$EXPORTS/$file" "$STATE/exports/"; warn import_failed "$engine"; }
done < "$EXPORTS/list"
# The server comes back without its swarm: exports of its services wait for the stack to be deployed again.
while IFS='|' read -r id engine container project file service volume size; do
  [ -n "$service" ] && [ -f "$EXPORTS/$file" ] || continue
  keep_export "$EXPORTS/$file"; warn swarm_service_not_running "$service"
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
DONE=1
exit 0`;
}

function buildServerRestoreBody(input: RestoreScriptInput): string {
  const os = input.os ?? { id: '', version: '', arch: '' };
  const finish = gzipSync(`set -o pipefail\n${buildRestoreFinishScript(input)}\n`, { level: 9 }).toString('base64');
  const etcExcludes = RESTORE_PROTECTED_ETC.map((entry) => `/${entry}`);
  const usrExcludes = RESTORE_PROTECTED_USR.map((entry) => `/${entry}`);

  return `. /etc/os-release
if [ "\${ID:-}" != ${quoteExact(os.id)} ] || [ "\${VERSION_ID:-}" != ${quoteExact(os.version)} ] || [ "$(uname -m)" != ${quoteExact(os.arch)} ]; then
  die ${backupExitCode('os_mismatch')} "this server runs \${ID:-} \${VERSION_ID:-} ($(uname -m)), the backup is from ${[os.id, os.version, os.arch].map((value) => value.replace(/[^A-Za-z0-9._-]/g, '')).join(' ')}"
fi
data_root() { grep -o '"data-root"[[:space:]]*:[[:space:]]*"[^"]*"' "$1/etc/docker/daemon.json" 2> /dev/null | head -n 1 | cut -d'"' -f4; }
in_swarm() {
  local d
  if has_docker; then
    case "$(docker info -f '{{.Swarm.LocalNodeState}}' 2> /dev/null)" in ''|inactive) return 1 ;; *) return 0 ;; esac
  fi
  d="$(data_root "")"; [ -e "\${d:-/var/lib/docker}/swarm/docker-state.json" ]
}
refuse_swarm_member() { if in_swarm; then die ${backupExitCode('swarm_member')} "this server is a member of a Docker swarm: remove it from the swarm first"; fi; }
refuse_swarm_member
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

# Reading the system takes a while.
if in_swarm; then rm -rf "$STAGE"; refuse_swarm_member; fi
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
# The backed-up server may keep Docker's data elsewhere: its node identity in a swarm must not come back.
D="$(data_root "$STAGE")"; printf '%s/swarm\\n' "\${D:-/var/lib/docker}" >> "$SEC/keep"
systemctl stop docker.socket docker containerd postgresql mariadb mysql mysqld mongod nginx apache2 httpd php-fpm redis redis-server cron crond unattended-upgrades > /dev/null 2>&1

STARTED=1
log "Restoring the data"
rr "$SNAP" --target / --delete --exclude-file "$SEC/keep" -q > /dev/null
CODE=$?
if [ $CODE != 0 ]; then tail -n 10 "$SEC/err" | cut -c1-300; warn files_not_restored "$(grep -c . "$SEC/err")"; fi
# Everything of Decabill stays as it is on this server, so the locked volumes come back one by one.
printf '%s\\n' ${volumeRows(input.volumes)} | grep -v '^$' > "$SEC/volumes"
${buildRestoreLockedVolumeScript()}
while IFS='|' read -r v mp id; do
  log "Restoring the volume $v"
  lock_volume "$id" "$mp" && fill_volume "$mp" "$id" || warn volume_not_restored "$v"
done < "$SEC/volumes"
# Attached disks usually lie there: they stay as they are, their files can be restored on their own.
for d in /mnt /media; do
  if [ -n "$(r ls --json "$SNAP" "$d" 2> /dev/null | grep -m 1 '"type":"file"')" ]; then warn mounts_not_restored "$d"; fi
done
printf '%s\\n' ${quoteLines(etcExcludes)} > "$SEC/keep_etc"
printf '%s\\n' ${quoteLines(usrExcludes)} > "$SEC/keep_usr"
printf '/modules\\n/firmware\\n' > "$SEC/keep_lib"
: > "$SEC/keep_other"
mkdir -p "$STATE"
printf '%s' ${quoteExact(finish)} | base64 -d | gzip -dc > "$STATE/finish.sh" || failed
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
TimeoutStartSec=4200
KillMode=mixed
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
