import { BACKUP_LOCK_PATH, BACKUP_VOLUMES_DIR, backupExitCode } from '../constants/backup-manager.constants';

/** Id of a volume of a swarm service that the Containers add-on locks to its node: `<dir>/<id>/data` and its state. */
export const LOCKED_VOLUME_ID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

/** Reason in `<dir>/<id>/blocked` while a restore writes: the guard on the node must neither arm nor clear it. */
export const RESTORING_REASON = 'restoring';

/** Folder with the data of a locked volume, also where a failed restore left it. */
export function isLockedVolumeData(id: string, path: string): boolean {
  return path === `${BACKUP_VOLUMES_DIR}/${id}/data` || path === `${BACKUP_VOLUMES_DIR}/${id}/restoring`;
}

/**
 * Where the data of a Docker volume really is. A volume backed by a folder (driver options, or locked by Decabill)
 * shows its data at the mount point only while a container uses it; otherwise that folder is empty.
 */
export function buildBackupVolumeScript(): string {
  return `VOLUMES=${BACKUP_VOLUMES_DIR}
volume_home() { # volume: its folder below $VOLUMES when Decabill locks it, also when Docker lost the definition
  local d
  if d="$(docker volume inspect -f '{{index .Labels "io.decabill.volume.dir"}}|{{index .Options "device"}}' "$1" 2> /dev/null)"; then
    case "$d" in "$VOLUMES"/*'|'*) d="\${d%%|*}" ;; *'|'"$VOLUMES"/*/mount) d="\${d#*|}"; d="\${d%/mount}" ;; *) return 0 ;; esac
  else
    d="$VOLUMES/$(printf '%s' "$1" | sed -nE 's/^dcb_([a-f0-9]{8})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{4})([a-f0-9]{12})$/\\1-\\2-\\3-\\4-\\5/p')"
  fi
  if grep -qxE '[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}' <<< "\${d#"$VOLUMES"/}" && [ -d "$d" ]; then printf '%s\\n' "$d"; fi
}
volume_device() { # volume: the folder that backs it (driver options)
  local driver options device
  IFS='|' read -r driver options device < <(docker volume inspect -f '{{.Driver}}|{{index .Options "o"}}|{{index .Options "device"}}' "$1" 2> /dev/null)
  case "$driver:,$options,:$device" in local:*,bind,*:/*|local:*,rbind,*:/*) where "$device" ;; esac
}
volume_point() { docker volume inspect -f '{{.Mountpoint}}' "$1" 2> /dev/null; }
entry() { [ -L "$1" ] || [ -e "$1" ]; } # a link first: where it leads may not answer
unlock_volume() { # folder, run (default: any): puts back exactly what was there before a lock, also after a crash in it
  local moved made blocked new run
  [ -e "$1/locked" ] || return 0
  read -r moved made blocked new run < "$1/locked"
  if [ -n "\${2:-}" ] && [ "$2" != "$run" ]; then return 0; fi
  if [ "$moved" = 1 ]; then
    if ! entry "$1/data" && entry "$1/restoring"; then mv -T "$1/restoring" "$1/data" || return 1; fi
  elif [ "$made" = 1 ]; then
    if [ -L "$1/restoring" ]; then rm -f "$1/restoring"; else rmdir "$1/restoring" 2> /dev/null; fi
  fi
  if [ "$blocked" != 1 ]; then rm -f "$1/blocked"; elif [ -e "$1/blocked.before" ]; then mv -f "$1/blocked.before" "$1/blocked"; fi
  rm -f "$1/locked"
  if [ "$new" = 1 ]; then rmdir "$1" 2> /dev/null; fi
  return 0
}
volume_dir() { # volume: the folder with its data (a locked volume can also stand for a path of the customer, even a file)
  local d; d="$(volume_home "$1")"
  if [ -n "$d" ]; then
    # A restore moves the data aside while it writes; after a failed one it is still there.
    if entry "$d/data" || ! entry "$d/restoring"; then d="$d/data"; else d="$d/restoring"; fi
    if [ -L "$d" ]; then target "$d"; else printf '%s\\n' "$d"; fi
    return 0
  fi
  d="$(volume_device "$1")"
  if [ -n "$d" ]; then printf '%s\\n' "$d"; else volume_point "$1"; fi
}
volume_astray() { # volume: stands for a path that a container can turn elsewhere
  local d name; d="$(volume_home "$1")"
  if [ -n "$d" ]; then
    for name in data restoring; do if [ -L "$d/$name" ] && astray "$(readlink -- "$d/$name")"; then return 0; fi; done
    return 1
  fi
  [ -n "$(volume_device "$1")" ] && astray "$(docker volume inspect -f '{{index .Options "device"}}' "$1" 2> /dev/null)"
}
mount_rows() { docker inspect -f '{{range .Mounts}}{{.Type}}|{{.RW}}|{{.Name}}|{{.Source}}{{println}}{{end}}' "$1" 2> /dev/null | grep -v '^$'; }`;
}

/**
 * Puts data back into locked volumes so that a crash at any point leaves the service blocked and never starts it on
 * empty or half restored data. The lock only opens for a volume whose `data` is there: `lock_volume` gives it another
 * name (`restoring`) and `open_volume` gives it its name back as the last step. `data` is a folder, or a link to a path
 * of the customer, which is then written in place.
 *
 * `locked` holds the state from before the lock, and exists only until the first write: as long as it is there, the
 * volume can be given back exactly as it was. Without it, `restoring` may be half written.
 */
export function buildRestoreLockedVolumeScript(): string {
  return `HELD="$STATE/runs/$RUN.held"; : > "$HELD"
give_back() { # volumes that were locked and not written to
  local h
  [ -e "$HELD" ] || return 0
  while read -r h; do unlock_volume "$h" "$RUN"; done < "$HELD"
  rm -f "$HELD"
}
# Gives the volumes and databases back when this script is killed or the server shuts down.
watch_restore() {
  [ -z "\${WATCHED:-}" ] || return 0
  { printf 'export PATH=%q HOME=/root LC_ALL=C\\nRUN=%q\\nSTATE=%q\\n' "$PATH" "$RUN" "$STATE"
    declare -f entry unlock_volume container_pid in_net covered uncover_rules engine_command kept_ok open_database
    declare -p OPEN_postgres OPEN_mysql READY_mongodb
    # Without the lock another run is at work, which has done all of this before it began.
    echo 'if [ -z "\${UNDO_LOCKED:-}" ]; then exec 8>${BACKUP_LOCK_PATH}; flock -w 60 8 || exit 0; fi'
    # What closes a database in a container goes on there when this script is killed.
    echo 'if [ -e "\${0%.undo}.closed" ]; then pkill -KILL -f "decabill-pg-hba-$RUN-"; while read -r c e lock kept; do open_database "$c" "$e" "$lock" "$kept"; done < "\${0%.undo}.closed"; fi'
    echo 'if [ -e "\${0%.undo}.held" ]; then while read -r h; do unlock_volume "$h" "$RUN"; done < "\${0%.undo}.held"; fi'
    echo 'rm -f "\${0%.undo}.closed" "\${0%.undo}.held"'
    # Half of a copy of the earlier data.
    echo 'rm -f -- "\${0%/runs/*}/exports/"before-restore-*.part'
  } > "$UNDO" 2> /dev/null
  watch_run || return 1
  WATCHED=1
}
lock_volume() { # id, path of the data in the backup
  local home="$VOLUMES/$1" moved=0 made=0 blocked=0 new=0
  watch_restore
  unlock_volume "$home"
  [ -d "$home" ] || new=1
  mkdir -p "$home" && chmod 700 "$VOLUMES" "$home" || return 1
  # Next to the data, \`restoring\` is what a failed restore left behind before the volume got new data.
  if entry "$home/data"; then moved=1; rm -rf "$home/restoring"; elif ! entry "$home/restoring"; then made=1; fi
  rm -f "$home/blocked.before"
  if [ -e "$home/blocked" ]; then blocked=1; cp -p "$home/blocked" "$home/blocked.before" || return 1; fi
  printf '%s %s %s %s %s\\n' $moved $made $blocked $new "$RUN" > "$home/locked.new" && sync "$home/locked.new" && mv -f "$home/locked.new" "$home/locked" || return 1
  printf '%s\\n' "$home" >> "$HELD"
  # From here on nothing starts: no ticket and no data.
  echo ${RESTORING_REASON} > "$home/blocked" && rm -f "$home/mount" || return 1
  if [ $moved = 1 ]; then
    mv -T "$home/data" "$home/restoring" || return 1
  elif [ $made = 1 ]; then
    case "$2" in "$home"/*) mkdir "$home/restoring" ;; *) ln -s -- "$2" "$home/restoring" ;; esac || return 1
  fi
  # The guard may have looked at it right before.
  echo ${RESTORING_REASON} > "$home/blocked" && rm -f "$home/mount"
}
# From the first write on, no locked volume of this restore is given back: a service would mix old and restored ones.
begin_writing() {
  local h
  while read -r h; do rm -f "$h/locked" "$h/blocked.before"; sync -f "$h"; done < "$HELD"
  : > "$HELD"
}
open_volume() { # folder, time of the backup when the entire volume was restored: the data is complete
  local to; to="$(where "$1/restoring")"
  if [ -n "$(ls -A "$to")" ] && [ ! -e "$1/used" ]; then : > "$1/used"; fi
  sync -f "$to"; sync -f "$1"
  mv -T "$1/restoring" "$1/data" || return 1
  # Read by the Containers add-on: when this data was restored and how old the backup is (0: unknown).
  if [ -n "\${2:-}" ]; then printf '%s %s\\n' "$(date +%s)" "$2" > "$1/restored.new" && mv -f "$1/restored.new" "$1/restored" || return 1; fi
  sync -f "$1"
  rm -f "$1/blocked"
}
in_use() { # volume: still mounted by Docker, which may be letting go of a stopped container
  local point i; point="$(volume_point "$1")"; [ -n "$point" ] || return 1
  for i in 1 2 3 4 5 6 7 8 9 10; do findmnt -rn -M "$point" > /dev/null 2>&1 || return 1; sleep 1; done
}
# Locked volumes whose data holds one of the folders in $SEC/writes or lies in one: folder and path of the data.
touched_volumes() {
  local h p t
  for h in "$VOLUMES"/*/; do
    h="\${h%/}"; [ -d "$h" ] || continue
    if [ -L "$h/data" ]; then p="$(target "$h/data")"; elif ! entry "$h/data" && [ -L "$h/restoring" ]; then p="$(target "$h/restoring")"; else p="$h/data"; fi
    while IFS= read -r t; do
      t="$(where "$t")"; t="\${t%/}"
      case "$t/" in "$p"/*) printf '%s|%s\\n' "$h" "$p"; break ;; esac
      case "$p/" in "$t"/*) printf '%s|%s\\n' "$h" "$p"; break ;; esac
    done < "$SEC/writes"
  done
}
# Locks them for a restore of files. That cannot complete a volume that is missing or blocked: it would open the lock.
lock_touched() { # function that puts things back; leaves the folders in $SEC/touched
  local h p name
  touched_volumes | while IFS='|' read -r h p; do grep -qF -- "|\${h##*/}" "$SEC/volumes" 2> /dev/null || printf '%s|%s\\n' "$h" "$p"; done > "$SEC/touched"
  while IFS='|' read -r h p; do
    unlock_volume "$h"
    if [ ! -e "$h/data" ] || [ -s "$h/blocked" ]; then
      "\${1:-:}"; die ${backupExitCode('volume_incomplete')} "the volume of $p is missing or blocked: restore the entire volume"
    fi
  done < "$SEC/touched"
  while IFS='|' read -r h p; do
    name="dcb_$(printf '%s' "\${h##*/}" | tr -d -)"
    lock_volume "\${h##*/}" "$p" || { "\${1:-:}"; die ${backupExitCode('restore_failed')} "the volume of $p could not be locked"; }
    printf '%s\\n' "$h" >> "$SEC/writes"
    if in_use "$name"; then "\${1:-:}"; die ${VOLUME_IN_USE_EXIT} "the volume of $p is still in use"; fi
  done < "$SEC/touched"
}
open_touched() { local h p; while IFS='|' read -r h p; do open_volume "$h" || return 1; done < "$SEC/touched"; }
node_type() { # path in the backup: dir, file or nothing
  r ls --json "$SNAP" "$1" 2> /dev/null | grep -m 1 -oE '"type":"(dir|file)"' | cut -d'"' -f4
}
entry_type() { # path in the backup: whatever it is, or nothing
  r ls --json "$SNAP" "$1" 2> /dev/null | grep -m 1 -oE '"type":"[a-z]+"'
}
backup_time() { # seconds since 1970, 0 when unknown
  local at; at="$(r snapshots --json "$SNAP" 2> /dev/null | grep -oE '"time":"[^"]+"' | head -n 1 | cut -d'"' -f4)"
  if [ -n "$at" ]; then date -d "$at" +%s 2> /dev/null || echo 0; else echo 0; fi
}
in_backup() { r dump "$SNAP" "$1" 2> /dev/null | head -c 65536; }
number() { tr -dc 0-9 | head -c 15; }
fill_file() { # path in the backup, file on the server without links: see "writing"
  local node to="$VIEW$2" new="$VIEW$2.decabill-new"; node="$(r ls --json "$SNAP" "$1" 2> /dev/null | grep -m 1 '"type":"file"')"
  number_of() { printf '%s' "$node" | sed -n 's/.*"'"$1"'":\\([0-9]*\\).*/\\1/p'; }
  guarded mkdir -p -- "\${to%/*}" && guarded rm -f -- "$new" && { r dump "$SNAP" "$1" 2> "$SEC/err" | guarded tee -- "$new" > /dev/null; piped "\${PIPESTATUS[@]}"; } &&
    guarded chown "$(number_of uid):$(number_of gid)" -- "$new" && guarded chmod "$(printf '%o' $((10#0$(number_of mode) & 511)))" -- "$new" &&
    guarded sync -- "$new" && guarded mv -fT -- "$new" "$to" || { guarded rm -f -- "$new"; return 1; }
}
fill_folder() { # path in the backup, folder on the server without links: see "writing"
  (umask 022; guarded mkdir -p -- "$VIEW$2") 2> "$SEC/err" || return 1
  rr "$SNAP:$1" --target "$VIEW$2" --delete -q > /dev/null && dir_attributes "$1" "$VIEW$2"
}
fill_volume() { # path of the data in the backup, id
  local home="$VOLUMES/$2" from="$VOLUMES/$2" to type count n
  type="$(node_type "$1")"
  [ -n "$type" ] || return 1
  if astray "$home/restoring"; then echo "the volume $ASTRAY" > "$SEC/err"; return 1; fi
  to="$ARRIVED"
  # Links on this server decide where a path of the customer really leads.
  if [ "$to" != "$home/restoring" ] && system_volume "$to"; then echo "$to is a system folder" > "$SEC/err"; return 1; fi
  begin_writing
  # Whatever an earlier restore noted no longer holds.
  rm -f "$home/restored"
  if [ "$type" = file ]; then
    writing "$to" fill_file "$1" "$to" || return 1
  else
    writing "$to" fill_folder "$1" "$to" || return 1
  fi
  if command -v selinuxenabled > /dev/null && selinuxenabled; then chcon -Rh -t container_file_t "$home" 2> /dev/null; fi
  if [ ! -s "$home/meta.json" ]; then
    in_backup "$from/meta.json" > "$home/meta.json.new"
    grep -q "$2" "$home/meta.json.new" || printf '{"id":"%s"}\\n' "$2" > "$home/meta.json.new"
    mv -f "$home/meta.json.new" "$home/meta.json" || return 1
  fi
  # Above every counter seen before (they count starts): the restored data is the current one from now on, and a copy
  # of the volume that turns up on another server later is recognised as outdated.
  count="$(date +%s)"
  for n in "$(cat "$home/count" 2> /dev/null | number)" "$(in_backup "$from/count" | number)"; do
    if [ "\${n:-0}" -ge "$count" ]; then count=$((10#$n + 1)); fi
  done
  printf '%s\\n' "$count" > "$home/count.new" && mv -f "$home/count.new" "$home/count" || return 1
  # Only a volume that no service had used when it was backed up may be empty.
  if [ -z "$(ls -A "$to")" ] && [ "$(node_type "$from/used")" != file ]; then rm -f "$home/used"; fi
  open_volume "$home" "$(backup_time)"
}`;
}

/** Exit when a volume cannot be locked because it is in use. */
export const VOLUME_IN_USE_EXIT = backupExitCode('swarm_task_running');
