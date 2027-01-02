/** A database container may be broken into: nothing it reports ever becomes part of a command or a variable name. */
export const ENGINE_NAMES = ['postgres', 'mysql', 'mongodb'] as const;

/** Credentials of the official database images, read inside the container; sets `U` and `P`. */
export const CONTAINER_MYSQL_LOGIN = `P="\${MYSQL_ROOT_PASSWORD:-\${MARIADB_ROOT_PASSWORD:-}}"; F="\${MYSQL_ROOT_PASSWORD_FILE:-\${MARIADB_ROOT_PASSWORD_FILE:-}}"; if [ -z "$P" ] && [ -n "$F" ]; then P="$(cat "$F")"; fi; U=root; ONE=; if [ -z "$P" ] && [ -n "\${MYSQL_USER:-\${MARIADB_USER:-}}" ]; then U="\${MYSQL_USER:-$MARIADB_USER}"; P="\${MYSQL_PASSWORD:-\${MARIADB_PASSWORD:-}}"; ONE="\${MYSQL_DATABASE:-\${MARIADB_DATABASE:-}}"; fi; export MYSQL_PWD="$P";`;

export const CONTAINER_POSTGRES_LOGIN = `U="\${POSTGRES_USER:-postgres}"; if [ -n "\${POSTGRES_PASSWORD:-}" ]; then export PGPASSWORD="$POSTGRES_PASSWORD"; elif [ -n "\${POSTGRES_PASSWORD_FILE:-}" ]; then PGPASSWORD="$(cat "$POSTGRES_PASSWORD_FILE")"; export PGPASSWORD; fi;`;

export const CONTAINER_MONGO_LOGIN = `U="\${MONGO_INITDB_ROOT_USERNAME:-}"; if [ -z "$U" ] && [ -n "\${MONGO_INITDB_ROOT_USERNAME_FILE:-}" ]; then U="$(cat "$MONGO_INITDB_ROOT_USERNAME_FILE")"; fi; P="\${MONGO_INITDB_ROOT_PASSWORD:-}"; if [ -z "$P" ] && [ -n "\${MONGO_INITDB_ROOT_PASSWORD_FILE:-}" ]; then P="$(cat "$MONGO_INITDB_ROOT_PASSWORD_FILE")"; fi; C=/tmp/.decabill-backup.yml; umask 077; printf "password: '%s'\\n" "$(printf %s "$P" | sed "s/'/''/g")" > $C; trap 'rm -f $C' EXIT; if [ -n "$U" ]; then set -- --config $C --username "$U" --authenticationDatabase admin; else set --; fi;`;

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
export const POSTGRES_NO_LOG = `SET log_statement = 'none'; SET log_min_duration_statement = -1; SET log_min_error_statement = 'panic';`;

/**
 * The restore's own login to a database that nobody else may enter (see `CONTAINER_CLOSE_COMMANDS`). It acts as the
 * owner, so the import behaves as with the owner's login.
 */
export const CONTAINER_POSTGRES_RESTORE = `U=${RESTORE_LOGIN}; export PGPASSWORD="$DECABILL_KEY" PGOPTIONS='-c lc_messages=C';`;

/** Ends the connections of all others: one that holds a lock on tables would let the next statement wait for it. */
export const MYSQL_KILL_OTHERS = `K="$("$D" -u"$U" -N -e "SELECT CONCAT('KILL ', id, ';') FROM information_schema.processlist WHERE id <> CONNECTION_ID() AND user NOT IN ('system user', 'event_scheduler') AND command NOT IN ('Daemon', 'Binlog Dump')")" || exit 1; printf '%s\\n' "$K" | "$D" -u"$U" -f 2> /dev/null`;

/** An import can bring back another password of the administrator: then the login that the import added is used. */
export const CONTAINER_MYSQL_RESTORE = `${CONTAINER_MYSQL_LOGIN} D="$(command -v mariadb || command -v mysql)" || exit 9; NEW=; if [ -n "\${DECABILL_KEY:-}" ] && ! "$D" -u"$U" -e "SELECT 1" > /dev/null 2>&1; then NEW=1; U=${RESTORE_LOGIN}; export MYSQL_PWD="Dc-$DECABILL_KEY"; fi;`;

/** MariaDB skips the comments of MySQL 5.7 and later, and MySQL those of MariaDB. */
export const MYSQL_DROP_LOGIN = `/*!50700 DROP USER IF EXISTS '${RESTORE_LOGIN}'@'localhost' */ /*M!100103 DROP USER IF EXISTS '${RESTORE_LOGIN}'@'localhost' */`;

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
export const POSTGRES_DROP_ITSELF = `printf '%s\\n' 'SET SESSION AUTHORIZATION :"u";' 'DROP ROLE ${RESTORE_LOGIN};' | psql -q -v ON_ERROR_STOP=1 -v u="$U" -h "$h" -U ${RESTORE_LOGIN} -d postgres > /dev/null 2>&1`;

export const POSTGRES_DROP_LOGIN = `psql -q -U "$U" -d postgres -c 'ALTER ROLE ${RESTORE_LOGIN} NOLOGIN NOSUPERUSER PASSWORD NULL' -c 'DROP ROLE IF EXISTS ${RESTORE_LOGIN}' > /dev/null 2>&1`;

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
