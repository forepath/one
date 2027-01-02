import { createBackupWorker, ITEM, RUN, SNAPSHOT } from '../testing/backup-worker.testing';

import { BackupRunsService } from './backup-runs.service';

describe('BackupRunsService', () => {
  const actor = { userId: 'user', actorUserId: 'user' };

  function build(row: object = {}) {
    const worker = createBackupWorker();
    const events = { record: jest.fn() };
    const confirmation = { assertConfirmed: jest.fn(async () => undefined) };
    const access = {
      ...worker.access,
      assertService: jest.fn(async () => worker.context()),
      ownerOf: () => 'user',
      assertOwner: (run: { userId: string } | null, by: { userId?: string; asAdmin?: boolean }, message: string) => {
        if (!run || (!by.asAdmin && run.userId !== by.userId)) throw new Error(message);
      },
    };
    const sets = { ...worker.sets, listByIds: jest.fn(async () => [worker.set]) };
    const targets = {
      ...worker.targets,
      listByIds: jest.fn(async () => [worker.target]),
      listByUser: jest.fn(async () => [worker.target]),
    };
    const runs = { ...worker.runs, list: jest.fn(async () => ({ items: [worker.run], total: 1 })) };
    const restores = { ...worker.restores, countOpen: jest.fn(async () => 0) };

    Object.assign(worker.run, {
      status: 'succeeded',
      deleting: false,
      snapshots: [{ id: SNAPSHOT, kind: 'files' }],
      bytesTotal: '10',
      ...row,
    });

    const service = new BackupRunsService(
      runs as never,
      sets as never,
      targets as never,
      restores as never,
      access as never,
      worker.host as never,
      worker.setup as never,
      worker.storage,
      worker.queue,
      events as never,
      confirmation as never,
    );

    return { ...worker, service, events, confirmation, sets, targets, runs, restores };
  }

  it('lists backups of the customer, for administrators of everybody', async () => {
    const { service, runs } = build();

    await expect(service.list({}, actor)).resolves.toMatchObject({
      total: 1,
      items: [{ id: RUN, targetName: 'Box', bytesTotal: 10, serviceAvailable: true }],
    });
    expect(runs.list).toHaveBeenCalledWith({ userId: 'user' }, 50, 0, undefined);
    await service.list({ search: ' a ' }, { asAdmin: true });
    expect(runs.list).toHaveBeenLastCalledWith({}, 50, 0, 'a');
  });

  it('shows details only to the owner', async () => {
    const { service } = build();

    await expect(service.get(RUN, actor)).resolves.toMatchObject({ id: RUN, dumps: [], volumeLabels: {} });
    await expect(service.get(RUN, { userId: 'other' })).rejects.toThrow('Backup not found');
  });

  it('reads a folder through a server of the customer, with the credentials over stdin only', async () => {
    const { service, host } = build();

    await expect(service.browse(RUN, '/srv/', undefined, actor)).resolves.toMatchObject({ path: '/srv', entries: [] });

    const [, script, options] = host.run.mock.calls[0];

    expect(script).not.toContain('set-password');
    expect(options?.input).toContain('set-password');
    await expect(service.browse(RUN, '/a/../b', undefined, actor)).rejects.toThrow('Invalid path');
  });

  it('cancels only what runs', async () => {
    const { service, runs, events } = build();

    await service.cancel(RUN, actor);
    expect(events.record).toHaveBeenCalledWith('user', actor, expect.objectContaining({ action: 'cancel' }));
    runs.transition.mockResolvedValue(false);
    await expect(service.cancel(RUN, actor)).rejects.toMatchObject({ response: { code: 'not_running' } });
  });

  it('removes a backup in the background, and never one in use', async () => {
    const { service, runs, restores } = build();

    await service.remove(RUN, false, actor);
    expect(runs.markDeleting).toHaveBeenCalledWith([RUN]);
    expect(runs.deleteByIds).not.toHaveBeenCalled();

    await service.remove(RUN, true, actor);
    expect(runs.deleteByIds).toHaveBeenCalledWith([RUN]);

    restores.countOpen.mockResolvedValue(1);
    await expect(service.remove(RUN, false, actor)).rejects.toMatchObject({ response: { code: 'backup_in_use' } });
    await expect(build({ status: 'running' }).service.remove(RUN, false, actor)).rejects.toMatchObject({
      response: { code: 'backup_running' },
    });
  });

  it('gives the recovery kit only after the confirmation', async () => {
    const { service, set, confirmation, events } = build();
    const principal = { userId: 'user', sid: 'session' };
    const dto = { currentPassword: 'x' };

    set.initialized = true;
    await expect(service.recoveryKit('sub', ITEM, dto, principal)).resolves.toMatchObject({
      subscriptionItemId: ITEM,
      sets: [{ targetName: 'Box', password: 'set-password' }],
    });
    expect(confirmation.assertConfirmed).toHaveBeenCalledWith(principal, dto);
    expect(events.record).toHaveBeenCalledTimes(1);

    confirmation.assertConfirmed.mockRejectedValue(new Error('refused'));
    await expect(service.recoveryKit('sub', ITEM, dto, principal)).rejects.toThrow('refused');
    expect(events.record).toHaveBeenCalledTimes(1);
  });
});
