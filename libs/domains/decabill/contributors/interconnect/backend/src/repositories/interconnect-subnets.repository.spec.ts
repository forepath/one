import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectSubnetsRepository } from './interconnect-subnets.repository';

describe('InterconnectSubnetsRepository', () => {
  it('reads, counts and removes only inside the tenant', async () => {
    const table = tableMock();
    const subnets = new InterconnectSubnetsRepository(asTable(table));

    await subnets.listByMemberId('m1');
    await subnets.findByIdAndNetworkId('s1', 'n1');
    await subnets.countByMemberId('m1');
    await subnets.deleteById('s1');

    expect(table.find.mock.calls[0][0].where).toEqual({ memberId: 'm1', tenantId: 'default' });
    expect(table.findOne).toHaveBeenCalledWith({ where: { id: 's1', networkId: 'n1', tenantId: 'default' } });
    expect(table.count).toHaveBeenCalledWith({ where: { memberId: 'm1', tenantId: 'default' } });
    expect(table.delete).toHaveBeenCalledWith({ id: 's1', tenantId: 'default' });
  });

  it('asks nothing without networks', async () => {
    const table = tableMock();

    await expect(new InterconnectSubnetsRepository(asTable(table)).listByNetworkIds([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
  });
});
