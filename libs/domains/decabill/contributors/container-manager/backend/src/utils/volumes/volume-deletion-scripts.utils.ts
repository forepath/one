import { SWARM_VOLUMES_DIR, type SwarmVolumeKeptReason } from '../../constants/container-swarm-volumes.constants';
import { SWARM_VOLUME_DELETING_EXIT_CODE } from '../../constants/swarm-exit-codes.constants';

import { volumeDockerName } from './volume-names.utils';
import { directory } from './volume-script-values.utils';

/** A large directory is deleted on in the background. */
const DELETE_WAIT_SECONDS = 40;
/** Held by a backup or restore of the Backups add-on as long as it runs on the server. */
const BACKUP_LOCK = '/run/decabill-backup.lock';
const KEPT_REASONS: Readonly<Record<number, SwarmVolumeKeptReason>> = {
  4: 'unreachable',
  64: 'in_use',
  67: 'restoring',
  70: 'outside',
  74: 'changing',
  75: 'backup',
  76: 'unclear',
  77: 'set_aside',
};
/** Whether something is mounted on a folder or below it. */
const MOUNTED = `mounted() { awk -v p="$1/" 'index($5 "/", p) == 1 { f = 1 } END { exit !f }' /proc/self/mountinfo; }`;
const REST_NOT_MOUNTED = 'for E in "$R/.deleted-${V##*/}".*; do ! mounted "$E" || exit 70; done';

/** Reason behind the exit code of {@link swarmVolumeDeleteScript}. */
export function volumeKeptReason(code: number | null): SwarmVolumeKeptReason {
  return KEPT_REASONS[code ?? 0] ?? 'failed';
}

/** Deletes what {@link swarmVolumeDeleteScript} put aside, in the background, and waits for it for a moment. */
function deletionLines(seconds: number): string[] {
  return [
    'left() { for E in "$R/.deleted-${V##*/}".*; do if [ -e "$E" ] || [ -L "$E" ]; then return 0; fi; done; return 1; }',
    'F="$R/.failed-${V##*/}"',
    'left || { rm -f "$F"; exit 0; }',
    // `rm` would go through a mount from the same disk: nothing is deleted while something is mounted in there.
    MOUNTED,
    REST_NOT_MOUNTED,
    // The path is only complete in the command that deletes, so this script does not find itself.
    // The option only stops at other file systems, and not every `rm` has it.
    'O=; rm -rf --one-file-system -- "$R/.none" 2>/dev/null && O=--one-file-system',
    `pgrep -f "rm -rf .*-- $R/.deleted-\${V##*/}[.]" >/dev/null || { rm -f "$F"; setsid nohup sh -c 'F=$1; O=$2; shift 2; rm -rf $O -- "$@" || : > "$F"' sh "$F" "$O" "$R/.deleted-\${V##*/}".* >/dev/null 2>&1 & }`,
    `i=0; while left; do [ ! -e "$F" ] || { rm -f "$F"; exit 1; }; i=$((i+1)); [ $i -lt ${seconds} ] || exit ${SWARM_VOLUME_DELETING_EXIT_CODE}; sleep 1; done`,
  ];
}

/** Whether a large folder is gone by now; never touches the folder of the volume itself. */
export function swarmVolumeDeletionScript(id: string): string {
  return [
    `V=${directory(id)}`,
    `R=${SWARM_VOLUMES_DIR}`,
    '[ ! -e "$R" ] || [ "$(readlink -f "$R")" = "$R" ] || exit 70',
    // It ended without success since the last look: told once, never started over silently.
    'F="$R/.failed-${V##*/}"',
    '[ ! -e "$F" ] || { rm -f "$F"; for E in "$R/.deleted-${V##*/}".*; do { [ ! -e "$E" ] && [ ! -L "$E" ]; } || exit 1; done; }',
    ...deletionLines(3),
    'exit 0',
  ].join('\n');
}

/**
 * Checks whether nothing uses a volume and prints when it was used last (seconds, 0: never). `remove`: then deletes its
 * directory and its Docker volume. The directory is first renamed, so nothing can start on it; if something was faster,
 * it goes back. A path of the customer is only a link in the directory: links are deleted, never followed.
 * Containers of ended tasks never start again and do not count (Docker keeps the definition as long as they are there).
 */
export function swarmVolumeDeleteScript(id: string, remove: boolean): string {
  const name = volumeDockerName(id);

  return [
    'umask 077',
    `V=${directory(id)}`,
    `R=${SWARM_VOLUMES_DIR}`,
    'docker info >/dev/null 2>&1 || exit 4',
    '[ ! -e "$R" ] || [ "$(readlink -f "$R")" = "$R" ] || exit 70',
    '[ ! -L "$V" ] || exit 70',
    MOUNTED,
    `restoring() { [ "$(cat "$1/blocked" 2>/dev/null)" = restoring ] || [ -e "$1/restoring" ] || [ -L "$1/restoring" ] || [ -e "$1/locked" ]; }`,
    // Where a path leads, also when the folder has another name by now.
    'real() { readlink -m "$1" 2>/dev/null || readlink -f "$1" 2>/dev/null || readlink "$1" 2>/dev/null; }',
    'within() { for E in "$1" "$(real "$1")"; do case "$E/" in "$V"/*) return 0;; esac; done; return 1; }',
    `volumes() { A=$(docker volume ls -q) || return 1; [ -z "$A" ] || A=$(docker volume inspect -f '{{.Name}} {{index .Options "device"}}' $A 2>/dev/null) || return 1; printf '%s\\n' "$A" | while read -r I D; do ! within "$D" || printf '%s\\n' "$I"; done; }`,
    `containers() { A=$(docker ps -aq) || return 1; [ -z "$A" ] || docker inspect -f '{{$c := .}}{{range .Mounts}}{{$c.State.Status}} {{with index $c.Config.Labels "com.docker.swarm.task.id"}}task{{else}}-{{end}} {{$c.Name}} {{or .Name "-"}} {{.Source}}{{println}}{{end}}' $A 2>/dev/null; }`,
    'busy() {',
    // Whatever a container has of it: by name, by path, below it, over a link, or as another volume on this path.
    // An error is never "not used": one that ends in between is looked for again, then the data stays.
    'N=$(volumes) || { sleep 1; N=$(volumes); } || { sleep 1; N=$(volumes); } || exit 76',
    `N=" ${name} $(printf '%s ' $N)"`,
    'M=$(containers) || { sleep 1; M=$(containers); } || { sleep 1; M=$(containers); } || exit 76',
    'docker info >/dev/null 2>&1 || exit 4',
    'while read -r S K C A P; do',
    '[ -n "$C" ] || continue',
    'case "$S $K" in "exited task"|"dead task"|"created task") continue;; esac',
    `case "$N" in *" $A "*) printf '%s\\n' "\${C##*/}"; exit 64;; esac`,
    `! within "$P" || { printf '%s\\n' "\${C##*/}"; exit 64; }`,
    'done <<DECABILL_EOF',
    '$M',
    'DECABILL_EOF',
    `M=$(docker volume inspect -f '{{.Mountpoint}}' ${name} 2>/dev/null)`,
    '[ -z "$M" ] || ! mounted "$M" || exit 64',
    '}',
    'busy',
    '! mounted "$V" || exit 70',
    // What an earlier deletion left goes with it: known before the folder gets its other name.
    REST_NOT_MOUNTED,
    '! restoring "$V" || exit 67',
    '[ "$(cat "$V/copy" 2>/dev/null)" != running ] || ! pgrep -f "$V/copy.sh" >/dev/null || exit 74',
    // Held until the folder has its new name; the program that deletes does not inherit it.
    `if [ -e ${BACKUP_LOCK} ]; then exec 8<${BACKUP_LOCK}; flock -n 8 || exit 75; fi`,
    ...(remove
      ? [
          'if [ -d "$V" ]; then',
          'T="$R/.deleted-${V##*/}.$(date +%s)"',
          'mv "$V" "$T" || exit 1',
          'sleep 1',
          // Never into a folder somebody made meanwhile: then the data stays where it is, and the answer names it.
          'back() { if [ -e "$V" ] || [ -L "$V" ]; then echo "$T"; exit 77; fi; mv "$T" "$V" || { echo "$T"; exit 77; }; }',
          '(busy) || { E=$?; back; exit $E; }',
          '! mounted "$T" || { back; exit 70; }',
          '! restoring "$T" || { back; exit 67; }',
          'fi',
          `[ "$(docker volume inspect -f '{{.Driver}} {{index .Options "device"}}' ${name} 2>/dev/null)" != "local $V/mount" ] || docker volume rm ${name} >/dev/null 2>&1`,
          'exec 8<&-',
          ...deletionLines(DELETE_WAIT_SECONDS),
        ]
      : ['stat -c %Y "$V/count" 2>/dev/null || echo 0']),
    'exit 0',
  ].join('\n');
}
