import { SWARM_VOLUMES_DIR } from './container-swarm-volumes.constants';

/**
 * Plain `sh` (dash, bash, busybox). Commands: `check` (once, before Docker starts), `run` (for good), `disarm` (when
 * the program ends), `status` (one line per volume for Decabill: `<id> <state> <count> <used> <link> [<restored>]`).
 */
export const SWARM_VOLUME_GUARD_SCRIPT = `#!/bin/sh
# Written by Decabill: keeps Docker swarm services off missing or empty volumes. Do not change.
R=${SWARM_VOLUMES_DIR}
# Minutes between two raises of the counter while a volume is in use.
BEAT=5
umask 077

# Never asks Docker while it is not running: its socket would start it.
docker_up() {
  P=
  read -r P 2>/dev/null </var/run/docker.pid
  [ -n "$P" ] && [ -d "/proc/$P" ]
}

# Survives a power cut: written next to it, flushed, renamed.
put() {
  printf '%s\\n' "$3" >"$1/.$2.new" || return 1
  sync "$1/.$2.new" 2>/dev/null
  mv -f "$1/.$2.new" "$1/$2" && sync "$1" 2>/dev/null
  return 0
}

number() {
  N=
  [ -f "$1" ] && read -r N 2>/dev/null <"$1"
  case "$N" in '' | *[!0-9]*) N=0 ;; esac
  echo "$N"
}

# Something is in it (a file: it is not empty).
filled() {
  if [ -d "$1" ]; then
    [ -n "$(find "$1/" -mindepth 1 -maxdepth 1 ! -name lost+found -print 2>/dev/null | head -n 1)" ]
  else
    [ -s "$1" ]
  fi
}

# A restore of Backups writes to the volume $1. Only the restore itself ends this, also after it failed.
restoring() {
  [ -s "$1/blocked" ] && read -r B <"$1/blocked" && [ "$B" = restoring ]
}

raise() { put "$1" count $(($(number "$1/count") + 1)); }

# What Docker runs and which of our volumes it knows.
containers() {
  KNOWN=1
  RUNNING=
  DEFINED=
  docker_up || return 0
  RUNNING=$(timeout 10 docker ps --no-trunc --format '{{.ID}} {{.Mounts}}' 2>/dev/null) || KNOWN=
  L=$(timeout 10 docker volume ls -q --filter name=dcb_ 2>/dev/null) || KNOWN=
  [ -z "$L" ] || DEFINED=$(timeout 10 docker volume inspect -f '{{.Name}} {{.Driver}} {{index .Options "device"}} {{.Mountpoint}}' $L 2>/dev/null)
}

# Ids of the running containers with the volume $1 (directory $2).
users_of() {
  printf '%s\\n' "$RUNNING" | while read -r C M; do
    case ",$M," in *",$1,"* | *",$2/mount,"*) echo "$C" ;; esac
  done
}

# Docker uses an existing volume of the same name and ignores where ours is. An empty one is removed.
name_taken() {
  printf '%s\\n' "$DEFINED" | grep -F "$1 " | grep -qvF "$1 local $2/mount " || return 1
  M=$(timeout 10 docker volume inspect -f '{{.Mountpoint}}' "$1" 2>/dev/null) || return 1
  [ -d "$M" ] && ! filled "$M" && docker volume rm "$1" >/dev/null 2>&1 && return 1
  return 0
}

one() {
  V=$1
  I=\${V##*/}
  NAME=dcb_$(printf %s "$I" | tr -d -)
  U=$(users_of "$NAME" "$V")
  WHY=
  if restoring "$V"; then
    WHY=restoring
  elif [ -s "$V/hold" ]; then
    read -r WHY <"$V/hold"
  elif [ ! -e "$V/data" ]; then
    # Backups moves the data aside while it writes.
    if [ -e "$V/restoring" ] || [ -L "$V/restoring" ]; then WHY=restoring; else WHY=missing; fi
  elif filled "$V/data"; then
    [ -e "$V/used" ] || put "$V" used "$(date +%s)"
  elif [ -e "$V/used" ]; then
    WHY=empty
  fi
  # It runs on that other volume, not on ours: ended at once. Without the container an empty one can be removed.
  if [ -n "$U" ] && name_taken "$NAME" "$V"; then
    timeout 30 docker stop -t 10 $U >/dev/null 2>&1
    docker rm -f $U >/dev/null 2>&1
    U=
  fi
  if [ -n "$U" ]; then
    [ -e "$V/shared" ] && [ -z "$WHY" ] || rm -f "$V/mount"
    for C in $U; do
      grep -qxF "$C" "$V/runs" 2>/dev/null || raise "$V"
    done
    printf '%s\\n' "$U" >"$V/runs"
    [ -z "$(find "$V/count" -mmin +$BEAT 2>/dev/null)" ] || raise "$V"
    [ ! -e "$V/shared" ] || [ -n "$WHY" ] || [ -L "$V/mount" ] || ln -s data "$V/mount"
    [ -s "$V/hold" ] || restoring "$V" || rm -f "$V/blocked"
    return 0
  fi
  if [ -z "$WHY" ] && name_taken "$NAME" "$V"; then WHY=name_taken; fi
  if [ -n "$WHY" ]; then
    rm -f "$V/mount"
    # The mark of a restore is neither replaced nor written again: the restore may just have ended.
    [ "$WHY" != restoring ] && ! restoring "$V" || return 0
    grep -qxF "$WHY" "$V/blocked" 2>/dev/null || put "$V" blocked "$WHY"
    return 0
  fi
  # Docker did not answer: something may run, so nothing new is let in.
  [ -n "$KNOWN" ] || return 0
  rm -f "$V/runs"
  # The restore may have begun since the check.
  ! restoring "$V" || return 0
  rm -f "$V/blocked"
  [ -L "$V/mount" ] || ln -s data "$V/mount"
}

pass() {
  containers
  for E in "$R"/*/; do
    [ ! -f "$E/meta.json" ] || one "\${E%/}"
  done
}

# Without asking Docker: is there a volume whose link does not fit any more?
stale() {
  for E in "$R"/*/; do
    [ -f "$E/meta.json" ] || continue
    if [ -L "$E/mount" ]; then
      [ ! -s "$E/hold" ] || return 0
      filled "$E/data" || { [ -e "$E/data" ] && [ ! -e "$E/used" ]; } || return 0
    elif restoring "$E"; then
      continue
    elif [ -s "$E/blocked" ]; then
      [ -s "$E/hold" ] || ! filled "$E/data" || return 0
    elif [ ! -s "$E/runs" ]; then
      return 0
    elif [ ! -e "$E/used" ] && filled "$E/data"; then
      # Its first data: from now on it must not be empty.
      return 0
    fi
  done
  return 1
}

events() {
  while :; do
    S=$(date +%s)
    if docker_up; then
      docker events --since "$S" --filter type=container --filter type=volume --filter event=start --filter event=die --filter event=create --format x 2>/dev/null
    fi
    echo x
    sleep 1
  done
}

ticks() {
  T=0
  while sleep 2; do
    T=$((T + 1))
    if [ $((T % 15)) = 0 ]; then echo x; else echo t; fi
  done
}

case "$1" in
  check) pass ;;
  run)
    trap 'exit 0' TERM INT
    { ticks & events; } | {
      pass
      while read -r W; do
        if [ "$W" = x ] || stale; then pass; fi
      done
    }
    ;;
  disarm) for E in "$R"/*/; do [ ! -f "$E/meta.json" ] || rm -f "$E/mount"; done ;;
  status)
    containers
    for E in "$R"/*/; do
      [ -f "$E/meta.json" ] || continue
      V=\${E%/}
      I=\${V##*/}
      S=locked
      [ ! -L "$V/mount" ] || S=ready
      [ -e "$V/data" ] || { [ ! -e "$V/restoring" ] && [ ! -L "$V/restoring" ]; } || S=restoring
      [ ! -s "$V/blocked" ] || read -r S <"$V/blocked"
      [ -z "$(users_of "dcb_$(printf %s "$I" | tr -d -)" "$V")" ] || S=running
      [ -s "$V/hold" ] && H=held || H=free
      [ -e "$V/used" ] && Y=used || Y=new
      W=
      [ ! -s "$V/restored" ] || read -r W <"$V/restored"
      printf '%s %s %s %s %s %.40s\\n' "$I" "$S" "$(number "$V/count")" "$Y" "$H" "$W"
    done
    ;;
esac
`;
