import type { ComposeMount, ComposeStorage, ComposeStorageService } from '../../types/compose-storage.types';
import type { ImageVolume, StackVolume, SwarmVolumeUser } from '../../types/swarm-volumes.types';

function isGlobal({ mode }: ComposeStorageService): boolean {
  return mode === 'global' || mode === 'global-job';
}

/** Volumes of a stack by identity; `images`: volumes the images declare, by service. */
export function stackVolumes(
  stack: string,
  storage: ComposeStorage,
  images: ReadonlyMap<string, readonly ImageVolume[]> = new Map(),
): StackVolume[] {
  const volumes = new Map<string, StackVolume>();

  for (const service of storage.services) {
    const global = isGlobal(service);
    const declared = (images.get(service.service) ?? []).map(
      ({ key, target }): ComposeMount => ({
        kind: 'volume',
        key,
        target,
        readOnly: false,
        path: null,
        volumeName: null,
        anonymous: true,
      }),
    );

    for (const mount of [...service.mounts, ...declared]) {
      const { stackName, key } = volumeIdentity(stack, mount);
      const id = JSON.stringify([stackName, key]);
      const user = { stack, service: service.service, target: mount.target, constraints: service.constraints };
      const known = volumes.get(id);

      if (known) {
        known.mixed ||= known.perServer !== global;
        known.users.push(user);

        if (!known.mountKeys.includes(mount.key)) known.mountKeys.push(mount.key);

        continue;
      }

      volumes.set(id, {
        stackName,
        key,
        kind: mount.kind,
        path: mount.path,
        earlierName:
          mount.anonymous || mount.kind !== 'volume'
            ? null
            : (mount.volumeName ?? `${stack}_${mount.key}`).slice(0, 255),
        fromImage: declared.includes(mount),
        perServer: global,
        mixed: false,
        users: [user],
        mountKeys: [mount.key],
      });
    }
  }

  return [...volumes.values()];
}

/** Known volumes of images, by service, while the service exists and the file has nothing else at their path. */
export function imageVolumes(
  stack: string,
  storage: ComposeStorage,
  rows: ReadonlyArray<{ stackName: string; key: string; fromImage: boolean; users: SwarmVolumeUser[] }>,
): Map<string, ImageVolume[]> {
  const services = new Map(storage.services.map((service) => [service.service, service]));
  const found = new Map<string, ImageVolume[]>();

  for (const { key, users } of rows.filter((row) => row.fromImage && row.stackName === stack)) {
    for (const { service, target } of users) {
      if (services.get(service)?.targets.includes(target) === false) {
        found.set(service, [...(found.get(service) ?? []), { key, target }]);
      }
    }
  }

  return found;
}

/** Identity of a volume: volumes with a name of their own are the same for every stack of the swarm. */
export function volumeIdentity(stack: string, mount: ComposeMount): { stackName: string; key: string } {
  return mount.volumeName && mount.kind !== 'bind'
    ? { stackName: '', key: mount.volumeName }
    : { stackName: stack, key: mount.key };
}
