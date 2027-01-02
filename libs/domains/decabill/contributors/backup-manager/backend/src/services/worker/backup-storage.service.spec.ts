import { createBackupWorker, ITEM } from '../../testing/backup-worker.testing';

describe('BackupStorageService', () => {
  it('uses the target of the plan or the default, but never one of another customer', async () => {
    const own = createBackupWorker();

    await own.storage.findTargetOf({ targetId: null, userId: 'user' });
    expect(own.targets.findDefault).toHaveBeenCalledWith('user');
    await expect(own.storage.findTargetOf({ targetId: 'target', userId: 'user' })).resolves.toBe(own.target);

    const foreign = createBackupWorker({ target: { userId: 'other' } });

    await expect(foreign.storage.findTargetOf({ targetId: 'target', userId: 'user' })).resolves.toBeNull();
  });

  it('continues the current set, and starts a new one for a full backup', async () => {
    const { storage, sets, set, run } = createBackupWorker();

    run['setId'] = null;
    sets.findCurrent.mockResolvedValue(set);
    await expect(storage.findSetFor(run as never)).resolves.toMatchObject({ set });
    expect(sets.create).not.toHaveBeenCalled();

    run['mode'] = 'full';
    await storage.findSetFor(run as never);
    expect(sets.create).toHaveBeenCalledTimes(1);
  });

  it('gives a service one password for all of its sets, and single sets no more backups', async () => {
    const { storage, sets, target } = createBackupWorker();
    const owner = { userId: 'user', subscriptionItemId: ITEM };

    await storage.createSet(owner, target as never, null);
    expect(sets.create).toHaveBeenLastCalledWith(expect.objectContaining({ password: 'set-password', retired: true }));

    sets.listByItem.mockResolvedValue([]);
    await storage.createSet(owner, target as never, 'plan');
    expect(sets.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ password: expect.stringMatching(/^[\w-]{43}$/), retired: false }),
    );
  });

  it('takes another server of the same customer when the own one is gone', async () => {
    const { storage, access } = createBackupWorker();
    const other = { item: { id: 'item-2' } };

    access.assertOwnItem.mockImplementation((async (id: string) => {
      if (id !== 'item-2') throw new Error('gone');

      return other;
    }) as never);
    access.listServicesOf.mockResolvedValue([{ id: 'item-2' }] as never);

    await expect(storage.findServerFor({ subscriptionItemId: ITEM, userId: 'user' })).resolves.toBe(other);
    access.listServicesOf.mockResolvedValue([]);
    await expect(storage.findServerFor({ subscriptionItemId: ITEM, userId: 'user' })).resolves.toBeNull();
  });
});
