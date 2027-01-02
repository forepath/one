import { createHash } from 'node:crypto';

import { base64 } from '@forepath/decabill/backend/util-addon-scripts';

import { VOLUME_ID_PATTERN } from '../../constants/swarm-volume-scripts.constants';
import type { SwarmVolumeMeta } from '../../types/swarm-volumes.types';

import { volumeDirectory } from './volume-names.utils';

/** How long a script waits for the program on the server to open a volume. */
const GUARD_WAIT_SECONDS = 20;

export function directory(id: string): string {
  if (!VOLUME_ID_PATTERN.test(id)) throw new Error('Invalid volume id');

  return volumeDirectory(id);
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
export function publishLines(meta: SwarmVolumeMeta): string[] {
  return [
    `printf %s ${base64(metaFile(meta))} | base64 -d > "$V/meta.json.new"`,
    'mv -f "$V/meta.json.new" "$V/meta.json"',
    'sync "$V/meta.json" "$V" 2>/dev/null || true',
  ];
}

export function checkedCount(count: number): number {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error('Invalid count');

  return count;
}

/** Raises the counter: at least to `count`, and above what the server has. */
export function countLines(count: number): string[] {
  return [
    'N=$(cat "$V/count" 2>/dev/null || echo 0); case "$N" in ""|*[!0-9]*) N=0;; esac',
    `if [ "$N" -ge ${count} ]; then N=$((N+1)); else N=${count}; fi`,
    `printf '%s\\n' "$N" > "$V/count.new"; sync "$V/count.new" 2>/dev/null || true; mv -f "$V/count.new" "$V/count"`,
  ];
}

export function waitLines(): string[] {
  return [
    `i=0; until [ -L "$V/mount" ] || [ -s "$V/runs" ]; do i=$((i+1)); [ $i -lt ${GUARD_WAIT_SECONDS} ] || exit 63; sleep 1; done`,
  ];
}
