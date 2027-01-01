import {
  BACKUP_CACHE_DIR,
  BACKUP_LOCK_PATH,
  BACKUP_SECRETS_DIR,
  BACKUP_STATE_DIR,
  BACKUP_TOOLS_DIR,
  backupExitCode,
} from '../constants/backup-manager.constants';

import { buildLinkGuardScript } from './backup-links.utils';
import { buildBackupVolumeScript } from './backup-volume.utils';

/**
 * Exact shell literal. The shared `shellSingleQuote` joins lines and trims, which would break lists (one entry per
 * line), private keys and passwords.
 */
export function quoteExact(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Shell literal with one entry per line. */
export function quoteLines(values: readonly string[]): string {
  return quoteExact(values.join('\n'));
}

/** Shell building blocks shared by the host scripts (backup, restore, connection test, browsing, cleanup). */

/**
 * `log`, `emit` (one result line: key and base64 fields) and the working folders. Expects `RUN`.
 *
 * `noted <file> <command>`: adds the messages of a command to a file in the memory of the server, but not without end:
 * they can come from a container. What is left out counts as an error for those who look for some. `piped` takes the exit
 * codes of a pipe; no other check of a pipe is safe while its end may stop reading early (`grep -q`, `head`).
 */
export function buildBackupPrelude(): string {
  return `export LC_ALL=C HOME=/root
umask 077
STATE=${BACKUP_STATE_DIR}
TOOLS=${BACKUP_TOOLS_DIR}/bin
SEC=${BACKUP_SECRETS_DIR}/$RUN
OUT=$STATE/runs/$RUN.result
mkdir -p "$STATE/runs" "$SEC"
log() { printf '%s %s\\n' "$(date -u +%FT%TZ)" "$*"; }
emit() { local l="@$1" v; shift; for v in "$@"; do l="$l :$(printf '%s' "$v" | base64 -w0)"; done; printf '%s\\n' "$l" >> "$OUT"; }
warn() { log "WARNING: $1 $2"; emit warning "$1:$2"; }
die() { log "ERROR: $2"; exit "$1"; }
limited() { head -c "\${NOTED_MAX:-1048576}"; [ "$(head -c 1 | wc -c)" = 0 ] || { printf '\\nERROR: more messages were left out\\n'; cat > /dev/null; }; }
noted() { local file="$1" code; shift; { "$@" 2>&1 >&3 3>&- | limited >> "$file"; code=\${PIPESTATUS[0]}; } 3>&1; return "$code"; }
piped() { local code; for code in "$@"; do [ "$code" = 0 ] || return 1; done; }`;
}

/**
 * Waits for the server-wide lock (file descriptor 8, released on exit). What a killed restore left closed is opened first:
 * its watcher may not have come to that yet, and must not do it in the middle of the next restore. An undo script that was
 * cut off itself stays for the next run.
 */
export function buildBackupLockScript(waitSeconds = 60): string {
  return `exec 8>${BACKUP_LOCK_PATH}
flock -w ${waitSeconds} 8 || die ${backupExitCode('server_busy')} "another backup or restore runs on this server"
for u in "$STATE"/runs/*.undo; do if [ -e "\${u%.undo}.closed" ] || [ -e "\${u%.undo}.held" ]; then UNDO_LOCKED=1 bash "$u" > /dev/null 2>&1; [ -e "\${u%.undo}.closed" ] || [ -e "\${u%.undo}.held" ] || rm -f "$u"; fi; done`;
}

/**
 * Loads the credentials of `$SEC/env` and defines `r` (restic), `rc` (rclone), `target_error` (exits with the reason
 * of a failed access, from the message file) and `open_set`.
 */
export function buildBackupToolsScript(): string {
  return `[ -x "$TOOLS/restic" ] && [ -x "$TOOLS/rclone" ] || die ${backupExitCode('tools_missing')} "the backup tools are not installed"
[ -f "$SEC/env" ] || die ${backupExitCode('backup_failed')} "no connection details"
. "$SEC/env"
rm -f "$SEC/env"
obscure() { printf '%s' "$1" | "$TOOLS/rclone" obscure -; }
if [ -n "\${T_PASS_PLAIN:-}" ]; then RCLONE_CONFIG_T_PASS="$(obscure "$T_PASS_PLAIN")"; export RCLONE_CONFIG_T_PASS; fi
if [ -n "\${T_KEY:-}" ]; then
  printf '%s\\n' "$T_KEY" > "$SEC/key"; export RCLONE_CONFIG_T_KEY_FILE="$SEC/key"
  if [ -n "\${T_KEY_PASS_PLAIN:-}" ]; then RCLONE_CONFIG_T_KEY_FILE_PASS="$(obscure "$T_KEY_PASS_PLAIN")"; export RCLONE_CONFIG_T_KEY_FILE_PASS; fi
fi
# Only the types of the stored keys are negotiated (in the order of rclone): a server that also has other types would
# otherwise show one that is not stored, which looks like a changed key. Without a common type the access is refused.
host_key_algorithms() { awk '{ t[$1] = 1 } END {
  n = split("ecdsa-sha2-nistp256 ecdsa-sha2-nistp384 ecdsa-sha2-nistp521 ssh-rsa ssh-dss ssh-ed25519", o, " ")
  for (i = 1; i <= n; i++) if (o[i] in t) { l = l s (o[i] == "ssh-rsa" ? "rsa-sha2-256 rsa-sha2-512 ssh-rsa" : o[i]); s = " "; delete t[o[i]] }
  for (k in t) if (k != "") { l = l s k; s = " " }
  print l }'; }
if [ "\${RCLONE_CONFIG_T_TYPE:-}" = sftp ]; then
  if [ -z "\${T_HOST_KEYS:-}" ]; then
    T_HOST_KEYS="$(ssh-keyscan -T 15 -p "$T_PORT" -- "$T_HOST" 2> /dev/null | grep -v '^#' | awk 'NF >= 3 { print $2, $3 }' | sort -u)"
    [ -n "$T_HOST_KEYS" ] || die ${backupExitCode('target_unreachable')} "the SFTP server does not answer"
    emit hostkeys "$T_HOST_KEYS" "$T_HOST" "$T_PORT"
  fi
  printf '%s\\n' "$T_HOST_KEYS" | while read -r a b; do printf '[%s]:%s %s %s\\n%s %s %s\\n' "$T_HOST" "$T_PORT" "$a" "$b" "$T_HOST" "$a" "$b"; done > "$SEC/known_hosts"
  export RCLONE_CONFIG_T_KNOWN_HOSTS_FILE="$SEC/known_hosts"
  RCLONE_CONFIG_T_HOST_KEY_ALGORITHMS="$(printf '%s\\n' "$T_HOST_KEYS" | host_key_algorithms)"; export RCLONE_CONFIG_T_HOST_KEY_ALGORITHMS
fi
unset T_PASS_PLAIN T_KEY T_KEY_PASS_PLAIN
export RCLONE_CONTIMEOUT=20s RCLONE_TIMEOUT=5m RCLONE_LOW_LEVEL_RETRIES=5 RCLONE_RETRIES=2 GOGC=50 TMPDIR="$STATE/tmp" RESTIC_CACHE_DIR=${BACKUP_CACHE_DIR}
mkdir -p "$TMPDIR" "$RESTIC_CACHE_DIR"
rc() { "$TOOLS/rclone" "$@"; }
r() { "\${GUARD[@]}" nice -n 10 ionice -c2 -n7 "$TOOLS/restic" -o rclone.program="$TOOLS/rclone" --retry-lock 5m "$@" < /dev/null; }
target_error() {
  tail -n 5 "$1" | cut -c1-500
  if grep -qiE 'knownhosts|host key|key mismatch' "$1"; then die ${backupExitCode('target_host_key_mismatch')} "the server's host key does not match"; fi
  if grep -qiE 'x509|certificate' "$1"; then die ${backupExitCode('target_certificate_invalid')} "the server's certificate is not valid"; fi
  if grep -qiE 'unable to authenticate|530 |login (incorrect|failed)|401 |unauthorized|InvalidAccessKeyId|SignatureDoesNotMatch|AccessDenied|403 |forbidden|no supported methods' "$1"; then die ${backupExitCode('target_login_failed')} "the target refused the login"; fi
  if grep -qiE 'no space|quota|552 |insufficient storage|507 ' "$1"; then die ${backupExitCode('no_space')} "the target is full"; fi
  die "$2" "$3"
}
open_set() {
  r cat config > /dev/null 2> "$SEC/err"
  case $? in
    0) ;;
    10) [ "$1" = create ] || die ${backupExitCode('set_missing')} "the backup set is no longer on the target"
        log "Creating the backup set"
        r init -q > /dev/null 2> "$SEC/err" || target_error "$SEC/err" ${backupExitCode('target_not_writable')} "the backup set could not be created"
        emit initialized 1 ;;
    12) die ${backupExitCode('wrong_password')} "the password does not open the backup set" ;;
    *) target_error "$SEC/err" ${backupExitCode('target_unreachable')} "the target cannot be reached" ;;
  esac
  r unlock -q > /dev/null 2>&1 || true
}`;
}

/**
 * Docker helpers; every one is silent when Docker is not there. Swarm tasks must never be stopped or started: the swarm
 * replaces a stopped one at once, possibly on the same volume, and a started one would run next to its replacement.
 */
export function buildBackupDockerScript(containerFolders: readonly string[] = []): string {
  return `has_docker() { command -v docker > /dev/null 2>&1 && timeout 60 docker info > /dev/null 2>&1; }
${buildLinkGuardScript(containerFolders)}
${buildBackupVolumeScript()}
cname() { docker inspect -f '{{.Name}}' "$1" 2> /dev/null | sed 's#^/##'; }
clabel() { docker inspect -f "{{index .Config.Labels \\"$2\\"}}" "$1" 2> /dev/null | sed 's/^<no value>$//'; }
cmounts() { docker inspect -f '{{range .Mounts}}{{.Type}}|{{.Name}}|{{.Source}}|{{.Destination}}{{println}}{{end}}' "$1" 2> /dev/null | grep -v '^$'; }
is_task() { [ -n "$(clabel "$1" com.docker.swarm.task.id)" ]; }
task_service() { local s; s="$(clabel "$1" com.docker.swarm.service.name)"; printf '%s\\n' "\${s:-$(cname "$1")}"; }
data_mount() { # container, engine: volume name (empty: a folder) and folder on the server that hold the database files
  cmounts "$1" | while IFS='|' read -r kind name src dst; do
    case "$2:$dst" in
      postgres:/var/lib/postgresql*|postgres:/bitnami/postgresql|mysql:/var/lib/mysql|mysql:/bitnami/mysql|mysql:/bitnami/mariadb|mongodb:/data/db|mongodb:/bitnami/mongodb) printf '%s|%s\\n' "$name" "$src" ;;
    esac
  done | head -n 1
}
project_containers() { docker ps "$2" --no-trunc --filter "label=com.docker.compose.project=$1" 2> /dev/null; }
engine_of() {
  case " $(docker top "$1" -eo pid,comm 2> /dev/null | awk 'NR > 1 { print $2 }' | sort -u | tr '\\n' ' ')" in
    *" postgres "*) echo postgres ;;
    *" mysqld "*|*" mariadbd "*) echo mysql ;;
    *" mongod "*) echo mongodb ;;
  esac
}`;
}

/**
 * `watch_run`: runs the script `$UNDO` as soon as this one has ended, however it ended (killed, server shutting down).
 * A systemd unit of its own waits for the lock that this script and everything it starts hold (file descriptor 7).
 */
export function buildBackupWatchScript(): string {
  return `UNDO="$STATE/runs/$RUN.undo"
watch_run() {
  local unit="decabill-backup-watch-$RUN" alive="$STATE/runs/$RUN.alive"
  exec 7> "$alive"; flock -n 7 || return 1
  systemd-run --quiet --collect --unit="$unit" --property=After=docker.service /bin/bash -c 'trap "bash $1; exit 0" TERM; exec 7> "$0"; flock 7 & wait $!; bash "$1"; [ -e "\${1%.undo}.closed" ] || [ -e "\${1%.undo}.held" ] || rm -f "$1"; rm -f "$0"' "$alive" "$UNDO" > /dev/null 2>&1 && systemctl is-active --quiet "$unit"
}`;
}

/** A database container may be broken into: nothing it reports ever becomes part of a command or a variable name. */
export const ENGINE_NAMES = ['postgres', 'mysql', 'mongodb'] as const;

/**
 * Shell variables with the commands that run inside a container, and `engine_command <name> <engine>`, which prints one
 * of them. The names are fixed text in it: they are never put together from a value (`${!name}` runs what is in one).
 */
export function buildEngineCommands(commands: ReadonlyArray<[string, Partial<Record<string, string>>]>): string {
  const entries = commands.flatMap(([name, engines]) =>
    ENGINE_NAMES.flatMap((engine) => {
      const command = engines[engine];

      return command === undefined ? [] : [{ name, engine, command }];
    }),
  );

  return `${entries.map(({ name, engine, command }) => `${name}_${engine}=${quoteExact(command)}`).join('\n')}
engine_command() { # name, engine
  case "$1:$2" in
${entries.map(({ name, engine }) => `    ${name}:${engine}) printf '%s' "$${name}_${engine}" ;;`).join('\n')}
    *) return 1 ;;
  esac
}`;
}

/** Credentials of the official database images, read inside the container; sets `U` and `P`. */
const CONTAINER_MYSQL_LOGIN = `P="\${MYSQL_ROOT_PASSWORD:-\${MARIADB_ROOT_PASSWORD:-}}"; F="\${MYSQL_ROOT_PASSWORD_FILE:-\${MARIADB_ROOT_PASSWORD_FILE:-}}"; if [ -z "$P" ] && [ -n "$F" ]; then P="$(cat "$F")"; fi; U=root; ONE=; if [ -z "$P" ] && [ -n "\${MYSQL_USER:-\${MARIADB_USER:-}}" ]; then U="\${MYSQL_USER:-$MARIADB_USER}"; P="\${MYSQL_PASSWORD:-\${MARIADB_PASSWORD:-}}"; ONE="\${MYSQL_DATABASE:-\${MARIADB_DATABASE:-}}"; fi; export MYSQL_PWD="$P";`;
const CONTAINER_POSTGRES_LOGIN = `U="\${POSTGRES_USER:-postgres}"; if [ -n "\${POSTGRES_PASSWORD:-}" ]; then export PGPASSWORD="$POSTGRES_PASSWORD"; elif [ -n "\${POSTGRES_PASSWORD_FILE:-}" ]; then PGPASSWORD="$(cat "$POSTGRES_PASSWORD_FILE")"; export PGPASSWORD; fi;`;
const CONTAINER_MONGO_LOGIN = `U="\${MONGO_INITDB_ROOT_USERNAME:-}"; if [ -z "$U" ] && [ -n "\${MONGO_INITDB_ROOT_USERNAME_FILE:-}" ]; then U="$(cat "$MONGO_INITDB_ROOT_USERNAME_FILE")"; fi; P="\${MONGO_INITDB_ROOT_PASSWORD:-}"; if [ -z "$P" ] && [ -n "\${MONGO_INITDB_ROOT_PASSWORD_FILE:-}" ]; then P="$(cat "$MONGO_INITDB_ROOT_PASSWORD_FILE")"; fi; C=/tmp/.decabill-backup.yml; umask 077; printf "password: '%s'\\n" "$(printf %s "$P" | sed "s/'/''/g")" > $C; trap 'rm -f $C' EXIT; if [ -n "$U" ]; then set -- --config $C --username "$U" --authenticationDatabase admin; else set --; fi;`;

/** Commands that run inside a database container (`sh -c`), by engine. */
export const CONTAINER_DUMP_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_LOGIN} exec pg_dumpall -U "$U" --clean --if-exists`,
  mysql: `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb-dump || command -v mysqldump)" || exit 9; if [ -n "$ONE" ]; then set -- --no-tablespaces --databases "$ONE"; else set -- --events --all-databases; fi; exec "$D" -u"$U" --single-transaction --quick --routines --triggers "$@"`,
  mongodb: `${CONTAINER_MONGO_LOGIN} mongodump --quiet --archive "$@"`,
} as const;

export const CONTAINER_IMPORT_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_LOGIN} exec psql -q -o /dev/null -U "$U" -d postgres`,
  mysql: `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb || command -v mysql)" || exit 9; "$D" -u"$U" && { "$D" -u"$U" -e "FLUSH PRIVILEGES" 2> /dev/null || true; }`,
  mongodb: `${CONTAINER_MONGO_LOGIN} mongorestore --quiet --archive --drop "$@"`,
} as const;

/** Login that Decabill uses while it replaces the databases of a running swarm task; gone again when it is done. */
export const RESTORE_LOGIN = 'decabill_restore';

/** Its password never shows in the log of the server. */
const POSTGRES_NO_LOG = `SET log_statement = 'none'; SET log_min_duration_statement = -1; SET log_min_error_statement = 'panic';`;
/**
 * The restore's own login to a database that nobody else may enter (see `CONTAINER_CLOSE_COMMANDS`). It acts as the
 * owner, so the import behaves as with the owner's login.
 */
const CONTAINER_POSTGRES_RESTORE = `U=${RESTORE_LOGIN}; export PGPASSWORD="$DECABILL_KEY" PGOPTIONS='-c lc_messages=C';`;
/** Ends the connections of all others: one that holds a lock on tables would let the next statement wait for it. */
const MYSQL_KILL_OTHERS = `K="$("$D" -u"$U" -N -e "SELECT CONCAT('KILL ', id, ';') FROM information_schema.processlist WHERE id <> CONNECTION_ID() AND user NOT IN ('system user', 'event_scheduler') AND command NOT IN ('Daemon', 'Binlog Dump')")" || exit 1; printf '%s\\n' "$K" | "$D" -u"$U" -f 2> /dev/null`;
/** An import can bring back another password of the administrator: then the login that the import added is used. */
const CONTAINER_MYSQL_RESTORE = `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb || command -v mysql)" || exit 9; NEW=; if [ -n "\${DECABILL_KEY:-}" ] && ! "$D" -u"$U" -e "SELECT 1" > /dev/null 2>&1; then NEW=1; U=${RESTORE_LOGIN}; export MYSQL_PWD="Dc-$DECABILL_KEY"; fi;`;
/** MariaDB skips the comments of MySQL 5.7 and later, and MySQL those of MariaDB. */
const MYSQL_DROP_LOGIN = `/*!50700 DROP USER IF EXISTS '${RESTORE_LOGIN}'@'localhost' */ /*M!100103 DROP USER IF EXISTS '${RESTORE_LOGIN}'@'localhost' */`;

/**
 * Keeps clients inside the container out as well (sockets are not covered by the firewall rule); prints what
 * `CONTAINER_OPEN_COMMANDS` needs. Nothing of this may outlive the container: a task that replaces it finds its database
 * as it was. PostgreSQL: login rules for the restore only, prepared in the memory of the container (`$1`: name
 * of this lock); the server puts them over the real file, see `cover_rules`, and `CONTAINER_SEAL_COMMANDS` loads them. MySQL and
 * MariaDB: read-only for everybody without administrator rights, where the login allows to set that.
 */
export const CONTAINER_CLOSE_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_LOGIN} q() { psql -q -At -v ON_ERROR_STOP=1 -U "$U" -d postgres "$@"; }; H="$(readlink -f "$(q -c 'SHOW hba_file')")" && D="$(q -c 'SHOW data_directory')" && [ -f "$H" ] || exit 1; case "$H$D" in *[[:space:]]*) exit 1 ;; esac; printf '%s\\n' "${POSTGRES_NO_LOG}" 'DROP ROLE IF EXISTS ${RESTORE_LOGIN};' "CREATE ROLE ${RESTORE_LOGIN} LOGIN SUPERUSER PASSWORD '$DECABILL_KEY';" "ALTER ROLE ${RESTORE_LOGIN} SET role = :'u';" | q -v u="$U" || exit 1; F="/dev/shm/$1"; echo 'local all ${RESTORE_LOGIN} md5' > "$F" && : > "$F.off" && chmod 644 "$F" || exit 1; echo "$H $D"`,
  mysql: `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb || command -v mysql)" || exit 9; "$D" -u"$U" -e "${MYSQL_DROP_LOGIN}" 2> /dev/null; for i in 1 2 3; do ${MYSQL_KILL_OTHERS}; if "$D" -u"$U" -e "SET SESSION lock_wait_timeout = 5; SET GLOBAL read_only = 1" 2> /dev/null; then break; fi; done; exit 0`,
  mongodb: 'exit 0',
} as const;

/** What the command above changes and `CONTAINER_OPEN_COMMANDS` puts back, read before anything is changed. */
export const CONTAINER_KEEP_COMMANDS = {
  mysql: `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb || command -v mysql)" || exit 9; exec "$D" -u"$U" -N -e "SELECT @@GLOBAL.read_only"`,
} as const;

/** Loads the login rules that now cover the real ones; ends well when only the restore can log in. */
export const CONTAINER_SEAL_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_LOGIN} q() { psql -q -At -v ON_ERROR_STOP=1 -U "$U" -d postgres "$@"; }; q -c 'SELECT pg_reload_conf()' > /dev/null; for i in 1 2 3 4 5 6 7 8 9 10; do if ! q -c 'SELECT 1' > /dev/null 2>&1; then PGPASSWORD="$DECABILL_KEY" exec psql -q -U ${RESTORE_LOGIN} -d postgres -c 'SELECT 1' > /dev/null; fi; sleep 1; done; exit 1`,
} as const;

/** The same without the password of the container: a login cannot drop itself, but a superuser can become another one. */
const POSTGRES_DROP_ITSELF = `printf '%s\\n' 'SET SESSION AUTHORIZATION :"u";' 'DROP ROLE ${RESTORE_LOGIN};' | psql -q -v ON_ERROR_STOP=1 -v u="$U" -h "$h" -U ${RESTORE_LOGIN} -d postgres > /dev/null 2>&1`;
const POSTGRES_DROP_LOGIN = `psql -q -U "$U" -d postgres -c 'ALTER ROLE ${RESTORE_LOGIN} NOLOGIN NOSUPERUSER PASSWORD NULL' -c 'DROP ROLE IF EXISTS ${RESTORE_LOGIN}' > /dev/null 2>&1`;

/**
 * Takes that back (`$1`, `$2`: the output of the commands above). MySQL: a closing command that was cut off may still be
 * at work, so its connection ends first, and only the value that is really set counts. Exit 1: not open; 3: open, but not with the password of
 * the container any more; 4: open, but the login of the restore could not be removed.
 */
export const CONTAINER_OPEN_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_LOGIN} rm -f /dev/shm/decabill-pg-hba-* 2> /dev/null; [ -z "$2" ] || kill -HUP "$(head -n 1 "$2/postmaster.pid")" || exit 1; for i in 1 2 3 4 5 6 7 8 9 10; do if E="$(psql -q -U "$U" -d postgres -c 'SELECT 1' 2>&1 > /dev/null)"; then ${POSTGRES_DROP_LOGIN} && exit 0; exit 4; fi; sleep 1; done; case "$E" in *pg_hba.conf*) exit 1 ;; esac; pg_isready -q || exit 1; if [ -n "\${DECABILL_KEY:-}" ]; then for h in /var/run/postgresql 127.0.0.1; do export PGPASSWORD="$DECABILL_KEY"; ${POSTGRES_DROP_ITSELF} && break; psql -q -h "$h" -U ${RESTORE_LOGIN} -d postgres -c 'ALTER ROLE ${RESTORE_LOGIN} NOLOGIN NOSUPERUSER PASSWORD NULL' > /dev/null 2>&1 && break; done; fi; exit 3`,
  mysql: `${CONTAINER_MYSQL_RESTORE} "$D" -u"$U" -e "SELECT 1" > /dev/null || exit 1; case "$1" in 0|OFF) ${MYSQL_KILL_OTHERS}; "$D" -u"$U" -e "SET GLOBAL read_only = 0" 2> /dev/null; case "$("$D" -u"$U" -N -e "SELECT @@GLOBAL.read_only")" in 0|OFF) ;; *) exit 1 ;; esac ;; esac; "$D" -u"$U" -e "${MYSQL_DROP_LOGIN}" 2> /dev/null || [ -n "$ONE" ] || exit 4; [ -z "$NEW" ] || exit 3`,
} as const;

/** Removes a login that an earlier restore left behind, so that no export contains it; exit 4: could not be removed. */
export const CONTAINER_POSTGRES_CLEAN_COMMAND = `${CONTAINER_POSTGRES_LOGIN} [ "$(psql -At -U "$U" -d postgres -c "SELECT 1 FROM pg_roles WHERE rolname = '${RESTORE_LOGIN}'" 2> /dev/null)" = 1 ] || exit 0; ${POSTGRES_DROP_LOGIN} || exit 4`;

/** Ends all other connections: they would block a dump or an import and hold on to the old data. */
export const CONTAINER_DISCONNECT_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_RESTORE} exec psql -q -o /dev/null -U "$U" -d postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE pid <> pg_backend_pid() AND datname IS NOT NULL"`,
  mysql: `${CONTAINER_MYSQL_RESTORE} ${MYSQL_KILL_OTHERS}; exit 0`,
  mongodb: 'exit 0',
} as const;

/** The same exports as for a backup, with the login of the restore. */
export const CONTAINER_TASK_DUMP_COMMANDS = {
  ...CONTAINER_DUMP_COMMANDS,
  postgres: `${CONTAINER_POSTGRES_RESTORE} exec pg_dumpall -U "$U" --clean --if-exists`,
} as const;

/**
 * Imports into a running swarm task, where every error counts. psql goes on after errors, so they are read later. The
 * connection of a MySQL import keeps its rights when the import replaces the accounts, and adds the login that
 * `CONTAINER_OPEN_COMMANDS` falls back to.
 */
export const CONTAINER_TASK_IMPORT_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_RESTORE} exec psql -q -o /dev/null -U "$U" -d postgres`,
  mysql: `${CONTAINER_MYSQL_RESTORE} if [ -n "$ONE" ]; then exec "$D" -u"$U"; fi; { cat; printf '\\n%s\\n' "FLUSH PRIVILEGES;" "${MYSQL_DROP_LOGIN};" "CREATE USER '${RESTORE_LOGIN}'@'localhost' IDENTIFIED BY 'Dc-$DECABILL_KEY';" "GRANT ALL PRIVILEGES ON *.* TO '${RESTORE_LOGIN}'@'localhost' WITH GRANT OPTION;"; } | "$D" -u"$U"`,
  mongodb: CONTAINER_IMPORT_COMMANDS.mongodb.replace('--drop', '--drop --stopOnError'),
} as const;

/** Removes the databases in the statements on stdin; stops at the first that cannot be removed. */
export const CONTAINER_POSTGRES_CLEAR_COMMAND = `${CONTAINER_POSTGRES_RESTORE} exec psql -q -o /dev/null -v ON_ERROR_STOP=1 -U "$U" -d template1`;

/** Over TCP where the first start of the official images only listens on a socket: ready means finally ready. */
export const CONTAINER_READY_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_LOGIN} pg_isready -q -h 127.0.0.1 -U "$U"`,
  mysql: `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb || command -v mysql)" && "$D" -h127.0.0.1 -u"$U" -e "SELECT 1" > /dev/null 2>&1`,
  mongodb: `${CONTAINER_MONGO_LOGIN} S="$(command -v mongosh || command -v mongo)" && "$S" --quiet --eval "db.runCommand({ ping: 1 }).ok" 2> /dev/null | grep -q 1`,
} as const;
