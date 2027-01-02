import { asTable, tableMock } from '../testing/table-mock.testing';

import { AppStoreRepositoriesRepository } from './app-store-repositories.repository';

const tenantId = 'default';

describe('AppStoreRepositoriesRepository', () => {
  it('reads and changes only inside the tenant, the official repository first', async () => {
    const table = tableMock();
    const rows = new AppStoreRepositoriesRepository(asTable(table));

    await rows.listAll();
    await rows.findById('r1');
    await rows.findByName('ours');
    await rows.findDefault();
    await rows.delete('r1');

    expect(table.find).toHaveBeenCalledWith({ where: { tenantId }, order: { isDefault: 'DESC', name: 'ASC' } });
    expect(table.findOne.mock.calls.map(([query]) => query.where)).toEqual([
      { id: 'r1', tenantId },
      { name: 'ours', tenantId },
      { isDefault: true, tenantId },
    ]);
    expect(table.delete).toHaveBeenCalledWith({ id: 'r1', tenantId });
    await expect(rows.create({ name: 'ours' })).resolves.toEqual({ name: 'ours', tenantId });
  });
});
