import { backupExitCode } from '../backup-exit-codes.utils';

/**
 * `refuse_swarm_use [undo]`: ends the restore while running swarm tasks use one of the folders in `$SEC/writes`. They
 * cannot be stopped from here, and files must not change below a running application.
 */
export function buildSwarmUseScript(): string {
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
export function buildSwarmStateScript(): string {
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
