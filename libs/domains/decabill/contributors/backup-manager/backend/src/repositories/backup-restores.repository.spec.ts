import { BACKUP_OPEN_RESTORE_STATUSES } from '../constants/backup-model.constants';
import { asTable, tableMock } from '../testing/backup-repository.testing';

import { BackupRestoresRepository } from './backup-restores.repository';

describe('BackupRestoresRepository', () => {
  it('lists the newest first, in pages', async () => {
    const table = tableMock();

    await expect(new BackupRestoresRepository(asTable(table)).list({ userId: 'u' }, 10, 20)).resolves.toEqual({
      items: [],
      total: 0,
    });
    expect(table.findAndCount).toHaveBeenCalledWith({
      where: { userId: 'u', tenantId: 'default' },
      order: { queuedAt: 'DESC' },
      take: 10,
      skip: 20,
    });
  });

  it('knows which ones are open', async () => {
    const table = tableMock();
    const restores = new BackupRestoresRepository(asTable(table));

    await restores.listOpen();
    await restores.countOpen({ runId: 'run-1' });

    expect(table.find.mock.calls[0][0].where.status.value).toEqual([...BACKUP_OPEN_RESTORE_STATUSES]);
    expect(table.count.mock.calls[0][0].where).toMatchObject({ runId: 'run-1', tenantId: 'default' });
  });

  it('says whether it changed the state', async () => {
    const table = tableMock();
    const restores = new BackupRestoresRepository(asTable(table));

    await expect(restores.transition('x', 'queued', { status: 'running' })).resolves.toBe(true);
    expect(table.update).toHaveBeenCalledWith(
      { id: 'x', status: 'queued', tenantId: 'default' },
      { status: 'running' },
    );
    table.update.mockResolvedValue({ affected: 0 });
    await expect(restores.transition('x', 'queued', { status: 'running' })).resolves.toBe(false);
  });
});
