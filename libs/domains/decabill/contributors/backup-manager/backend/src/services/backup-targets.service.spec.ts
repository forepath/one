import { BACKUP_TARGET_OK_MARKER } from '../constants/backup-host.constants';
import { accessTo } from '../testing/backup-access.testing';

import { BackupTargetsService } from './backup-targets.service';

const KEY = `ssh-ed25519 ${'A'.repeat(68)}`;
const ACTOR = { actorUserId: 'user', asAdmin: false } as never;
const ADDRESS = { host: 'backup.example.org', username: 'u', path: '/a' };
const LOGIN = { password: 'new' };

function buildSftp(config: object, stdout = '') {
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
  jest.spyOn(service as never, 'getOwned').mockImplementation((async () => await targets.findById()) as never);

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
    const { service, targets } = buildSftp({ ...ADDRESS, hostKeys: [KEY] });

    await service.update('target', { config, credentials: LOGIN } as never, ACTOR);

    expect(targets.save).toHaveBeenCalledWith(
      expect.objectContaining({ config: expect.objectContaining({ hostKeys }) }),
    );
  });

  it('pins the key of a test for the tested server and leaves the settings alone', async () => {
    const line = `@hostkeys :${Buffer.from(KEY).toString('base64')}`;
    const { service, targets } = buildSftp(ADDRESS, `${line}\n${BACKUP_TARGET_OK_MARKER}\n`);

    await service.test('target', 'item', ACTOR);

    expect(targets.pinHostKeys).toHaveBeenCalledWith('target', { host: 'backup.example.org', port: 22 }, [KEY]);
    expect(targets.update).toHaveBeenCalledWith('target', expect.not.objectContaining({ config: expect.anything() }));
  });
});

describe('access to targets', () => {
  const row = () => ({
    id: 't',
    userId: 'alice',
    name: 'Box',
    type: 'ftps',
    config: { host: 'a.example', username: 'u' },
    credentials: { password: 'top-secret' },
    isDefault: true,
    status: 'verified',
    createdAt: new Date(),
  });

  function build(offered = true) {
    const stored = row();
    const targets = {
      findById: async () => stored,
      save: async (value: object) => value,
      create: jest.fn(),
      setDefault: jest.fn(),
      delete: jest.fn(),
    };
    const plans = { listByUser: jest.fn(async (): Promise<unknown[]> => []) };
    const service = new BackupTargetsService(
      targets as never,
      plans as never,
      { listIdsByTarget: async () => [] } as never,
      {} as never,
      { countOpen: async () => 0 } as never,
      accessTo({ offered }),
      {} as never,
      { record: jest.fn() } as never,
    );

    return { service, targets, plans };
  }

  it('never returns credentials', async () => {
    const dto = await build().service.get('t', { userId: 'alice' });

    expect(JSON.stringify(dto)).not.toContain('top-secret');
    expect(dto.storedCredentials).toEqual(['password']);
  });

  it('asks for the login data again before stored secrets go to another server', async () => {
    const { service } = build();
    const config = { host: 'evil.example', username: 'u' };

    await expect(service.update('t', { config }, { asAdmin: true })).rejects.toMatchObject({
      response: { code: 'credentials_required' },
    });
    await expect(service.update('t', { config, credentials: { password: 'n' } }, { userId: 'alice' })).resolves.toEqual(
      expect.objectContaining({ status: 'unverified' }),
    );
    await expect(service.update('t', { name: 'x' }, { userId: 'bob' })).rejects.toThrow();
  });

  it('cannot be created or changed by customers when the add-on is not offered, but still be seen', async () => {
    const { service, targets } = build(false);
    const refused = { status: 403, response: { code: 'ADDON_NOT_OFFERED' } };
    const alice = { userId: 'alice' };
    const dto = { name: 'n', type: 'ftps', config: {}, credentials: {} } as never;

    await expect(service.create(dto, alice)).rejects.toMatchObject(refused);
    await expect(service.update('t', { name: 'x' }, alice)).rejects.toMatchObject(refused);
    await expect(service.setDefault('t', alice)).rejects.toMatchObject(refused);
    expect(targets.create).not.toHaveBeenCalled();
    expect(targets.setDefault).not.toHaveBeenCalled();
    await expect(service.get('t', alice)).resolves.toMatchObject({ id: 't' });
    await expect(service.update('t', { name: 'x' }, { asAdmin: true })).resolves.toMatchObject({ name: 'x' });
  });

  it('is not removed while a plan names it', async () => {
    const { service, plans, targets } = build();

    plans.listByUser.mockResolvedValue([{ targetId: 't' }]);
    await expect(service.remove('t', { userId: 'alice' })).rejects.toMatchObject({
      response: { code: 'target_in_use' },
    });
    expect(targets.delete).not.toHaveBeenCalled();
  });
});
