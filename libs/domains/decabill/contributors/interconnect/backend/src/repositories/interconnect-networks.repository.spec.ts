import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectNetworksRepository } from './interconnect-networks.repository';

describe('InterconnectNetworksRepository', () => {
  it('finds the network of a customer only with its owner', async () => {
    const table = tableMock();

    await new InterconnectNetworksRepository(asTable(table)).findByIdAndUserId('n1', 'u1');

    expect(table.findOne).toHaveBeenCalledWith({ where: { id: 'n1', userId: 'u1', tenantId: 'default' } });
  });

  it('searches names literally and returns at most 200 networks', async () => {
    const query: Record<string, jest.Mock> = { getManyAndCount: jest.fn().mockResolvedValue([[], 0]) };

    for (const step of ['where', 'andWhere', 'orderBy', 'take', 'skip']) query[step] = jest.fn(() => query);

    const networks = new InterconnectNetworksRepository(
      asTable(tableMock({ createQueryBuilder: jest.fn(() => query) })),
    );

    await expect(networks.listPage({ search: ' 50% ', limit: 999, offset: -1 })).resolves.toEqual({
      rows: [],
      total: 0,
    });
    expect(query['where']).toHaveBeenCalledWith('network.tenant_id = :tenantId', { tenantId: 'default' });
    expect(query['andWhere']).toHaveBeenCalledWith('network.name ILIKE :search', { search: '%50\\%%' });
    expect(query['take']).toHaveBeenCalledWith(200);
    expect(query['skip']).toHaveBeenCalledWith(0);
  });

  it('leaves out networks without an AS number', async () => {
    const table = tableMock({ find: jest.fn().mockResolvedValue([{ asn: 4_200_000_000 }, { asn: null }]) });

    await expect(new InterconnectNetworksRepository(asTable(table)).listUsedAsns()).resolves.toEqual([4_200_000_000]);
  });
});
