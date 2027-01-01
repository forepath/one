import {
  type ComposeStoragePlan,
  readComposeStorage,
  storageHints,
  unprotectedService,
  withLocalStorage,
} from './container-compose-storage.utils';
import { resolveVariables } from './container-compose-variables.utils';
import { readComposeYaml } from './container-yaml.utils';

const ID = '11111111-2222-4333-8444-555555555555';
const OTHER = '99999999-2222-4333-8444-555555555555';
const DIR = `/var/lib/decabill/volumes/${ID}`;
const mountsOf = (volumes: string, definitions = '') =>
  readComposeStorage(`services:\n  db:\n    image: x\n    volumes: ${volumes}\n${definitions}`, []).services[0]?.mounts;
const deploy = (text: string, volumes: ComposeStoragePlan['volumes'], images: ComposeStoragePlan['images'] = {}) =>
  withLocalStorage(text, [], { volumes, images });
const read = (text: string) =>
  readComposeYaml(text) as { services: Record<string, any>; volumes: any; version?: string };

describe('local data in compose files', () => {
  it.each([
    ['[data:/d]', '', [{ kind: 'volume', key: 'data', target: '/d', volumeName: null }]],
    ['[data:/d:ro]', '', [{ kind: 'volume', key: 'data', readOnly: true }]],
    ['[/d]', '', [{ kind: 'volume', key: 'db:/d', anonymous: true }]],
    ['[{ type: volume, target: /d/ }]', '', [{ kind: 'volume', key: 'db:/d', anonymous: true }]],
    ['[/srv/x/:/d]', '', [{ kind: 'bind', key: '/srv/x', path: '/srv/x' }]],
    ['[data:/d]', 'volumes: { data: { external: true } }', [{ kind: 'volume', volumeName: 'data' }]],
    ['[data:/d]', 'volumes: { data: { name: other } }', [{ kind: 'volume', volumeName: 'other' }]],
    ['[data:/d]', 'volumes: { data: { driver: rexray } }', [{ kind: 'plugin', key: 'data' }]],
    ['[data:/d]', 'volumes: { data: { driver_opts: { type: ext4, device: /dev/sdb } } }', [{ kind: 'plugin' }]],
    [
      '[data:/d]',
      'volumes: { data: { driver_opts: { type: none, o: "rw,bind", device: /srv/y } } }',
      [{ kind: 'device', key: 'data', path: '/srv/y' }],
    ],
  ])('counts %s %s as local data', (volumes, definitions, expected) => {
    expect(mountsOf(volumes, definitions)).toEqual(expected.map((entry) => expect.objectContaining(entry)));
  });

  it.each([
    ['[data:/d]', 'volumes: { data: { driver_opts: { type: nfs, o: "addr=10.0.0.1,rw", device: ":/x" } } }'],
    ['[data:/d]', 'volumes: { data: { driver: local, driver_opts: { type: tmpfs, device: tmpfs } } }'],
    ['[{ type: tmpfs, target: /tmp }]', ''],
    ['[/var/run/docker.sock:/var/run/docker.sock, /proc:/host/proc, /sys:/s, /etc/localtime:/etc/localtime]', ''],
  ])('does not count %s %s', (volumes, definitions) => {
    expect(mountsOf(volumes, definitions)).toEqual([]);
  });

  it('only wants read-only paths to exist, and refuses relative ones', () => {
    const storage = readComposeStorage('services: { a: { volumes: ["/etc/app:/c:ro", "./d:/d", "x:y:z:q"] } }', []);

    expect(storage.services[0]).toMatchObject({ mounts: [], readOnlyPaths: ['/etc/app'] });
    expect(storage.problems.map(({ code }) => code)).toEqual(['relative_path', 'unreadable_mount']);
  });

  it('reads variables as Docker does', () => {
    const env = new Map([
      ['A', 'x'],
      ['E', ''],
    ]);

    expect(resolveVariables('$A-${A}-${B:-d}-${E-d}-${E:-${A}}-${A:+y}-$$A', env)).toBe('x-x-d--x-y-$A');
    expect(() => resolveVariables('${B:?no}', env)).toThrow('required');
    expect(() => resolveVariables('${', env)).toThrow('Invalid variable');
    expect(
      readComposeStorage('services: { a: { volumes: ["${SRC}:/d"], deploy: { replicas: "${N}" } } }', [
        ['SRC', '/srv/a'],
        ['N', '3'],
      ]),
    ).toMatchObject({
      services: [{ replicas: 3, mounts: [{ kind: 'bind', path: '/srv/a' }] }],
      problems: [{ code: 'replicas', value: '3' }],
    });
  });

  it('refuses more than one container with local data, but not without', () => {
    const storage = readComposeStorage(
      'services: { a: { volumes: ["d:/d"], deploy: { replicas: 2 } }, b: { deploy: { replicas: 2 } }, c: { volumes: ["d:/d"], deploy: { mode: global } } }',
      [],
    );

    expect(storage.problems).toEqual([{ code: 'replicas', service: 'a', value: '2' }]);
  });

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

  it.each([
    ['services: { a: { volumes: [{ type: volume, source: d, target: /d }] } }'],
    ['services: { a: { volumes: [{ type: volume, target: /d }] } }'],
    [`services: { a: { volumes: [{ type: bind, source: ${DIR}/mount, target: /d }] } }`],
    [
      `services: { a: { volumes: [{ type: bind, source: /srv, target: /d }], deploy: { placement: { constraints: ["node.labels.io.decabill.volume.${ID}==1"] } } } }`,
    ],
    [
      `services: { a: { volumes: [{ type: bind, source: ${DIR}/mount, target: /d }], deploy: { replicas: 2, placement: { constraints: ["node.labels.io.decabill.volume.${ID}==1"] } } } }`,
    ],
  ])('finds what is still unprotected: %s', (text) => {
    expect(unprotectedService(text, { ids: [ID], pluginKeys: [] })).toBe('a');
  });

  it('says what it changes and what it cannot protect', () => {
    const storage = readComposeStorage(
      'services: { a: { volumes: ["d:/d", "p:/p"], stop_grace_period: 5s, deploy: { update_config: { order: start-first } } }, b: { stop_grace_period: 1s } }\nvolumes: { p: { driver: sshfs } }',
      [],
    );

    expect(storageHints(storage)).toEqual([
      { code: 'stop_first', service: 'a', value: 'start-first' },
      { code: 'short_grace', service: 'a', value: '5s' },
      { code: 'unlocked_volume', service: 'a', value: 'p' },
    ]);
  });
});
