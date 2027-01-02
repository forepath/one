import type { ComposeStoragePlan } from '../../types/compose-storage.types';

import { withLocalStorage } from './compose-local-storage.utils';
import { unprotectedService } from './compose-storage.utils';
import { readComposeYaml } from './compose-yaml.utils';

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';
const DIR = `/var/lib/decabill/volumes/${ID}`;
const deploy = (text: string, volumes: ComposeStoragePlan['volumes'], images: ComposeStoragePlan['images'] = {}) =>
  withLocalStorage(text, [], { volumes, images });
const read = (text: string) =>
  readComposeYaml(text) as { services: Record<string, any>; volumes: any; version?: string };

describe('compose-local-storage.utils', () => {
  it('pins, locks and never runs two containers at once; the rest of the file stays', () => {
    const text = `version: "3.4"
x: &deploy { update_config: { order: start-first, parallelism: 2 }, placement: { constraints: [node.role==worker] } }
services:
  db:
    image: postgres:16
    volumes: [data:/var/lib/data, "/srv/conf:/conf", "cache:/c"]
    deploy: *deploy
  web:
    image: web
    deploy: *deploy
    configs: [{ source: c, mode: 0440 }]
    command: echo "$$HOME" # keep
volumes:
  data:
  cache: { driver_opts: { type: nfs, device: ":/x" } }
`;
    const result = deploy(text, { data: ID, '/srv/conf': OTHER });
    const { services, volumes, version } = read(result);

    expect(services['db']).toMatchObject({
      stop_grace_period: '2m0s',
      volumes: [
        { type: 'volume', source: 'dcb_11111111222243338444555555555555', target: '/var/lib/data' },
        { type: 'bind', source: `/var/lib/decabill/volumes/${OTHER}/mount`, target: '/conf' },
        'cache:/c',
      ],
      deploy: {
        update_config: { order: 'stop-first', parallelism: 2 },
        rollback_config: { order: 'stop-first' },
        placement: {
          max_replicas_per_node: 1,
          constraints: [
            'node.role==worker',
            `node.labels.io.decabill.volume.${ID}==1`,
            `node.labels.io.decabill.volume.${OTHER}==1`,
          ],
        },
      },
    });
    expect(volumes['dcb_11111111222243338444555555555555']).toEqual({
      name: 'dcb_11111111222243338444555555555555',
      driver: 'local',
      driver_opts: { type: 'none', o: 'bind', device: `${DIR}/mount` },
      labels: { 'io.decabill.volume.id': ID, 'io.decabill.volume.dir': DIR },
    });
    // The service without local data keeps what it shared with the other one.
    expect(services['web'].deploy).toEqual({
      update_config: { order: 'start-first', parallelism: 2 },
      placement: { constraints: ['node.role==worker'] },
    });
    expect(version).toBe('3.8');
    expect(result).toContain('mode: 0440');
    expect(result).toContain('"$$HOME"');
    expect(unprotectedService(result, { ids: [ID, OTHER], pluginKeys: [] })).toBeNull();
  });

  it('adds volumes an image declares and keeps a grace period of the customer', () => {
    const result = deploy(
      'services: { db: { image: pg, stop_grace_period: 10s } }',
      { 'db:/data': ID },
      {
        db: { image: 'pg@sha256:abc', volumes: [{ key: 'db:/data', target: '/data' }] },
      },
    );

    expect(read(result).services['db']).toMatchObject({
      image: 'pg@sha256:abc',
      stop_grace_period: '10s',
      volumes: [{ source: 'dcb_11111111222243338444555555555555', target: '/data' }],
    });
    expect(read(result).services['db'].deploy.placement.constraints).toHaveLength(1);
  });

  it('never writes a file with a volume that is not prepared', () => {
    expect(() => deploy('services: { db: { volumes: ["d:/d"] } }', {})).toThrow('is not prepared');
  });
});
