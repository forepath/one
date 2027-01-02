import { asTable, tableMock } from '../testing/interconnect-repository.testing';

import { InterconnectLinksRepository } from './interconnect-links.repository';

describe('InterconnectLinksRepository', () => {
  it('scopes lookups by tenant and member on either link side', async () => {
    const table = tableMock();
    const links = new InterconnectLinksRepository(asTable(table));

    await links.listByMemberIds(['m1']);
    await links.listByMemberIds([]);

    expect(table.find).toHaveBeenCalledTimes(1);
    const where = table.find.mock.calls[0][0].where;

    expect(where).toHaveLength(2);
    expect(where.every((entry: { tenantId: string }) => entry.tenantId === 'default')).toBe(true);
  });

  it('returns the previous state of a link, and null for a link that is gone', async () => {
    const table = tableMock({ findOne: jest.fn().mockResolvedValueOnce({ id: 'l1', status: 'down' }) });
    const links = new InterconnectLinksRepository(asTable(table));
    const patch = { status: 'up' as const, lastCollectedAt: new Date(0) };

    await expect(links.updateHealth('l1', patch)).resolves.toBe('down');
    expect(table.update).toHaveBeenCalledWith({ id: 'l1', tenantId: 'default' }, patch);

    table.findOne.mockResolvedValue(null);
    await expect(links.updateHealth('l2', patch)).resolves.toBeNull();
    expect(table.update).toHaveBeenCalledTimes(1);
  });

  it('never lowers the applied generation of a pre-shared key', async () => {
    const query: Record<string, jest.Mock> = { execute: jest.fn().mockResolvedValue({}) };

    for (const step of ['update', 'set', 'where', 'andWhere']) query[step] = jest.fn(() => query);

    const links = new InterconnectLinksRepository(asTable(tableMock({ createQueryBuilder: jest.fn(() => query) })));

    await links.markPskApplied('l1', 'b', 3);

    expect(query['set']).toHaveBeenCalledWith({ pskAppliedB: 3 });
    expect(query['where']).toHaveBeenCalledWith(expect.any(String), { id: 'l1', tenantId: 'default' });
    expect(query['andWhere']).toHaveBeenCalledWith('psk_applied_b < :generation', { generation: 3 });
  });

  it('starts a new generation of a pre-shared key', async () => {
    const table = tableMock({
      increment: jest.fn(),
      findOne: jest.fn().mockResolvedValue({ id: 'l1', pskGeneration: 4 }),
    });

    await expect(new InterconnectLinksRepository(asTable(table)).bumpPskGeneration('l1')).resolves.toBe(4);
    expect(table.increment).toHaveBeenCalledWith({ id: 'l1', tenantId: 'default' }, 'pskGeneration', 1);
  });
});
