import { asTable, tableMock } from '../testing/backup-repository.testing';

import { BackupRunsRepository } from './backup-runs.repository';

describe('BackupRunsRepository', () => {
  it('searches in the names of services and plans, with wildcards taken literally', async () => {
    const table = tableMock();

    await new BackupRunsRepository(asTable(table)).list({ userId: 'u' }, 10, 0, '50%_a');

    const { where } = table.findAndCount.mock.calls[0][0];

    expect(where).toEqual([
      { userId: 'u', tenantId: 'default', serviceName: expect.objectContaining({ value: '%50\\%\\_a%' }) },
      { userId: 'u', tenantId: 'default', planName: expect.objectContaining({ value: '%50\\%\\_a%' }) },
    ]);
  });

  it('asks nothing for empty lists', async () => {
    const table = tableMock();
    const runs = new BackupRunsRepository(asTable(table));

    await expect(runs.listUsableBySets([])).resolves.toEqual([]);
    await expect(runs.listLatestByPlans([], true)).resolves.toEqual(new Map());
    await runs.markDeleting([]);
    await runs.deleteByIds([]);

    expect(table.find).not.toHaveBeenCalled();
    expect(table.update).not.toHaveBeenCalled();
    expect(table.delete).not.toHaveBeenCalled();
    expect(table.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('finds the latest backup of each plan', async () => {
    const table = tableMock();
    const run = { id: 'run-1', planId: 'plan-1' };

    table.builder['getMany'].mockResolvedValue([run]);

    await expect(new BackupRunsRepository(asTable(table)).listLatestByPlans(['plan-1'], true)).resolves.toEqual(
      new Map([['plan-1', run]]),
    );
    expect(table.builder['andWhere']).toHaveBeenCalledWith(`r.status IN ('succeeded', 'warning')`);
  });

  it('marks expired safety backups, and prunes only attempts without data', async () => {
    const table = tableMock();
    const runs = new BackupRunsRepository(asTable(table));

    await runs.markExpiredSafety(new Date(0));
    await runs.pruneHistory(new Date(0));

    expect(table.update.mock.calls[0][0]).toMatchObject({ kind: 'safety', deleting: false, tenantId: 'default' });
    expect(table.update.mock.calls[0][1]).toEqual({ deleting: true, deletingSince: expect.any(Date) });
    expect(table.delete.mock.calls[0][0].status.value).toEqual(['failed', 'canceled']);
  });

  it('says whether it changed the state', async () => {
    const table = tableMock({ update: jest.fn(async () => ({ affected: 0 })) });

    await expect(
      new BackupRunsRepository(asTable(table)).transition('x', 'queued', { status: 'running' }),
    ).resolves.toBe(false);
    expect(table.update.mock.calls[0][0]).toEqual({ id: 'x', status: 'queued', tenantId: 'default' });
  });
});
