import { asTable, queryMock, tableMock } from '../testing/table-mock.testing';

import { AppStoreWebCleanupsRepository } from './app-store-web-cleanups.repository';

const tenantId = 'default';

describe('AppStoreWebCleanupsRepository', () => {
  it('reads and removes only inside the tenant', async () => {
    const query = queryMock({ getRawMany: jest.fn(async () => [{ swarmId: 'swarm' }]) });
    const table = tableMock({
      createQueryBuilder: jest.fn(() => query),
      find: jest.fn(async () => [{ installationId: 'app' }]),
    });
    const rows = new AppStoreWebCleanupsRepository(asTable(table));

    await rows.listBySwarm('swarm');
    await expect(rows.gatewaysOn('item')).resolves.toEqual(['app']);
    await expect(rows.swarmIds()).resolves.toEqual(['swarm']);
    await rows.delete('c1');

    expect(table.find.mock.calls.map(([options]) => options.where)).toEqual([
      { swarmId: 'swarm', tenantId },
      { itemId: 'item', kind: 'gateway', tenantId },
    ]);
    expect(query.where.mock.calls[0][1]).toEqual({ tenantId });
    expect(table.delete).toHaveBeenCalledWith({ id: 'c1', tenantId });
  });

  it('writes down what is left, in the transaction of the caller', async () => {
    const manager = tableMock();

    await new AppStoreWebCleanupsRepository(asTable(tableMock())).add(
      [{ swarmId: 'swarm', installationId: 'app', kind: 'gateway' }],
      manager as never,
    );

    expect(manager.insert).toHaveBeenCalledTimes(1);
  });
});
