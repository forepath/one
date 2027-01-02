import { shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import type { SwarmVolumeKind, SwarmVolumeReason } from '../../constants/container-swarm-volumes.constants';
import { SWARM_OBJECT_ID_PATTERN } from '../../constants/container-swarm.constants';
import { RELABEL, SWARM_VOLUME_STATUS_SCRIPT } from '../../constants/swarm-volume-scripts.constants';
import type { SwarmVolumeMeta } from '../../types/swarm-volumes.types';

import { swarmVolumeGuardLines } from './volume-guard.utils';
import { volumeDockerName, volumeNodeLabel } from './volume-names.utils';
import { checkedCount, countLines, directory, publishLines, waitLines } from './volume-script-values.utils';

const IMAGE_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_./:@-]{0,511}$/;
const PULL_TIMEOUT_SECONDS = 540;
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
/** Nothing but the restore itself may open a volume Backups writes to. */
const NOT_RESTORING = '[ "$(cat "$V/blocked" 2>/dev/null)" != restoring ] || exit 67';

/** Reason behind the exit code of a volume script; null: another error. */
export function volumeScriptReason(code: number | null): SwarmVolumeReason | null {
  return EXIT_REASONS[code ?? 0] ?? null;
}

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

/** Installs or repairs the program on the server, then reports as {@link SWARM_VOLUME_STATUS_SCRIPT}. */
export function swarmVolumeRepairScript(): string {
  return ['set -e', 'umask 077', ...swarmVolumeGuardLines(), 'sleep 3', 'set +e', SWARM_VOLUME_STATUS_SCRIPT].join(
    '\n',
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

/** Adds and removes the labels that pin volumes to a server. */
export function swarmVolumeLabelsScript(nodeId: string, add: readonly string[], remove: readonly string[]): string {
  if (!SWARM_OBJECT_ID_PATTERN.test(nodeId)) throw new Error('Invalid swarm object id');

  const labels = (ids: readonly string[]): string[] => ids.map((id): string => (directory(id), volumeNodeLabel(id)));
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
