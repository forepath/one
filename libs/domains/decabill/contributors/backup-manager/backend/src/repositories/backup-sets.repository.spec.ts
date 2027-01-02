import { asTable, tableMock } from '../testing/backup-repository.testing';

import { BackupSetsRepository } from './backup-sets.repository';

describe('BackupSetsRepository', () => {
  it('lets one process remove the backups of a set', async () => {
    const table = tableMock();
    const sets = new BackupSetsRepository(asTable(table));

    await expect(sets.claimCleanup('set-1', 'run-1', 'item-1')).resolves.toBe(true);
    expect(table.update.mock.calls[0]).toEqual([
      { id: 'set-1', cleanupRunId: expect.objectContaining({ type: 'isNull' }), tenantId: 'default' },
      { cleanupRunId: 'run-1', cleanupItemId: 'item-1', cleanupAt: expect.any(Date) },
    ]);

    table.update.mockResolvedValue({ affected: 0 });
    await expect(sets.claimCleanup('set-1', 'run-2', 'item-1')).resolves.toBe(false);
  });

  it('knows whether something runs on the server of a service', async () => {
    const table = tableMock();
    const sets = new BackupSetsRepository(asTable(table));

    await expect(sets.isItemBusy('item-1')).resolves.toBe(false);
    table.query.mockResolvedValue([{}]);
    await expect(sets.isItemBusy('item-1')).resolves.toBe(true);
    expect(table.query).toHaveBeenLastCalledWith(expect.stringContaining('billing_backup_restores'), [
      'item-1',
      'default',
    ]);
  });

  it('never offers a set with a running backup for removal', async () => {
    const table = tableMock();

    await new BackupSetsRepository(asTable(table)).listCleanupCandidates(new Date(0));

    expect(table.builder['andWhere']).toHaveBeenCalledWith(expect.stringMatching(/^NOT EXISTS .*'queued', 'running'/));
    expect(table.builder['where']).toHaveBeenCalledWith('s.tenant_id = :tenantId', { tenantId: 'default' });
  });

  it('retires the other sets of a plan on the same target', async () => {
    const table = tableMock();

    await new BackupSetsRepository(asTable(table)).retireOthers('plan-1', 'target-1', 'set-1');

    expect(table.update).toHaveBeenCalledWith(
      {
        planId: 'plan-1',
        targetId: 'target-1',
        id: expect.objectContaining({ type: 'not', value: 'set-1' }),
        retired: false,
        tenantId: 'default',
      },
      { retired: true },
    );
  });
});
