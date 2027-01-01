import { BACKUP_TARGET_OK_MARKER } from '../utils/backup-host-script.utils';

import { BackupTargetsService } from './backup-targets.service';

const KEY = `ssh-ed25519 ${'A'.repeat(68)}`;
const ACTOR = { actorUserId: 'user', asAdmin: false } as never;
const ADDRESS = { host: 'backup.example.org', username: 'u', path: '/a' };
const LOGIN = { password: 'new' };

function build(config: object, stdout = '') {
  const row = {
    id: 'target',
    userId: 'user',
    name: 't',
    type: 'sftp',
    config,
    credentials: { password: 'old' },
    status: 'verified',
    createdAt: new Date(),
  };
  const targets = {
    findById: jest.fn(async () => ({ ...row })),
    save: jest.fn(async (saved: object) => saved),
    update: jest.fn(),
    pinHostKeys: jest.fn(async () => true),
  };
  const access = { assertAvailable: jest.fn(), assertOwnItem: jest.fn(async () => ({ item: { id: 'item' } })) };
  const host = { run: jest.fn(async () => ({ code: 0, stdout, stderr: '' })) };
  const service = new BackupTargetsService(
    targets as never,
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    access as never,
    host as never,
    {} as never,
  );

  jest.spyOn(service as never, 'toDto').mockImplementation((async (value: unknown) => value) as never);
  jest.spyOn(service as never, 'audit').mockImplementation((async () => undefined) as never);
  jest.spyOn(service as never, 'require').mockImplementation((async () => await targets.findById()) as never);

  return { service, targets, host };
}

describe('BackupTargetsService', () => {
  it.each([
    ['another folder', { ...ADDRESS, path: '/b' }, [KEY]],
    ['the default port written out', { ...ADDRESS, port: 22 }, [KEY]],
    ['another spelling and login', { ...ADDRESS, host: 'Backup.Example.org', username: 'x' }, [KEY]],
    ['another port', { ...ADDRESS, port: 23 }, []],
    ['another host', { ...ADDRESS, host: 'other.example.org' }, []],
    ['an empty list', { ...ADDRESS, hostKeys: [] }, []],
  ])('host keys after a change to %s', async (_name, config, hostKeys) => {
    const { service, targets } = build({ ...ADDRESS, hostKeys: [KEY] });

    await service.update('target', { config, credentials: LOGIN } as never, ACTOR);

    expect(targets.save).toHaveBeenCalledWith(
      expect.objectContaining({ config: expect.objectContaining({ hostKeys }) }),
    );
  });

  it('pins the key of a test for the tested server and leaves the settings alone', async () => {
    const line = `@hostkeys :${Buffer.from(KEY).toString('base64')}`;
    const { service, targets } = build(ADDRESS, `${line}\n${BACKUP_TARGET_OK_MARKER}\n`);

    await service.test('target', 'item', ACTOR);

    expect(targets.pinHostKeys).toHaveBeenCalledWith('target', { host: 'backup.example.org', port: 22 }, [KEY]);
    expect(targets.update).toHaveBeenCalledWith('target', expect.not.objectContaining({ config: expect.anything() }));
  });
});
