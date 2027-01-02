import { VOLUME_IN_USE_EXIT } from '../../constants/backup-volumes.constants';
import type { BackupProjectRef, BackupVolumeRef } from '../../types/backup-records.types';
import type { RestoreScriptInput } from '../../types/backup-scripts.types';
import { backupExitCode } from '../backup-exit-codes.utils';
import { buildCreateVolumeScript } from '../backup-volume-labels.utils';

import { quoteLines } from './backup-quote.utils';
import { escapeResticPattern } from './backup-restic-patterns.utils';
import { buildSwarmUseScript } from './backup-restore-swarm-script.utils';
import { buildRestoreLockedVolumeScript } from './backup-volume.utils';

export function volumeRows(volumes: readonly BackupVolumeRef[]): string {
  return quoteLines(volumes.map((volume) => `${volume.name}|${volume.mountpoint}|${volume.id ?? ''}`));
}

export function projectRows(projects: readonly BackupProjectRef[]): string {
  return quoteLines(projects.map((project) => `${project.name}|${project.directory}|${project.configFiles.join(',')}`));
}

export function buildDockerRestoreBody(input: RestoreScriptInput): string {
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
