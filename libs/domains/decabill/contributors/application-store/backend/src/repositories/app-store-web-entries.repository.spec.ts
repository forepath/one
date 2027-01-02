import { asTable, queryMock, tableMock } from '../testing/table-mock.testing';

import { AppStoreWebEntriesRepository } from './app-store-web-entries.repository';

const tenantId = 'default';
const entry = { swarmId: 'swarm', generation: 3 } as never;

describe('AppStoreWebEntriesRepository', () => {
  const setup = () => {
    const query = queryMock();
    const table = tableMock({ createQueryBuilder: jest.fn(() => query) });

    return { query, table, rows: new AppStoreWebEntriesRepository(asTable(table)) };
  };

  it('reads and removes only inside the tenant', async () => {
    const { query, table, rows } = setup();

    await rows.find('swarm');
    await rows.listAll();
    await rows.listByServer('item');
    await rows.delete('swarm');

    expect(table.findOne.mock.calls[0][0].where).toEqual({ swarmId: 'swarm', tenantId });
    expect(table.find.mock.calls[0][0].where).toEqual({ tenantId });
    expect(query.where.mock.calls[0][1]).toEqual({ tenantId });
    expect(query.andWhere.mock.calls[0][1]).toEqual({ server: '[{"itemId":"item"}]' });
    expect(table.delete).toHaveBeenCalledWith({ swarmId: 'swarm', tenantId });

    table.find.mockClear();
    await expect(rows.listBySwarmIds([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
    await rows.listBySwarmIds(['swarm']);
    expect(table.find).toHaveBeenCalledTimes(1);
  });

  it('saves results only for the servers they were found out with', async () => {
    const { table, rows } = setup();

    await expect(rows.patch(entry, { state: 'ready' })).resolves.toBe(true);
    expect(table.update).toHaveBeenCalledWith({ swarmId: 'swarm', generation: 3, tenantId }, { state: 'ready' });

    table.update.mockResolvedValue({ affected: 0 });
    await expect(rows.patch(entry, { state: 'ready' })).resolves.toBe(false);
    await expect(rows.renew(entry, 'token', 30)).resolves.toBe(false);
  });

  it('lets one process work on the servers at a time', async () => {
    const { query, table, rows } = setup();

    await expect(rows.lease('swarm', 'token', 30)).resolves.toBe(true);
    expect(query.andWhere).toHaveBeenCalledWith('(leased_until IS NULL OR leased_until < now())');
    query.execute.mockResolvedValue({ affected: 0 });
    await expect(rows.lease('swarm', 'other', 30)).resolves.toBe(false);

    await rows.beat('swarm', 'token', 30);
    await rows.release('swarm', 'token');
    await rows.dropServers('swarm');

    expect(table.update.mock.calls[0][0]).toEqual({ swarmId: 'swarm', leaseToken: 'token', tenantId });
    expect(table.update.mock.calls[1]).toEqual([
      { swarmId: 'swarm', leaseToken: 'token', tenantId },
      { leaseToken: null, leasedUntil: null },
    ]);
    expect(table.update.mock.calls[2][1].generation()).toBe('generation + 1');
  });
});
