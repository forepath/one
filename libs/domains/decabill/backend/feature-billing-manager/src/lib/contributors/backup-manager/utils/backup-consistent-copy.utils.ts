import {
  BACKUP_CACHE_DIR,
  BACKUP_COPY_DIR,
  BACKUP_SECRETS_DIR,
  BACKUP_STATE_DIR,
  BACKUP_TMPFILES_PATH,
  BACKUP_TOOLS_DIR,
} from '../constants/backup-manager.constants';

/**
 * Copy of the data that containers write to, taken while they are paused for a moment:
 *
 * 1. copy while everything runs, then once more what changed meanwhile;
 * 2. pause the containers, copy only what changed since, resume;
 * 3. upload from the copy, shown to restic at the original paths in a mount namespace of its own.
 *
 * Everything is read through handles of the folders (`hold`), opened once: a container can replace a folder with a link
 * to one of the server at any time, also right after a check, but not what a handle stands for.
 *
 * Changed files are found by their change time, inode and size taken before they were copied. The kernel sets the
 * change time and programs cannot reset it, so files that kept their size and modification time are found as well.
 *
 * Three things resume the containers, whichever comes first: this script, a systemd timer (longest pause) and a unit
 * that waits for the end of this script, however it ends. After a restart of the server nothing is paused any more.
 *
 * Expects the prelude, the Docker helpers, the watch helper, `usable_bind` and the lists `$SEC/files`; `PAUSE_MAX` is
 * the longest pause in seconds.
 */
export function buildConsistentCopyScript(): string {
  return `COPY=${BACKUP_COPY_DIR}/$RUN
PAUSED="$STATE/runs/$RUN.paused"
TIMER="decabill-backup-resume-$RUN"
uptime_ms() { local up; read -r up _ < /proc/uptime; echo $((\${up%.*} * 1000 + 10#\${up#*.} * 10)); }
write_undo() {
  { printf 'export PATH=%q HOME=/root LC_ALL=C\\nPAUSED=%q\\nCOPY=%q\\n' "$PATH" "$PAUSED" "$COPY"
    declare -f uptime_ms resume
    printf 'if [ "\${1:-}" = timeout ]; then resume timeout; else resume; rm -rf "$COPY"; rm -f "$PAUSED".*; fi\\n'
  } > "$UNDO"
}
# Only containers in the list are resumed: those that somebody else paused are not in it.
resume() { # timeout: called by the timer; script: gives up when Docker does not answer, the timer and the watcher do not
  local c state round=0
  exec 6> "$PAUSED.lock"; flock 6
  if [ -s "$PAUSED" ]; then
    [ "\${1:-}" != timeout ] || : > "$PAUSED.timeout"
    while :; do
      # A container leaves the list only when it is known to run on or to be gone.
      while read -r c; do
        if state="$(docker inspect -f '{{.State.Paused}}' "$c" 2> /dev/null)"; then
          [ "$state" = true ] || continue
          docker unpause "$c" > /dev/null 2>&1 && continue
        elif state="$(docker ps -aq --no-trunc --filter "id=$c" 2> /dev/null)" && [ -z "$state" ]; then
          continue
        fi
        printf '%s\\n' "$c"
      done < "$PAUSED" > "$PAUSED.left"
      mv -f "$PAUSED.left" "$PAUSED"
      [ -s "$PAUSED" ] || break
      round=$((round + 1)); if [ "\${1:-}" = script ] && [ $round -ge 120 ]; then break; fi
      sleep 1
    done
    if [ ! -s "$PAUSED" ]; then uptime_ms > "$PAUSED.ended"; rm -f "$PAUSED"; fi
  fi
  exec 6>&-
}
remote_fs() { # also a drive that does not answer
  local type; type="$(in_time 5 stat -f -c %T -- "$1" 2> /dev/null)"; ! too_late $? || return 0
  case "$type" in nfs*|smb*|cifs*|ceph*|fuse*|9p*|v9fs*|afs*|gfs*|ocfs2*|lustre*|beegfs*|gpfs*|panfs*) [ "$type" != fuseblk ] ;; *) return 1 ;; esac
}
writers() { # running containers that can write to data in this backup: id and folder
  local c kind rw name src t volumes; volumes="$(volumes_root)"
  docker ps -q --no-trunc | while read -r c; do
    mount_rows "$c" | while IFS='|' read -r kind rw name src; do
      [ "$rw" = true ] || continue
      case "$kind" in volume) src="$(volume_dir "$name")"; answers "$src" && [ -d "$src" ] || continue ;; bind) answers "$src" && usable_bind "$src" || continue ;; *) continue ;; esac
      # The root folder becomes empty first: bash does not match "\${x%/}"/* when nothing is left of it.
      src="$(where "$src")"; src="\${src%/}"
      case "$ENTIRE:$src/" in 1:/var/tmp/*) continue ;; esac
      # Monitoring and management tools mount the whole server or all volumes: that is no use of this data.
      case "$volumes" in "$src"/*) continue ;; esac
      while IFS= read -r t; do
        t="\${t%/}"
        case "$src/" in "$t"/*) printf '%s|%s\\n' "$c" "$src"; break ;; esac
        case "$t/" in "$src"/*) printf '%s|%s\\n' "$c" "$t" ;; esac
      done < "$SEC/covered"
    done
  done
}
HANDLES=(); LEAVES=(); OPEN=()
# Opens a folder (for a file: the one it lies in), which must be exactly the expected one. "cd" only takes folders, so
# nothing else that a container puts there is ever opened.
hold() { # number, path
  local folder="$2" leaf="" here="$PWD" fd="" ok=1
  if [ ! -d "$2" ]; then folder="\${2%/*}"; folder="\${folder:-/}"; leaf="\${2##*/}"; fi
  if cd -P -- "$folder" 2> /dev/null && [ "$(readlink "/proc/$$/cwd")" = "$folder" ] && exec {fd}< .; then ok=0; fi
  cd -- "$here" || ok=1
  [ -z "$fd" ] || OPEN+=("$fd")
  HANDLES[$1]="/proc/$$/fd/$fd"; LEAVES[$1]="$leaf"
  return $ok
}
let_go() { local fd; for fd in "\${OPEN[@]}"; do exec {fd}<&-; done; OPEN=(); HANDLES=(); LEAVES=(); }
listing() { # folder, tests of find
  (cd -- "$1" && find . -mindepth 1 "\${@:2}" -printf '%y %i %C@ %s %P\\0') | sort -z
}
names() { sed -z 's/^[^ ]* [^ ]* [^ ]* [^ ]* //'; }
# rsync also ends with an error when a program rewrote a file while it was read. Such files are copied again next time.
copy_again() { # number, handle: takes files that differ out of the list of those that are done; fails for other errors
  local -A again=(); local name row
  [ "$(grep -cvE '^(rsync: \\[sender\\] read errors mapping |file has vanished: |WARNING: .* failed verification|rsync (warning|error): some files|$)' "$SEC/err")" = 0 ] || return 1
  state_of() { (cd -- "$1" && find . -mindepth 1 -printf '%s %T@ %P\\0') | sort -z; }
  while IFS= read -r -d '' name; do again["$name"]=1; done < <(comm -z -23 <(state_of "$2") <(state_of "$COPY/$1") | sed -z 's/^[^ ]* [^ ]* //')
  while IFS= read -r -d '' row; do
    name="\${row#* * * * }"; [ -n "\${again["$name"]:-}" ] || printf '%s\\0' "$row"
  done < "$COPY/$1.next" > "$COPY/$1.done"
  mv -f "$COPY/$1.done" "$COPY/$1.next"
}
copy_file() { # number: never follows a link, neither on the side of the container nor in the copy
  local to="$COPY/$1"
  (cd -- "\${HANDLES[$1]}" && cp -aT --sparse=always --remove-destination -- "./\${LEAVES[$1]}" "$to") 2> "$SEC/err" || return 1
  [ -f "$to" ] && [ ! -L "$to" ] || { rm -rf -- "$to"; echo "not a file any more" > "$SEC/err"; return 1; }
}
copy_round() { # number, live or paused
  local from="\${HANDLES[$1]}" to="$COPY/$1" was="$COPY/$1.was" now="$COPY/$1.now" code start nice=() lenient=()
  if [ -n "\${LEAVES[$1]}" ]; then copy_file "$1"; return; fi
  if [ "$2" = live ]; then
    nice=(nice -n 10 ionice -c2 -n7); lenient=(--ignore-missing-args)
    # Pages of mapped files count as unchanged while they wait for the disk. After this every write shows again.
    start=$(($(date +%s) - 2)); sync -f -- "$from"
    # Files changed just now may change again without a new time: they are copied in any case next time.
    listing "$from" ! -newerct "@$start" > "$COPY/$1.next"
  fi
  listing "$from" > "$now"
  mkdir -p "$to"; [ -e "$was" ] || : > "$was"
  comm -z -13 "$was" "$now" | names > "$COPY/$1.changed"
  comm -z -23 <(cd "$to" && find . -mindepth 1 -printf '%P\\0' | sort -z) <(names < "$now" | sort -z) | (cd "$to" && xargs -0r rm -rf --)
  # The reading side is locked into the folder (chroot of the rsync daemon, here without a network): a container that
  # replaces a folder with a link meanwhile must not get files of the server into the copy.
  printf '%s\\n' 'use chroot = yes' 'uid = 0' 'gid = 0' 'read only = yes' 'munge symlinks = no' 'log file = /dev/null' '[data]' "path = $from" > "$COPY/$1.conf"
  RSYNC_CONNECT_PROG="rsync --daemon --config=$COPY/$1.conf" "\${nice[@]}" rsync -aHAXSI --numeric-ids --from0 --files-from="$COPY/$1.changed" "\${lenient[@]}" decabill::data/ "$to/" 2> "$SEC/err"; code=$?
  chown --reference="$from" "$to" && chmod --reference="$from" "$to" && touch -r "$from" "$to" || return 1
  if [ "$2" = live ]; then
    if [ $code = 23 ]; then copy_again "$1" "$from" && code=0; fi
    mv -f "$COPY/$1.next" "$was"; [ $code = 0 ] || [ $code = 24 ]
  else
    [ $code = 0 ]
  fi
}
copy_all() { # live or paused
  local n
  for n in $(seq "$(grep -c . "$SEC/stage")"); do
    copy_round "$n" "$1" || { tail -n 3 "$SEC/err" 2> /dev/null | cut -c1-300; return 1; }
  done
}
label_of() { if is_task "$1"; then task_service "$1"; else cname "$1"; fi; }
pause_writers() { # held containers go to $SEC/held; fails when one runs on
  local c name state ok=0
  while read -r c; do
    name="$(label_of "$c")"
    exec 6> "$PAUSED.lock"; flock 6
    if [ -e "$PAUSED.timeout" ]; then ok=1; fi
    state="$(docker inspect -f '{{.State.Running}} {{.State.Paused}}' "$c" 2> /dev/null)"
    # Paused by somebody else: it stays that way.
    if [ "$state" = 'true false' ] && [ $ok = 0 ]; then
      printf '%s\\n' "$c" >> "$PAUSED"
      if ! docker pause "$c" > /dev/null 2>&1; then
        grep -vxF "$c" "$PAUSED" > "$PAUSED.new"; mv -f "$PAUSED.new" "$PAUSED"
        warn pause_interrupted "$name"; ok=1
      fi
    fi
    exec 6>&-
    printf '%s %s\\n' "$c" "$name" >> "$SEC/held"
    [ $ok = 0 ] || break
  done < "$SEC/writers"
  return $ok
}
all_quiet() { # after the copy: every container is still held and no other one writes to the data
  local c name
  if [ -e "$PAUSED.timeout" ]; then warn pause_timeout "$PAUSE_MAX"; return 1; fi
  while read -r c name; do
    [ "$(docker inspect -f '{{.State.Paused}}' "$c" 2> /dev/null)" = true ] || { warn pause_interrupted "$name"; return 1; }
  done < "$SEC/held"
  writers | cut -d'|' -f1 | sort -u > "$SEC/writers.now"
  while read -r c; do
    [ "$(docker inspect -f '{{.State.Paused}}' "$c" 2> /dev/null)" = true ] || { warn pause_interrupted "$(label_of "$c")"; return 1; }
  done < "$SEC/writers.now"
}
drop_copy() { OVERLAY=""; rm -rf "$COPY"; }
# Leaves the list $OVERLAY (number and path) for the upload when the copy can be used, see "safely".
consistent_copy() { make_copy; let_go; }
make_copy() {
  local c p t last="" n=0 size=0 one free total need reserve from ok=1
  while IFS= read -r p; do where "$p"; done < "$SEC/files" | sort -u > "$SEC/covered"
  writers > "$SEC/found"
  : > "$SEC/stage"
  while IFS= read -r p; do
    # Folders below another one are part of its copy.
    if [ -n "$last" ]; then case "$p/" in "$last"/*) continue ;; esac; fi
    if remote_fs "$p"; then [ $ENTIRE = 1 ] || warn pause_not_covered "$p"; continue; fi
    while IFS= read -r t; do case "$t/" in "$p"/*) warn pause_not_covered "$p"; continue 2 ;; esac; done < "$SEC/dead"
    for t in ${[BACKUP_STATE_DIR, BACKUP_TOOLS_DIR, BACKUP_CACHE_DIR, BACKUP_SECRETS_DIR].join(' ')}; do
      case "$t/" in "$p"/*) warn pause_not_covered "$p"; continue 2 ;; esac
    done
    last="$p"
    if ! hold $((n + 1)) "$p"; then log "$p is not the folder it was: a container may have replaced it with a link"; warn pause_not_covered "$p"; continue; fi
    n=$((n + 1)); printf '%s\\n' "$p" >> "$SEC/stage"
  done < <(cut -d'|' -f2- "$SEC/found" | sort -u)
  while IFS='|' read -r c p; do
    while IFS= read -r t; do case "$p/" in "$t"/*) printf '%s\\n' "$c" ;; esac; done < "$SEC/stage"
  done < "$SEC/found" | sort -u > "$SEC/writers"
  if [ ! -s "$SEC/writers" ]; then log "No running container writes to this data: nothing to pause"; return 0; fi
  for n in $(seq "$(grep -c . "$SEC/stage")"); do
    # Nothing comes back for a file that was replaced just now.
    one="$( (cd -- "\${HANDLES[$n]}" && du -s -B1 -- "./\${LEAVES[$n]}") 2> /dev/null | head -n 1 | cut -f1 | tr -dc 0-9)"; size=$((size + \${one:-0}))
  done
  read -r total free < <(df -B1 --output=size,avail "$STATE" | tail -n 1)
  reserve=$((total / 20)); [ $reserve -ge 1073741824 ] || reserve=1073741824
  need=$((size + size / 10 + reserve))
  if [ "$free" -lt $need ]; then
    warn pause_no_space "$(((need - free + 1048575) / 1048576))"; return 0
  fi
  log "Copying the data of $(grep -c . "$SEC/writers") containers ($((size / 1048576)) MiB)"
  write_undo
  mkdir -p "$COPY" /etc/tmpfiles.d && echo 'R! ${BACKUP_COPY_DIR}' > ${BACKUP_TMPFILES_PATH} || { warn pause_failed ""; return 0; }
  watch_run || { warn pause_failed ""; drop_copy; return 0; }
  copy_all live && copy_all live || { warn pause_failed ""; drop_copy; return 0; }
  # Containers may have come or gone while the data was copied.
  writers > "$SEC/found"
  while IFS='|' read -r c p; do
    while IFS= read -r t; do case "$p/" in "$t"/*) printf '%s\\n' "$c" ;; esac; done < "$SEC/stage"
  done < "$SEC/found" | sort -u > "$SEC/writers"
  systemd-run --quiet --collect --unit="$TIMER" --on-active="\${PAUSE_MAX}s" --timer-property=AccuracySec=100ms --property=TimeoutStartSec=infinity /bin/bash "$UNDO" timeout > /dev/null 2>&1 && systemctl is-active --quiet "$TIMER.timer" || {
    warn pause_failed ""; drop_copy; return 0
  }
  : > "$SEC/held"
  log "Pausing the containers"
  from="$(uptime_ms)"
  if pause_writers; then
    if ! copy_all paused; then ok=0; warn pause_failed ""; drop_copy; elif ! all_quiet; then ok=0; fi
  else
    ok=0
    [ ! -e "$PAUSED.timeout" ] || warn pause_timeout "$PAUSE_MAX"
  fi
  resume script
  # The timer goes on trying when a container could not be resumed.
  if [ ! -s "$PAUSED" ]; then systemctl stop "$TIMER.timer" > /dev/null 2>&1; else ok=0; warn pause_failed ""; fi
  # Nothing to report when all of them were paused by somebody else.
  if [ -s "$PAUSED.ended" ]; then
    p=$(($(cat "$PAUSED.ended") - from))
    log "The containers run again after $((p / 1000)).$(printf '%03d' $((p % 1000))) s"
    emit paused "$(((p + 999) / 1000))"
  fi
  [ $ok = 1 ] || log "This copy is not consistent"
  if [ -d "$COPY" ]; then
    rm -f "$COPY"/*.was "$COPY"/*.now "$COPY"/*.changed "$COPY"/*.next "$COPY"/*.conf
    awk '{ print NR "|" $0 }' "$SEC/stage" > "$COPY/overlay"
    OVERLAY="$COPY/overlay"
  fi
}`;
}
