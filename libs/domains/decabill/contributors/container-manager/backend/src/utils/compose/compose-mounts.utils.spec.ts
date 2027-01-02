import { readComposeStorage } from './compose-storage.utils';

const mountsOf = (volumes: string, definitions = '') =>
  readComposeStorage(`services:\n  db:\n    image: x\n    volumes: ${volumes}\n${definitions}`, []).services[0]?.mounts;

describe('compose-mounts.utils', () => {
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
});
