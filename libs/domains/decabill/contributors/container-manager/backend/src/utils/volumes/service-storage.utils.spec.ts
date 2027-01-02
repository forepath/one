import { serviceStorage, volumeIdOfPath } from './service-storage.utils';

const ID = '0f8fad5b-d9cb-469f-a165-70867728950e';
const DIR = `/var/lib/decabill/volumes/${ID}/mount`;

describe('service-storage.utils', () => {
  const read = (mounts: unknown[], placement: string[] = [], extra: object = {}) =>
    serviceStorage(
      {
        Name: 'shop_db',
        Labels: { 'com.docker.stack.namespace': 'shop' },
        TaskTemplate: { ContainerSpec: { Mounts: mounts }, Placement: { Constraints: placement } },
        ...extra,
      },
      (path) => path === '/var/run/docker.sock',
      volumeIdOfPath,
    );
  const managed = {
    Type: 'volume',
    Source: `dcb_${ID.replaceAll('-', '')}`,
    VolumeOptions: { DriverConfig: { Name: 'local', Options: { type: 'none', o: 'bind', device: DIR } } },
  };
  const pin = `node.labels.io.decabill.volume.${ID} == 1`;

  it('knows its own volumes, and calls everything else with local data open', () => {
    expect(read([managed], [pin])).toEqual({ name: 'shop_db', stack: 'shop', volumeIds: [ID], open: false });
    expect(read([managed]).open).toBe(true);
    expect(read([managed], [pin], { UpdateConfig: { Order: 'start-first' } }).open).toBe(true);
    expect(read([{ ...managed, Source: 'other' }], [pin]).open).toBe(true);
    expect(read([{ Type: 'bind', Source: DIR }], [pin])).toMatchObject({ volumeIds: [ID], open: false });
    expect(read([{ Type: 'volume', Source: 'plain' }]).open).toBe(true);
    expect(read([{ Type: 'bind', Source: '/srv/x' }]).open).toBe(true);
  });

  it('leaves shared storage, system paths and read-only paths alone', () => {
    const nfs = { Type: 'volume', Source: 'n', VolumeOptions: { DriverConfig: { Options: { type: 'nfs4' } } } };

    expect(
      read([
        nfs,
        { Type: 'bind', Source: '/var/run/docker.sock' },
        { Type: 'bind', Source: '/etc/app.conf', ReadOnly: true },
        { Type: 'tmpfs', Target: '/tmp' },
      ]),
    ).toMatchObject({ volumeIds: [], open: false });
    expect(read([]).open).toBe(false);
    expect(serviceStorage(null, () => false, volumeIdOfPath)).toMatchObject({ volumeIds: [], open: false });
  });
});
