import { accessTo } from '../testing/backup-access.testing';

import { BackupRestoresService } from './backup-restores.service';

const contents = { entireServer: true, paths: [], excludes: [], projects: [], volumes: [], applications: [] };

describe('BackupRestoresService', () => {
  function build(owner: string) {
    const run = {
      id: 'run',
      userId: 'alice',
      setId: 'set',
      status: 'succeeded',
      deleting: false,
      contents,
      snapshots: [{ id: 'f', kind: 'files' }],
      manifest: null,
      serviceName: 'srv',
    };
    const restores = { countOpen: async () => 0, create: jest.fn(async (data: object) => ({ id: 'x', ...data })) };
    const runRows = { create: jest.fn(async () => ({ id: 'safety' })), findById: async () => run };
    const storage = { createSet: jest.fn(async () => ({ id: 'safety-set' })) };
    const queue = { cancelRestore: jest.fn(async () => false) };
    const runner = { startSoon: jest.fn() };
    const service = new BackupRestoresService(
      restores as never,
      runRows as never,
      { findById: async () => ({ id: 'set', targetId: 't' }) } as never,
      { findById: async () => ({ id: 't', userId: 'alice' }) } as never,
      { getOwned: async () => run } as never,
      accessTo({ owner }),
      storage as never,
      queue as never,
      runner as never,
      { record: jest.fn() } as never,
    );

    return { service, restores, runRows, runner };
  }

  it('backs up the destination first', async () => {
    const { service, restores, runRows, runner } = build('alice');

    await service.create('run', { subscriptionItemId: 'item', scope: 'server', entries: [] }, { userId: 'alice' });

    expect(runRows.create).toHaveBeenCalledWith(expect.objectContaining({ kind: 'safety', planId: null }));
    expect(restores.create).toHaveBeenCalledWith(expect.objectContaining({ status: 'waiting', safetyRunId: 'safety' }));
    expect(runner.startSoon).toHaveBeenCalledTimes(1);
  });

  it('refuses a destination of another customer, for admins too', async () => {
    const { service, restores } = build('bob');

    await expect(
      service.create('run', { subscriptionItemId: 'item', scope: 'server', entries: [] }, { asAdmin: true }),
    ).rejects.toThrow();
    expect(restores.create).not.toHaveBeenCalled();
  });

  it('says so when a restore cannot be taken back any more', async () => {
    const { service, restores } = build('alice');

    Object.assign(restores, { findById: async () => ({ id: 'x', userId: 'alice' }) });
    await expect(service.cancel('x', { userId: 'alice' })).rejects.toMatchObject({
      response: { code: 'restore_started' },
    });
    await expect(service.cancel('x', { userId: 'bob' })).rejects.toThrow('Restore not found');
  });
});
