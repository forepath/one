import { BACKUP_CACHE_DIR, BACKUP_SECRETS_DIR, BACKUP_VIEW_DIR } from '../constants/backup-manager.constants';

/**
 * For everything that reads. Runs in a mount namespace of its own (`unshare -m`): switches links off in the folders of
 * the list (`$1`, one per line), shows a copy of the data at the original paths (`$2`, see `consistent_copy`) and starts
 * the command. Links are still read and stored as links, but nothing gets anywhere through one, whenever it was made.
 *
 * Every folder of the list becomes a mount point, which cannot be replaced or removed, and no hard link crosses it. That
 * does not matter for reading; for writing see `ROOTED`.
 *
 * `-c` matters: without it, `mount` follows links by itself before it asks the kernel.
 */
const SHIELD = `writable="$1"; overlay="$2"; shift 2
fail() { echo "links in the folders of containers could not be switched off: $1" >&2; exit 1; }
while IFS= read -r d; do
  # Gone, or reached through a link in a folder above that is switched off already.
  [ -d "$d" ] || continue
  mount -c --rbind -- "$d" "$d" || fail "$d"
  while IFS= read -r m; do m="$(printf "%b" "$m")"; mount -c -o remount,bind,nosymfollow -- "$m" || fail "$m"; done < <(findmnt -rno TARGET -R -M "$d")
done < "$writable"
while IFS="|" read -r n p; do
  mount -c --bind -- "\${overlay%/*}/$n" "$p" && mount -c -o remount,bind,nosymfollow -- "$p" || fail "$p"
done < "$overlay"
exec "$@"`;
/**
 * For everything that writes. Shows the whole server once more below `$1`, in a mount namespace of its own, with links
 * switched off on every mount above, at or below the folders in `$2` (one per line), and starts the command, which
 * writes below `$1`. There are no other mount points than the real ones: files, folders and hard links can be replaced
 * as usual. It does not matter who made a link either: none is followed.
 */
const ROOTED = `view="$1"; into="$2"; shift 2; n=0
fail() { echo "links could not be switched off for writing: $1" >&2; exit 1; }
[ "$(readlink /proc/self/ns/mnt)" != "$(readlink "/proc/$PPID/ns/mnt")" ] || fail "no namespace"
mount -c --rbind -- / "$view" || fail /
while read -r m has; do
  case "$m" in *\\\\*) m="$(printf "%b" "$m")" ;; esac
  case "$m/" in "$view"/*) ;; *) continue ;; esac
  at="\${m#"$view"}/"; hit=0
  while IFS= read -r t; do t="\${t%/}/"; case "$t" in "$at"*) hit=1 ;; esac; case "$at" in "$t"*) hit=1 ;; esac; done < "$into"
  [ $hit = 1 ] || continue
  keep=""
  for o in ro nosuid nodev noexec noatime nodiratime relatime; do case ",$has," in *",$o,"*) keep="$keep$o," ;; esac; done
  mount -c -o "remount,bind,\${keep}nosymfollow" -- "$m" || fail "$m"
  [ "$at" != / ] || n=1
done < <(findmnt -rno TARGET,VFS-OPTIONS)
[ $n = 1 ] || fail "$view"
exec "$@"`;
/** Resolves the folders on stdin and prints those that exist; ends without an answer when one of them has none. */
const RESOLVE = `xargs -r -d "\\n" readlink -m -- | while IFS= read -r d; do [ ! -d "$d" ] || printf "%s\\n" "$d"; done`;

/** Folders of containers that are remembered: the ones seen last. */
export const REMEMBERED_FOLDERS = 5000;

/**
 * Containers can replace a folder in their volumes with a link at any time. The scripts run as root, so such a link must
 * never decide what they read or write:
 *
 * - `astray <path>`: a link that a container could have made decides where the path leads (also its last part). If not,
 *   `ARRIVED` is the path without any links, otherwise `ASTRAY` says why not. The same for a network drive that is gone;
 * - `safely <command>`: runs a function or program; every restic call (`r`) and every `guarded <program>` in it runs with
 *   links switched off in those folders, which leaves no gap between a check and the use. Only for reading;
 * - `writing <folders> <command>`: the same for writing. The folders (one per line, as in `ARRIVED`) are where it writes;
 *   the command finds them below `$VIEW`, where no link at all is followed.
 *
 * Which folders belong to containers: those of the containers and volumes that exist, the ones of containers seen in
 * earlier runs (a link outlives its container), and the ones the backup knows (`containerFolders`). Only paths that
 * Docker reports are remembered, never anything a container wrote. Folders that make a container the master of the
 * server anyway are left out: `/`, `/etc` or the tools of the backup.
 *
 * `need_folders` ends the script when Docker is installed but does not answer: the list would silently be too short.
 */
export function buildLinkGuardScript(containerFolders: readonly string[] = []): string {
  const quote = (text: string) => `'${text.replace(/'/g, `'\\''`)}'`;

  return `SHIELD=${quote(SHIELD)}
ROOTED=${quote(ROOTED)}
RESOLVE=${quote(RESOLVE)}
VIEW=${BACKUP_VIEW_DIR}
FOLDERS="$STATE/folders"
KNOWN=${quote(containerFolders.join('\n'))}
GUARD=()
volumes_root() { local d; d="$(timeout 60 docker info -f '{{.DockerRootDir}}' 2> /dev/null)"; printf '%s/volumes/' "$(where "\${d:-/var/lib/docker}")"; }
# A network drive whose server is gone lets everybody wait who touches it, and this script holds the lock of the server.
in_time() { local s="$1"; shift; timeout -s KILL "$s" "$@"; }
too_late() { [ "$1" = 137 ] || [ "$1" = 124 ]; } # exit code of "in_time", which depends on the system
dead_mounts() { # once per run
  local m type
  [ ! -e "$SEC/dead" ] || return 0
  while read -r m type; do
    case "$type" in nfs*|cifs|smb*|fuse*|ceph*|9p|afs*|gfs2|ocfs2*|lustre*|beegfs*|glusterfs*) ;; *) continue ;; esac
    m="$(printf '%b' "$m")"
    in_time 5 stat -f -- "$m" > /dev/null 2>&1
    ! too_late $? || { log "$m does not answer" >&2; printf '%s\\n' "$m"; }
  done < <(findmnt -rno TARGET,FSTYPE 2> /dev/null | sort -u) > "$SEC/dead.new"
  mv -f "$SEC/dead.new" "$SEC/dead"
}
on_dead() { # path: on a drive that does not answer
  local m; dead_mounts
  while IFS= read -r m; do case "$1/" in "$m"/*) return 0 ;; esac; done < "$SEC/dead"
  return 1
}
answers() { on_dead "$1" && return 1; in_time 5 stat -L -- "$1" > /dev/null 2>&1; ! too_late $?; }
where() { if on_dead "$1" || ! in_time 5 readlink -m -- "$1"; then printf '%s\\n' "$1"; fi; } # path without links, or as it is
target() { where "$(readlink -- "$1")"; } # where a link leads that Decabill made itself: its text is the full path
reported_folders() { # what Docker knows now; fails without an answer
  local ids volumes i
  for i in 1 2 3; do
    ids="$(timeout 60 docker ps -aq --no-trunc 2> /dev/null)" || return 1
    [ -n "$ids" ] || break
    # One that was removed meanwhile lets this fail as well.
    if timeout 60 docker inspect -f '{{range .Mounts}}{{.Type}}|{{.RW}}|{{.Name}}|{{.Source}}{{println}}{{end}}' $ids > "$SEC/mounts" 2> /dev/null; then break; fi
    [ $i -lt 3 ] && has_docker || return 1
  done
  volumes="$(timeout 60 docker volume ls -q 2> /dev/null)" || return 1
  timeout 60 docker volume inspect -f '{{index .Options "device"}}' $volumes > "$SEC/devices" 2> /dev/null
  ! too_late $? || return 1
  { [ -z "$ids" ] || sed -n 's/^bind|true|[^|]*|//p' "$SEC/mounts"
    cat "$SEC/devices"
  } | grep -a '^/[^[:cntrl:]]*$' | awk 'length($0) < 4096' | sort -u > "$SEC/reported"
  return 0
}
remember_folders() {
  { if [ -f "$FOLDERS" ]; then grep -avxFf "$SEC/reported" "$FOLDERS"; fi; cat "$SEC/reported"; } | tail -n ${REMEMBERED_FOLDERS} > "$FOLDERS.new" || { rm -f "$FOLDERS.new"; return 0; }
  if cmp -s "$FOLDERS.new" "$FOLDERS"; then rm -f "$FOLDERS.new"; else mv -f "$FOLDERS.new" "$FOLDERS"; fi
}
existing_folders() { # stdin: paths; without links, without those that do not answer
  local d
  while IFS= read -r d; do case "$d" in /*) on_dead "$d" || printf '%s\\n' "$d" ;; esac; done | sort -u > "$SEC/all"
  if ! in_time 20 bash -c "$RESOLVE" < "$SEC/all" > "$SEC/there" 2> /dev/null; then
    # A link that leads to such a drive: found once, then left out.
    while IFS= read -r d; do in_time 3 bash -c "$RESOLVE" <<< "$d" 2> /dev/null || { log "$d does not answer" >&2; printf '%s\\n' "$d" >> "$SEC/dead"; }; done < "$SEC/all" > "$SEC/there"
  fi
  cat "$SEC/there"
}
container_folders() { # stdin: paths; those in which links are switched off, only the topmost ones
  local d t top=" " volumes; volumes="$(volumes_root)"
  existing_folders | while IFS= read -r d; do
    d="\${d%/}"
    case "$d/" in /usr/local/*|/usr/share/*|/usr/src/*) ;; /usr/*|/bin/*|/sbin/*|/lib/*|/lib64/*|/proc/*|/sys/*|/dev/*|/run/*|/etc/ssl/*|/etc/pki/*) continue ;; esac
    for t in /usr /run /etc/resolv.conf /etc/ssl /etc/pki "$TOOLS" "$STATE" ${BACKUP_CACHE_DIR} ${BACKUP_SECRETS_DIR} "\${volumes%/}"; do case "$t/" in "$d"/*) continue 2 ;; esac; done
    printf '%s/\\n' "$d"
  done | sort -u | while IFS= read -r d; do
    case "$d" in "$top"*) ;; *) top="$d"; printf '%s\\n' "\${d%/}" ;; esac
  done
}
writable_folders() { # to $SEC/writable; fails without an answer of Docker
  if command -v docker > /dev/null 2>&1; then
    if reported_folders; then remember_folders; elif [ -e "$SEC/writable" ]; then return 0; elif docker_off; then
      # What Docker has written down about its containers, whether they may write or not.
      cat /var/lib/docker/containers/*/config.v2.json 2> /dev/null | grep -aoE '"Source":"/[^"]*"' | cut -d'"' -f4 | sort -u > "$SEC/reported"; remember_folders
    else return 1; fi
  fi
  timeout 60 docker volume inspect -f '{{.Mountpoint}}' $(timeout 60 docker volume ls -q 2> /dev/null) > "$SEC/points" 2> /dev/null
  ! too_late $? || return 1
  { cat "$FOLDERS" "$SEC/reported" "$SEC/points" 2> /dev/null
    printf '%s\\n' "$VOLUMES"/*/data "$VOLUMES"/*/restoring "$KNOWN"
  } | container_folders > "$SEC/writable.new"
  mv -f "$SEC/writable.new" "$SEC/writable"
}
# Not running and not meant to: no container works, and none can start.
docker_off() {
  local unit
  if pgrep -x dockerd > /dev/null; then return 1; fi
  for unit in docker.service docker.socket snap.docker.dockerd.service; do
    if systemctl is-active -q "$unit" 2> /dev/null || systemctl is-enabled -q "$unit" 2> /dev/null; then return 1; fi
  done
  return 0
}
need_folders() {
  local i began=$SECONDS
  for i in 1 2 3 4 5 6 7 8 9 10 11 12; do writable_folders && return 0; [ $((SECONDS - began)) -lt 60 ] || break; sleep 5; done
  die "$1" "Docker is installed but does not answer: which folders containers can write to is not known"
}
astray() { # path
  local rest="$1" at="" part folder n=0 unknown=0
  ARRIVED=""; ASTRAY="leads through a link in a folder that containers can write to"
  [ -e "$SEC/writable" ] || return 0
  while [ -n "$rest" ]; do
    part="\${rest%%/*}"; case "$rest" in */*) rest="\${rest#*/}" ;; *) rest="" ;; esac
    case "$part" in ''|.) continue ;; ..) at="\${at%/*}"; continue ;; esac
    if [ -s "$SEC/dead" ] && on_dead "$at/$part"; then ASTRAY="is on a network drive that does not answer"; return 0; fi
    if [ ! -L "$at/$part" ]; then at="$at/$part"; continue; fi
    while IFS= read -r folder; do case "$at/" in "$folder"/*) return 0 ;; esac; done < "$SEC/writable"
    # A container that could make links right in these folders would be the master of the server anyway.
    case "$at" in ''|/etc|/var) ;; *) unknown=1 ;; esac
    n=$((n + 1)); [ $n -le 40 ] || return 0
    part="$(readlink -- "$at/$part")"; rest="$part/$rest"
    case "$part" in /*) at="" ;; esac
  done
  # Nobody may know the container any more that made it: nothing legitimate leads there.
  if [ $unknown = 1 ]; then case "$at/" in /etc/*|/root/.ssh/*|/var/spool/*) ASTRAY="leads through a link to settings of the server"; return 0 ;; esac; fi
  ARRIVED="\${at:-/}"
  return 1
}
safely() { # function or program, arguments: with the selected folders, whoever can write to them
  writable_folders
  { cat "$SEC/writable"; if [ -s "$SEC/files" ]; then while IFS= read -r d; do [ -L "$d" ] || printf '%s\\n' "$d"; done < "$SEC/files"; fi; } | container_folders > "$SEC/shield"
  local GUARD=(unshare -m /bin/bash -c "$SHIELD" shield "$SEC/shield" "\${OVERLAY:-/dev/null}")
  "$@"
}
writing() { # folders, function or program, arguments
  printf '%s\\n' "$1" > "$SEC/into"; shift
  mkdir -p -m 700 "$VIEW"
  local GUARD=(unshare -m /bin/bash -c "$ROOTED" rooted "$VIEW" "$SEC/into")
  "$@"
}
guarded() { "\${GUARD[@]}" "$@"; }`;
}
