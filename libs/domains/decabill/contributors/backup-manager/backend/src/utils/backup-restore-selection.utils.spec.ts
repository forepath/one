import { BadRequestException } from '@nestjs/common';

import { normalizeSelection, safetyContents } from './backup-restore-selection.utils';
import { normalizeTargetConfig } from './backup-target-input.utils';

const contents = { entireServer: false, paths: [], excludes: [], projects: [], volumes: [], applications: [] };
const DUMP = 'd'.repeat(64);
const run = {
  contents: { ...contents, entireServer: true },
  snapshots: [
    { id: 'f'.repeat(64), kind: 'files' as const },
    {
      id: DUMP,
      kind: 'dump' as const,
      engine: 'postgres' as const,
      container: 'db',
      project: 'shop',
      file: 'db.postgres',
    },
  ],
  manifest: {
    osId: 'debian',
    osVersion: '13',
    arch: 'x86_64',
    projects: [{ name: 'shop', directory: '/opt/compose/shop', configFiles: [], volumes: ['shop_data'], binds: [] }],
    volumes: [
      { name: 'shop_data', mountpoint: '/var/lib/docker/volumes/shop_data/_data' },
      { name: 'other', mountpoint: '/var/lib/docker/volumes/other/_data' },
    ],
    looseContainers: [],
    containersStopped: false,
  },
};

describe('restore selection', () => {
  it('sees through other spellings of a system folder', () => {
    const files = (path: string) => () =>
      normalizeSelection(
        { scope: 'files', entries: [path] } as never,
        { contents: {}, manifest: null, snapshots: [] } as never,
      );
    const data = '/var/lib/decabill/volumes/aaaaaaaa-1111-4222-8333-bbbbbbbbbbbb/data';

    for (const path of [
      `${data}/`,
      data.replace('/lib/', '/lib//'),
      '/etc/',
      '//etc',
      '/var/lib/',
      '/var/lib/decabill/backup-manager/exports/a',
    ]) {
      expect(files(path)).toThrow(BadRequestException);
    }

    expect(files(`${data}//PG_VERSION/`)().entries).toEqual([`${data}/PG_VERSION`]);
  });

  it('accepts only what the backup contains', () => {
    expect(() => normalizeSelection({ scope: 'projects', entries: ['evil'] }, run)).toThrow(/not part/);
    expect(() => normalizeSelection({ scope: 'dump', entries: ['a; rm -rf /'] }, run)).toThrow(/not part/);
    expect(() =>
      normalizeSelection({ scope: 'server', entries: [] }, { ...run, contents: { ...contents, paths: ['/srv'] } }),
    ).toThrow(/entire server/);
  });

  it('refuses system folders as destination', () => {
    expect(() => normalizeSelection({ scope: 'files', entries: ['/usr/bin'] }, run)).toThrow(/System folders/);
    expect(() => normalizeSelection({ scope: 'files', entries: ['/srv'], folder: '/usr' }, run)).toThrow();
    expect(() => normalizeSelection({ scope: 'files', entries: ['/srv'], folder: '/a/../b' }, run)).toThrow();
    expect(normalizeSelection({ scope: 'files', entries: ['/usr/bin'], folder: '/root/old/' }, run).folder).toBe(
      '/root/old',
    );
  });

  it('drops trailing slashes, also very many of them, and still refuses the root', () => {
    const folder = (value: string) =>
      normalizeSelection({ scope: 'files', entries: ['/srv'], folder: value }, run).folder;
    const url = (value: string) => normalizeTargetConfig('webdav', { url: value, username: 'u' }).url;

    expect(folder('/root/old///')).toBe('/root/old');
    expect(folder('  ')).toBeNull();
    expect(() => folder('///')).toThrow();
    expect(folder(`/a${'/'.repeat(200_000)}b`)).toBe('/a/b');
    expect(url('https://dav.example.org/remote//')).toBe('https://dav.example.org/remote');
  });

  it('imports exports unless the containers were stopped for the backup', () => {
    const stopped = { ...run, manifest: { ...run.manifest, containersStopped: true } };

    expect(normalizeSelection({ scope: 'projects', entries: ['shop'] }, run).importDatabases).toBe(true);
    expect(normalizeSelection({ scope: 'projects', entries: ['shop'] }, stopped).importDatabases).toBe(false);
  });

  it('saves first what gets overwritten', () => {
    const select = (dto: object) => safetyContents(normalizeSelection({ entries: [], ...dto } as never, run));

    expect(select({ scope: 'server' })?.entireServer).toBe(true);
    expect(select({ scope: 'files', entries: ['/srv'] })?.paths).toEqual(['/srv']);
    expect(select({ scope: 'files', entries: ['/srv'], folder: '/x' })).toBeNull();
    expect(select({ scope: 'projects', entries: ['shop'] })).toBeNull();
    expect(select({ scope: 'projects', entries: ['shop'], overwrite: true })?.projects).toEqual(['shop']);
  });
});
