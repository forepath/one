import { In, IsNull } from 'typeorm';

import { asTable, tableMock } from '../testing/table-mock.testing';

import { AppStoreInstallationsRepository } from './app-store-installations.repository';

const tenantId = 'default';

describe('AppStoreInstallationsRepository', () => {
  const setup = () => {
    const table = tableMock();

    return { table, rows: new AppStoreInstallationsRepository(asTable(table)) };
  };

  it('reads and removes only inside the tenant', async () => {
    const { table, rows } = setup();

    await rows.listByItem('item');
    await rows.listBySwarm('swarm');
    await rows.listInSwarms();
    await rows.listBySubscription('sub');
    await rows.listByUser('user');
    await rows.listAll();
    await rows.findById('app');
    await rows.findByItemAndId('item', 'app');
    await rows.findByItemAndName('item', 'shop');
    await rows.countByItem('item');
    await rows.delete('app');
    await rows.deleteByItem('item');

    for (const method of ['find', 'findOne', 'count'] as const)
      for (const [query] of table[method].mock.calls) expect(query.where.tenantId).toBe(tenantId);

    expect(table.findOne.mock.calls[1][0].where).toEqual({ id: 'app', subscriptionItemId: 'item', tenantId });
    expect(table.delete.mock.calls).toEqual([[{ id: 'app', tenantId }], [{ subscriptionItemId: 'item', tenantId }]]);
  });

  it('looks for a status on servers only', async () => {
    const { table, rows } = setup();

    await rows.listByStatuses(['running']);

    expect(table.find.mock.calls[0][0].where).toEqual({ status: In(['running']), swarmId: IsNull(), tenantId });
  });

  it('asks nothing without swarms', async () => {
    const { table, rows } = setup();

    await expect(rows.listBySwarms([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();

    await rows.listBySwarms(['swarm']);
    expect(table.find.mock.calls[0][0].where).toEqual({ swarmId: In(['swarm']), tenantId });
  });

  it('creates and changes rows of the tenant', async () => {
    const { table, rows } = setup();

    await expect(rows.create({ name: 'shop' })).resolves.toEqual({ name: 'shop', tenantId });
    await rows.updateStatus('app', { status: 'running' });

    expect(table.update).toHaveBeenCalledWith({ id: 'app', tenantId }, { status: 'running' });
  });
});
