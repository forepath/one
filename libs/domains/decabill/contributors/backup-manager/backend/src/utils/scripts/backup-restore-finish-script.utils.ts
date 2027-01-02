import { BACKUP_FINISH_UNIT, BACKUP_LOCK_PATH } from '../../constants/backup-host.constants';
import type { RestoreScriptInput } from '../../types/backup-scripts.types';

import { projectRows } from './backup-restore-docker-script.utils';
import { buildImportScript } from './backup-restore-import-script.utils';
import { buildBackupDockerScript, buildBackupPrelude, buildBackupWatchScript } from './backup-shell.utils';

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
