import { asTable, tableMock } from '../testing/backup-repository.testing';

import { BackupPlansRepository } from './backup-plans.repository';

describe('BackupPlansRepository', () => {
  it('only sees plans of the tenant', async () => {
    const table = tableMock();
    const plans = new BackupPlansRepository(asTable(table));

    await plans.listByItem('item-1');
    await plans.listByUser('user-1');
    await plans.listEnabled();
    await plans.listDue(new Date(0));
    await plans.findById('plan-1');
    await plans.update('plan-1', { enabled: false });
    await plans.delete('plan-1');

    for (const call of [...table.find.mock.calls, ...table.findOne.mock.calls]) {
      expect(call[0].where.tenantId).toBe('default');
    }

    expect(table.update).toHaveBeenCalledWith({ id: 'plan-1', tenantId: 'default' }, { enabled: false });
    expect(table.delete).toHaveBeenCalledWith({ id: 'plan-1', tenantId: 'default' });
    await expect(plans.create({ name: 'a' })).resolves.toEqual({ name: 'a', tenantId: 'default' });
  });

  it('moves a start on only once', async () => {
    const table = tableMock();
    const plans = new BackupPlansRepository(asTable(table));
    const plan = { id: 'plan-1', nextRunAt: new Date(0) } as never;

    await expect(plans.advance(plan, new Date(1))).resolves.toBe(true);
    expect(table.builder['where']).toHaveBeenCalledWith(expect.stringContaining('next_run_at <= :due'), {
      id: 'plan-1',
      tenantId: 'default',
      due: new Date(0),
    });

    table.builder['execute'].mockResolvedValue({ affected: 0 });
    await expect(plans.advance(plan, new Date(1))).resolves.toBe(false);
  });
});
