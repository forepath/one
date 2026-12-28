import {
  BACKUP_CACHE_DIR,
  BACKUP_SECRETS_DIR,
  BACKUP_STATE_DIR,
  BACKUP_TOOLS_DIR,
  backupExitCode,
} from '../constants/backup-manager.constants';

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

/** Lets one backup, restore or cleanup run on a server at a time. */
export const BACKUP_LOCK_PATH = '/run/decabill-backup.lock';

/** `log`, `emit` (one result line: key and base64 fields) and the working folders. Expects `RUN`. */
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
die() { log "ERROR: $2"; exit "$1"; }`;
}

/** Waits for the server-wide lock (file descriptor 8, released on exit). */
export function buildBackupLockScript(waitSeconds = 60): string {
  return `exec 8>${BACKUP_LOCK_PATH}
flock -w ${waitSeconds} 8 || die ${backupExitCode('server_busy')} "another backup or restore runs on this server"`;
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
if [ "\${RCLONE_CONFIG_T_TYPE:-}" = sftp ]; then
  if [ -z "\${T_HOST_KEYS:-}" ]; then
    T_HOST_KEYS="$(ssh-keyscan -T 15 -p "$T_PORT" -- "$T_HOST" 2> /dev/null | grep -v '^#' | awk 'NF >= 3 { print $2, $3 }' | sort -u)"
    [ -n "$T_HOST_KEYS" ] || die ${backupExitCode('target_unreachable')} "the SFTP server does not answer"
    emit hostkeys "$T_HOST_KEYS"
  fi
  printf '%s\\n' "$T_HOST_KEYS" | while read -r a b; do printf '[%s]:%s %s %s\\n%s %s %s\\n' "$T_HOST" "$T_PORT" "$a" "$b" "$T_HOST" "$a" "$b"; done > "$SEC/known_hosts"
  export RCLONE_CONFIG_T_KNOWN_HOSTS_FILE="$SEC/known_hosts"
fi
unset T_PASS_PLAIN T_KEY T_KEY_PASS_PLAIN
export RCLONE_CONTIMEOUT=20s RCLONE_TIMEOUT=5m RCLONE_LOW_LEVEL_RETRIES=5 RCLONE_RETRIES=2 GOGC=50 TMPDIR="$STATE/tmp" RESTIC_CACHE_DIR=${BACKUP_CACHE_DIR}
mkdir -p "$TMPDIR" "$RESTIC_CACHE_DIR"
rc() { "$TOOLS/rclone" "$@"; }
r() { nice -n 10 ionice -c2 -n7 "$TOOLS/restic" -o rclone.program="$TOOLS/rclone" --retry-lock 5m "$@" < /dev/null; }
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

/** Docker helpers; every one is silent when Docker is not there. */
export function buildBackupDockerScript(): string {
  return `has_docker() { command -v docker > /dev/null 2>&1 && docker info > /dev/null 2>&1; }
cname() { docker inspect -f '{{.Name}}' "$1" 2> /dev/null | sed 's#^/##'; }
clabel() { docker inspect -f "{{index .Config.Labels \\"$2\\"}}" "$1" 2> /dev/null | sed 's/^<no value>$//'; }
cmounts() { docker inspect -f '{{range .Mounts}}{{.Type}}|{{.Name}}|{{.Source}}|{{.Destination}}{{println}}{{end}}' "$1" 2> /dev/null | grep -v '^$'; }
project_containers() { docker ps "$2" --no-trunc --filter "label=com.docker.compose.project=$1" 2> /dev/null; }
engine_of() {
  case " $(docker top "$1" -eo pid,comm 2> /dev/null | awk 'NR > 1 { print $2 }' | sort -u | tr '\\n' ' ')" in
    *" postgres "*) echo postgres ;;
    *" mysqld "*|*" mariadbd "*) echo mysql ;;
    *" mongod "*) echo mongodb ;;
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

/** Over TCP where the first start of the official images only listens on a socket: ready means finally ready. */
export const CONTAINER_READY_COMMANDS = {
  postgres: `${CONTAINER_POSTGRES_LOGIN} pg_isready -q -h 127.0.0.1 -U "$U"`,
  mysql: `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb || command -v mysql)" && "$D" -h127.0.0.1 -u"$U" -e "SELECT 1" > /dev/null 2>&1`,
  mongodb: `${CONTAINER_MONGO_LOGIN} S="$(command -v mongosh || command -v mongo)" && "$S" --quiet --eval "db.runCommand({ ping: 1 }).ok" 2> /dev/null | grep -q 1`,
} as const;
