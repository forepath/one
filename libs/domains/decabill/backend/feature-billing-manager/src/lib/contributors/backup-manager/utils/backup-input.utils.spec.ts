import { readFileSync } from 'fs';
import { join } from 'path';

import { BadRequestException } from '@nestjs/common';

import { BACKUP_ERROR_CODES } from '../constants/backup-manager.constants';
import { normalizeSelection, safetyContents } from '../services/backup-restores.service';

import { normalizeContents, normalizeSchedule, planState } from './backup-plan.utils';
import { restoreScriptInput } from './backup-restore-input.utils';
import {
  hostKeyFingerprints,
  isSameSftpServer,
  normalizeTargetConfig,
  normalizeTargetCredentials,
  targetAddress,
} from './backup-target-input.utils';

const contents = { entireServer: false, paths: [], excludes: [], projects: [], volumes: [], applications: [] };
const all = { containerManager: true, applicationStore: true };
const none = { containerManager: false, applicationStore: false };
const DUMP = 'd'.repeat(64);

it('documents every reason in the API specification', () => {
  const spec = readFileSync(join(__dirname, '../../../../../spec/openapi.yaml'), 'utf-8');
  const codes = /\n {4}BackupErrorCode:\n[^[]*\[([^\]]*)\]/.exec(spec)?.[1] ?? '';

  expect(
    codes
      .split(',')
      .map((code) => code.trim())
      .filter(Boolean),
  ).toEqual([...BACKUP_ERROR_CODES]);
});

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

describe('backup target input', () => {
  it('keeps only the fields of the type', () => {
    expect(
      normalizeTargetConfig('ftps', { host: ' ftp.example.org ', username: 'u', bucket: 'x', path: '/a//b/' }),
    ).toEqual({ host: 'ftp.example.org', username: 'u', path: '/a/b', implicitTls: false });
  });

  it.each([
    ['sftp', { host: 'a b', username: 'u' }],
    ['sftp', { host: '-oProxyCommand=x', username: 'u' }],
    ['sftp', { host: 'h', username: 'u\nhost = x' }],
    ['ftp', { host: 'h', username: 'u', path: '../x' }],
    ['s3', { bucket: 'b/../c', accessKeyId: 'a' }],
    ['s3', { bucket: 'bucket', accessKeyId: 'a', endpoint: 'file:///etc' }],
    ['webdav', { url: 'https://user:pw@example.org' }],
  ] as const)('refuses unsafe %s settings %j', (type, config) => {
    expect(() => normalizeTargetConfig(type, config)).toThrow();
  });

  it('takes host keys as they are in a key file', () => {
    const key = `ssh-ed25519 ${'A'.repeat(68)}`;
    const config = { host: 'h', username: 'u', hostKeys: [`${key} root@host`, `${key}\n`, ''] };

    expect(normalizeTargetConfig('sftp', config).hostKeys).toEqual([key]);
    // Dropping a wrong entry would pin whatever key the server shows first.
    expect(() => normalizeTargetConfig('sftp', { ...config, hostKeys: [key, 'SHA256:abc'] })).toThrow();
  });

  it('keeps stored secrets when none are sent and swaps password and key', () => {
    const key = '-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----';

    expect(normalizeTargetCredentials('ftp', {}, { password: 'old' })).toEqual({ password: 'old' });
    expect(normalizeTargetCredentials('sftp', { privateKey: key }, { password: 'old' })).toEqual({ privateKey: key });
    expect(normalizeTargetCredentials('sftp', { password: 'p' }, { privateKey: key })).toEqual({ password: 'p' });
    expect(() => normalizeTargetCredentials('sftp', {})).toThrow();
    expect(() => normalizeTargetCredentials('s3', { secretAccessKey: 'a\nb' })).toThrow();
  });

  it('knows an SFTP server by host and port only', () => {
    const before = { host: 'Backup.example.org', path: '/a', username: 'u' };

    expect(isSameSftpServer(before, { host: 'backup.example.org', port: 22, path: '/b', username: 'x' })).toBe(true);
    expect(isSameSftpServer(before, { ...before, port: 23 })).toBe(false);
    expect(isSameSftpServer(before, { ...before, host: 'other.example.org' })).toBe(false);
  });

  it('notices another address and shows host key fingerprints', () => {
    expect(targetAddress({ host: 'a' })).not.toBe(targetAddress({ host: 'b' }));
    expect(targetAddress({ endpoint: 'https://a' })).not.toBe(targetAddress({ endpoint: 'http://a' }));
    expect(hostKeyFingerprints(['ssh-ed25519 AAAA'])[0]).toMatch(/SHA256:/);
  });
});

describe('backup plan input', () => {
  it('drops single selections for the entire server', () => {
    expect(normalizeContents({ ...contents, paths: ['/', '/srv'], projects: ['a'] }, none, null)).toEqual({
      ...contents,
      entireServer: true,
    });
  });

  it('needs the other add-ons only for newly selected entries', () => {
    expect(() => normalizeContents({ ...contents, volumes: ['v'] }, none, null)).toThrow(/Containers/);
    expect(normalizeContents({ ...contents, volumes: ['v'] }, all, null).volumes).toEqual(['v']);
    expect(normalizeContents({ ...contents, volumes: ['v'] }, none, { ...contents, volumes: ['v'] }).volumes).toEqual([
      'v',
    ]);
  });

  it.each([
    [{ paths: ['relative'] }],
    [{ paths: ['/a/../etc'] }],
    [{ paths: ['/a\n/b'] }],
    [{ paths: ['/a'], excludes: ['!/x'] }],
    [{}],
  ])('refuses %j', (part) => {
    expect(() => normalizeContents({ ...contents, ...part }, all, null)).toThrow();
  });

  it('keeps only the schedule fields of the frequency', () => {
    expect(normalizeSchedule({ frequency: 'daily', time: '02:00', timezone: 'Europe/Berlin', weekday: 3 })).toEqual({
      frequency: 'daily',
      time: '02:00',
      timezone: 'Europe/Berlin',
    });
    expect(() => normalizeSchedule({ frequency: 'daily', time: '02:00', timezone: 'Nowhere/X' })).toThrow();
  });

  it('derives the state of a plan', () => {
    const now = new Date('2026-12-28T12:00:00Z');
    const plan = {
      enabled: true,
      activeSince: new Date('2026-12-01T00:00:00Z'),
      schedule: { frequency: 'daily' as const, time: '02:00', timezone: 'UTC' },
    };
    const target = { createdAt: new Date('2026-12-01T00:00:00Z') };
    const usable = { status: 'succeeded', finishedAt: new Date('2026-12-28T02:10:00Z') } as never;
    const old = { status: 'succeeded', finishedAt: new Date('2026-12-20T02:10:00Z') } as never;

    expect(planState(plan, null, null, null, null, now)).toBe('waiting_target');
    expect(planState({ ...plan, enabled: false }, target, null, null, null, now)).toBe('disabled');
    expect(planState(plan, target, {} as never, null, null, now)).toBe('running');
    expect(planState(plan, target, null, { status: 'failed' } as never, usable, now)).toBe('failed');
    expect(planState(plan, target, null, old, old, now)).toBe('overdue');
    expect(planState(plan, target, null, usable, usable, now)).toBe('ok');
    expect(planState(plan, { createdAt: now }, null, null, null, now)).toBe('never_run');
  });
});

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

  it('hands the script the volumes and exports of the selected projects only', () => {
    const selection = normalizeSelection({ scope: 'projects', entries: ['shop'] }, run);
    const input = restoreScriptInput({ id: 'r', selection }, run as never);

    expect(input.volumes.map((volume) => volume.name)).toEqual(['shop_data']);
    expect(input.dumps.map((dump) => dump.snapshotId)).toEqual([DUMP]);
  });

  it('tells the script the folders of all containers in the backup, whatever is restored', () => {
    const manifest = {
      ...run.manifest,
      projects: [{ name: 'shop', directory: '/srv/shop', volumes: [], binds: ['/srv/films', '/srv/shop'] }],
      volumes: [
        { name: 'plain', mountpoint: '/mnt/plain' },
        { name: 'nowhere', mountpoint: '' },
      ],
    };
    const selection = normalizeSelection({ scope: 'files', entries: ['/etc/hosts'] }, run);

    expect(restoreScriptInput({ id: 'r', selection }, { ...run, manifest } as never).containerFolders).toEqual([
      '/srv/shop',
      '/srv/films',
      '/mnt/plain',
    ]);
  });
});
