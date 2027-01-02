import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectBgpPeersRepository } from './interconnect-bgp-peers.repository';

describe('InterconnectBgpPeersRepository', () => {
  it('reads, counts and removes only inside the tenant', async () => {
    const table = tableMock();
    const peers = new InterconnectBgpPeersRepository(asTable(table));

    await peers.listByNetworkId('n1');
    await peers.findByIdAndNetworkId('b1', 'n1');
    await peers.countByMemberId('m1');
    await peers.deleteById('b1');

    expect(table.find.mock.calls[0][0].where).toEqual({ networkId: 'n1', tenantId: 'default' });
    expect(table.findOne).toHaveBeenCalledWith({ where: { id: 'b1', networkId: 'n1', tenantId: 'default' } });
    expect(table.count).toHaveBeenCalledWith({ where: { memberId: 'm1', tenantId: 'default' } });
    expect(table.delete).toHaveBeenCalledWith({ id: 'b1', tenantId: 'default' });
  });

  it('asks nothing without members', async () => {
    const table = tableMock();

    await expect(new InterconnectBgpPeersRepository(asTable(table)).listByMemberIds([])).resolves.toEqual([]);
    expect(table.find).not.toHaveBeenCalled();
  });
});
