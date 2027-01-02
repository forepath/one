import { INGRESS_NETWORK_NAME } from '@forepath/decabill/shared/util-app-store';

import {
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
  RESTORE_LOGIN,
} from '../../constants/backup-container-commands.constants';
import { RESTORING_REASON } from '../../constants/backup-volumes.constants';

import { buildSafetyCopiesScript } from './backup-cleanup-script.utils';
import { buildEngineCommands } from './backup-shell.utils';

/** Database import and container helpers, used by the restore itself and after the restart of a server restore. */
export function buildImportScript(): string {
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
