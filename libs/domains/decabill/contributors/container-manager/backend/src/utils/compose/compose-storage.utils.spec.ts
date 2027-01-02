import { readComposeStorage, storageHints, unprotectedService } from './compose-storage.utils';

const ID = '11111111-2222-4333-8444-555555555555';
const DIR = `/var/lib/decabill/volumes/${ID}`;

describe('compose-storage.utils', () => {
  it('refuses more than one container with local data, but not without', () => {
    const storage = readComposeStorage(
      'services: { a: { volumes: ["d:/d"], deploy: { replicas: 2 } }, b: { deploy: { replicas: 2 } }, c: { volumes: ["d:/d"], deploy: { mode: global } } }',
      [],
    );

    expect(storage.problems).toEqual([{ code: 'replicas', service: 'a', value: '2' }]);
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
