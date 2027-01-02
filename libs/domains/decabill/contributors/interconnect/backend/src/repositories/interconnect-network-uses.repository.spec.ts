import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectNetworkUsesRepository } from './interconnect-network-uses.repository';

describe('InterconnectNetworkUsesRepository', () => {
  const use = { networkId: 'n1', moduleKey: 'shop', ref: 's1', label: 'Shop', memberIds: ['m1'], ports: [] };

  it('keeps one entry for each use of another add-on', async () => {
    const existing = { id: 'use-1', ...use, label: 'Old' };
    const table = tableMock();
    const uses = new InterconnectNetworkUsesRepository(asTable(table));

    await expect(uses.upsert(use)).resolves.toEqual({ ...use, tenantId: 'default' });

    table.findOne.mockResolvedValue(existing);
    await expect(uses.upsert(use)).resolves.toMatchObject({ id: 'use-1', label: 'Shop' });
    expect(table.findOne).toHaveBeenCalledWith({ where: { moduleKey: 'shop', ref: 's1', tenantId: 'default' } });
  });

  it('removes only the use it is asked for', async () => {
    const table = tableMock();

    await new InterconnectNetworkUsesRepository(asTable(table)).deleteByRef('shop', 's1');

    expect(table.delete).toHaveBeenCalledWith({ moduleKey: 'shop', ref: 's1', tenantId: 'default' });
  });
});
