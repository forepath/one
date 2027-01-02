import { shellQuote } from '@forepath/decabill/backend/util-addon-scripts';

import { SWARM_VOLUMES_DIR } from '../../constants/container-swarm-volumes.constants';
import { MAX_SWARM_VOLUME_SEARCHES, RELABEL, VOLUME_ID_PATTERN } from '../../constants/swarm-volume-scripts.constants';
import type { SwarmVolumeSearch } from '../../types/swarm-volumes.types';

import { volumeDockerName } from './volume-names.utils';
import { directory, volumeFingerprint } from './volume-script-values.utils';

const DOCKER_NAME_PATTERN = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,254}$/;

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

/**
 * Copies found data into the directory of a volume, in the background on the server: into `data.part`, compared, then
 * renamed. The old volume stays. The volume cannot be used before the copy is complete.
 */
export function swarmVolumeCopyScript(id: string, source: string): string {
  const [type, name = ''] = source.split(':');
  const target = directory(id);
  const valid = type === 'folder' ? VOLUME_ID_PATTERN.test(name) : type === 'docker' && DOCKER_NAME_PATTERN.test(name);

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
