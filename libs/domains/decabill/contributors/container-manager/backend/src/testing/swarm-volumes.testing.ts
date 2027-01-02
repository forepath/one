import { SWARM_VOLUME_STATUS_SCRIPT } from '../constants/swarm-volume-scripts.constants';

import type { Host } from './swarm-hosts.testing';
import type { World } from './swarm-world.testing';

/** The volume scripts, without the shell: text on stdout, or an exit code. */
export function runVolumeScript(world: World, host: Host, script: string): string | number | null {
  const id = /V=\/var\/lib\/decabill\/volumes\/([0-9a-f-]{36})/.exec(script)?.[1] ?? '';
  const volume = host.volumes.get(id);
  const index = world.hosts.indexOf(host);

  if (script === SWARM_VOLUME_STATUS_SCRIPT) {
    return [
      '@@guard',
      'ok',
      '@@volumes',
      ...[...host.volumes].map(([key, entry]) => {
        const state = entry.held
          ? 'outdated'
          : entry.taken
            ? 'name_taken'
            : entry.data === 'none'
              ? 'missing'
              : entry.data === 'empty' && entry.used
                ? 'empty'
                : 'ready';

        return `${key} ${state} ${entry.count} ${entry.used ? 'used' : 'new'} ${entry.held ? 'held' : 'free'} ${entry.restored ?? ''}`;
      }),
    ].join('\n');
  }

  if (script.includes('/.deleted-') && !script.includes('.State.Status}} {{with')) {
    return host.deletion || '';
  }

  if (script.includes('.State.Status}} {{with')) {
    const remove = script.includes('mv "$V" "$T"');
    const code = volume?.keep?.[remove ? 1 : 0] ?? 0;

    // The folder has another name already, only its content is still there.
    if (remove && code === 71) host.volumes.delete(id);

    if (code) return code;

    if (!remove) return String(volume?.lastUsed ?? 0);

    world.log.push(`delete ${index}`);
    host.volumes.delete(id);

    return '';
  }

  // The first two bring the program of the server along, which contains parts of the others.
  if (script.endsWith('cat "$V/count"')) {
    if (!volume || volume.data === 'none') return 69;

    if (volume.data === 'empty') return 68;

    world.log.push(`accept ${index}`);
    volume.held = false;
    volume.count = Math.max(volume.count + 1, Number(/-ge (\d+) \]; then N=/.exec(script)?.[1]));

    return String(volume.count);
  }

  if (script.includes("docker volume inspect -f '{{.Driver}} ")) {
    if (host.createError) return host.createError;

    const wanted = Number(/-ge (\d+) \]; then N=/.exec(script)?.[1] ?? 0);
    const known = volume?.count ?? 0;
    const count = wanted === 0 ? known : known >= wanted ? known + 1 : wanted;

    world.log.push(`create ${index}`);
    host.volumes.set(
      id,
      volume && !script.includes('data.$(date')
        ? { ...volume, count, held: false, data: volume.data === 'none' ? 'empty' : volume.data, used: false }
        : {
            data: host.copy === 'done' && !script.includes('data.$(date') ? 'filled' : 'empty',
            count,
            used: false,
            held: false,
            users: 0,
          },
    );

    return String(count);
  }

  if (script.includes('docker pull')) {
    const images = [...script.matchAll(/docker image inspect -f '\{\{json \.Config\}\}' (\S+)/g)].map(
      (match) => match[1],
    );

    return images
      .map((image, position) => {
        const volumes = world.images[image as string];

        return `${position} - ${volumes === null ? 'null' : JSON.stringify({ Volumes: Object.fromEntries((volumes ?? []).map((path) => [path, {}])) })}`;
      })
      .join('\n');
  }

  if (script.includes('filled() {')) return host.earlier.map((entry) => `0 ${entry}`).join('\n');

  if (script.includes('copy.source')) {
    world.log.push(`copy ${index}`);
    host.copy = 'running';

    return '';
  }

  if (script.includes('echo "$C"')) {
    const copy = host.copy ?? 'none';

    if (copy === 'failed') host.copy = undefined;

    return copy;
  }

  if (script.includes(`"$S" "$N" "$U"`)) {
    return `${volume?.data ?? 'none'} ${volume?.count ?? 0} ${volume?.users ?? 0} ${volume?.restored ?? ''}`;
  }

  if (script.includes('com.docker.swarm.service.id')) {
    return [...host.volumes]
      .filter(([key, entry]) => script.includes(key) && entry.users > 0)
      .map(([key]) => `${key} gone /old_db.1`)
      .join('\n');
  }

  if (script.includes('/hold" ]')) {
    world.log.push(`hold ${index}`);

    if (volume) volume.held = true;

    return '';
  }

  return script.includes('if [ -f "$V/meta.json" ]; then') ? '' : null;
}
