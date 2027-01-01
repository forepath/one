/**
 * Shell scripts for the volumes of swarm services and what they print (pure; exported for tests). They run as root
 * on the customers' servers. Every value from a file of the customer is checked and quoted.
 */
import { createHash } from 'node:crypto';

import {
  SWARM_VOLUME_GUARD_FILE,
  SWARM_VOLUME_GUARD_UNIT,
  SWARM_VOLUMES_DIR,
  type SwarmVolumeKeptReason,
  type SwarmVolumeKind,
  type SwarmVolumeReason,
} from '../constants/container-swarm-volumes.constants';
import { SWARM_OBJECT_ID_PATTERN } from '../constants/container-swarm.constants';

import { volumeDirectory, volumeDockerName, volumeNodeLabel } from './container-compose-storage.utils';
import { shellQuote } from './container-manager-compose.utils';
import { swarmSections } from './container-swarm-state.utils';
import { SWARM_VOLUME_GUARD_SCRIPT, swarmVolumeGuardLines } from './container-swarm-volume-guard.utils';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DOCKER_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,254}$/;
const IMAGE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_./:@-]{0,511}$/;
/** How long a script waits for the program on the server to open a volume. */
const GUARD_WAIT_SECONDS = 20;
const PULL_TIMEOUT_SECONDS = 540;
/** A large directory is deleted on in the background. */
const DELETE_WAIT_SECONDS = 40;
const EXIT_REASONS: Readonly<Record<number, SwarmVolumeReason>> = {
  61: 'path_missing',
  62: 'name_taken',
  63: 'guard_missing',
  64: 'copy_in_use',
  65: 'no_space',
  66: 'copy_failed',
  67: 'restoring',
  68: 'folder_empty',
  69: 'folder_missing',
};

/** Reason behind the exit code of a volume script; null: another error. */
export function volumeScriptReason(code: number): SwarmVolumeReason | null {
  return EXIT_REASONS[code] ?? null;
}

function directory(id: string): string {
  if (!UUID_PATTERN.test(id)) throw new Error('Invalid volume id');

  return volumeDirectory(id);
}

function base64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

export interface SwarmVolumeMeta {
  id: string;
  stack: string;
  services: string[];
  volume: string;
}

/** Finds the directory again when the swarm it was made for is gone. */
export function volumeFingerprint(stack: string, volume: string): string {
  return createHash('sha256')
    .update(JSON.stringify([stack, volume]))
    .digest('hex');
}

function metaFile(meta: SwarmVolumeMeta): string {
  return JSON.stringify({
    id: meta.id,
    stack: meta.stack,
    service: meta.services[0] ?? '',
    services: meta.services,
    volume: meta.volume,
    fingerprint: volumeFingerprint(meta.stack, meta.volume),
  });
}

/** Writes the description last: the program on the server only looks at directories that have one. */
function publishLines(meta: SwarmVolumeMeta): string[] {
  return [
    `printf %s ${base64(metaFile(meta))} | base64 -d > "$V/meta.json.new"`,
    'mv -f "$V/meta.json.new" "$V/meta.json"',
    'sync "$V/meta.json" "$V" 2>/dev/null || true',
  ];
}

function checkedCount(count: number): number {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid count');

  return count;
}

/** Raises the counter: at least to `count`, and above what the server has. */
function countLines(count: number): string[] {
  return [
    'N=$(cat "$V/count" 2>/dev/null || echo 0); case "$N" in ""|*[!0-9]*) N=0;; esac',
    `if [ "$N" -ge ${count} ]; then N=$((N+1)); else N=${count}; fi`,
    `printf '%s\\n' "$N" > "$V/count.new"; sync "$V/count.new" 2>/dev/null || true; mv -f "$V/count.new" "$V/count"`,
  ];
}

function waitLines(): string[] {
  return [
    `i=0; until [ -L "$V/mount" ] || [ -s "$V/runs" ]; do i=$((i+1)); [ $i -lt ${GUARD_WAIT_SECONDS} ] || exit 63; sleep 1; done`,
  ];
}

/** Nothing but the restore itself may open a volume Backups writes to. */
const NOT_RESTORING = '[ "$(cat "$V/blocked" 2>/dev/null)" != restoring ] || exit 67';
const RELABEL = 'if command -v selinuxenabled >/dev/null 2>&1 && selinuxenabled; then chcon -R -t container_file_t';

/**
 * Creates the directory of a volume (never touches one that is there), ends when the server lets it be used and prints
 * the counter.
 * `startEmpty`: the customer confirmed that used data is gone.
 */
export function swarmVolumeCreateScript(input: {
  meta: SwarmVolumeMeta;
  kind: SwarmVolumeKind;
  path: string | null;
  /** Several services bind the path. */
  shared: boolean;
  startEmpty?: boolean;
  /** Puts data of an earlier time aside (kept as `data.<time>`). */
  fresh?: boolean;
  /** The counter is at least this, and higher than on the server: older data that turns up later is recognised. */
  count?: number;
}): string {
  const target = directory(input.meta.id);
  const name = volumeDockerName(input.meta.id);
  const count = checkedCount(input.count ?? 0);

  if (input.kind !== 'volume' && !input.path?.startsWith('/')) throw new Error('Invalid path');

  return [
    'set -e',
    'umask 077',
    `V=${target}`,
    ...(input.kind === 'volume' ? [] : [`P=${shellQuote(input.path as string)}`, '[ -e "$P" ] || exit 61']),
    `D=$(docker volume inspect -f '{{.Driver}} {{index .Options "device"}}' ${name} 2>/dev/null) || D=`,
    `[ -z "$D" ] || [ "$D" = "local $V/mount" ] || exit 62`,
    NOT_RESTORING,
    ...swarmVolumeGuardLines(),
    'mkdir -p "$V"',
    ...(input.kind === 'volume'
      ? [
          ...(input.fresh ? ['[ ! -d "$V/data" ] || mv "$V/data" "$V/data.$(date +%s)"'] : []),
          'if [ ! -d "$V/data" ]; then mkdir "$V/data"; chmod 755 "$V/data"; fi',
          `${RELABEL} "$V/data"; fi`,
          'rm -f "$V/shared"',
        ]
      : ['ln -sfn "$P" "$V/data"', input.shared ? ': > "$V/shared"' : 'rm -f "$V/shared"']),
    ...(count > 0 ? countLines(count) : []),
    ...(input.startEmpty ? ['rm -f "$V/used" "$V/hold" "$V/restored" "$V/blocked"'] : []),
    ...publishLines(input.meta),
    ...waitLines(),
    'cat "$V/count" 2>/dev/null || echo 0',
  ].join('\n');
}

/** Read-only paths of the server a service needs; prints the first that is missing. */
export function swarmPathsScript(paths: readonly string[]): string {
  return paths
    .map((path) => `[ -e ${shellQuote(path)} ] || { printf '%s\\n' ${shellQuote(path)}; exit 61; }`)
    .join('\n');
}

const GUARD_HASH = createHash('sha256').update(SWARM_VOLUME_GUARD_SCRIPT).digest('hex');

/** All volumes of a server as the program there sees them. */
export const SWARM_VOLUME_STATUS_SCRIPT = [
  `echo '@@guard'`,
  `[ "$(sha256sum ${SWARM_VOLUME_GUARD_FILE} 2>/dev/null | cut -d' ' -f1)" = ${GUARD_HASH} ] && systemctl is-active -q ${SWARM_VOLUME_GUARD_UNIT} && echo ok`,
  `echo '@@volumes'`,
  `[ ! -f ${SWARM_VOLUME_GUARD_FILE} ] || sh ${SWARM_VOLUME_GUARD_FILE} status`,
  'exit 0',
].join('\n');

/** Installs or repairs the program on the server, then reports as {@link SWARM_VOLUME_STATUS_SCRIPT}. */
export function swarmVolumeRepairScript(): string {
  return ['set -e', 'umask 077', ...swarmVolumeGuardLines(), 'sleep 3', 'set +e', SWARM_VOLUME_STATUS_SCRIPT].join(
    '\n',
  );
}

export interface SwarmVolumeStatus {
  /** `ready`, `running`, `locked` (being checked), or why it cannot start. */
  state: string;
  count: number;
  used: boolean;
  held: boolean;
  /** A restore wrote to it, if it left a note. */
  restored: SwarmVolumeRestore | null;
}

/** Seconds since 1970. */
export interface SwarmVolumeRestore {
  at: number;
  /** When the backup was made; null: not known. */
  backupAt: number | null;
}

function parseRestore(at?: string, backupAt?: string): SwarmVolumeRestore | null {
  const time = (value?: string) => {
    const seconds = Number(value);

    // Years 2001 to 2286: anything else is not a time.
    return Number.isSafeInteger(seconds) && seconds >= 1e9 && seconds < 1e10 ? seconds : null;
  };
  const restored = time(at);

  return restored === null ? null : { at: restored, backupAt: time(backupAt) };
}

/** Null: the program does not run on the server (or is an older one). */
export function parseVolumeStatus(raw: string): Map<string, SwarmVolumeStatus> | null {
  const sections = swarmSections(raw);

  if (sections['guard']?.trim() !== 'ok' || sections['volumes'] === undefined) return null;

  return new Map(
    sections['volumes'].split('\n').flatMap((line): Array<[string, SwarmVolumeStatus]> => {
      const [id = '', state = '', count, used, held, at, backupAt] = line.trim().split(/\s+/);

      return UUID_PATTERN.test(id)
        ? [
            [
              id,
              {
                state,
                count: Number(count) || 0,
                used: used === 'used',
                held: held === 'held',
                restored: parseRestore(at, backupAt),
              },
            ],
          ]
        : [];
    }),
  );
}

/** Brings the descriptions up to date after a rename; never creates a directory. */
export function swarmVolumeDescribeScript(
  volumes: ReadonlyArray<{ meta: SwarmVolumeMeta; kind: SwarmVolumeKind; shared: boolean }>,
): string {
  return [
    'set -e',
    'umask 077',
    ...volumes.flatMap(({ meta, kind, shared }) => [
      `V=${directory(meta.id)}`,
      `if [ -f "$V/meta.json" ]; then`,
      ...publishLines(meta),
      kind !== 'volume' && shared ? ': > "$V/shared"' : 'rm -f "$V/shared"',
      'fi',
    ]),
  ].join('\n');
}

/** Keeps a volume locked until {@link swarmVolumeAcceptScript}. Written twice: the program may be checking it. */
export function swarmVolumeHoldScript(id: string): string {
  return [
    `V=${directory(id)}`,
    '[ -f "$V/meta.json" ] || exit 0',
    'printf "outdated\\n" > "$V/hold" && sync "$V/hold" 2>/dev/null',
    'rm -f "$V/mount"; sleep 1; rm -f "$V/mount"',
    '[ -s "$V/hold" ]',
  ].join('\n');
}

/** The data on this server is the right one from now on, and newer than anything seen before (`count`). */
export function swarmVolumeAcceptScript(meta: SwarmVolumeMeta, count: number): string {
  checkedCount(count);

  return [
    'set -e',
    'umask 077',
    `V=${directory(meta.id)}`,
    NOT_RESTORING,
    '[ -e "$V/data" ] || exit 69',
    '[ -d "$V/data" ] || [ -s "$V/data" ] || exit 68',
    '[ ! -d "$V/data" ] || [ -n "$(find "$V/data/" -mindepth 1 -maxdepth 1 ! -name lost+found -print | head -n 1)" ] || exit 68',
    ...swarmVolumeGuardLines(),
    ...countLines(count + 1),
    ...publishLines(meta),
    'rm -f "$V/hold" "$V/blocked"',
    ...waitLines(),
    'cat "$V/count"',
  ].join('\n');
}

export interface SwarmVolumeInspection {
  data: 'filled' | 'empty' | 'none';
  count: number;
  /** Running containers with the volume. */
  users: number;
  restored: SwarmVolumeRestore | null;
}

/**
 * Looks at one volume, also on a server where the program is not installed. Without an answer of Docker nobody can tell
 * whether it is in use: then it prints nothing.
 */
export function swarmVolumeInspectScript(id: string): string {
  const target = directory(id);

  return [
    'docker info >/dev/null 2>&1 || exit 4',
    `V=${target}`,
    'S=none',
    'if [ -d "$V/data" ]; then S=empty; [ -z "$(find "$V/data/" -mindepth 1 -maxdepth 1 ! -name lost+found -print | head -n 1)" ] || S=filled; elif [ -s "$V/data" ]; then S=filled; fi',
    'N=$(cat "$V/count" 2>/dev/null); case "$N" in ""|*[!0-9]*) N=0;; esac',
    `U=$( { docker ps -q --filter volume=${volumeDockerName(id)}; docker ps -q --filter volume=${target}/mount; } | sort -u | grep -c .)`,
    `printf '%s %s %s %s\\n' "$S" "$N" "$U" "$(head -c 40 "$V/restored" 2>/dev/null | head -n 1)"`,
  ].join('\n');
}

export function parseVolumeInspection(raw: string): SwarmVolumeInspection | null {
  const match = /^(filled|empty|none) (\d+) (\d+)(?: (\d+))?(?: (\d+))?\s*$/m.exec(raw);

  return match
    ? {
        data: match[1] as SwarmVolumeInspection['data'],
        count: Number(match[2]),
        users: Number(match[3]),
        restored: parseRestore(match[4], match[5]),
      }
    : null;
}

/** Running container that uses a volume. */
export interface SwarmVolumeContainer {
  volumeId: string;
  /** Empty: not started by Swarm. */
  serviceId: string;
  name: string;
}

/** Prints which containers use the volumes right now; fails when Docker does not answer. */
export function swarmVolumeContainersScript(ids: readonly string[]): string {
  return [
    'docker info >/dev/null 2>&1 || exit 4',
    ...ids.map(
      (id) =>
        `for C in $( { docker ps -q --filter volume=${volumeDockerName(id)}; docker ps -q --filter volume=${directory(id)}/mount; } | sort -u); do docker inspect -f '${id} {{with index .Config.Labels "com.docker.swarm.service.id"}}{{.}}{{else}}-{{end}} {{.Name}}' "$C" 2>/dev/null; done`,
    ),
    'exit 0',
  ].join('\n');
}

export function parseVolumeContainers(raw: string): SwarmVolumeContainer[] {
  return raw.split('\n').flatMap((line) => {
    const [volumeId = '', serviceId = '', name = ''] = line.trim().split(' ');

    return UUID_PATTERN.test(volumeId)
      ? [{ volumeId, serviceId: serviceId === '-' ? '' : serviceId, name: name.replace(/^\//, '') }]
      : [];
  });
}

// ---- deleting ----

/** The folder is still being deleted in the background. */
export const SWARM_VOLUME_DELETING_EXIT_CODE = 71;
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

/** Reason behind the exit code of {@link swarmVolumeDeleteScript}. */
export function volumeKeptReason(code: number): SwarmVolumeKeptReason {
  return KEPT_REASONS[code] ?? 'failed';
}

/** Whether something is mounted on a folder or below it. */
const MOUNTED = `mounted() { awk -v p="$1/" 'index($5 "/", p) == 1 { f = 1 } END { exit !f }' /proc/self/mountinfo; }`;
const REST_NOT_MOUNTED = 'for E in "$R/.deleted-${V##*/}".*; do ! mounted "$E" || exit 70; done';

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

/** Prints the names of the services that have the volume. */
export function swarmVolumeServicesScript(id: string): string {
  return [
    'S=$(docker service ls -q) || exit 1',
    '[ -n "$S" ] || exit 0',
    `L=$(docker service inspect $S --format '{{.Spec.Name}} {{json .Spec.TaskTemplate.ContainerSpec.Mounts}}') || exit 1`,
    `printf '%s\\n' "$L" | grep -F -e ${directory(id)}/ -e '"${directory(id)}"' -e '"${volumeDockerName(id)}"' | cut -d' ' -f1`,
    'exit 0',
  ].join('\n');
}

// ---- data of earlier deployments ----

export interface SwarmVolumeSearch {
  /** Docker volume an earlier deployment used; null: none can exist. */
  name: string | null;
  /** Path of the customer: only this is looked at. */
  path: string | null;
  stack: string;
  volume: string;
  /** Where services mount it. Volumes without a name are found through their containers. */
  users: ReadonlyArray<{ service: string; target: string }>;
}

export interface SwarmFoundData {
  /** Position in the search. */
  index: number;
  /** `docker:<volume>`, `folder:<id>` or `path` (data at the path of the customer). */
  source: string;
  bytes: number;
  /** Containers that use it right now. */
  users: number;
}

/** Most searches of one script: the length of a command is limited. */
export const MAX_SWARM_VOLUME_SEARCHES = 50;

/**
 * Looks for data with these names; empty volumes do not count. `known`: volumes of this swarm. A volume without a name
 * is deleted by Docker together with its container: one that was found is kept by a second container that never starts.
 */
export function swarmVolumeSearchScript(searches: readonly SwarmVolumeSearch[], known: readonly string[]): string {
  if (searches.length > MAX_SWARM_VOLUME_SEARCHES) throw new Error('Too many searches');

  return [
    'docker info >/dev/null 2>&1 || exit 4',
    `K=' ${known.map((id) => (directory(id), id)).join(' ')} '`,
    'filled() { [ -n "$(find "$1/" -mindepth 1 -maxdepth 1 ! -name lost+found -print 2>/dev/null | head -n 1)" ]; }',
    'size() { B=$(timeout 20 du -sk "$1/" 2>/dev/null | cut -f1); echo "$((${B:-0} * 1024))"; }',
    'atpath() { if filled "$2" || { [ -f "$2" ] && [ -s "$2" ]; }; then echo "$1 path $(size "$2") 0"; fi; }',
    // Without options: the data is at the mount point.
    `named() { M=$(docker volume inspect -f '{{if and (eq .Driver "local") (not .Options)}}{{.Mountpoint}}{{end}}' "$2" 2>/dev/null); [ -n "$M" ] && filled "$M" || return 1; echo "$1 docker:$2 $(size "$M") $(docker ps -q --filter volume="$2" | grep -c .)"; }`,
    `folder() { for F in $(grep -lF "$2" ${SWARM_VOLUMES_DIR}/*/meta.json 2>/dev/null); do E=\${F%/meta.json}; I=\${E##*/}; case "$K" in *" $I "*) continue;; esac; if filled "$E/data"; then echo "$1 folder:$I $(size "$E/data") $(docker ps -q --filter "volume=dcb_$(printf %s "$I" | tr -d -)" | grep -c .)"; fi; done; }`,
    'unnamed() {',
    'for C in $(docker ps -aq --filter "label=com.docker.swarm.service.name=$2"); do',
    `A=$(docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name .Destination}}{{end}}{{end}}' "$C" 2>/dev/null | T="$3" awk '{ n = $1; sub(/^[^ ]+ /, "") } $0 == ENVIRON["T"] && n ~ /^[0-9a-f]+$/ && length(n) == 64 { print n; exit }')`,
    '[ -n "$A" ] && named "$1" "$A" || continue',
    `docker inspect "decabill-keep-$A" >/dev/null 2>&1 || docker create --name "decabill-keep-$A" --network none -v "$A:$3" "$(docker inspect -f '{{.Image}}' "$C")" true >/dev/null 2>&1`,
    'return 0',
    'done; }',
    ...searches.flatMap(({ name, path, stack, volume, users }, index) =>
      path !== null
        ? [`atpath ${index} ${shellQuote(path)}`]
        : [
            ...(name && DOCKER_NAME_PATTERN.test(name) ? [`named ${index} ${name}`] : []),
            ...(name === null
              ? users
                  .filter(({ service }) => DOCKER_NAME_PATTERN.test(service))
                  .slice(0, 1)
                  .map(({ service, target }) => `unnamed ${index} ${service} ${shellQuote(target)}`)
              : []),
            `folder ${index} ${volumeFingerprint(stack, volume)}`,
          ],
    ),
    'exit 0',
  ].join('\n');
}

export function parseFoundData(raw: string): SwarmFoundData[] {
  return raw.split('\n').flatMap((line) => {
    const match = /^(\d+) (path|(?:docker|folder):[a-zA-Z0-9_.-]+) (\d+) (\d+)$/.exec(line.trim());

    return match
      ? [{ index: Number(match[1]), source: match[2] as string, bytes: Number(match[3]), users: Number(match[4]) }]
      : [];
  });
}

/**
 * Copies found data into the directory of a volume, in the background on the server: into `data.part`, compared, then
 * renamed. The old volume stays. The volume cannot be used before the copy is complete.
 */
export function swarmVolumeCopyScript(id: string, source: string): string {
  const [type, name = ''] = source.split(':');
  const target = directory(id);
  const valid = type === 'folder' ? UUID_PATTERN.test(name) : type === 'docker' && DOCKER_NAME_PATTERN.test(name);

  if (!valid) throw new Error('Invalid source');

  const copy = [
    `V=${target}`,
    'S=$(cat "$V/copy.source")',
    'sums() { (cd "$1" && find . -exec stat -c "%a %u %g %F %N" {} + | sort | sha256sum; cd "$1" && find . -type f -exec sha256sum {} + | sort | sha256sum); }',
    'rm -rf "$V/data.part"',
    'if mkdir "$V/data.part" && cp -a "$S/." "$V/data.part/" && chown "$(stat -c %u:%g "$S")" "$V/data.part" && chmod "$(stat -c %a "$S")" "$V/data.part" && [ "$(sums "$S")" = "$(sums "$V/data.part")" ] && sync && mv "$V/data.part" "$V/data"; then',
    `${RELABEL} "$V/data"; fi`,
    ...(type === 'docker' && /^[0-9a-f]{64}$/.test(name)
      ? [`docker rm decabill-keep-${name} >/dev/null 2>&1 || true`]
      : []),
    'echo done > "$V/copy"',
    'else rm -rf "$V/data.part"; echo failed > "$V/copy"; fi',
  ];

  return [
    'set -e',
    'umask 077',
    `V=${target}`,
    '[ ! -e "$V/meta.json" ] || exit 66',
    type === 'folder'
      ? `S=${SWARM_VOLUMES_DIR}/${name}/data; U=$(docker ps -q --filter volume=${SWARM_VOLUMES_DIR}/${name}/mount --filter volume=${volumeDockerName(name)})`
      : `S=$(docker volume inspect -f '{{.Mountpoint}}' ${name}); U=$(docker ps -q --filter volume=${name})`,
    '[ -d "$S/" ] || exit 66',
    '[ -z "$U" ] || exit 64',
    'mkdir -p "$V"',
    // A copy of other data the customer has decided against since.
    '[ ! -e "$V/data" ] || mv "$V/data" "$V/data.$(date +%s)"',
    'NEED=$(du -sk "$S/" | cut -f1); FREE=$(df -Pk "$V" | tail -n 1 | tr -s " " | cut -d" " -f4)',
    '[ "$FREE" -gt $((NEED + NEED / 10 + 102400)) ] || exit 65',
    'printf %s "$S" > "$V/copy.source"',
    `printf %s ${source} > "$V/copy.from"`,
    `cat > "$V/copy.sh" <<'DECABILL_EOF'`,
    ...copy,
    'DECABILL_EOF',
    'echo running > "$V/copy"',
    `if command -v systemd-run >/dev/null 2>&1; then systemd-run --quiet --collect --unit=decabill-volume-copy-${id} /bin/sh "$V/copy.sh"; else setsid nohup sh "$V/copy.sh" >/dev/null 2>&1 & fi`,
  ].join('\n');
}

/**
 * Prints `running`, `done`, `failed` or `none` (never started, interrupted, or of other data). A failure is only told
 * once: when the customer decides for this data again, it is copied again.
 */
export function swarmVolumeCopyStateScript(id: string, source: string): string {
  return [
    `V=${directory(id)}`,
    'C=$(cat "$V/copy" 2>/dev/null || echo none)',
    '[ "$C" != running ] || pgrep -f "$V/copy.sh" >/dev/null || { sleep 1; C=$(cat "$V/copy"); [ "$C" != running ] || C=none; }',
    `[ "$C" != done ] || [ "$(cat "$V/copy.from" 2>/dev/null)" = ${shellQuote(source)} ] || C=none`,
    '[ "$C" != failed ] || rm -f "$V/copy"',
    'echo "$C"',
  ].join('\n');
}

// ---- images ----

export interface SwarmImageFacts {
  /** Reference with the digest that was looked at, if the registry named one. */
  image: string;
  volumes: string[];
}

/** Pulls images and prints which volumes they declare. An image that cannot be pulled is read when it is there. */
export function swarmImagesScript(images: readonly string[]): string {
  return images
    .map((image, index) => {
      if (!IMAGE_PATTERN.test(image)) return `echo '${index} - null'`;

      return [
        `H=$(timeout ${PULL_TIMEOUT_SECONDS} docker pull ${image} 2>/dev/null | sed -n 's/^Digest: *//p' | head -n 1)`,
        `printf '%s %s %s\\n' ${index} "\${H:--}" "$(docker image inspect -f '{{json .Config}}' ${image} 2>/dev/null || echo null)"`,
      ].join('\n');
    })
    .join('\n');
}

/** Facts by image; images that could not be read are missing. */
export function parseImageFacts(raw: string, images: readonly string[]): Map<string, SwarmImageFacts> {
  const facts = new Map<string, SwarmImageFacts>();

  for (const line of raw.split('\n')) {
    const match = /^(\d+) (-|sha256:[0-9a-f]{64}) (\{.*\})$/.exec(line.trim());
    const image = match ? images[Number(match[1])] : undefined;

    if (!match || !image) continue;

    try {
      const { Volumes: volumes } = JSON.parse(match[3] as string) as { Volumes?: Record<string, unknown> | null };

      facts.set(image, {
        image: match[2] === '-' || image.includes('@') ? image : `${image}@${match[2]}`,
        volumes: Object.keys(volumes ?? {}),
      });
    } catch {
      // Not read: the caller refuses the image.
    }
  }

  return facts;
}

// ---- on a manager ----

/** Adds and removes the labels that pin volumes to a server. */
export function swarmVolumeLabelsScript(nodeId: string, add: readonly string[], remove: readonly string[]): string {
  if (!SWARM_OBJECT_ID_PATTERN.test(nodeId)) throw new Error('Invalid swarm object id');

  const labels = (ids: readonly string[]) => ids.map((id) => (directory(id), volumeNodeLabel(id)));
  const options = [
    ...labels(add).map((label) => `--label-add ${label}=1`),
    ...labels(remove).map((label) => `--label-rm ${label}`),
  ];

  return `docker node update ${options.join(' ')} ${nodeId} >/dev/null`;
}

export function swarmServiceSpecScript(serviceId: string): string {
  if (!SWARM_OBJECT_ID_PATTERN.test(serviceId)) throw new Error('Invalid swarm object id');

  return `docker service inspect --format '{{json .Spec}}' ${serviceId}`;
}
