import type { ServiceStorageFacts } from '../../types/swarm-volumes.types';
import { record } from '../json.utils';

import { volumeDockerName } from './volume-names.utils';

const SHARED_TYPES = /^(?:nfs[34]?|cifs|smb3|ceph|(?:fuse\.)?glusterfs|tmpfs)$/;
const VOLUME_PATH = /^\/var\/lib\/decabill\/volumes\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/mount$/;

/**
 * Reads the local data of a running service from its Docker description. `open`: a mount that is not a locked
 * directory, a missing pin, or an update order that runs two containers at once.
 */
export function serviceStorage(
  spec: unknown,
  isSystemPath: (path: string) => boolean,
  volumeIdOf: (directory: string) => string | null,
): ServiceStorageFacts {
  const template = record(record(spec)['TaskTemplate']);
  const mounts = record(template['ContainerSpec'])['Mounts'];
  const rules = record(template['Placement'])['Constraints'];
  const constraints = (Array.isArray(rules) ? rules : []).map((rule) => String(rule).replace(/\s/g, ''));
  const startFirst = [record(spec)['UpdateConfig'], record(spec)['RollbackConfig']].some(
    (config) => record(config)['Order'] === 'start-first',
  );
  const volumeIds: string[] = [];
  let local = false;
  let open = false;

  for (const raw of Array.isArray(mounts) ? mounts : []) {
    const mount = record(raw);
    const source = String(mount['Source'] ?? '');
    const driver = record(record(mount['VolumeOptions'])['DriverConfig']);
    const options = record(driver['Options']);

    if (mount['Type'] === 'bind') {
      if (isSystemPath(source)) continue;

      const id = volumeIdOf(source);

      if (id) volumeIds.push(id);
      else if (mount['ReadOnly'] === true) continue;
      else open = true;
    } else if (mount['Type'] === 'volume' || mount['Type'] === undefined) {
      if (SHARED_TYPES.test(String(options['type'] ?? ''))) continue;

      const id = volumeIdOf(String(options['device'] ?? ''));

      if (id && source === volumeDockerName(id)) volumeIds.push(id);
      else open = true;
    } else {
      continue;
    }

    local = true;
  }

  const pinned = volumeIds.every((id) => constraints.includes(`node.labels.io.decabill.volume.${id}==1`));

  return {
    name: String(record(spec)['Name'] ?? ''),
    stack: String(record(record(spec)['Labels'])['com.docker.stack.namespace'] ?? '') || null,
    volumeIds,
    open: local && (open || !pinned || startFirst),
  };
}

export function volumeIdOfPath(path: string): string | null {
  return VOLUME_PATH.exec(path)?.[1] ?? null;
}
